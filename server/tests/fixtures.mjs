import {randomBytes} from 'node:crypto';
import {MemoryControlStore} from '../cloud/control-store.mjs';
import {secretBox} from '../cloud/secrets.mjs';
import {createRequestService} from '../cloud/requests.mjs';
import {createProvisioner} from '../cloud/provisioner.mjs';
import {createTransferService} from '../cloud/transfers.mjs';
import {sanitizeCloudDocument} from '../../shared/cloud-bk.mjs';
export const customer={sub:'test-customer-a',admin:false,csrf:'csrf-a'},other={sub:'test-customer-b',admin:false,csrf:'csrf-b'},admin={sub:'test-admin',admin:true,csrf:'csrf-admin'};
export const company={companyName:'Empresa Fictícia de Teste',cnpj:'11222333000181'};
export const companyB={companyName:'Outra Empresa Fictícia',cnpj:'11444777000161'};
export function document(overrides={}) {
  const value={id:'test-document-1',accessKey:'1'.repeat(44),complementaryId:'ignored',number:'123',series:'1',model:'55',operationNature:'Teste',operationType:'saida',issueDate:'2026-12-01',
    issuerName:'Emitente fictício',issuerTaxId:company.cnpj,recipientName:'Destinatário fictício',unitId:'test-unit',cfops:['7501'],category:'exportacao',products:[],references:[],fiscalStatus:'autorizada',
    events:[{id:'event-1',type:'autorizacao',date:'2026-12-01',sefazCode:'100'}],sourceFile:'private-original.xml',importedAt:'2026-12-01',installments:[],rawXml:'<PRIVATE>DO_NOT_UPLOAD</PRIVATE>',
    ...Object.fromEntries(['netWeight','grossWeight','volumeQuantity','commercialQuantity','invoiceValue','productsValue','freightValue','insuranceValue','discountValue','icmsBase','icmsValue','ipiValue','pisValue','cofinsValue','otherValue'].map(key=>[key,1])),...overrides};
  return sanitizeCloudDocument(value);
}
export class MemoryTenantRepository {
  constructor(){this.data=new Map();this.tail=Promise.resolve();}
  transaction(tenant,fn,{write=false}={}) {
    const operation=this.tail.then(async()=>{
      const snapshot=structuredClone(this.data.get(tenant.id)||{revision:0,documents:[]});const result=await fn(snapshot);
      if(write)this.data.set(tenant.id,{revision:snapshot.revision+1,documents:result.documents});
      return structuredClone(result.response??result);
    });this.tail=operation.catch(()=>{});return operation;
  }
}
export function setup() {
  const store=new MemoryControlStore(),box=secretBox(randomBytes(32).toString('base64')),requests=createRequestService(store),repository=new MemoryTenantRepository();
  const neon={orgId:'test-org',projects:[],creates:0,find:async name=>neon.projects.find(project=>project.name===name),
    create:async name=>{neon.creates++;const project={id:'test-project-'+neon.creates,name,org_id:'test-org'};neon.projects.push(project);return {project};},ready:async()=>{},ownerUri:async()=> 'postgresql://fake:fake@fake.neon.tech/bk'};
  const prepareTenant=async()=> 'postgresql://runtime:fake@fake.neon.tech/bk';
  const work=createProvisioner({store,box,neon,prepareTenant});
  const transfers=createTransferService({requests,repository,store,box});
  return {store,box,requests,repository,neon,work,transfers,prepareTenant};
}
export async function available(context,actor=customer,data=company) {
  const request=await context.requests.request(actor,data);await context.requests.decide(admin,request.id,{action:'approve',paymentConfirmed:true});await context.work();return request.id;
}
