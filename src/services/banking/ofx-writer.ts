import type { BankAccount, BankTransaction } from './types';
import { amountToCents, validBankDate } from './statement-parser.ts';

const xml = (value: string) => Array.from(value).filter((char) => char.charCodeAt(0) >= 32 || [9, 10, 13].includes(char.charCodeAt(0))).join('').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!);
export function transactionIssues(row: BankTransaction) {
  const issues: ('date' | 'description' | 'amount' | 'direction')[] = [];
  if (!validBankDate(row.date)) issues.push('date');
  if (!row.description.trim()) issues.push('description');
  if (amountToCents(row.amount) === null) issues.push('amount');
  if (!['credit', 'debit'].includes(row.direction)) issues.push('direction');
  return issues;
}
export function validateOfx(account: BankAccount, rows: BankTransaction[]) {
  if (!/^\d{3}$/.test(account.bankId) || !account.accountId.trim() || !['CHECKING', 'SAVINGS'].includes(account.type)) throw new Error('Informe o banco (3 dígitos), a conta e o tipo de conta.');
  if (!rows.length) throw new Error('Nenhuma movimentação para exportar.');
  if (amountToCents(account.closingBalance.replace(/^-/, ''), true) === null || !validBankDate(account.balanceDate)) throw new Error('Informe o saldo final real do extrato e sua data (use sinal negativo se necessário).');
  for (const [index, row] of rows.entries()) {
    const issues = transactionIssues(row);
    const labels = { date: 'data', description: 'histórico', amount: 'valor', direction: 'crédito/débito' };
    if (issues.length) throw new Error(`Corrija ${issues.map(issue=>labels[issue]).join(', ')} na linha ${index + 1}.`);
    if (!row.confirmed) throw new Error(`Revise a linha ${index + 1}: ela ainda não foi marcada como conferida. Marque a coluna Conferida ou use “Marcar todas como conferidas”.`);
    if (row.date > account.balanceDate) throw new Error('A data do saldo final não pode ser anterior às movimentações.');
  }
}

export async function createOfx(account: BankAccount, rows: BankTransaction[]) {
  validateOfx(account, rows);
  const occurrences = new Map<string, number>();
  const transactions: string[] = [];
  for (const row of rows) {
    const cents = amountToCents(row.amount)!;
    const identity = JSON.stringify([account.bankId, account.branchId, account.accountId, row.date, row.direction, cents, row.description.trim()]);
    const occurrence = (occurrences.get(identity) || 0) + 1; occurrences.set(identity, occurrence);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${identity}|${occurrence}`));
    const fitid = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const amount = `${row.direction === 'debit' ? '-' : ''}${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
    const documentId=row.documentId?.trim()||'', lotId=row.lotId?.trim()||'';
    const reference=documentId&&Array.from(documentId).length<=32?`<REFNUM>${xml(documentId)}</REFNUM>`:'';
    const memo=[row.description.trim(),documentId&&!reference?`DOC: ${documentId}`:'',lotId?`Lote: ${lotId}`:''].filter(Boolean).join(' | ');
    transactions.push(`<STMTTRN><TRNTYPE>${row.direction === 'debit' ? 'DEBIT' : 'CREDIT'}</TRNTYPE><DTPOSTED>${row.date.replace(/-/g, '')}120000</DTPOSTED><TRNAMT>${amount}</TRNAMT><FITID>${fitid}</FITID>${reference}<MEMO>${xml(memo)}</MEMO></STMTTRN>`);
  }
  const dates = rows.map((row) => row.date).sort();
  const balanceCents = amountToCents(account.closingBalance.replace(/^-/, ''), true)!;
  const balance = `${account.closingBalance.startsWith('-') && balanceCents ? '-' : ''}${Math.floor(balanceCents / 100)}.${String(balanceCents % 100).padStart(2, '0')}`;
  const now = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  // OFX 2.x XML, UTF-8. The mandatory ledger balance is supplied/reviewed by the user.
  return `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX><SIGNONMSGSRSV1><SONRS><STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS><DTSERVER>${now}</DTSERVER><LANGUAGE>POR</LANGUAGE></SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>1</TRNUID><STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS><STMTRS><CURDEF>BRL</CURDEF>
<BANKACCTFROM><BANKID>${xml(account.bankId)}</BANKID>${account.branchId ? `<BRANCHID>${xml(account.branchId)}</BRANCHID>` : ''}<ACCTID>${xml(account.accountId.trim())}</ACCTID><ACCTTYPE>${account.type}</ACCTTYPE></BANKACCTFROM>
<BANKTRANLIST><DTSTART>${dates[0].replace(/-/g, '')}120000</DTSTART><DTEND>${dates.at(-1)!.replace(/-/g, '')}120000</DTEND>${transactions.join('\n')}</BANKTRANLIST>
<LEDGERBAL><BALAMT>${balance}</BALAMT><DTASOF>${account.balanceDate.replace(/-/g, '')}120000</DTASOF></LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
}
