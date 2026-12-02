import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

// Use the installed browser tooling; no dependency installation or external requests.
const require = process.env.TEST_BROWSER_PACKAGES ? createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json') : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({ stdin: { contents: `
  import React from 'react'; import { createRoot } from 'react-dom/client';
  import RadialMenu from './src/components/shared/RadialMenu';
  import { navigationItems } from './src/components/shared/navigationItems';
  window.mountMenu = (module = 'nfe') => createRoot(document.getElementById('root')).render(
    <RadialMenu items={navigationItems(module)} pathname="/bk/importacao" onNavigate={path => { window.chosenPath = path; }} />);
  window.mountMenu();
`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', loader: { '.css': 'empty' } });
const css = readFileSync('src/components/shared/radialMenu.css', 'utf8');
const browser = await chromium.launch({ headless: true, ...(process.env.TEST_BROWSER_EXECUTABLE ? { executablePath: process.env.TEST_BROWSER_EXECUTABLE } : {}) });
const results = [];
try {
  async function mount(viewport, module = 'nfe', touch = false) {
    const context = await browser.newContext({ viewport, hasTouch: touch, reducedMotion: 'reduce' });
    await context.route('**/*', route => route.abort());
    const page = await context.newPage();
    await page.setContent(`<style>body { margin:0; background:#0f172a; font-family:Arial; min-height:2000px } button { font-family:inherit; cursor:pointer } ${css}</style><button id="outside">Página</button><div id="root"></div>`);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    if (module !== 'nfe') {
      await page.evaluate(() => document.getElementById('root').remove());
      // A fresh document avoids retaining the previous React root or hover state.
      await page.setContent(`<style>body { margin:0 } ${css}</style><div id="root"></div>`);
      await page.addScriptTag({ content: bundle.outputFiles[0].text.replace('window.mountMenu();', `window.mountMenu('${module}');`) });
    }
    return { context, page };
  }
  const { context, page } = await mount({ width: 1222, height: 893 });
  const trigger = page.locator('.radial-trigger');
  await trigger.hover();
  await page.waitForTimeout(210);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true'); results.push('abertura por hover');
  const bk = page.getByRole('button', { name: 'BK Documentos', exact: true });
  await bk.hover();
  assert.equal(await page.locator('.radial-sub .radial-sector').count(), 7);
  assert.equal(await page.locator('.radial-sublist').count(), 0);
  if (process.env.TEST_BK_SCREENSHOT) await page.screenshot({ path: process.env.TEST_BK_SCREENSHOT });
  await page.getByRole('button', { name: 'Importação XML', exact: true }).hover();
  await page.waitForTimeout(350);
  assert.equal(await bk.getAttribute('aria-expanded'), 'true'); results.push('travessia ao submenu sem fechamento');
  await page.mouse.move(800, 700); await page.waitForTimeout(120); await bk.hover(); await page.waitForTimeout(200);
  assert.equal(await bk.getAttribute('aria-expanded'), 'true'); results.push('cancelamento do fechamento ao voltar');
  await page.mouse.move(800, 700); await page.waitForTimeout(600);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false'); results.push('fechamento por saída');
  await trigger.click(); await page.mouse.move(800, 700); await page.waitForTimeout(600);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true'); results.push('clique fixa o menu');
  await page.getByRole('button', { name: 'Documentos', exact: true }).hover();
  if (process.env.TEST_MENU_SCREENSHOT) await page.screenshot({ path: process.env.TEST_MENU_SCREENSHOT });
  const scrollBefore = await page.evaluate(() => window.scrollY);
  const parentBox = await page.getByRole('button', { name: 'Documentos', exact: true }).locator('text').boundingBox();
  await page.mouse.move(parentBox.x + parentBox.width / 2, parentBox.y - 10, { steps: 12 });
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Nota Única', exact: true }).hover();
  assert.equal(await page.evaluate(() => window.scrollY), scrollBefore); results.push('travessia do arco externo e rolagem preservada');
  await page.getByRole('button', { name: 'Nota Única', exact: true }).click();
  assert.equal(await page.evaluate(() => window.chosenPath), '/nota-unica');
  await page.waitForTimeout(350); assert.equal(await trigger.getAttribute('aria-expanded'), 'false'); results.push('rota e fechamento após seleção');
  await trigger.focus(); await page.keyboard.press('Enter'); await bk.focus(); await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-current')), 'page');
  await page.keyboard.press('Escape');
  assert.equal(await trigger.evaluate(element => element === document.activeElement), true); results.push('teclado Tab e Esc com retorno de foco');
  await trigger.click(); await page.locator('#outside').click(); await page.waitForTimeout(350);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false'); results.push('clique fora');
  await trigger.click();
  await page.getByRole('button', { name: 'Configuração', exact: true }).hover();
  if (process.env.TEST_SETTINGS_SCREENSHOT) await page.screenshot({ path: process.env.TEST_SETTINGS_SCREENSHOT });
  for (const label of await page.locator('.radial-label text').all()) {
    const bounds = await label.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 1222 && bounds.y + bounds.height <= 893, 'O nome deve permanecer visível dentro da janela');
  }
  await page.getByRole('button', { name: 'Banco e armazenamento', exact: true }).click();
  assert.equal(await page.evaluate(() => window.chosenPath), '/armazenamento');
  await page.waitForTimeout(350); await trigger.click();
  await page.getByRole('button', { name: 'Mov. bancárias', exact: true }).hover();
  await page.getByRole('button', { name: 'PDF para OFX', exact: true }).click();
  assert.equal(await page.evaluate(() => window.chosenPath), '/movimentacoes-bancarias/pdf-ofx');
  results.push('submenu Configuração com armazenamento e movimentações bancárias');
  await context.close();
  const mobile = await mount({ width: 390, height: 844 }, 'nfe', true);
  await mobile.page.getByRole('button', { name: 'Abrir menu de navegação' }).tap();
  await mobile.page.getByRole('button', { name: 'BK Documentos', exact: true }).tap();
  await mobile.page.getByRole('button', { name: 'Exportação', exact: true }).tap();
  assert.equal(await mobile.page.evaluate(() => window.chosenPath), '/bk/exportacao');
  assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  results.push('toque, submenu e tamanho no celular'); await mobile.context.close();
  const other = await mount({ width: 1222, height: 893 }, 'nfse');
  await other.page.getByRole('button', { name: 'Abrir menu de navegação' }).click();
  await other.page.getByRole('button', { name: 'Documentos', exact: true }).hover();
  assert.equal(await other.page.getByRole('button', { name: 'Exportar XML', exact: true }).count(), 0);
  results.push('exportação XML restrita ao módulo existente'); await other.context.close();
  console.log(results.map(result => `OK: ${result}`).join('\n'));
} finally { await browser.close(); }
