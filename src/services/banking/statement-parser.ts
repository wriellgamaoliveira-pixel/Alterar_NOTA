import type { BankTransaction } from './types';
import { moneyTokens, validBankDate } from './statement-values.ts';
import { labelledReferences } from './statement-documents.ts';
export { amountToCents, validBankDate } from './statement-values.ts';

// Generic starting point, not a bank-specific financial classifier. Every row needs review.
export function parseStatement(text: string, referenceYear: number) {
  if (!Number.isInteger(referenceYear) || referenceYear < 1900 || referenceYear > 2200) throw new Error('Informe o ano do extrato.');
  const rows: BankTransaction[] = [];
  const unrecognized: string[] = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim(); if (!line) continue;
    const date = /^(\d{2})[./-](\d{2})(?:[./-](\d{4}|\d{2}))?\s+/.exec(line);
    if (!date || /\b(saldo|total|resumo)\b/i.test(line)) { unrecognized.push(line); continue; }
    const year = date[3] ? (date[3].length === 2 ? `20${date[3]}` : date[3]) : String(referenceYear);
    const isoDate = `${year}-${date[2]}-${date[1]}`;
    const body = line.slice(date[0].length);
    const values = moneyTokens(body);
    if (!values.length) { unrecognized.push(line); continue; }
    const value = values[0];
    const conflictingSigns = value.conflict;
    const direction = value.direction;
    const description = body.slice(0, value.index).trim() || 'Conferir histórico no PDF';
    const warnings = [values.length > 1 && 'Há mais de um valor nesta linha. Confira lançamento e saldo.',
      !date[3] && 'Ano preenchido com o ano de referência informado. Confira.',
      Number(year) !== referenceYear && 'O ano lido difere do ano de referência. Confira no PDF.',
      !validBankDate(isoDate) && 'Data inválida. Corrija antes de exportar.',
      conflictingSigns && 'Sinais de crédito e débito conflitantes. Confira.'].filter(Boolean);
    rows.push({ id: `line-${index}`, date: validBankDate(isoDate) ? isoDate : '', description, amount: value.amount, direction, confirmed: false, source: line,
      ...labelledReferences(body),
      warning: warnings.join(' ') || undefined });
  }
  return { rows, unrecognized };
}
