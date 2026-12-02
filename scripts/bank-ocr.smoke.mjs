import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(process.env.TEST_BROWSER_PACKAGES + '/package.json');
const { chromium } = require('playwright');
const context = await chromium.launchPersistentContext(process.env.TEST_OCR_PROFILE || mkdtempSync(join(tmpdir(), 'portal-ocr-test-')), { headless: true, executablePath: process.env.TEST_BROWSER_EXECUTABLE });
try {
  const builtWorker = process.env.TEST_OCR_BUILD ? readdirSync('dist/assets').find(name => /^ocr\.worker-.*\.js$/.test(name)) : undefined;
  if (process.env.TEST_OCR_BUILD) assert.ok(builtWorker, 'Execute npm run build antes deste teste');
  if (builtWorker) await context.route('**/Alterar_NOTA/assets/**', route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    route.fulfill({ contentType: name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', body: readFileSync(join('dist/assets', name)) });
  });
  const page = await context.newPage();
  let networkRequests = 0;
  page.on('request', request => { if (new URL(request.url()).hostname !== '127.0.0.1') networkRequests++; });
  page.on('pageerror', error => console.log('Browser error:', error.message.slice(0, 400)));
  await page.exposeFunction('testProgress', message => console.log(message));
  await page.route('**/bank-ocr-test', route => route.fulfill({ contentType: 'text/html', body: `<div id="log"></div><script type="module">
    import { LocalOcr } from '/Alterar_NOTA/src/services/banking/ia-setup.ts';
    import { readStatementPdf } from '/Alterar_NOTA/src/services/banking/pdf-reader.ts';
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker { constructor(url, options) { super(String(url).includes('ocr.worker') && ${JSON.stringify(builtWorker || '')} ? '/Alterar_NOTA/assets/' + ${JSON.stringify(builtWorker || '')} : url, options); this.addEventListener('message', event => { if(event.data.diagnostic) window.testProgress('Diagnóstico local: ' + event.data.diagnostic); }); } };
    window.runOcr = async () => {
      const reported = new Map();
      const ocr = new LocalOcr(p => { const percent = p.percent === undefined ? '' : Math.floor(p.percent / 25) * 25; if(reported.get(p.message) !== percent) { reported.set(p.message, percent); window.testProgress(p.message + ' ' + percent); } });
      try {
        await ocr.setup();
        const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 60;
        const ctx = canvas.getContext('2d'); ctx.fillStyle='white'; ctx.fillRect(0,0,600,60); ctx.fillStyle='black'; ctx.font='28px Arial';
        ctx.fillText('02/12/2026 TESTE 123,45 C', 6, 40);
        return await ocr.recognize(ctx.getImageData(0,0,600,60));
      } finally { ocr.dispose(); }
    };
    window.runPdf = async () => {
      const content = 'BT /F1 28 Tf 40 100 Td (02/12/2026 TESTE 123,45 C) Tj ET';
      const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 160] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Length '+content.length+' >>\\nstream\\n'+content+'\\nendstream'];
      let pdf = '%PDF-1.4\\n'; const offsets = [0];
      objects.forEach((object,index)=>{offsets.push(pdf.length);pdf+=(index+1)+' 0 obj\\n'+object+'\\nendobj\\n';});
      const xref=pdf.length; pdf+='xref\\n0 6\\n0000000000 65535 f \\n';
      offsets.slice(1).forEach(offset=>{pdf+=String(offset).padStart(10,'0')+' 00000 n \\n';});
      pdf+='trailer\\n<< /Size 6 /Root 1 0 R >>\\nstartxref\\n'+xref+'\\n%%EOF';
      const ocr = new LocalOcr(()=>{});
      try { await ocr.setup(); return await readStatementPdf(new File([pdf], 'sintetico.pdf', {type:'application/pdf'}), ocr, ()=>{}, new AbortController().signal, true); }
      finally { ocr.dispose(); }
    };
  </script>` }));
  await page.goto('http://127.0.0.1:4179/Alterar_NOTA/bank-ocr-test');
  await page.waitForFunction(() => typeof window.runOcr === 'function');
  page.setDefaultTimeout(300000);
  const text = await page.evaluate(() => window.runOcr());
  assert.ok(text.trim().length > 3, 'O OCR deve retornar texto para a linha sintética');
  console.log('OCR de linha sintética:', text);
  console.log('Requisições externas da primeira preparação:', networkRequests);
  networkRequests = 0;
  const again = await page.evaluate(() => window.runOcr());
  assert.equal(again, text);
  assert.equal(networkRequests, 0, 'Modelo e WASM devem ser reutilizados do cache sem novas requisições externas');
  const pdfText = await page.evaluate(() => window.runPdf());
  assert.match(pdfText, /TESTE/i); assert.match(pdfText, /123/);
  assert.equal(networkRequests, 0);
  console.log('OCR de PDF sintético renderizado e segmentado:', pdfText);
  console.log('OK: OCR WASM real, PDF.js + segmentação, cache sem requisições externas; worker ' + (builtWorker ? 'de produção.' : 'de desenvolvimento.'));
  await context.close();
} finally { await context.close(); }
