import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localCloudPreview,localFingerprint} from '../src/services/cloud/localMerge.ts';
import {document} from '../server/tests/fixtures.mjs';
import {readPortableBackup} from '../src/services/bkIndexedDb.ts';

test('cloud import keeps local XML, extra details, event source, annotations and existing identity',()=>{
  const base=document(),saved={...base,sourceFile:'local-original.xml',rawXml:'<local-only/>',additionalInfo:'Anotação local',issuerAddress:'Endereço local',complementaryId:'legacy-id',products:[]};
  const remote=document({id:'different-id',events:[...base.events,{id:'cancelled',type:'cancelamento',date:'2026-12-02',sefazCode:'135'}]});
  const before=localFingerprint([saved]),result=localCloudPreview([saved],[remote]);
  assert.equal(result.counts.history,1);assert.equal(result.documents[0].rawXml,'<local-only/>');assert.equal(result.documents[0].id,saved.id);
  assert.equal(result.documents[0].additionalInfo,'Anotação local');assert.equal(result.documents[0].complementaryId,'legacy-id');assert.equal(result.documents[0].sourceFile,'local-original.xml');
  assert.equal(result.documents[0].fiscalStatus,'cancelada');assert.equal(result.documents[0].events.length,2);assert.equal(before,localFingerprint([saved]));
});
test('conflicting cloud headers never overwrite local fields and an old unsupported local record is preserved',()=>{
  const saved={...document(),invoiceValue:125},remote=document({invoiceValue:999});
  const result=localCloudPreview([saved],[remote]);assert.equal(result.counts.conflict,1);assert.equal(result.documents[0].invoiceValue,125);
  const old={...saved,model:'65'};const legacy=localCloudPreview([old],[remote]);assert.equal(legacy.counts.conflict,1);assert.equal(legacy.documents[0].model,'65');
});
test('duplicate notes and changed local IDs are reconciled by fiscal identity without replacing the collection',()=>{
  const saved=document(),incoming=document({accessKey:'2'.repeat(44),number:'456',id:saved.id});
  const result=localCloudPreview([saved],[incoming,incoming]);assert.equal(result.counts.new,1);assert.equal(result.documents.length,2);assert.equal(new Set(result.documents.map(row=>row.id)).size,2);
  assert.equal(localCloudPreview(result.documents,[incoming]).counts.same,1);
});
test('legacy portable backup format is still readable without contacting an API or opening a real database',async()=>{
  const original={version:1,documents:[{...document(),rawXml:'<legacy-local-xml/>'}],units:[],config:{remessa:[],exportacao:['7501'],'venda-interna':[],devolucao:[]},deadlineDays:180,warningDays:30,knownFiles:{},autoSyncMinutes:5};
  const directory={getFileHandle:async name=>{assert.equal(name,'bk-documentos.json');return {getFile:async()=>({text:async()=>JSON.stringify({format:'BK_DOCUMENTOS',exportedAt:'2026-12-01',state:original})})};}};
  const restored=await readPortableBackup(directory);assert.deepEqual(restored,original);assert.equal(restored.documents[0].rawXml,'<legacy-local-xml/>');
});
