import { centsText, isBalanceLabel, lineText, moneyTokens, normalizeBankText, positionedMoney, signedCents, statementDate } from './statement-values.ts';
import type { BankAccount, BankTransaction, StatementCheck, StatementLine } from './types';
import type { BankMetadata } from './statement-metadata';
import { columnReferences, referenceColumnsOf, type ReferenceColumn } from './statement-documents.ts';

interface Column { name: 'credit' | 'debit' | 'value' | 'balance'; x: number }
interface Columns { money: Column[]; history: number; descriptionEnd: number; bb: boolean; references: ReferenceColumn[] }
interface Entry { line: StatementLine; date: string; row?: BankTransaction; balance?: number; description: string }
export interface TableResult { rows: BankTransaction[]; unrecognized: string[]; account: Partial<BankAccount>; check: StatementCheck; layout: string }

function columnsOf(line: StatementLine): Columns | undefined {
  const text = normalizeBankText(lineText(line));
  if (!/\b(data|dia)\b/.test(text) || !/historico|lancamento/.test(text) || !/credito|debito|valor/.test(text)) return;
  const positions = (word: string) => {
    for (const part of line.parts) {
      const normalized = normalizeBankText(part.text); const index = normalized.indexOf(word);
      if (index >= 0) return part.x + part.width * (index + word.length / 2) / Math.max(1, normalized.length);
    }
    return undefined;
  };
  const money = ([['credito','credit'],['debito','debit'],['valor','value'],['saldo','balance']] as const)
    .flatMap(([word, name]) => { const x = positions(word); return x === undefined ? [] : [{ name, x }]; });
  if (!money.some(column => column.name !== 'balance')) return;
  const history = positions('historico') ?? positions('lancamento') ?? 0;
  const references=referenceColumnsOf(line);
  const doc = positions('documento') ?? positions('dcto') ?? references.find(column=>column.kind==='documentId')?.center;
  return { money, history: Math.max(0, history - 45), descriptionEnd: doc && doc > history ? doc - 30 : Math.min(...money.map(col => col.x)) - 65,
    bb: /\bdia\b.*\blote\b.*documento.*historico.*valor/.test(text),references };
}

export function parseStatementTable(lines: StatementLine[], year: number, metadata: BankMetadata): TableResult | undefined {
  if (!lines.some(columnsOf)) return;
  const entries: Entry[] = []; const fragments: { line: StatementLine; text: string }[] = [];
  const unrecognized: string[] = [];
  let columns: Columns | undefined, currentDate = '', currentPage = 0, active = false, bb = false, dateReliable=false;
  for (const line of lines) {
    const text = lineText(line), normalized = normalizeBankText(text);
    if (line.page !== currentPage) { currentPage = line.page; active = !!columns; }
    const header = columnsOf(line);
    if (header) { columns = header; active = true; bb ||= header.bb; continue; }
    // A newer posted-transactions section is still part of this PDF. Scheduled
    // movements are not posted transactions and must not be exported as such.
    if (/lancamentos futuros|lancamentos agendados/.test(normalized)) break;
    if (/ultimos lancamentos/.test(normalized)) { active = false; continue; }
    if (!active || !columns || !text) continue;
    if (/^total\b|^central de|^extrato para|^dados acima|^outras informacoes|^folha\b/.test(normalized)) { active = false; continue; }
    const date = statementDate(text, year);
    if (date) { currentDate = date; dateReliable=/^\d{1,2}[./-]\d{2}[./-]\d{4}\b/.test(text)||!!metadata.from; }
    const tokens = positionedMoney(line);
    const financial = tokens.map(value => ({ value, column: [...columns!.money].sort((a,b) => Math.abs(a.x-value.x) - Math.abs(b.x-value.x))[0] }))
      .filter(item => Math.abs(item.column.x-item.value.x) < 75);
    const balanceToken = financial.find(item => item.column.name === 'balance')?.value;
    const amounts = financial.filter(item => item.column.name !== 'balance');
    const description = line.parts.filter(part => part.x >= columns!.history && part.x < columns!.descriptionEnd && !moneyTokens(part.text).length)
      .map(part => part.text).join(' ').trim();
    if (description && !/^\d+\/\d+$/.test(description)) fragments.push({ line, text: description });
    if (!date && !columns.money.some(column=>column.name==='credit'||column.name==='debit')) continue;
    if (!currentDate || (!amounts.length && !balanceToken)) continue;
    // A pure balance line is retained for reconciliation, never as a transaction.
    const entry: Entry = { line, date: currentDate, description: '', balance: balanceToken ? balanceToken.cents! * (balanceToken.direction === 'debit' ? -1 : 1) : undefined };
    if (amounts.length) {
      const { value, column } = amounts[0];
      const columnDirection = column.name === 'credit' || column.name === 'debit' ? column.name : '';
      const conflict = value.conflict || (!!columnDirection && !!value.direction && columnDirection !== value.direction);
      // In a value/balance table, unsigned values are positive only if running
      // balances verify that convention. They stay unconfirmed until checked.
      const direction = conflict ? '' : columnDirection || value.direction || (columns.money.some(col => col.name === 'balance') ? 'credit' : '');
      entry.row = { id: `pdf-${line.page}-${entries.length}`, date: currentDate, description: '', amount: value.amount, direction, confirmed: false, source: text,
        ...columnReferences(line,columns.references),
        evidence: columnDirection ? `Coluna de ${columnDirection === 'credit' ? 'crédito' : 'débito'}` : value.explicit ? 'Sinal explícito no valor do PDF' : 'Valor sem sinal em tabela com saldo',
        automatic: line.source === 'native' && dateReliable && !!direction && !conflict && amounts.length === 1 && (value.explicit || !!columnDirection),
        warning: conflict ? 'Sinal e coluna conflitantes. Confira.' : amounts.length > 1 ? 'Mais de um valor de lançamento na linha. Confira.' : !dateReliable ? 'Ano preenchido pela referência; confira a data.' : undefined };
    }
    entries.push(entry);
  }
  // Statements vertically center the amount inside wrapped descriptions. Match
  // only description-column fragments on the same page to their nearest row.
  for (const fragment of fragments) {
    const samePage = entries.filter(entry => entry.line.page === fragment.line.page);
    const closest = samePage.reduce<Entry | undefined>((best, entry) => !best || Math.abs(entry.line.y-fragment.line.y) < Math.abs(best.line.y-fragment.line.y) ? entry : best, undefined);
    if (!closest || Math.abs(closest.line.y-fragment.line.y) > 28) { unrecognized.push(fragment.text); continue; }
    closest.description = [closest.description, fragment.text].filter(Boolean).join(' ');
  }
  for (const entry of entries) {
    if (!entry.row) continue;
    if (isBalanceLabel(entry.description)) { entry.balance ??= signedCents(entry.row); entry.row = undefined; continue; }
    entry.row.description = entry.description || 'Conferir histórico no PDF';
    entry.row.source = `${entry.description}\n${lineText(entry.line)}`;
    if (!entry.description) { entry.row.automatic = false; entry.row.warning = 'Histórico não localizado com segurança. Confira.'; }
  }
  // Header periods are metadata, not an implicit filter. Never silently discard
  // posted movements supplied in the selected document.
  const ordered = [...entries];
  const running = ordered.filter(entry=>entry.row && entry.balance!==undefined);
  let forward = 0, reverse = 0;
  for (let index=1;index<running.length;index++) {
    const before=running[index-1], after=running[index];
    if (before.balance!+signedCents(after.row!)===after.balance) forward++;
    if (after.balance!+signedCents(before.row!)===before.balance) reverse++;
  }
  // Some banks list the newest transaction first. Reconcile the actual ledger
  // order, including same-day rows, instead of reversing signs to force a match.
  if (reverse>forward && reverse>0) ordered.reverse();
  let previous: number | undefined, pending = 0, checked = 0, failed = 0, unknown = false, hasOpening = false, incomplete=false;
  let pendingEntries:Entry[]=[];
  const verified=new Set<Entry>();
  for (const entry of ordered) {
    if (entry.row) { pending += signedCents(entry.row); pendingEntries.push(entry); unknown ||= !entry.row.direction || !!entry.row.warning; }
    if (entry.balance === undefined) continue;
    if (previous !== undefined && !unknown) {
      checked++; if (previous + pending !== entry.balance) failed++;
      else pendingEntries.forEach(entry=>verified.add(entry));
    } else if(pendingEntries.length) incomplete=true;
    if (previous === undefined && !entry.row && /saldo anterior/i.test(entry.description)) hasOpening = true;
    previous = entry.balance; pending = 0; unknown = false;pendingEntries=[];
  }
  const rows = entries.flatMap(entry => entry.row ? [entry.row] : []);
  const status: StatementCheck['status'] = failed ? 'mismatch' : checked && !pendingEntries.length && hasOpening && !incomplete ? 'matched' : 'partial';
  const lastBalance = ordered.filter(entry => entry.balance !== undefined).at(-1);
  const account: Partial<BankAccount> = lastBalance ? { closingBalance: centsText(lastBalance.balance!), balanceDate: lastBalance.date } : {};
  if (bb && !metadata.account.bankId) account.bankId = '001';
  for (const row of rows) {
    const entry = entries.find(entry => entry.row === row)!;
    // An unsigned credit is reliable only with an independently matching running balance.
    if (row.evidence === 'Valor sem sinal em tabela com saldo') row.automatic = entry.line.source==='native' && status !== 'mismatch' && verified.has(entry) && !row.warning;
    if (status === 'mismatch') row.automatic = false;
    row.confirmed = status === 'matched' && !!row.automatic;
  }
  const check: StatementCheck = { status, checked, failed, message: failed ? `${failed} divergência(s) entre lançamentos e saldos. Confira antes de exportar.` : checked ? `${checked} conferência(s) de saldo sem divergência.${hasOpening ? '' : ' Saldo inicial não declarado; conferência parcial.'}` : 'Sem saldos suficientes para conciliação automática.' };
  // Keep ambiguous financial rows visible instead of silently dropping them.
  if (!rows.length) unrecognized.push('A tabela foi localizada, mas os lançamentos não puderam ser separados.');
  return { rows, unrecognized, account, check, layout: bb ? 'Tabela Banco do Brasil' : 'Tabela com colunas financeiras' };
}
