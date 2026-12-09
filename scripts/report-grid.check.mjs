import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import JSZip from 'jszip';

const require = process.env.TEST_BROWSER_PACKAGES
  ? createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json') : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { contents: `
    import { createRoot } from 'react-dom/client';
    import ReportGrid from './src/components/shared/ReportGrid';
    import {GridOwnerContext,GridCompanyContext} from './src/components/shared/gridPreferences';
    import { ModuleProvider } from './src/context/ModuleContext';
    import ResumoCClass from './src/pages/ResumoCClass';
    import BKImport from './src/pages/BKImport';
    import { DEFAULT_CFOP_CONFIG } from './src/types/bk';
    const columns = [
      {id:'product',label:'Produto',value:row=>row.product,width:310},
      {id:'date',label:'Emissão',value:row=>row.date,kind:'date',width:200},
      {id:'value',label:'Valor',value:row=>row.amount,kind:'number',aggregate:'sum',width:200},
    ];
    const rows = Array.from({length:23},(_,index)=>({id:index,product:index<15?'Produto do teste anual':'Produto trimestral',date:index>=2&&index<20?'2026-12-09':'2025-11-02',amount:index+1}));
    const root = createRoot(document.getElementById('root'));
    window.mountGrid = (owner, company) => root.render(<GridOwnerContext.Provider value={owner}><GridCompanyContext.Provider value={company}><ReportGrid key={owner+'/'+company} report='grade-teste' title='Grade teste' rows={rows} columns={columns} rowKey={row=>row.id} /></GridCompanyContext.Provider></GridOwnerContext.Provider>);
    window.mountChart = () => root.render(<ModuleProvider><ResumoCClass /></ModuleProvider>);
    window.mountImport = () => root.render(<ModuleProvider key="bk"><BKImport /></ModuleProvider>);
    window.fixtureConfig = DEFAULT_CFOP_CONFIG;
  `, resolveDir: process.cwd(), loader: 'tsx' },
  loader: { '.wasm': 'dataurl' }, bundle: true, write: false, format: 'iife', jsx: 'automatic',
  plugins: [{ name:'isolated-bk', setup(b) {
    b.onResolve({filter:/^@\/context\/BKContext$/},()=>({path:'bk',namespace:'fixture'}));
    b.onLoad({filter:/./,namespace:'fixture'},()=>({contents:"export const useBK=()=>({documents:[],units:[],config:window.fixtureConfig,importBatch:(notes,events)=>{window.testImport={notes,events};}});"}));
  }}],
});
const css = await readFile('src/report-grid.css', 'utf8');
const browser = await chromium.launch({ headless: true, ...(process.env.TEST_BROWSER_EXECUTABLE ? { executablePath: process.env.TEST_BROWSER_EXECUTABLE } : {}) });
try {
  const page = await browser.newPage({ acceptDownloads:true });
  await page.route('http://localhost/grid', route => route.fulfill({contentType:'text/html', body:'<meta name="viewport" content="width=device-width"><div id="root"></div>'}));
  await page.goto('http://localhost/grid');
  await page.addStyleTag({content: css + ' body { margin: 0; } #root { max-width: 100vw; }' });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(() => window.mountGrid('pessoa-a','empresa-a'));
  const grid = page.getByRole('region',{name:'Grade de Grade teste'});
  const rows = grid.locator('[data-grid-row]');
  await rows.first().waitFor();
  assert.equal(await rows.count(),10);
  assert.equal(await grid.locator('th').first().evaluate(el => getComputedStyle(el).height),'32px');
  assert.equal(await rows.first().locator('td').first().evaluate(el => getComputedStyle(el).height),'28px');
  await page.getByRole('button',{name:'Próxima',exact:true}).click();
  assert.equal(await rows.first().getByRole('cell').last().innerText(),'11');
  await page.getByRole('button',{name:'Expandir detalhes',exact:true}).first().click();
  assert.equal(await grid.locator('[data-grid-detail]').count(),1);
  await page.getByRole('button',{name:'Filtrar Produto',exact:true}).click();
  await page.getByRole('searchbox',{name:'Buscar valores de Produto'}).fill('do teste');
  await page.getByLabel('Marcar todos',{exact:true}).check();
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();
  await page.getByText('Página 1 de 2 · 15 registro(s)').waitFor();
  await page.getByRole('button',{name:'Filtrar Emissão',exact:true}).click();
  const dates=page.getByRole('dialog',{name:'Filtro de Emissão'});
  await dates.getByRole('button',{name:'Expandir 2026',exact:true}).click();
  await dates.getByRole('button',{name:'Expandir 2026-12',exact:true}).click();
  await dates.getByLabel('09',{exact:true}).waitFor();
  await dates.getByLabel('2025',{exact:true}).uncheck();
  await dates.getByRole('button',{name:'Aplicar',exact:true}).click();
  await page.getByText('Página 1 de 2 · 13 registro(s)').waitFor();
  await page.getByRole('button',{name:'Filtrar Valor',exact:true}).click();
  await page.getByRole('button',{name:'Decrescente',exact:true}).click();
  assert.equal(await rows.first().getByRole('cell').last().innerText(),'15');
  assert.equal(await grid.locator('output').innerText(),'117');
  await page.getByLabel('Agregação de Valor').selectOption('average');
  assert.equal(await grid.locator('output').innerText(),'9');
  await page.getByText('Colunas',{exact:true}).click();
  await page.getByLabel('Exibir coluna Produto',{exact:true}).uncheck();
  assert.equal(await grid.getByRole('columnheader',{name:'Filtrar Produto'}).count(),0);
  const [file] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Excel',exact:true}).click()]);
  const zip=await JSZip.loadAsync(await readFile(await file.path()));
  const xml=await zip.file('xl/worksheets/sheet1.xml').async('string');
  assert.match(xml,/<row r="14">/);
  assert.doesNotMatch(xml,/<row r="15">|Produto/);
  assert.match(xml,/<c r="A2" s="5"><v>\d+<\/v><\/c><c r="B2" s="3"><v>15<\/v>/);
  await page.getByText('Colunas',{exact:true}).click();
  const resize=page.getByRole('separator',{name:'Redimensionar Emissão'});
  await resize.press('ArrowRight');
  await page.waitForFunction(() => document.querySelectorAll('col')[1]?.style.width === '210px');
  const handle = await resize.boundingBox();
  const oldWidth = await grid.locator('thead th').nth(1).evaluate(element => element.getBoundingClientRect().width);
  await page.mouse.move(handle.x + 3, handle.y + 5);
  await page.mouse.down();
  await page.mouse.move(handle.x + 43, handle.y + 5);
  await page.mouse.up();
  assert.ok(await grid.locator('thead th').nth(1).evaluate(element => element.getBoundingClientRect().width) > oldWidth);
  await page.evaluate(() => window.mountGrid('pessoa-b','empresa-a'));
  await page.getByRole('button',{name:'Filtrar Produto'}).waitFor();
  await page.evaluate(() => window.mountGrid('pessoa-a','empresa-b'));
  await page.getByRole('button',{name:'Filtrar Produto'}).waitFor();
  await page.evaluate(() => window.mountGrid('pessoa-a','empresa-a'));
  await page.getByRole('button',{name:'Filtrar Valor'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Filtrar Produto'}).count(),0);
  assert.equal(await rows.count(),10);
  await page.setViewportSize({width:390,height:780});
  const top=page.locator('.portal-grid-scroll-top');
  // Wait for ResizeObserver to size the mobile scrollbar before scrolling it.
  await page.waitForFunction(() => {
    const upper = document.querySelector('.portal-grid-scroll-top');
    const body = document.querySelector('.portal-grid-scroll');
    return upper.clientWidth > 0 && upper.scrollWidth === body.scrollWidth && upper.scrollWidth > upper.clientWidth;
  });
  await top.evaluate(el => { el.scrollLeft=35; });
  await page.waitForFunction(() => document.querySelector('.portal-grid-scroll').scrollLeft > 0);
  assert.equal(await grid.evaluate(el => el.scrollLeft),await top.evaluate(el => el.scrollLeft));
  await page.setViewportSize({width:1222,height:893});
  await page.evaluate(() => { localStorage.setItem('portal-fiscal-active-module','nfcom'); window.mountChart(); });
  const invoice = new JSZip();
  const items = ['1100901','0100401','1100901'].map(code=>'<det><prod><xProd>Produto exemplo</xProd><cClass>'+code+'</cClass><vProd>10</vProd></prod><imposto/></det>').join('');
  invoice.file('teste.xml','<NFCom><infNFCom><ide><mod>62</mod><nNF>1</nNF></ide><emit/><dest/><total/>'+items+'</infNFCom></NFCom>');
  await page.locator('input[type=file]').setInputFiles({name:'ficticio.zip',mimeType:'application/zip',buffer:await invoice.generateAsync({type:'nodebuffer'})});
  await page.getByRole('region',{name:'Grade de Itens por classificação'}).waitFor();
  const summary = page.getByRole('region',{name:'Grade de Resumo por classificação'});
  const itemsGrid = page.getByRole('region',{name:'Grade de Itens por classificação'});
  await page.locator('.recharts-bar-rectangle').first().click();
  assert.equal(await summary.locator('[data-grid-row]').count(),1);
  assert.equal(await itemsGrid.locator('[data-grid-row]').count(),2);
  await page.getByRole('button',{name:'0100401',exact:true}).click();
  assert.equal(await summary.locator('[data-grid-row]').count(),2);
  await page.getByRole('button',{name:'Limpar seleção do gráfico'}).click();
  assert.equal(await itemsGrid.locator('[data-grid-row]').count(),3);
  await page.evaluate(() => { localStorage.setItem('portal-fiscal-active-module','nfe'); window.mountImport(); window.confirm=()=>true; });
  await page.getByText('Prévia da importação',{exact:true}).waitFor();
  const invoiceXml='<NFe><infNFe><ide><mod>55</mod><nNF>42</nNF><dhEmi>2026-12-09T12:00:00-03:00</dhEmi></ide><emit><CNPJ>11222333000181</CNPJ><xNome>Fornecedor fictício</xNome></emit><dest/><total/></infNFe></NFe>';
  await page.locator('input[type=file]').first().setInputFiles({name:'nota-ficticia.xml',mimeType:'text/xml',buffer:Buffer.from(invoiceXml)});
  await page.getByRole('cell',{name:'Com inconsistência',exact:true}).waitFor();
  const save=page.getByRole('button',{name:'Gravar notas e atualizações'});
  assert.ok(await save.isDisabled());
  await page.getByRole('button',{name:'Expandir detalhes',exact:true}).click();
  await page.getByRole('button',{name:'Confirmar importação sem unidade'}).click();
  assert.equal(await page.evaluate(() => window.testImport),undefined);
  await save.click();
  await page.getByRole('cell',{name:'Já registrado',exact:true}).waitFor();
  assert.equal(await page.evaluate(() => window.testImport.notes[0].issuerName),'Fornecedor fictício');
  assert.equal(await page.evaluate(() => window.testImport.notes[0].unitId),'');
  await page.evaluate(() => {
    localStorage.setItem('portal-fiscal-active-module','nfcom');
    window.mountChart();
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => window.mountImport());
  const xml62 = invoiceXml.replaceAll('NFe','NFCom').replace('<infNFCom>', '<infNFCom Id="NFCom'+'6'.repeat(44)+'">').replace('55','62').replace('<total/>','<det><prod><cClass>0100401</cClass><qCom>2</qCom></prod><imposto/></det><total><vNF>123.45</vNF></total>');
  const upload = buffer => page.locator('input[type=file]').first().setInputFiles({name:'teste.xml',mimeType:'text/xml',buffer:Buffer.from(buffer)});
  await upload(invoiceXml);
  await page.getByRole('cell',{name:'Não identificado',exact:true}).waitFor();
  assert.ok(await save.isDisabled());
  await upload(xml62);
  await page.getByRole('cell',{name:'NFCom',exact:true}).waitFor();
  await page.getByRole('cell',{name:'0100401',exact:true}).waitFor();
  await page.getByRole('button',{name:'Expandir detalhes',exact:true}).click();
  await page.getByRole('button',{name:'Confirmar importação sem unidade'}).click();
  await save.click();
  const note = await page.evaluate(() => window.testImport.notes[0]);
  assert.equal(note.model,'62');
  assert.equal(note.invoiceValue,123.45);
  console.log('OK: gráfico, filtros combinados, árvore de datas, ordenação, paginação, expansão, totalizadores, Excel, escopo de preferências, rolagem móvel e confirmação da prévia BK.');
} finally { await browser.close(); }
