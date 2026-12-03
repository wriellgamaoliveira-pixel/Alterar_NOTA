import {createRequire} from 'node:module';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {setup,customer,admin,company,document} from '../server/tests/fixtures.mjs';
import {createApi} from '../server/cloud/http.mjs';
import {HttpError} from '../server/cloud/errors.mjs';
const require=createRequire(process.env.TEST_BROWSER_PACKAGES+'/package.json'),{chromium}=require('playwright');
const fixture=setup();
const api=createApi({...fixture,frontendOrigin:'http://127.0.0.1:4179',license:()=>{},auth:{authenticate:async req=>{
  const user=/test-cloud-user=(admin|customer)/.exec(req.headers.cookie||'')?.[1];if(!user)throw new HttpError(401,'AUTH_REQUIRED','Entre na conta.');return user==='admin'?admin:customer;
}}});
api.listen(0,'127.0.0.1');await once(api,'listening');const apiOrigin='http://127.0.0.1:'+api.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.TEST_BROWSER_EXECUTABLE});
assert.equal((await fetch(apiOrigin+'/healthz')).status,200);
const localDocument={...document(),rawXml:'<local-original/>',sourceFile:'original-local.xml',additionalInfo:'Informação somente local'};
try {
  async function open(role,adminPage=false) {
    const context=await browser.newContext({permissions:['local-network-access']});
    await context.addCookies([{name:'test-cloud-user',value:role,domain:'127.0.0.1',path:'/'}]);
    await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    const page=await context.newPage();
    page.on('pageerror',error=>{throw new Error('Erro na interface isolada: '+error.message);});
    const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import React from 'react';import ReactDOM from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';
      import {BKProvider,useBK} from './src/context/BKContext.tsx';
      import Storage from './src/pages/LocalStorageSettings.tsx';import Admin from './src/pages/CloudAdmin.tsx';
      import {cloudClient} from './src/services/cloud/api.ts';
      async function mount(){
      Object.defineProperty(cloudClient,'base',{value:${JSON.stringify(apiOrigin)}});window.confirm=()=>true;
      const seed={version:1,documents:[${JSON.stringify(localDocument)}],config:{remessa:[],exportacao:['7501','7504'],'venda-interna':[],devolucao:[]},units:[],deadlineDays:180,warningDays:30,knownFiles:{},autoSyncMinutes:5};
      await new Promise((resolve,reject)=>{const request=indexedDB.open('portal-fiscal-bk',2);request.onupgradeneeded=()=>{request.result.createObjectStore('settings');request.result.createObjectStore('document-xml');};request.onerror=reject;request.onsuccess=()=>{const db=request.result,tx=db.transaction(['settings','document-xml'],'readwrite');tx.objectStore('settings').put(seed,'state');tx.objectStore('document-xml').put({name:'original-local.xml',content:'<local-original/>'},seed.documents[0].id);tx.oncomplete=()=>{db.close();resolve();};};});
      function Inspector(){const bk=useBK();window.testBK=bk;return React.createElement(${adminPage?'Admin':'Storage'});}
      ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(BKProvider,null,React.createElement(Inspector))));
      } mount();`},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'import.meta.env.VITE_CLOUD_API_URL':JSON.stringify(apiOrigin)}});
    const css=readFileSync(join('dist/assets',readdirSync('dist/assets').find(name=>/^index-.*\.css$/.test(name))),'utf8');
    await page.route('**/cloud-ui-test',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<meta charset="utf-8"><style>${css}</style><div id="root"></div>`}));
    await page.goto('http://127.0.0.1:4179/Alterar_NOTA/cloud-ui-test');await page.addScriptTag({content:bundle.outputFiles[0].text});return {page,context};
  }
  const client=await open('customer'),page=client.page;
  console.log('Teste de interface: portal local isolado aberto.');
  await page.getByRole('button',{name:'Usar armazenamento local',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Usar armazenamento local',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Consultar minha solicitação / sessão',exact:true}).click();
  await page.getByRole('button',{name:'Consultar minha solicitação / sessão',exact:true}).isEnabled();
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='Consultar minha solicitação / sessão')?.disabled);
  await page.getByLabel('Empresa contratante').fill(company.companyName);await page.getByLabel('CNPJ da contratante').fill(company.cnpj);
  await page.getByRole('button',{name:'Solicitar banco em nuvem',exact:true}).click();await page.getByText('Aguardando aprovação',{exact:true}).waitFor();
  console.log('Teste de interface: solicitação pendente registrada.');
  assert.equal(await page.evaluate(()=>window.testBK.documents.length),1);
  const manager=await open('admin',true),adminPage=manager.page;
  await adminPage.getByRole('button',{name:'Consultar solicitações',exact:true}).click();
  const approve=adminPage.getByRole('button',{name:'Aprovar e criar banco',exact:true});await approve.waitFor();assert.equal(await approve.isEnabled(),false);
  await adminPage.getByLabel('Conferi e confirmo o pagamento desta empresa').check();await approve.click();await adminPage.getByText(/Em criação/).waitFor();
  await fixture.work();
  console.log('Teste de interface: aprovação e provisionamento simulados.');
  await page.getByRole('button',{name:'Consultar minha solicitação / sessão',exact:true}).click();await page.getByText('Disponível',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Usar banco em nuvem com sincronização manual',exact:true}).click();
  await page.getByLabel('Enviar nota 123').check();
  const preview=page.getByRole('button',{name:'Gerar prévia de envio',exact:true});assert.equal(await preview.isEnabled(),false);
  await page.getByLabel(/Autorizo enviar os dados estruturados/).check();await preview.click();await page.getByRole('heading',{name:'Prévia: local → nuvem'}).waitFor();
  assert.equal(fixture.repository.data.size,0);
  await page.getByRole('button',{name:'Confirmar gravação na nuvem',exact:true}).click();await page.getByText(/Gravação confirmada: 1 nova/).waitFor();
  console.log('Teste de interface: envio com prévia confirmado.');
  const request=await fixture.requests.mine(customer),incoming=document({id:'test-cloud-second',number:'456',accessKey:'2'.repeat(44)});
  const cloudPreview=await fixture.transfers.preview(customer,request.id,{scope:'bk-structured-v1',consent:true,documents:[incoming]});
  await fixture.transfers.commit(customer,request.id,{...cloudPreview,scope:'bk-structured-v1',confirm:true,documents:[incoming]});
  await page.getByRole('button',{name:'Consultar nuvem e preparar importação local',exact:true}).click();await page.getByRole('heading',{name:'Prévia: nuvem → cópia local'}).waitFor();
  assert.equal(await page.evaluate(()=>window.testBK.documents.length),1);
  await page.getByRole('button',{name:'Confirmar importação no BK local',exact:true}).click();await page.getByText(/Importação local confirmada: 1 nova/).waitFor();
  assert.equal(await page.evaluate(()=>window.testBK.documents.length),2);
  assert.equal(await page.evaluate(()=>window.testBK.documents[0].additionalInfo),'Informação somente local');
  const xml=await page.evaluate(async()=>await window.testBK.loadDocumentXmlFiles());assert.equal(xml[0].content,'<local-original/>');
  await page.getByRole('button',{name:'Consultar nuvem e preparar importação local',exact:true}).click();await page.getByRole('heading',{name:'Prévia: nuvem → cópia local'}).waitFor();
  await page.evaluate(()=>window.testBK.saveDocument({...window.testBK.documents[0],invoiceValue:999}));
  await page.getByRole('button',{name:'Confirmar importação no BK local',exact:true}).click();await page.getByText('A base local mudou desde a prévia. Consulte a nuvem novamente.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.testBK.documents.find(document=>document.number==='123').invoiceValue),999);
  await page.getByRole('button',{name:'Usar armazenamento local',exact:true}).click();assert.equal(await page.getByRole('heading',{name:'Sincronização manual do BK'}).count(),0);
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.screenshot({path:join(tmpdir(),'portal-cloud-local-test.png'),fullPage:true});
  const forbidden=await open('customer',true);await forbidden.page.getByRole('button',{name:'Consultar solicitações',exact:true}).click();await forbidden.page.getByText('Acesso restrito a administradores.',{exact:true}).waitFor();
  console.log('OK: cliente solicita, admin confirma pagamento/aprova, Neon simulado cria; prévias não gravam; confirmação transfere BK sem XML; importação mantém dados locais e bloqueia prévia obsoleta; modo local e restrição administrativa preservados.');
}finally{await browser.close();api.closeAllConnections();await new Promise(resolve=>api.close(resolve));}
