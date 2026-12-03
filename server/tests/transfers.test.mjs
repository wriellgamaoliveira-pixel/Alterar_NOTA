import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup,available,document,customer,other,companyB} from './fixtures.mjs';
import {CLOUD_SCOPE,previewMerge,cloudBatch} from '../../shared/cloud-bk.mjs';
const input=documents=>({scope:CLOUD_SCOPE,consent:true,documents});
const commit=(documents,preview)=>({...preview,documents,scope:CLOUD_SCOPE,confirm:true});

test('preview writes nothing, confirmation imports once, duplicate import is detected and raw files never persist',async()=>{
  const context=setup(),id=await available(context),documents=[document()];
  const preview=await context.transfers.preview(customer,id,input(documents));
  assert.equal((await context.transfers.list(customer,id)).documents.length,0);assert.equal(preview.counts.new,1);
  await assert.rejects(context.transfers.commit(customer,id,{...commit(documents,preview),confirm:false}),{status:400});
  await context.transfers.commit(customer,id,commit(documents,preview));
  const again=await context.transfers.preview(customer,id,input(documents));assert.equal(again.counts.same,1);await context.transfers.commit(customer,id,commit(documents,again));
  const saved=await context.transfers.list(customer,id);assert.equal(saved.documents.length,1);assert.equal(JSON.stringify(saved).includes('rawXml'),false);assert.equal(JSON.stringify(saved).includes('private-original'),false);
});
test('tenant ownership is verified in every data endpoint and cannot be supplied in the payload',async()=>{
  const context=setup(),id=await available(context),idB=await available(context,other,companyB);
  for(const work of [()=>context.transfers.list(other,id),()=>context.transfers.preview(other,id,input([document()])),()=>context.transfers.commit(other,id,{})])await assert.rejects(work(),{status:404});
  const p=await context.transfers.preview(customer,id,input([document()]));
  await assert.rejects(context.transfers.commit(other,idB,commit([document()],p)),{status:409});
  assert.equal((await context.transfers.list(other,idB)).documents.length,0);
});
test('concurrent confirmations use the revision lock and a stale preview cannot overwrite the cloud',async()=>{
  const context=setup(),id=await available(context),documents=[document()];
  const p=await context.transfers.preview(customer,id,input(documents));
  const result=await Promise.allSettled([context.transfers.commit(customer,id,commit(documents,p)),context.transfers.commit(customer,id,commit(documents,p))]);
  assert.equal(result.filter(value=>value.status==='fulfilled').length,1);assert.equal((await context.transfers.list(customer,id)).documents.length,1);
});
test('changed payload, missing consent and expired preview are rejected without writes',async()=>{
  const context=setup(),id=await available(context),documents=[document()];
  await assert.rejects(context.transfers.preview(customer,id,{...input(documents),consent:false}),{status:400});
  const p=await context.transfers.preview(customer,id,input(documents));
  await assert.rejects(context.transfers.commit(customer,id,commit([document({invoiceValue:123})],p)),{status:409});
  await assert.rejects(context.transfers.commit(customer,id,{...commit(documents,p),expires:1}),{status:409});
  assert.equal((await context.transfers.list(customer,id)).documents.length,0);
});
test('conflicting fiscal fields and event identities preserve destination; only new compatible events are appended',()=>{
  const saved=document(),conflict=document({invoiceValue:123});
  assert.equal(previewMerge([saved],[conflict]).counts.conflict,1);
  assert.equal(previewMerge([saved],[conflict]).documents[0].invoiceValue,1);
  const cancelled=document({events:[...saved.events,{id:'event-2',type:'cancelamento',date:'2026-12-02',sefazCode:'135'}]});
  const result=previewMerge([saved],[cancelled]);assert.equal(result.counts.history,1);assert.equal(result.documents[0].fiscalStatus,'cancelada');
  const eventConflict=document({events:[{...saved.events[0],sefazCode:'999'}]});assert.equal(previewMerge([saved],[eventConflict]).counts.conflict,1);
});
test('scope allowlist excludes extra XML/PDF fields, master records and paths, and never truncates oversized batches',()=>{
  const value=document(),result=cloudBatch([{...value,rawXml:'private',rawPdf:'private',directoryHandle:'private',units:[],products:[{description:'Teste',cfop:'7501',quantity:1,unitValue:1,totalValue:1,fiscal:{rawXml:'private'}}]}])[0];
  for(const key of ['rawXml','rawPdf','directoryHandle','units'])assert.equal(Object.hasOwn(result,key),false);
  assert.equal(Object.hasOwn(result.products[0],'fiscal'),false);
  assert.throws(()=>cloudBatch(Array.from({length:2001},()=>value)));
});
test('repeated identical events are deduplicated and contradictory event identities fail validation',()=>{
  const saved=document(),event=saved.events[0];
  assert.equal(cloudBatch([{...saved,events:[event,event]}])[0].events.length,1);
  assert.throws(()=>cloudBatch([{...saved,events:[event,{...event,sefazCode:'999'}]}]));
});
