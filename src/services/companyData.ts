import type { BKUnit } from '../types/bk';

export const sanitizeCnpj = (value: string) => value.replace(/\D/g, '');
export function isValidCnpj(value: string) {
  // This screen accepts numeric CNPJs (14 digits). Do not silently strip letters.
  if (/[a-z]/i.test(value)) return false;
  const digits = sanitizeCnpj(value);
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  for (const length of [12, 13]) {
    const weights = length === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2];
    const sum = weights.reduce((total, weight, index) => total + Number(digits[index]) * weight, 0);
    const check = sum % 11 < 2 ? 0 : 11 - sum % 11;
    if (Number(digits[length]) !== check) return false;
  }
  return true;
}

const field = (data: Record<string, unknown>, key: string) => typeof data[key] === 'string' || typeof data[key] === 'number' ? String(data[key]).trim() : '';

export function mapCompanyResponse(data: unknown, requestedCnpj: string): Partial<BKUnit> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Resposta inválida do serviço de consulta.');
  const record = data as Record<string, unknown>;
  if (sanitizeCnpj(field(record, 'cnpj')) !== requestedCnpj || !field(record, 'razao_social')) throw new Error('O serviço retornou dados incompletos ou de outro CNPJ.');
  const secondary = Array.isArray(record.cnaes_secundarios) ? record.cnaes_secundarios.filter((value): value is Record<string, unknown> => Boolean(value) && typeof value === 'object').map((value) => [field(value, 'codigo'), field(value, 'descricao')].filter(Boolean).join(' - ')).join('; ') : '';
  return {
    cnpj: requestedCnpj, razaoSocial: field(record, 'razao_social'), nomeFantasia: field(record, 'nome_fantasia'),
    uf: field(record, 'uf'), cidade: field(record, 'municipio'), cep: field(record, 'cep'),
    logradouro: [field(record, 'descricao_tipo_de_logradouro'), field(record, 'logradouro')].filter(Boolean).join(' '),
    numero: field(record, 'numero'), complemento: field(record, 'complemento'), bairro: field(record, 'bairro'),
    email: field(record, 'email'), telefone: field(record, 'ddd_telefone_1'),
    situacaoCadastral: field(record, 'descricao_situacao_cadastral'), cnaePrincipal: field(record, 'cnae_fiscal'),
    cnaeDescricao: field(record, 'cnae_fiscal_descricao'), cnaesSecundarios: secondary,
    fonteCadastro: 'BrasilAPI', consultadoEm: new Date().toISOString(),
  };
}

export async function lookupCompany(value: string, signal?: AbortSignal): Promise<Partial<BKUnit>> {
  if (!isValidCnpj(value)) throw new Error('CNPJ inválido. Informe 14 dígitos e confira os dígitos verificadores.');
  const cnpj = sanitizeCnpj(value);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(cancel, 15000);
  try {
    // Receita's interactive page has hCaptcha. Use BrasilAPI with its public CORS policy;
    // never scrape that page, bypass its captcha or send XMLs/company forms to this API.
    const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (response.status === 404) throw new Error('CNPJ não encontrado na base consultada. Você pode preencher o cadastro manualmente.');
    if (response.status === 400) throw new Error('CNPJ recusado pelo serviço. Confira o número informado.');
    if (response.status === 429) throw new Error('Limite de consultas atingido. Aguarde e tente novamente.');
    if (!response.ok) throw new Error('Serviço de consulta indisponível. Tente novamente ou preencha manualmente.');
    let data: unknown;
    try { data = await response.json(); } catch { throw new Error('O serviço retornou uma resposta inválida. Tente novamente.'); }
    return mapCompanyResponse(data, cnpj);
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Consulta interrompida ou tempo limite atingido. Tente novamente.');
    if (error instanceof TypeError) throw new Error('Falha de rede na consulta. Verifique a conexão ou preencha manualmente.');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

export function prepareCompanySave(incoming: BKUnit, units: BKUnit[], linkedUnitIds: string[]) {
  const company = { ...incoming, cnpj: sanitizeCnpj(incoming.cnpj), nome: incoming.nome.trim(), razaoSocial: incoming.razaoSocial?.trim(), cidade: incoming.cidade.trim(), uf: incoming.uf.trim().toUpperCase() };
  if (!isValidCnpj(incoming.cnpj)) throw new Error('CNPJ inválido. Confira os 14 dígitos.');
  if (!company.nome || !company.razaoSocial || !company.cidade || !/^(AC|AL|AM|AP|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO|EX)$/.test(company.uf)) throw new Error('Preencha unidade, razão social, cidade e UF válida.');
  if (units.some((unit) => unit.id !== company.id && sanitizeCnpj(unit.cnpj) === company.cnpj)) throw new Error('Este CNPJ já está cadastrado. Edite a empresa existente.');
  const old = units.find((unit) => unit.id === company.id);
  if (old && sanitizeCnpj(old.cnpj) !== company.cnpj && linkedUnitIds.includes(company.id)) throw new Error('Não é possível trocar o CNPJ de uma unidade com notas vinculadas. Cadastre outra empresa.');
  return company;
}

const csvColumns: [string, keyof BKUnit][] = [
  ['CNPJ', 'cnpj'], ['Unidade', 'nome'], ['Razão Social', 'razaoSocial'], ['Nome Fantasia', 'nomeFantasia'],
  ['Inscrição Estadual', 'inscricaoEstadual'], ['Situação Cadastral', 'situacaoCadastral'], ['CEP', 'cep'],
  ['Logradouro', 'logradouro'], ['Número', 'numero'], ['Complemento', 'complemento'], ['Bairro', 'bairro'],
  ['Cidade', 'cidade'], ['UF', 'uf'], ['E-mail', 'email'], ['Telefone', 'telefone'],
  ['CNAE Principal', 'cnaePrincipal'], ['Descrição CNAE', 'cnaeDescricao'], ['CNAEs Secundários', 'cnaesSecundarios'],
  ['Fonte', 'fonteCadastro'], ['Consultado em', 'consultadoEm'],
];
export function companiesToCsv(companies: BKUnit[]) {
  const escape = (value: unknown) => {
    let text = String(value ?? '');
    // CSV quoting alone does not prevent Excel from interpreting formulas.
    if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [csvColumns.map(([title]) => escape(title)).join(';'), ...companies.map((company) => csvColumns.map(([, key]) => escape(company[key])).join(';'))].join('\r\n');
}
