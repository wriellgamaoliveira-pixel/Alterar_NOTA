import { centsText, lineText, moneyTokens, normalizeBankText, signedCents, statementDate } from './statement-values.ts';
import type { BankTransaction, StatementLine } from './types';
import type { TableResult } from './statement-table';
import { labelledReferences } from './statement-documents.ts';

// Mobile statement cards group transactions under a written-out date. Amounts
// may occupy a different baseline from the history and have a separate '-R$'.
export function parseStatementCards(lines: StatementLine[], year: number): TableResult | undefined {
  if (!lines.some(line => /^\d{1,2}\s+de\s+[a-z]+\s+de\s+\d{4}/.test(normalizeBankText(lineText(line)))) || !lines.some(line => /^saldo do dia\b/.test(normalizeBankText(lineText(line))))) return;
  const entries: { line: StatementLine; date: string; row?: BankTransaction; balance?: number; opening?: boolean; description: string }[] = [];
  const fragments: { line: StatementLine; text: string; date: string }[] = [];
  let currentDate = '';
  for (const line of lines) {
    const text = lineText(line), normalized = normalizeBankText(text);
    const date = statementDate(text, year);
    if (date) { currentDate = date; continue; }
    const values = moneyTokens(text);
    if (values.length === 1 && values[0].currency) {
      const value = values[0];
      if (/^saldo (do dia|anterior)\b/.test(normalized)) {
        entries.push({ line, date:currentDate, description:text, balance:value.cents! * (value.direction === 'debit' ? -1 : 1), opening:/^saldo anterior/.test(normalized) });
      } else if (currentDate) {
        const direction = value.conflict ? '' : value.direction || 'credit';
        entries.push({ line,date:currentDate,description:'', row:{id:`card-${entries.length}`,date:currentDate,description:'',amount:value.amount,direction,confirmed:false,source:text,
          evidence:value.direction ? 'Sinal explícito junto ao R$' : 'Valor positivo no layout de cartões com valores negativos sinalizados', automatic:line.source === 'native' && !!direction && !value.conflict} });
        const prefix = text.slice(0,value.index).trim();
        if (prefix) fragments.push({line,text:prefix,date:currentDate});
      }
    } else if (currentDate && !/^saldo (do dia|anterior)\b|^compartilh|^voltar|^extrato\b/.test(normalized)) {
      const description = line.parts.filter(part => part.x > 45 && !/^\d{2}[a-z]{3}$/i.test(part.text.trim())).map(part=>part.text).join(' ').trim();
      if (description) fragments.push({line,text:description,date:currentDate});
    }
  }
  for (const fragment of fragments) {
    const closest = entries.filter(entry=>entry.row && entry.line.page === fragment.line.page && entry.date === fragment.date)
      .reduce<typeof entries[number] | undefined>((best,entry)=> !best || Math.abs(entry.line.y-fragment.line.y) < Math.abs(best.line.y-fragment.line.y) ? entry : best, undefined);
    if (closest && Math.abs(closest.line.y-fragment.line.y) < 65) closest.description = [closest.description,fragment.text].filter(Boolean).join(' ');
  }
  const rows = entries.flatMap(entry => entry.row ? [entry.row] : []);
  for (const entry of entries) if (entry.row) {
    entry.row.description = entry.description || 'Conferir histórico no PDF'; entry.row.source = `${entry.description}\n${lineText(entry.line)}`;
    Object.assign(entry.row,labelledReferences(entry.row.source));
    if (!entry.description) { entry.row.automatic = false; entry.row.warning = 'Histórico não localizado com segurança.'; }
  }
  const opening = entries.find(entry=>entry.opening)?.balance;
  const days = [...new Set(entries.filter(entry=>!entry.opening && entry.date).map(entry=>entry.date))].sort();
  let previous = opening, checked = 0, failed = 0;
  for (const day of days) {
    const balance = entries.find(entry=>!entry.opening && entry.balance !== undefined && entry.date === day)?.balance;
    const movements = rows.filter(row=>row.date===day);
    if (balance !== undefined && previous !== undefined && movements.every(row=>!!row.direction)) {
      checked++; if (previous + movements.reduce((total,row)=>total+signedCents(row),0) !== balance) failed++;
    }
    if (balance !== undefined) previous = balance;
  }
  const matched = opening !== undefined && checked === days.length && !failed;
  for (const row of rows) {
    row.automatic &&= !failed;
    if(!matched&&row.evidence?.startsWith('Valor positivo')) {row.automatic=false;row.warning='Valor sem sinal e saldos insuficientes para confirmar crédito. Confira.';}
    row.confirmed = matched && !!row.automatic;
  }
  const last = entries.filter(entry=>entry.balance !== undefined && !entry.opening && entry.date===days.at(-1)).at(-1);
  return {rows,unrecognized:[],layout:'Cartões de extrato com datas por extenso',account:last ? {closingBalance:centsText(last.balance!),balanceDate:last.date} : {},
    check:{status:failed?'mismatch':matched?'matched':'partial',checked,failed,message:failed?`${failed} divergência(s) nos saldos diários. Confira os lançamentos.`:matched?`${checked} saldos diários conferidos com o saldo anterior.`:'Saldo anterior ou saldos diários incompletos; confira a prévia.'}};
}
