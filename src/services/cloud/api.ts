import { getBrowserId, LICENSE_KEY } from '@/services/accessLicense';
import type { BKDocument } from '@/types/bk';
export type CloudStatus='pending'|'creating'|'available'|'rejected'|'error';
export interface CloudRequest {id:string;companyName:string;cnpj:string;status:CloudStatus;paymentConfirmed:boolean;createdAt:string;updatedAt:string;approvedBy?:string;approvedAt?:string;rejectedBy?:string;rejectedAt?:string;reason?:string;errorCode?:string;projectId?:string}
export interface CloudSession {subject:string;admin:boolean;csrf:string}
export interface CloudPreview {revision:number;expires:number;token:string;items:{key:string;number:string;action:string;reason:string}[];counts:{new:number;history:number;same:number;conflict:number}}
export const CLOUD_LABELS:Record<CloudStatus,string>={pending:'Aguardando aprovação',creating:'Em criação',available:'Disponível',rejected:'Recusada',error:'Com erro'};
export class CloudClient {
  private csrf='';
  readonly base:string;
  constructor(base:string){this.base=base;}
  async call<T>(path:string,body?:unknown):Promise<T> {
    if(!this.base)throw new Error('Banco em nuvem ainda não configurado pelo responsável. O modo local continua disponível.');
    let response:Response;
    try {response=await fetch(this.base+path,{method:body===undefined?'GET':'POST',credentials:'include',headers:{'Content-Type':'application/json','X-Portal-License':localStorage.getItem(LICENSE_KEY)||'','X-Browser-Id':getBrowserId(),'X-CSRF-Token':this.csrf},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(45000)});}
    catch{throw new Error('Não foi possível acessar a API de nuvem. Verifique conexão e sessão; o modo local continua disponível.');}
    const data=await response.json();if(!response.ok)throw new Error(data.message||'Serviço de nuvem indisponível. Seus dados locais continuam preservados.');return data;
  }
  async session(){const value=await this.call<CloudSession>('/auth/me');this.csrf=value.csrf;return value;}
  login(admin=false){if(this.base)window.location.assign(this.base+'/auth/login'+(admin?'?return=admin':''));}
  async logout(){await this.call('/auth/logout',{});this.csrf='';}
  mine(){return this.call<CloudRequest|null>('/cloud/request');}
  request(companyName:string,cnpj:string){return this.call<CloudRequest>('/cloud/request',{companyName,cnpj});}
  async documents(id:string){let cursor:number|null=0,revision:number|undefined;const documents:BKDocument[]=[];
    do {const page:{revision:number;documents:BKDocument[];next:number|null}=await this.call(`/cloud/${id}/bk?cursor=${cursor}`);if(revision!==undefined&&revision!==page.revision)throw new Error('O banco mudou durante a consulta. Gere uma nova prévia.');revision=page.revision;documents.push(...page.documents);cursor=page.next;}while(cursor!==null);
    return documents;
  }
  preview(id:string,documents:BKDocument[]){return this.call<CloudPreview>(`/cloud/${id}/bk/preview`,{documents,scope:'bk-structured-v1',consent:true});}
  commit(id:string,documents:BKDocument[],preview:CloudPreview){return this.call<{revision:number;counts:CloudPreview['counts']}>(`/cloud/${id}/bk/import`,{...preview,documents,scope:'bk-structured-v1',confirm:true});}
  admin(){return this.call<{requests:CloudRequest[];audit:{id:string;actor:string;action:string;requestId:string;at:string;result:unknown}[]}>('/admin/requests');}
  decide(id:string,decision:unknown){return this.call<CloudRequest>(`/admin/requests/${id}/decision`,decision);}
}
export const cloudClient=new CloudClient((import.meta.env.VITE_CLOUD_API_URL||'').replace(/\/$/,''));
