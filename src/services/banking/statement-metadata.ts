import { isValidCnpj, sanitizeCnpj } from '../companyData.ts';
import { normalizeBankText, statementDate } from './statement-values.ts';
import type { BankAccount } from './types';

export const BANK_OPTIONS = [
  ['001','Banco do Brasil'],['033','Santander'],['104','Caixa Econômica Federal'],['237','Bradesco'],['341','Itaú'],
  ['748','Sicredi'],['756','Sicoob'],['260','Nu Pagamentos'],['077','Banco Inter'],['422','Banco Safra'],
] as const;
export interface BankMetadata { account: Partial<BankAccount>; bankSource?: string; from?: string; to?: string; warnings: string[] }

// Only the issuer header is searched for ownership. A transaction counterparty's
// CPF/CNPJ must never become the owner of the imported account.
export function statementMetadata(text: string, fileName = ''): BankMetadata {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const table = lines.findIndex(line => /(?:data|dia).*(?:historico|lancamento|documento).*(?:valor|credito|debito)/.test(normalizeBankText(line)));
  const header = lines.slice(0, table >= 0 ? table : Math.min(8, lines.length)).join('\n');
  const normalized = normalizeBankText(header);
  const account: Partial<BankAccount> = {}; const warnings: string[] = [];
  const banks: [RegExp, string][] = [[/\bbradesco\b/,'237'],[/\bsantander\b/,'033'],[/\bbanco do brasil\b/,'001'],[/\bsicredi\b/,'748'],[/\bsicoob\b/,'756'],[/\bitau\b/,'341'],[/\bcaixa economica\b/,'104'],[/\bnubank\b|\bnu pagamentos\b/,'260'],[/\bbanco inter\b/,'077'],[/\bbanco safra\b/,'422']];
  const found = banks.filter(([pattern]) => pattern.test(normalized));
  const byName = banks.filter(([pattern]) => pattern.test(normalizeBankText(fileName).replace(/_/g,' ')));
  let bankSource: string | undefined;
  if (found.length === 1) { account.bankId = found[0][1]; bankSource = 'Nome do banco no cabeçalho'; }
  else if (!found.length && byName.length === 1) { account.bankId = byName[0][1]; bankSource = 'Nome do arquivo — confira o banco'; }
  const inline = /ag[eê]ncia\s*[:.]?\s*([\d.-]+).*?conta(?:\s+corrente)?\s*[:.]?\s*([\d.-]+)/i.exec(header);
  if (inline) { account.branchId = inline[1]; account.accountId = inline[2]; }
  if (!account.accountId) {
    const heading = lines.findIndex(line => /ag[eê]ncia\s*\|\s*conta/i.test(line));
    const below = heading >= 0 ? /^(\d[\d.-]*)\s*\|\s*(\d[\d.-]*)/.exec(lines[heading + 1] || '') : undefined;
    if (below) { account.branchId = below[1]; account.accountId = below[2]; }
  }
  const tax = /\bcnpj\s*[:.]?\s*([\d./-]+)/i.exec(header)?.[1];
  if (tax && isValidCnpj(tax)) account.holderTaxId = sanitizeCnpj(tax);
  else if (tax) warnings.push('O CNPJ lido no cabeçalho precisa ser conferido.');
  const holder = /(?:cliente|titular|razao social|empresa)\s*:\s*([^\n|]+)/i.exec(header)?.[1];
  if (holder) account.holderName = holder.replace(/\s+(?:CNPJ|CPF)\b.*/i, '').trim();
  if (!account.holderName) {
    const identity = lines.slice(0,table>=0?table:8).find(line=>/ag[eê]ncia\s*:|cnpj\s*:/i.test(line));
    const prefix = identity?.split(/ag[eê]ncia\s*:|\bCNPJ\s*:/i)[0].replace(/[|\s]+$/,'').trim();
    if (prefix && /[a-z]/i.test(prefix) && !/periodo|extrato|banco|cliente|agencia/i.test(normalizeBankText(prefix))) account.holderName=prefix;
  }
  let from: string | undefined, to: string | undefined;
  for (const line of lines.slice(0, table >= 0 ? table : 8)) {
    if (!/periodo|extrato|\bde\b/i.test(normalizeBankText(line))) continue;
    const dates = [...line.matchAll(/\b\d{2}\/\d{2}\/\d{4}\b/g)].map(match => statementDate(match[0], 2026));
    if (dates.length >= 2 && dates[0] && dates[1]) { [from, to] = [dates[0], dates[1]].sort(); break; }
    const monthRange = /periodo:\s*(\d{2})\s+a\s+(\d{2})\/(\d{2})\/(\d{4})/i.exec(normalizeBankText(line));
    if (monthRange) { from = statementDate(`${monthRange[1]}/${monthRange[3]}/${monthRange[4]}`, 2026); to = statementDate(`${monthRange[2]}/${monthRange[3]}/${monthRange[4]}`, 2026); break; }
  }
  return { account, bankSource, from, to, warnings };
}
