import { test } from 'node:test';
import assert from 'node:assert/strict';
import { companiesToCsv, isValidCnpj, lookupCompany, mapCompanyResponse, prepareCompanySave, sanitizeCnpj } from '../src/services/companyData.ts';
import { resolveImportUnit } from '../src/services/bkImportUnit.ts';

// Fictional data only. No request reaches the public API or a fiscal database.
const cnpj = '11222333000181';
const company = { id: 'test-unit', cnpj, nome: 'Unidade de teste', razaoSocial: 'Empresa Fictícia Árvore', cidade: 'Cidade de teste', uf: 'TO', email: 'teste@example.invalid' };
const apiData = { cnpj, razao_social: 'Empresa Fictícia Árvore', nome_fantasia: 'Árvore', municipio: 'Cidade de teste', uf: 'TO', cnae_fiscal: 1234567, cnae_fiscal_descricao: 'Atividade de teste', email: null };

test('CNPJ accepts formatted numeric values and rejects bad length, letters and invalid checksums', () => {
  assert.equal(sanitizeCnpj('11.222.333/0001-81'), cnpj);
  assert.equal(isValidCnpj('11.222.333/0001-81'), true);
  for (const value of ['', '123', '00000000000000', '11222333000182', 'AA222333000181']) assert.equal(isValidCnpj(value), false);
});
test('mapping returns structured fields without nulls or unrelated CNPJs', () => {
  const mapped = mapCompanyResponse(apiData, cnpj);
  assert.equal(mapped.razaoSocial, apiData.razao_social); assert.equal(mapped.email, '');
  assert.equal(mapped.cnaePrincipal, '1234567'); assert.equal(mapped.fonteCadastro, 'BrasilAPI');
  for (const value of [null, [], {}, { ...apiData, cnpj: '00000000000000' }]) assert.throws(() => mapCompanyResponse(value, cnpj));
});
test('lookup sends only normalized CNPJ and never saves or queries Receita directly', async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => { assert.equal(url, `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`); assert.equal(options.credentials, 'omit'); return new Response(JSON.stringify(apiData)); };
    assert.equal((await lookupCompany('11.222.333/0001-81')).razaoSocial, apiData.razao_social);
    globalThis.fetch = async () => { assert.fail('Invalid CNPJ must not trigger network'); };
    await assert.rejects(lookupCompany('123'), /CNPJ inválido/);
  } finally { globalThis.fetch = previous; }
});
test('network, cancellation, invalid JSON and API status errors are understandable', async () => {
  const previous = globalThis.fetch;
  try {
    for (const [status, pattern] of [[404, /não encontrado/], [400, /recusado/], [429, /Limite/], [503, /indisponível/]]) {
      globalThis.fetch = async () => new Response('{}', { status });
      await assert.rejects(lookupCompany(cnpj), pattern);
    }
    globalThis.fetch = async () => { throw new TypeError('network'); };
    await assert.rejects(lookupCompany(cnpj), /Falha de rede/);
    globalThis.fetch = async () => new Response('not-json'); await assert.rejects(lookupCompany(cnpj), /resposta inválida/);
    const controller = new AbortController(); controller.abort();
    globalThis.fetch = async (_, options) => { options.signal.throwIfAborted(); };
    await assert.rejects(lookupCompany(cnpj, controller.signal), /interrompida/);
  } finally { globalThis.fetch = previous; }
});
test('CSV uses BOM, semicolons and safe quoting for accents and Excel formulas', () => {
  const csv = companiesToCsv([{ ...company, razaoSocial: 'Árvore; "Teste"', nomeFantasia: '=1+1', telefone: '+5500000000000' }]);
  assert.equal(csv.charCodeAt(0), 0xfeff); assert.ok(csv.startsWith('\uFEFF"CNPJ";"Unidade"'));
  assert.ok(csv.includes('"Árvore; ""Teste"""')); assert.ok(csv.includes('"\'=1+1"')); assert.ok(csv.includes('"\'+5500000000000"'));
});
test('company saving preserves IDs, rejects duplicate CNPJs and protects linked documents', () => {
  const normalized = prepareCompanySave({ ...company, cnpj: '11.222.333/0001-81', uf: 'to' }, [], []);
  assert.equal(normalized.id, company.id); assert.equal(normalized.cnpj, cnpj); assert.equal(normalized.uf, 'TO');
  assert.throws(() => prepareCompanySave({ ...company, id: 'another' }, [company], []), /já está cadastrado/);
  const old = { ...company, cnpj: '12345678000195' };
  assert.throws(() => prepareCompanySave(company, [old], [company.id]), /notas vinculadas/);
  assert.throws(() => prepareCompanySave({ ...company, razaoSocial: '' }, [], []), /Preencha/);
  assert.equal(prepareCompanySave({ ...company, email: 'novo@example.invalid' }, [company], [company.id]).email, 'novo@example.invalid');
  assert.equal(resolveImportUnit(normalized.cnpj, [normalized]).unit.id, company.id);
});
