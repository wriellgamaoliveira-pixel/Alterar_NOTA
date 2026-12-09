import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readdirSync,readFileSync } from 'node:fs';
const require = createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.TEST_BROWSER_EXECUTABLE });

function syntheticPdf(count=1) {
  const content = count===1?'BT /F1 14 Tf 50 750 Td (02/12/2026 TESTE 123,45 C) Tj ET':
    'BT /F1 10 Tf 50 780 Td 13 TL '+Array.from({length:count},(_,index)=>`(02/12/2026 TESTE 10,00${index<count-1?' C':''}) Tj T*`).join(' ')+' ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length; pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach(offset => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
  return Buffer.from(pdf + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`, 'ascii');
}
try {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  const page = await context.newPage();
  page.on('pageerror', error => console.log('Test page error:', error.message.slice(0, 200)));
  await page.route('**/bank-pdf-ui-test', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<meta charset="utf-8"><div id="root"></div><script type="module">
    import RefreshRuntime from '/Alterar_NOTA/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
  </script><script type="module">
    import React from '/Alterar_NOTA/node_modules/.vite/deps/react.js';
    import ReactDOM from '/Alterar_NOTA/node_modules/.vite/deps/react-dom_client.js';
    import '/Alterar_NOTA/src/index.css';
    import Converter from '/Alterar_NOTA/src/components/banking/BankPdfConverter.tsx';
    const NativeWorker = window.Worker;
    window.Worker = function(url, options) {
      if(String(url).includes('ocr.worker')) return { onmessage:null, onerror:null, postMessage(data) { setTimeout(() => this.onmessage?.({data:{id:data.id,result:'',error:window.failSetup ? 'Falha de rede simulada.' : undefined}}), 0); }, terminate() {} };
      return new NativeWorker(url,options);
    };
    window.showSaveFilePicker = async () => ({createWritable:async () => ({write:async text => {window.savedOfx=text;},close:async()=>{},abort:async()=>{}})});
    window.confirm = () => true;
    const companies=Object.freeze([Object.freeze({id:'company-test',cnpj:'11222333000181',nome:'Empresa fictícia de teste'})]);
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Converter,{companies}));
  </script>` }));
  await page.goto('http://127.0.0.1:4179/Alterar_NOTA/bank-pdf-ui-test');
  await page.getByText('✅ Sistema configurado e pronto para uso!', { exact: true }).waitFor();
  await page.getByLabel('Ano de referência do extrato').fill('2026');
  await page.locator('input[type=file]').setInputFiles({ name: 'extrato-ficticio.pdf', mimeType: 'application/pdf', buffer: syntheticPdf() });
  await page.getByLabel('Histórico linha 1', {exact:true}).waitFor();
  assert.equal(await page.getByLabel('Data linha 1', {exact:true}).inputValue(), '2026-12-02');
  assert.equal(await page.getByLabel('Valor linha 1', {exact:true}).inputValue(), '123,45');
  assert.equal(await page.getByLabel('Conferir linha 1', {exact:true}).isChecked(), false);
  assert.equal(await page.getByLabel('Documento linha 1',{exact:true}).inputValue(),'');
  await page.getByLabel('Documento linha 1',{exact:true}).fill('0000123-A');
  await page.getByLabel('Banco (3 dígitos)').fill('001'); await page.getByLabel('Conta', { exact: true }).fill('TESTE-1');
  await page.getByLabel('Empresa cadastrada').selectOption('company-test');
  assert.equal(await page.getByLabel('Empresa / titular do extrato').inputValue(),'Empresa fictícia de teste');
  assert.equal(await page.getByLabel('CNPJ do titular (opcional)').inputValue(),'11222333000181');
  await page.getByLabel('Saldo final real (R$)').fill('200,00'); await page.getByLabel('Data do saldo final').fill('2026-12-02');
  await page.getByRole('button', { name:'Salvar OFX conferido' }).click();
  await page.getByText(/ainda não foi marcada como conferida/).waitFor();
  assert.equal(await page.evaluate(() => window.savedOfx), undefined);
  await page.getByLabel('Conferir linha 1', {exact:true}).check();
  await page.getByRole('button', { name:'Salvar OFX conferido' }).click();
  await page.getByText('OFX salvo no local escolhido.', { exact: true }).waitFor();
  const ofx = await page.evaluate(() => window.savedOfx);
  assert.match(ofx, /<TRNAMT>123.45<\/TRNAMT>/);
  assert.match(ofx, /<REFNUM>0000123-A<\/REFNUM>/);
  assert.equal(await page.evaluate(text => new DOMParser().parseFromString(text,'application/xml').querySelector('parsererror') === null, ofx), true);
  await page.getByRole('button', { name:'Salvar rascunho local' }).click();
  await page.getByText(/Rascunho salvo no IndexedDB/).waitFor();
  await page.reload(); await page.getByText('✅ Sistema configurado e pronto para uso!', { exact: true }).waitFor();
  await page.getByRole('button', { name:'Carregar rascunho local' }).click();
  await page.getByLabel('Histórico linha 1', {exact:true}).waitFor(); assert.equal(await page.getByLabel('Conferir linha 1', {exact:true}).isChecked(), false);
  assert.equal(await page.getByLabel('Documento linha 1',{exact:true}).inputValue(),'0000123-A');
  await page.getByLabel('Conferir linha 1', {exact:true}).check();
  await page.getByLabel('Documento linha 1',{exact:true}).fill('0000123-B');
  assert.equal(await page.getByLabel('Conferir linha 1',{exact:true}).isChecked(),false);
  await page.getByLabel('Conferir linha 1',{exact:true}).check();
  await page.locator('input[type=file]').setInputFiles({name:'conferencia-em-lote.pdf',mimeType:'application/pdf',buffer:syntheticPdf(52)});
  await page.getByText('Arquivo: conferencia-em-lote.pdf',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Documento linha 1',{exact:true}).inputValue(),'');
  await page.getByLabel('Banco (3 dígitos)').fill('001');await page.getByLabel('Conta',{exact:true}).fill('TESTE-LOTE');
  await page.getByLabel('Empresa cadastrada').selectOption('company-test');
  await page.getByLabel('Saldo final real (R$)').fill('200,00');await page.getByLabel('Data do saldo final').fill('2026-12-02');
  assert.equal(await page.locator('tbody tr').count(),10);
  const markAll=page.getByRole('button',{name:'Marcar todas como conferidas',exact:true});
  await page.evaluate(()=>{window.confirm=message=>{window.lastConfirmation=message;return false;};});
  await markAll.click();
  await page.getByText('Marcação em lote cancelada. Nenhuma conferência foi alterada.',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Conferir linha 1', {exact:true}).isChecked(),false);
  assert.equal(await page.evaluate(()=>window.lastConfirmation.includes('todas as páginas')),true);
  await page.evaluate(()=>{window.confirm=()=>true;});
  await page.getByLabel('Conferir linha 1', {exact:true}).check();
  await page.getByLabel('Mostrar somente pendentes').check();
  await markAll.click();
  await page.getByText(/51 lançamento\(s\) marcado\(s\)/).waitFor();
  assert.equal(await page.getByLabel('Conferir linha 52', {exact:true}).isChecked(),false);
  assert.equal(await page.getByLabel('Tipo linha 52', {exact:true}).getAttribute('aria-invalid'),'true');
  await page.getByRole('button',{name:'Salvar OFX conferido'}).click();
  await page.getByText('Corrija crédito/débito na linha 52.',{exact:true}).waitFor();
  await page.getByLabel('Tipo linha 52', {exact:true}).selectOption('debit');
  await markAll.click();
  await page.getByText('Nenhuma linha pendente.',{exact:true}).waitFor();
  await page.getByLabel('Mostrar somente pendentes').uncheck();
  assert.equal(await page.getByLabel('Data linha 1', {exact:true}).inputValue(),'2026-12-02');
  assert.equal(await page.getByLabel('Valor linha 1', {exact:true}).inputValue(),'10,00');
  assert.equal(await page.getByLabel('Tipo linha 1', {exact:true}).inputValue(),'credit');
  await page.evaluate(()=>{window.savedOfx=undefined;});
  await page.getByRole('button',{name:'Salvar OFX conferido'}).click();
  await page.waitForFunction(()=>typeof window.savedOfx==='string');
  assert.equal(await page.evaluate(()=>new DOMParser().parseFromString(window.savedOfx,'application/xml').querySelectorAll('STMTTRN').length),52);
  await page.getByLabel('Valor linha 1', {exact:true}).fill('11,00');
  assert.equal(await page.getByLabel('Conferir linha 1', {exact:true}).isChecked(),false);
  await markAll.click();
  console.log('OK: marcar todas abrange páginas e filtros, avisa, respeita cancelamento, mantém inválidas pendentes, preserva valores e exige nova conferência após edição.');
  if(process.env.TEST_BANK_PDF_DIRECTORY) {
    const files=readdirSync(process.env.TEST_BANK_PDF_DIRECTORY).filter(name=>/\.pdf$/i.test(name)).sort();
    for(const [index,name] of files.entries()) {
      await page.locator('input[type=file]').setInputFiles({name,mimeType:'application/pdf',buffer:readFileSync(join(process.env.TEST_BANK_PDF_DIRECTORY,name))});
      await page.getByText(`Arquivo: ${name}`,{exact:true}).waitFor();
      if(!await page.getByLabel('Banco (3 dígitos)').inputValue()) await page.getByLabel('Banco (3 dígitos)').fill('000');
      if(!await page.getByLabel('Conta',{exact:true}).inputValue()) await page.getByLabel('Conta',{exact:true}).fill('TESTE-SEM-GRAVACAO');
      if(!await page.getByLabel('Empresa / titular do extrato').inputValue()) await page.getByLabel('Empresa / titular do extrato').fill('Titular fictício de teste');
      const bulk=page.getByRole('button',{name:/^Confirmar \d+ lançamento/});
      if(await bulk.count()) await bulk.click();
      await page.getByLabel('Mostrar somente pendentes').check();
      let reviewed=0;
      while(await page.getByRole('checkbox',{name:/^Conferir linha/}).count()) {
        // The pending-only filter removes the checkbox immediately after click.
        await page.getByRole('checkbox',{name:/^Conferir linha/}).first().click();
        assert.ok(++reviewed<6000);
      }
      await page.getByLabel('Mostrar somente pendentes').uncheck();
      const summary=await page.locator('p.font-semibold').filter({hasText:/lançamento\(s\)/}).textContent();
      const count=Number(/· (\d+) lançamento/.exec(summary)[1]);
      assert.ok(await page.locator('tbody tr').count()<=10,'A tabela deve ser paginada');
      await page.evaluate(()=>{window.savedOfx=undefined;});
      await page.getByRole('button',{name:'Salvar OFX conferido'}).click();
      await page.waitForFunction(()=>typeof window.savedOfx==='string');
      assert.equal(await page.evaluate(()=>new DOMParser().parseFromString(window.savedOfx,'application/xml').querySelectorAll('STMTTRN').length),count);
      console.log(`OK: amostra local ${index+1}, ${count} lançamentos em OFX somente em memória, ${reviewed} confirmação(ões) individual(is); nenhum dado bancário escrito em arquivo ou enviado.`);
    }
  }
  await page.evaluate(() => { window.showSaveFilePicker = async () => { throw new DOMException('cancelled','AbortError'); }; window.savedOfx=undefined; });
  await page.getByRole('button', { name:'Salvar OFX conferido' }).click();
  await page.getByText('Seleção cancelada. Nenhum arquivo foi salvo.', { exact:true }).waitFor();
  assert.equal(await page.evaluate(() => window.savedOfx), undefined);
  await page.addInitScript(() => { window.failSetup = true; });
  await page.reload(); await page.getByText('Falha de rede simulada.', { exact:true }).waitFor();
  assert.equal(await page.getByRole('button', { name:'Selecionar PDF local' }).isDisabled(), true);
  await page.evaluate(() => { window.failSetup = false; });
  await page.getByRole('button', { name:'Tentar preparar novamente' }).click();
  await page.getByText('✅ Sistema configurado e pronto para uso!', { exact: true }).waitFor();
  await page.setViewportSize({ width:1200, height:900 });
  await page.screenshot({ path:join(tmpdir(),'portal-bank-pdf-desktop.png'),fullPage:true });
  await page.setViewportSize({ width:390, height:844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path:join(tmpdir(),'portal-bank-pdf-mobile.png'),fullPage:true });
  console.log('OK: PDF.js real com PDF sintético, revisão obrigatória, OFX XML, gravação/releitura em perfil isolado, cancelamento do seletor, falha/retry e layout móvel. OCR simulado neste teste de interface.');
  await context.close();
} finally { await browser.close(); }
