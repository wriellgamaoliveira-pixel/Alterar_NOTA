import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = process.env.TEST_BROWSER_PACKAGES ? createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json') : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({ stdin: { contents: `
 import React from 'react'; import { createRoot } from 'react-dom/client'; import { MemoryRouter } from 'react-router-dom';
 import { BKProvider } from './src/context/BKContext'; import CompanySettings from './src/pages/CompanySettings';
 window.mount = () => createRoot(document.getElementById('root')).render(<MemoryRouter><BKProvider><CompanySettings /></BKProvider></MemoryRouter>);
`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', plugins: [{ name: 'isolated-persistence', setup(build) {
 build.onResolve({ filter: /^@\/services\/bkIndexedDb$/ }, () => ({ path: 'fake-db', namespace: 'test-only' }));
 build.onLoad({ filter: /.*/, namespace: 'test-only' }, () => ({ contents: `
 export const loadIndexedState = async () => window.savedBk || {version:1, documents:[], units:[], config:{remessa:[], exportacao:['7501','7504'], 'venda-interna':[], devolucao:[]}, deadlineDays:180, warningDays:30, autoSyncMinutes:5, knownFiles:{}};
 export const saveIndexedState = async state => { window.savedBk = structuredClone(state); };
 export const saveDocumentXmls = async () => {}; export const loadDocumentXmls = async () => [];
 export const ensureDirectoryPermission = async () => false; export const loadDirectoryHandle = async () => undefined;
 export const readPortableBackup = async () => undefined; export const writePortableBackup = async () => {};
 export const listChangedXmlFiles = async () => ({ changed:[], discovered:{} }); export const requestDirectory = async () => {throw new Error('Not used by test');};
 ` }));
} }] });
const browser = await chromium.launch({ headless: true, ...(process.env.TEST_BROWSER_EXECUTABLE ? { executablePath: process.env.TEST_BROWSER_EXECUTABLE } : {}) });
try {
 const context = await browser.newContext({ acceptDownloads: true });
 await context.route('**/*', route => route.abort());
 const page = await context.newPage();
 await page.route('http://localhost/test', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
 await page.goto('http://localhost/test');
 await page.evaluate(() => {
  window.lookups = [];
  window.fetch = async url => { window.lookups.push(url); return new Response(JSON.stringify({cnpj:'11222333000181',razao_social:'Empresa Fictícia Árvore',nome_fantasia:'Árvore',uf:'TO',municipio:'Cidade de teste',email:null})); };
 });
 await page.addScriptTag({ content: bundle.outputFiles[0].text }); await page.evaluate(() => window.mount());
 await page.getByLabel('CNPJ (14 dígitos)').fill('123');
 await page.getByRole('button', { name: 'Consultar CNPJ — BrasilAPI' }).click();
 await page.getByRole('status').filter({ hasText: 'CNPJ inválido' }).waitFor();
 assert.equal(await page.evaluate(() => window.lookups.length), 0);
 await page.getByLabel('CNPJ (14 dígitos)').fill('11.222.333/0001-81');
 await page.getByRole('button', { name: 'Consultar CNPJ — BrasilAPI' }).click();
 await page.getByRole('status').filter({ hasText: 'Nada foi salvo automaticamente' }).waitFor();
 assert.equal(await page.getByLabel('Razão social *', { exact: true }).inputValue(), 'Empresa Fictícia Árvore');
 assert.equal(await page.evaluate(() => window.savedBk?.units.length || 0), 0);
 await page.getByLabel('Nome da unidade *', { exact: true }).fill('Unidade de teste');
 await page.getByLabel('E-mail', { exact: true }).fill('teste@example.invalid');
 await page.getByRole('button', { name: 'Salvar empresa', exact: true }).click();
 await page.getByRole('status').filter({ hasText: 'Empresa salva' }).waitFor();
 const saved = await page.evaluate(() => window.savedBk);
 assert.equal(saved.units[0].cnpj, '11222333000181'); assert.equal(saved.units[0].email, 'teste@example.invalid');
 assert.equal(saved.documents.length, 0);
 const download = page.waitForEvent('download');
 await page.getByRole('button', { name: 'Exportar cadastro CSV' }).click();
 assert.equal((await download).suggestedFilename(), 'dados-empresas.csv');
 await page.getByRole('button', { name: 'Novo cadastro' }).click();
 await page.getByLabel('CNPJ (14 dígitos)').fill('11.222.333/0001-81');
 await page.getByLabel('Nome da unidade *', { exact: true }).fill('Duplicada');
 await page.getByLabel('Razão social *', { exact: true }).fill('Empresa duplicada de teste');
 await page.getByLabel('Cidade *', { exact: true }).fill('Cidade de teste');
 await page.getByLabel('UF *', { exact: true }).fill('TO');
 await page.getByRole('button', { name: 'Salvar empresa', exact: true }).click();
 await page.getByRole('status').filter({ hasText: 'já está cadastrado' }).waitFor();
 assert.equal(await page.evaluate(() => window.savedBk.units.length), 1);
 await page.reload(); await page.addScriptTag({ content: bundle.outputFiles[0].text }); await page.evaluate(saved => { window.savedBk = saved; window.mount(); }, saved);
 await page.getByRole('cell', { name: 'teste@example.invalid' }).waitFor();
 console.log('OK: cadastro manual, consulta simulada, revisão antes de salvar, dados preservados no estado BK, CSV, duplicidade e recarga. Nenhuma base ou API real foi acessada.');
 await context.close();
} finally { await browser.close(); }
