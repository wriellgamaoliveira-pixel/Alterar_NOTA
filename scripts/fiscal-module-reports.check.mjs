import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import JSZip from 'jszip';
const require = process.env.TEST_BROWSER_PACKAGES
  ? createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json') : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client';\nimport { Link, MemoryRouter, Route, Routes } from 'react-router-dom';\nimport { ModuleProvider } from './src/context/ModuleContext';\nimport Navbar from './src/components/shared/Navbar';\nimport CClass from './src/pages/ResumoCClass';\nimport Imposto from './src/pages/ResumoImposto';\nimport CST from './src/pages/RelatorioCST';\nimport Nota from './src/pages/NotaUnica';\ncreateRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/resumo-cclass']}><ModuleProvider><Navbar />\n  <Link to=\"/resumo-imposto\">Imposto teste</Link> <Link to=\"/relatorio-cst\">CST teste</Link> <Link to=\"/nota-unica\">Nota teste</Link>\n  <Routes><Route path=\"/resumo-cclass\" element={<CClass />} /><Route path=\"/resumo-imposto\" element={<Imposto />} />\n  <Route path=\"/relatorio-cst\" element={<CST />} /><Route path=\"/nota-unica\" element={<Nota />} /></Routes>\n</ModuleProvider></MemoryRouter>);",
    resolveDir: process.cwd(), loader: 'tsx',
  },
  bundle: true, format: 'iife', jsx: 'automatic', write: false, loader: { '.wasm': 'dataurl', '.css': 'empty' },
  plugins: [{ name: 'fake-bk', setup(builder) {
    builder.onResolve({ filter: /^@\/context\/BKContext$/ }, () => ({ path: 'bk', namespace: 'test' }));
    builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
      contents: "export const useBK=()=>({documents:[],config:{remessa:[],exportacao:[],'venda-interna':['5102'],devolucao:[]}});",
    }));
  } }],
});

const invoice = (model, number, product) =>
  '<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe><ide><mod>' + model + '</mod><nNF>' + number + '</nNF><serie>1</serie></ide><emit><xNome>Emitente de teste</xNome></emit><dest/><det><prod><xProd>' + product + '</xProd><NCM>12345678</NCM><CFOP>5102</CFOP><vProd>10.00</vProd></prod><imposto><ICMS><ICMS00><CST>00</CST><vICMS>1.00</vICMS></ICMS00></ICMS></imposto></det><total><ICMSTot><vProd>10.00</vProd><vNF>10.00</vNF></ICMSTot></total></infNFe></NFe>';
const communication = '<a:NFCom xmlns:a="http://www.portalfiscal.inf.br/nfcom"><a:infNFCom><a:ide><a:mod>62</a:mod><a:nNF>62</a:nNF><a:tpFat>1</a:tpFat></a:ide><a:emit/><a:dest/><a:assinante><a:iCodAssinante>ASS-001</a:iCodAssinante><a:nContrato>CT-009</a:nContrato></a:assinante><a:det><a:prod><a:xProd>Telefonia fictícia</a:xProd><a:cClass>0100401</a:cClass><a:vProd>29.00</a:vProd></a:prod><a:imposto/></a:det><a:total><a:vProd>29.00</a:vProd><a:ICMSTot><a:vBC>29.00</a:vBC><a:vICMS>2.00</a:vICMS></a:ICMSTot><a:vNF>29.00</a:vNF></a:total><a:gFat><a:CompetFat>202612</a:CompetFat><a:dVencFat>2026-12-20</a:dVencFat></a:gFat></a:infNFCom></a:NFCom>';
const service = '<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd"><Nfse><InfNfse><Numero>31</Numero><ValoresNfse><ValorIss>3.50</ValorIss></ValoresNfse><PrestadorServico><RazaoSocial>Prestador de teste</RazaoSocial></PrestadorServico><DeclaracaoPrestacaoServico><InfDeclaracaoPrestacaoServico><Servico><Valores><ValorServicos>70.00</ValorServicos></Valores><ItemListaServico>01.02</ItemListaServico><CodigoTributacaoMunicipio>0019</CodigoTributacaoMunicipio><Discriminacao>Serviço fictício</Discriminacao></Servico></InfDeclaracaoPrestacaoServico></DeclaracaoPrestacaoServico></InfNfse></Nfse></CompNfse>';
const mixedZip = new JSZip();
mixedZip.file('mercadoria.XML', invoice('55', '55', 'Mercadoria fictícia'));
mixedZip.file('cupom.xml', invoice('65', '65', 'Cupom fictício'));
mixedZip.file('telefonia.xml', communication);
mixedZip.file('servico.xml', service);
mixedZip.file('evento.xml', '<procEventoNFe><evento><infEvento/></evento></procEventoNFe>');
mixedZip.file('invalido.xml', '<NFe><infNFe>');
const buffer = await mixedZip.generateAsync({ type: 'nodebuffer' });

const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_EXECUTABLE });
try {
  const page = await browser.newPage();
  await page.route('http://localhost/fiscal', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto('http://localhost/fiscal');
  await page.addStyleTag({ content: '[data-slot="tabs-content"][data-state="inactive"] { display: none; }' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const selector = page.getByRole('combobox', { name: 'Módulo fiscal' });
  const choose = async name => {
    await selector.click();
    await page.getByRole('option', { name, exact: true }).click();
  };
  const readZip = async () => page.locator('input[type=file]').setInputFiles({ name: 'misto.ZIP', mimeType: 'application/zip', buffer });
  await choose('Todos');
  const rar = Buffer.from('UmFyIRoHAQAzkrXlCgEFBgAFAQGAgAAfCayxJQIDC/EABJQBIMePer2AAwAJdGVzdGUueG1sCgMCY+VZyiWI3QHE8G4lRVMvdQNL0HQ7oOUsaoQGlsREdAoSIQGfAsod/xez0g6e79+PanyjLMMDOGacRnktKGO4qapg16knOg0iHCdN58A0kAaYW1kTAgruXEBDoteaetpzru1x1G6wA63MbB4qeb6pyFR35Jv/8xDbYB13VlEDBQQA','base64');
  await page.locator('input[type=file]').setInputFiles([
    { name:'teste.RAR', mimeType:'application/vnd.rar', buffer:rar },
    ...['a.xml','b.XML'].map(name => ({ name, mimeType:'text/xml', buffer:Buffer.from(communication) })),
    { name:'misto.zip', mimeType:'application/zip', buffer },
  ]);
  await page.getByText('7 de 9 XML(s) lidos neste relatório.').waitFor({timeout:5000});
  await page.getByRole('cell',{name:'Teste RAR',exact:true}).waitFor({timeout:5000});
  await readZip();
  await page.getByText('4 de 6 XML(s) lidos neste relatório.').waitFor();
  await page.getByText('2 arquivo(s) fora do escopo ou com erro').click();
  await page.getByText(/evento.xml: Tipo de nota não reconhecido/).waitFor();
  await page.getByText(/invalido.xml: XML inválido/).waitFor();
  await page.getByRole('cell', {name:'Mercadoria fictícia',exact:true}).waitFor();
  await page.getByRole('cell', {name:'12345678',exact:true}).waitFor();
  await page.getByRole('tab', {name:'NFC-e (1)',exact:true}).click();
  await page.getByRole('cell', {name:'Cupom fictício',exact:true}).waitFor();
  assert.equal(await page.getByRole('cell', {name:'Mercadoria fictícia',exact:true}).count(),0);
  await page.getByRole('tab', {name:'NFCom (1)',exact:true}).click();
  await page.getByRole('cell', {name:'Telefonia fictícia',exact:true}).waitFor();
  await page.getByRole('cell', {name:'0100401',exact:true}).first().waitFor();
  assert.equal(await page.getByRole('button',{name:'Filtrar NCM',exact:true}).count(),0);
  await page.getByRole('tab', {name:'NFS-e (1)',exact:true}).click();
  await page.getByRole('cell', {name:'Serviço fictício',exact:true}).waitFor();
  await page.getByRole('cell', {name:'01.02',exact:true}).first().waitFor();
  assert.equal(await page.getByRole('button',{name:'Filtrar CFOP',exact:true}).count(),0);
  await page.getByRole('link', {name:'Imposto teste'}).click();
  await page.getByRole('heading', {name:/Imposto/}).first().waitFor({timeout:5000});
  await readZip();
  await page.getByRole('tab', {name:'NFS-e (1)',exact:true}).click();
  await page.getByRole('cell', {name:/3,50/}).first().waitFor();
  await page.getByRole('cell', {name:'0019',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Filtrar CST ICMS',exact:true}).count(),0);
  await page.getByRole('link', {name:'CST teste'}).click();
  await page.getByRole('heading', {name:/CST/}).first().waitFor({timeout:5000});
  await readZip();
  await page.getByText('2 de 6 XML(s) lidos neste relatório.').waitFor();
  assert.equal(await page.getByRole('tab').count(),2);
  await page.getByRole('link', {name:'Nota teste'}).click();
  await page.getByRole('heading', {name:/Nota/}).first().waitFor({timeout:5000});
  await selector.click();
  assert.equal(await page.getByRole('option',{name:'Todos',exact:true}).count(),0);
  await page.getByRole('option',{name:'NFCom',exact:true}).click();
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'telefonia.xml', mimeType: 'text/xml', buffer: Buffer.from(communication) });
  await page.getByText('Assinante e fatura da NFCom',{exact:true}).waitFor();
  await page.getByText('ASS-001',{exact:true}).waitFor();
  await page.getByText('CT-009',{exact:true}).waitFor();
  await page.getByText(/29,00/).first().waitFor();
  assert.equal(await page.getByRole('button',{name:'Filtrar NCM',exact:true}).count(),0);
  await choose('NF-e');
  assert.equal(await page.getByText('ASS-001',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Consultar banco'}).waitFor();
  await page.locator('input[type=file]').setInputFiles({ name: 'telefonia.xml', mimeType: 'text/xml', buffer: Buffer.from(communication) });
  await page.getByText(/Este XML pertence a outro tipo de nota/).waitFor();
  console.log('OK: quatro modelos separados, leiaute NFCom com prefixo XML, código e ISS da NFS-e, CST restrito, Nota Única por tipo e XML inválido/incompatível.');
} finally { await browser.close(); }
