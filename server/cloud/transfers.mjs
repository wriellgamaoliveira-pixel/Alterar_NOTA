import {randomUUID} from 'node:crypto';
import {cloudBatch,canonical,previewMerge,CLOUD_SCOPE} from '../../shared/cloud-bk.mjs';
import {demand} from './errors.mjs';
import {hash} from './secrets.mjs';

export function createTransferService({requests,repository,store,box,now=Date.now}) {
  const signatureData=(actor,tenant,revision,documents,expires)=>canonical({subject:actor.sub,tenant:tenant.id,revision,payload:hash(canonical(documents)),expires,scope:CLOUD_SCOPE});
  return {
    async list(actor,id,cursor=0) {
      const tenant=await requests.tenant(actor,id);
      demand(Number.isSafeInteger(cursor)&&cursor>=0,400,'BAD_CURSOR','Página inválida.');
      return repository.transaction(tenant,async snapshot=>({revision:snapshot.revision,documents:snapshot.documents.slice(cursor,cursor+250),next:cursor+250<snapshot.documents.length?cursor+250:null}));
    },
    async preview(actor,id,input) {
      const tenant=await requests.tenant(actor,id);demand(input.scope===CLOUD_SCOPE&&input.consent===true,400,'CONSENT_REQUIRED','Autorize os dados estruturados antes de enviar a prévia.');
      const documents=cloudBatch(input.documents);
      return repository.transaction(tenant,async snapshot=>{
        const result=previewMerge(snapshot.documents,documents),expires=now()+10*60_000;
        return {scope:CLOUD_SCOPE,revision:snapshot.revision,expires,items:result.items,counts:result.counts,token:box.sign(signatureData(actor,tenant,snapshot.revision,documents,expires))};
      });
    },
    async commit(actor,id,input) {
      const tenant=await requests.tenant(actor,id);demand(input.confirm===true&&input.scope===CLOUD_SCOPE,400,'CONFIRM_REQUIRED','Confirme a gravação depois de revisar a prévia.');
      const documents=cloudBatch(input.documents);
      demand(Number.isSafeInteger(input.expires)&&input.expires>=now()&&input.expires<=now()+10*60_000,409,'PREVIEW_EXPIRED','Prévia vencida; consulte novamente.');
      demand(box.matches(signatureData(actor,tenant,input.revision,documents,input.expires),input.token),409,'PREVIEW_CHANGED','Os dados ou a prévia mudaram. Gere outra prévia.');
      const result=await repository.transaction(tenant,async snapshot=>{
        demand(snapshot.revision===input.revision,409,'CLOUD_CHANGED','O banco mudou desde a prévia. Consulte novamente antes de importar.');
        const merged=previewMerge(snapshot.documents,documents);
        const changed=merged.documents.filter(document=>!snapshot.documents.some(saved=>canonical(saved)===canonical(document)));
        return {...merged,changed,response:{counts:merged.counts,revision:snapshot.revision+1}};
      },{write:true});
      // Audit is metadata, never document content. DB transaction is independently
      // committed: a lost audit/HTTP response is recovered by a new preview/dedupe.
      await store.change(state=>{state.audit.push({id:randomUUID(),actor:actor.sub,action:'bk-import',requestId:id,at:new Date(now()).toISOString(),result:result.counts});return true;});
      return result;
    },
  };
}
