import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {demand} from './errors.mjs';
const publicRequest=request=>request?Object.fromEntries(['id','companyName','cnpj','status','createdAt','updatedAt','paymentConfirmed','approvedBy','approvedAt','rejectedBy','rejectedAt','reason','errorCode','projectId'].map(key=>[key,request[key]??null])):null;
const isValidCnpj=digits=>{
  if(!/^\d{14}$/.test(digits)||/^(\d)\1{13}$/.test(digits))return false;
  return [12,13].every(length=>{const weights=length===12?[5,4,3,2,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];const remainder=weights.reduce((sum,weight,index)=>sum+Number(digits[index])*weight,0)%11;return Number(digits[length])===(remainder<2?0:11-remainder);});
};
export function createRequestService(store,{now=Date.now}={}) {
  function audit(state,actor,action,request,result){state.audit.push({id:randomUUID(),actor,action,requestId:request.id,at:new Date(now()).toISOString(),result});}
  return {
    async request(actor,input) {
      const data=z.object({companyName:z.string().trim().min(2).max(200),cnpj:z.string().regex(/^\d{14}$/)}).strict().parse(input);
      demand(isValidCnpj(data.cnpj),400,'CNPJ_INVALID','Confira o CNPJ da empresa.');
      return store.change(state=>{
        const owned=state.requests.find(request=>request.owner===actor.sub);
        if(owned) {demand(owned.cnpj===data.cnpj,409,'EXISTING_CONTRACT','Esta identidade já possui uma solicitação. Consulte o responsável.');return publicRequest(owned);}
        demand(!state.requests.some(request=>request.cnpj===data.cnpj),409,'COMPANY_REGISTERED','Já existe solicitação para esta empresa. Consulte o responsável para habilitar seu usuário.');
        const request={id:randomUUID(),owner:actor.sub,...data,status:'pending',createdAt:new Date(now()).toISOString(),updatedAt:new Date(now()).toISOString(),paymentConfirmed:false,createAttempted:false};
        state.requests.push(request);audit(state,actor.sub,'request',request,'pending');return publicRequest(request);
      });
    },
    mine:actor=>store.change(state=>publicRequest(state.requests.find(request=>request.owner===actor.sub))),
    list(actor){demand(actor.admin,403,'ADMIN_REQUIRED','Acesso administrativo necessário.');return store.change(state=>({requests:state.requests.map(publicRequest),audit:state.audit}));},
    async decide(actor,id,input) {
      demand(actor.admin,403,'ADMIN_REQUIRED','Acesso administrativo necessário.');
      const data=z.discriminatedUnion('action',[
        z.object({action:z.literal('approve'),paymentConfirmed:z.literal(true)}).strict(),
        z.object({action:z.literal('reject'),reason:z.string().trim().min(3).max(500)}).strict(),
        z.object({action:z.literal('retry')}).strict(),
      ]).parse(input);
      return store.change(state=>{
        const request=state.requests.find(request=>request.id===id);demand(request,404,'NOT_FOUND','Solicitação não encontrada.');
        if(data.action==='approve'&&['creating','available'].includes(request.status))return publicRequest(request);
        if(data.action==='reject') {
          demand(request.status==='pending',409,'ALREADY_DECIDED','A solicitação já foi analisada.');
          Object.assign(request,{status:'rejected',reason:data.reason,rejectedBy:actor.sub,rejectedAt:new Date(now()).toISOString()});
        } else if(data.action==='approve') {
          demand(request.status==='pending',409,'ALREADY_DECIDED','A solicitação já foi analisada.');
          Object.assign(request,{status:'creating',paymentConfirmed:true,approvedBy:actor.sub,approvedAt:new Date(now()).toISOString()});
        } else {
          demand(request.status==='error'&&request.paymentConfirmed,409,'NOT_RETRYABLE','Não há criação aprovada com erro para reconciliar.');
          Object.assign(request,{status:'creating',errorCode:undefined,leaseUntil:0});
        }
        request.updatedAt=new Date(now()).toISOString();audit(state,actor.sub,data.action,request,request.status);return publicRequest(request);
      });
    },
    async tenant(actor,id) {
      return store.change(state=>{const request=state.requests.find(request=>request.id===id&&request.owner===actor.sub);demand(request&&request.status==='available'&&request.paymentConfirmed,404,'TENANT_UNAVAILABLE','Banco indisponível para este usuário.');return request;});
    },
  };
}
