// Opt-in local test. Never prints document text, names, accounts or amounts.
// Start the Vite test server first. No PDF or parsed data is sent off this computer.
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const require = process.env.TEST_BROWSER_PACKAGES ? createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json') : createRequire(import.meta.url);
const { chromium } = require('playwright');
if (!process.env.TEST_BANK_PDF_DIRECTORY) throw new Error('Informe TEST_BANK_PDF_DIRECTORY explicitamente.');
const browser = await chromium.launch({ headless: true, executablePath: process.env.TEST_BROWSER_EXECUTABLE });
let context;
try {
  context = process.env.TEST_BANK_OCR_PROFILE ? await chromium.launchPersistentContext(process.env.TEST_BANK_OCR_PROFILE,{headless:true,executablePath:process.env.TEST_BROWSER_EXECUTABLE}) : await browser.newContext();
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  const page = await context.newPage();
  await page.route('**/bank-local-samples', route => route.fulfill({ contentType:'text/html',body:'<div>Teste local isolado</div>' }));
  await page.goto('http://127.0.0.1:4179/Alterar_NOTA/bank-local-samples');
  if (process.env.TEST_BANK_OCR_PROFILE) await page.evaluate(async()=>{
    const {LocalOcr}=await import('/Alterar_NOTA/src/services/banking/ia-setup.ts');
    window.testOcr=new LocalOcr(()=>{});await window.testOcr.setup();
  });
  const files = readdirSync(process.env.TEST_BANK_PDF_DIRECTORY).filter(name => /\.pdf$/i.test(name)).sort();
  assert.ok(files.length);
  for (const [index, name] of files.entries()) {
    const bytes = [...readFileSync(join(process.env.TEST_BANK_PDF_DIRECTORY, name))];
    const result = await page.evaluate(async ({bytes,name,debug}) => {
      const { readStatementPdfDocument } = await import('/Alterar_NOTA/src/services/banking/pdf-reader.ts');
      const { parseStatement } = await import('/Alterar_NOTA/src/services/banking/statement-parser.ts');
      const { analyzeStatement } = await import('/Alterar_NOTA/src/services/banking/statement-analysis.ts');
      const { createOfx } = await import('/Alterar_NOTA/src/services/banking/ofx-writer.ts');
      const document = await readStatementPdfDocument(new File([new Uint8Array(bytes)],name), window.testOcr||{ recognize: () => { throw new Error('OCR inesperado neste teste de PDFs digitais.'); } }, ()=>{},new AbortController().signal,false,!!window.testOcr);
      const parsed = parseStatement(document.text,2026);
      const analyzed = analyzeStatement(document,2026,name);
      // Dry-run in memory only. Missing identity fields use explicit TEST values;
      // no OFX is written to disk or delivered as a real bank document.
      const ofx=await createOfx({bankId:'000',accountId:'TESTE-SEM-GRAVACAO',branchId:'',type:'CHECKING',...analyzed.account},analyzed.rows.map(row=>({...row,confirmed:true})));
      const xml=new DOMParser().parseFromString(ofx,'application/xml');
      const records=[...xml.querySelectorAll('STMTTRN')];
      const signedMatches=records.length===analyzed.rows.length&&records.every((record,index)=>{
        const signed=Number(record.querySelector('TRNAMT').textContent);
        return (signed<0)===(analyzed.rows[index].direction==='debit');
      });
      const referencesMatch=records.every((record,index)=>{
        const row=analyzed.rows[index],reference=row.documentId?.trim()||'';
        return (record.querySelector('REFNUM')?.textContent||'')===(Array.from(reference).length<=32?reference:'')
          && (!row.lotId||record.querySelector('MEMO').textContent.includes(`Lote: ${row.lotId}`));
      });
      const safe = value => value.replace(/\d/g,'#').replace(/[\p{L}]+/gu,word => /^(data|dia|lote|historico|histórico|documento|valor|saldo|credito|crédito|debito|débito|lancamento|lançamento|lancamentos|lançamentos|agencia|agência|conta|corrente|cliente|anterior|do|final|total|santander|bradesco|r|c|d)$/i.test(word)?word:'…');
      return { pages:Math.max(...document.lines.map(l=>l.page)),nativeLines:document.lines.length,genericReading:{rows:parsed.rows.length,unresolved:parsed.rows.filter(r=>!r.direction).length},ofx:{records:records.length,signedMatches,referencesMatch},
        after:{layout:analyzed.layout,rows:analyzed.rows.length,credits:analyzed.rows.filter(r=>r.direction==='credit').length,debits:analyzed.rows.filter(r=>r.direction==='debit').length,
          withDocument:analyzed.rows.filter(row=>!!row.documentId).length,withoutDocument:analyzed.rows.filter(row=>!row.documentId).length,withLot:analyzed.rows.filter(row=>!!row.lotId).length,
          unresolved:analyzed.rows.filter(r=>!r.direction).length,autoConfirmed:analyzed.rows.filter(r=>r.confirmed).length,missingHistory:analyzed.rows.filter(r=>!r.description || r.description.startsWith('Conferir')).length,
          check:analyzed.check,bank:!!analyzed.account.bankId,agency:!!analyzed.account.branchId,account:!!analyzed.account.accountId,owner:!!analyzed.account.holderName,taxId:!!analyzed.account.holderTaxId},
        ...(debug?{headers:document.lines.filter(l=>/hist[oó]rico|ag[eê]ncia|saldo\s+do/i.test(l.parts.map(p=>p.text).join(' '))).slice(0,9).map(l=>({page:l.page,parts:l.parts.map(p=>({...p,text:safe(p.text)}))})),unknown:analyzed.rows.filter(r=>!r.direction||r.description.startsWith('Conferir')).slice(0,5).map(r=>({source:safe(r.source),warning:r.warning}))}:{}) };
    }, {bytes,name,debug:!!process.env.TEST_BANK_DEBUG});
    if(process.env.TEST_BANK_EXPECT_SUPPORTED) {
      assert.ok(result.after.rows>0);assert.equal(result.after.unresolved,0);assert.equal(result.after.missingHistory,0);
      assert.equal(result.after.check.failed,0);assert.equal(result.ofx.signedMatches,true);
      assert.equal(result.ofx.referencesMatch,true);
    }
    console.log(JSON.stringify({sample:index+1,...result}));
  }
} finally { await context?.close();await browser.close(); }
