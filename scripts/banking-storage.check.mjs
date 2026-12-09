import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = process.env.TEST_BROWSER_PACKAGES ? createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json') : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({ stdin: { contents: `
  import React from 'react'; import { createRoot } from 'react-dom/client';
  import { MemoryRouter, Routes, Route } from 'react-router-dom';
  import LocalStorageSettings from './src/pages/LocalStorageSettings';
  import BKConfig from './src/pages/BKConfig'; import BankMovements from './src/pages/BankMovements';
  window.calls = [];
  window.mount = path => createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/armazenamento" element={<LocalStorageSettings />} />
    <Route path="/bk/configuracao" element={<BKConfig />} />
    <Route path="/movimentacoes-bancarias/:section" element={<BankMovements />} />
  </Routes></MemoryRouter>);
`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', plugins: [{ name: 'isolated-bk-context', setup(build) {
  build.onResolve({ filter: /^@\/context\/BKContext$/ }, () => ({ path: 'mock-context', namespace: 'isolated-test' }));
  build.onResolve({ filter: /^@\/components\/cloud\/CloudStorage$/ }, () => ({ path:'mock-cloud-storage',namespace:'cloud-test' }));
  build.onLoad({filter:/.*/,namespace:'cloud-test'},()=>({contents:`export default function CloudStorage(){return null;}`}));
  build.onResolve({ filter: /^@\/components\/banking\/BankPdfConverter$/ }, () => ({ path: 'mock-pdf-converter', namespace: 'pdf-test' }));
  build.onLoad({ filter: /.*/, namespace: 'pdf-test' }, () => ({ contents: `import React from 'react'; export default function Converter() { return React.createElement('p',null,'Conversor isolado: testado em bank-pdf-ui.check.mjs'); }`, resolveDir: process.cwd() }));
  build.onLoad({ filter: /.*/, namespace: 'isolated-test' }, () => ({ contents: `export const useBK = () => ({
    folderName:'Pasta de teste fictícia', autoSyncMinutes:5, storageReady:true, storageBusy:false,
    config:{ remessa:[], exportacao:['7501','7504'], 'venda-interna':[], devolucao:[] }, documents:[], deadlineDays:180, warningDays:30,
    setAutoSyncMinutes: minutes => window.calls.push(['setAutoSyncMinutes', minutes]),
    selectStorageFolder:async () => { window.calls.push(['selectStorageFolder']); return 'Pasta de teste'; },
    syncStorageFolder:async permission => { window.calls.push(['syncStorageFolder', permission]); return {message:'Sincronização simulada'}; },
    exportPortableBackup:async () => { window.calls.push(['exportPortableBackup']); return 'Backup simulado'; },
    importPortableBackup:async () => { window.calls.push(['importPortableBackup']); return 'Leitura simulada'; }
  });` }));
} }] });
const browser = await chromium.launch({ headless: true, ...(process.env.TEST_BROWSER_EXECUTABLE ? { executablePath: process.env.TEST_BROWSER_EXECUTABLE } : {}) });
try {
  const context = await browser.newContext();
  await context.route('**/*', route => route.abort());
  async function open(path) {
    const page = await context.newPage();
    await page.route('http://localhost/test', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
    await page.goto('http://localhost/test');
    await page.addScriptTag({ content: bundle.outputFiles[0].text }); await page.evaluate(path => window.mount(path), path); return page;
  }
  const storage = await open('/armazenamento');
  await storage.getByRole('heading', { name: 'Armazenamento e banco local' }).waitFor();
  for (const title of ['Escolher pasta do BK', 'Sincronizar agora', 'Substituir backup na pasta', 'Ler backup da pasta']) await storage.getByRole('button', { name: title }).click();
  assert.deepEqual(await storage.evaluate(() => window.calls), [['selectStorageFolder'], ['syncStorageFolder', true], ['exportPortableBackup'], ['importPortableBackup']]);
  const config = await open('/bk/configuracao');
  await config.getByRole('heading', { name: 'Configuração CFOP', exact: true }).waitFor();
  assert.equal(await config.getByRole('button', { name: 'Escolher pasta do BK' }).count(), 0);
  const manual = await open('/movimentacoes-bancarias/manual');
  await manual.getByLabel('Data', { exact: true }).fill('2026-12-02');
  await manual.getByLabel('Histórico', { exact: true }).fill('Movimentação fictícia');
  await manual.getByLabel('Valor (R$)', { exact: true }).fill('123.45');
  await manual.getByRole('button', { name: 'Adicionar ao rascunho' }).click();
  await manual.getByRole('cell', { name: 'Movimentação fictícia' }).waitFor();
  assert.equal(await manual.getByRole('cell', { name: 'Movimentação fictícia' }).count(), 1);
  assert.equal(await manual.locator('tbody').getByRole('cell', { name: /123,45/ }).count(), 1);
  assert.deepEqual(await manual.evaluate(() => window.calls), []);
  await manual.getByRole('link', { name: 'Leitura de extrato', exact: true }).click();
  await manual.getByText('Aguardando definição do formato', { exact: true }).waitFor();
  await manual.getByRole('link', { name: 'PDF para OFX', exact: true }).click();
  await manual.getByText('Conversor isolado: testado em bank-pdf-ui.check.mjs', { exact: true }).waitFor();
  console.log('OK: armazenamento separado e mesmos comandos; CFOP sem armazenamento; rascunho manual; leitura pendente e rota do conversor. Nenhum banco real ou serviço externo foi acessado.');
  await context.close();
} finally { await browser.close(); }
