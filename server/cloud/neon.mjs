import {HttpError} from './errors.mjs';
import {setTimeout as pause} from 'node:timers/promises';
const BASE='https://console.neon.tech/api/v2';
const segment=value=>encodeURIComponent(value);
export class NeonApi {
  constructor({key,orgId,region,fetchImpl=fetch,wait=pause}){this.key=key;this.orgId=orgId;this.region=region;this.fetch=fetchImpl;this.wait=wait;}
  async call(path,body) {
    const response=await this.fetch(BASE+path,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${this.key}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000),redirect:'error'});
    // Never include upstream text, connection strings, headers or key in errors/logs.
    if(!response.ok)throw new HttpError(502,'NEON_REQUEST_FAILED','O Neon não concluiu a operação. Reconciliamos antes de tentar novamente.');
    return response.json();
  }
  async find(name) {
    let cursor;const matches=[];const seen=new Set();
    do {
      const query=new URLSearchParams({org_id:this.orgId,limit:'400',...(cursor?{cursor}:{})});
      const page=await this.call('/projects?'+query);
      if(page.unavailable_project_ids?.length)throw new HttpError(502,'NEON_LIST_INCOMPLETE','Consulta Neon incompleta; nenhuma criação adicional foi iniciada.');
      matches.push(...(page.projects||[]).filter(project=>project.name===name&&project.org_id===this.orgId));
      cursor=page.pagination?.cursor;
      if(cursor&&seen.has(cursor))throw new Error('NEON_PAGINATION_LOOP');seen.add(cursor);
    }while(cursor);
    if(matches.length>1)throw new HttpError(409,'NEON_DUPLICATE_RECONCILIATION','Há mais de um projeto com o identificador esperado; intervenção administrativa necessária.');
    return matches[0];
  }
  create(name){return this.call('/projects',{project:{name,org_id:this.orgId,region_id:this.region,pg_version:17,branch:{name:'main',database_name:'bk',role_name:'bk_owner'}}});}
  async ready(projectId) {
    // Read all operation pages. Never connect while a create/start operation runs.
    for(let attempt=0;attempt<60;attempt++) {
      let cursor,pending=false;do {
        const page=await this.call(`/projects/${segment(projectId)}/operations?limit=1000${cursor?'&cursor='+segment(cursor):''}`);
        if(page.operations?.some(operation=>['failed','error'].includes(operation.status)))throw new HttpError(502,'NEON_OPERATION_FAILED','Operação de infraestrutura falhou; banco mantido para diagnóstico.');
        pending ||= page.operations?.some(operation=>!['finished','skipped','cancelled'].includes(operation.status));
        cursor=page.pagination?.cursor;
      }while(cursor);
      if(!pending)return;
      await this.wait(2000);
    }
    throw new HttpError(503,'NEON_NOT_READY','Projeto em preparação; tente reconciliar novamente.');
  }
  async ownerUri(projectId){return (await this.call(`/projects/${segment(projectId)}/connection_uri?database_name=bk&role_name=bk_owner&pooled=false`)).uri;}
}
