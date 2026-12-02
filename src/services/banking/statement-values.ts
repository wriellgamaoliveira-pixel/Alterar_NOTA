import type { BankTransaction, StatementLine } from './types';

export function amountToCents(value: string, allowZero = false) {
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(value.trim())) return null;
  const [whole, decimals] = value.trim().replace(/\./g, '').split(',');
  const cents = Number(whole) * 100 + Number(decimals);
  return Number.isSafeInteger(cents) && (allowZero ? cents >= 0 : cents > 0) ? cents : null;
}
export function validBankDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const normalizeBankText = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const lineText = (line: StatementLine) => line.parts.map(part => part.text).join(' ').replace(/\s+/g, ' ').trim();
export const centsText = (cents: number) => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, '0')}`;

export function statementDate(text: string, referenceYear: number) {
  const match = /^(\d{1,2})[./-](\d{2})(?:[./-](\d{4}|\d{2}))?(?=\s|$)/.exec(text.trim());
  const months = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const long = /^(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+)?(\d{4})\b/.exec(normalizeBankText(text));
  const year = match?.[3] ? match[3].length === 2 ? `20${match[3]}` : match[3] : long?.[3] || String(referenceYear);
  const month = match?.[2] || (long ? String(months.indexOf(long[2]) + 1).padStart(2, '0') : '');
  const day = match?.[1] || long?.[1];
  const value = day ? `${year}-${month}-${day.padStart(2, '0')}` : '';
  return validBankDate(value) ? value : '';
}

export function moneyTokens(text: string) {
  const pattern = /(?<![\d.,])((?:\(\s*)?[+-]?\s*(?:R\$\s*)?[+-]?\s*)(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})(\s*(?:\([+-]\)|\)|[CD+-](?=\s|$)))?(?![\d,%])/gi;
  return [...text.matchAll(pattern)].map(match => {
    const prefix = match[1].trim(); const suffix = (match[3] || '').trim();
    const negative = prefix.includes('-') || suffix === '(-)' || /^(D|-)$/i.test(suffix) || (prefix.includes('(') && suffix === ')');
    const positive = prefix.includes('+') || /^(C|\+|\(\+\))$/i.test(suffix);
    const direction: BankTransaction['direction'] = negative && positive ? '' : negative ? 'debit' : positive ? 'credit' : '';
    const cents = amountToCents(match[2], true);
    return { index: match.index!, end: match.index! + match[0].length, amount: match[2], cents, direction, conflict: negative && positive, explicit: negative || positive, currency: /R\$/i.test(match[0]) };
  }).filter(value => value.cents !== null);
}

export function positionedMoney(line: StatementLine) {
  let offset = 0;
  const parts = line.parts.map(part => { const start = offset; offset += part.text.length + 1; return { ...part, start }; });
  const text = line.parts.map(part => part.text).join(' ');
  return moneyTokens(text).map(value => {
    const numberIndex = text.indexOf(value.amount, value.index);
    const part = parts.find(part => numberIndex >= part.start && numberIndex < part.start + part.text.length) || parts[0];
    return { ...value, x: part.x + part.width * (numberIndex - part.start + value.amount.length / 2) / Math.max(1, part.text.length) };
  });
}

export const signedCents = (row: Pick<BankTransaction, 'amount' | 'direction'>) => (amountToCents(row.amount) || 0) * (row.direction === 'debit' ? -1 : 1);
export const isBalanceLabel = (text: string) => /^(saldo (anterior|do dia|atual|final|disponivel|em\b)|s a l d o)\b/.test(normalizeBankText(text));
