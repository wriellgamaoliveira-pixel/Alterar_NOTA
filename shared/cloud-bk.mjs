import { z } from 'zod';

export const CLOUD_SCOPE = 'bk-structured-v1';
const text = z.string().max(1000);
const numeric = z.number().finite();
const event = z.object({ id:text.min(1),type:z.enum(['autorizacao','cancelamento','outro']),eventCode:text.optional(),date:text,
  sequence:text.optional(),protocol:text.optional(),sefazCode:text.optional(),reason:text.optional(),sourceFile:z.literal('Banco em nuvem').default('Banco em nuvem') });
const product = z.object({ code:text.optional(),description:text,ncm:text.optional(),cfop:text,unit:text.optional(),
  quantity:numeric,unitValue:numeric,totalValue:numeric,cClass:text.optional(),cest:text.optional() });
const fields = {
  id:text,accessKey:z.string().regex(/^(?:\d{44})?$/),complementaryId:text,number:z.string().regex(/^\d{1,12}$/),series:text,model:z.literal('55'),
  operationNature:text,operationType:z.enum(['entrada','saida']),issueDate:z.string().datetime({offset:true}).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),exitDate:text.optional(),
  issuerName:text,issuerTaxId:z.string().regex(/^\d{11}(?:\d{3})?$/),issuerIe:text.optional(),issuerCity:text.optional(),issuerUf:text.optional(),
  recipientName:text,recipientTaxId:text.optional(),recipientIe:text.optional(),recipientCity:text.optional(),recipientUf:text.optional(),unitId:z.literal('').default(''),
  cfops:z.array(z.string().regex(/^\d{4}$/)).max(500),category:z.enum(['remessa','exportacao','venda-interna','outras-saidas','devolucao']),
  products:z.array(product).max(1000),references:z.array(z.string().regex(/^\d{44}$/)).max(500),
  authorizationProtocol:text.optional(),authorizationDate:text.optional(),sefazCode:text.optional(),sefazReason:text.optional(),
  fiscalStatus:z.enum(['autorizada','cancelada','pendente']),events:z.array(event).max(1000),
  sourceFile:z.literal('Banco em nuvem').default('Banco em nuvem'),importedAt:text,carrierName:text.optional(),carrierTaxId:text.optional(),
  installments:z.array(z.object({number:text,dueDate:text.optional(),value:numeric})).max(500),shipmentId:text.optional(),manual:z.boolean().optional(),
};
for(const key of ['netWeight','grossWeight','volumeQuantity','commercialQuantity','invoiceValue','productsValue','freightValue','insuranceValue','discountValue','icmsBase','icmsValue','ipiValue','pisValue','cofinsValue','otherValue']) fields[key]=numeric;
for(const key of ['originalValue','invoiceDiscount','netInvoiceValue']) fields[key]=numeric.optional();
fields.invoiceNumber=text.optional();
export const cloudDocumentSchema = z.object(fields).superRefine((document,context)=>{
  const events=new Map();
  for(const event of document.events){if(events.has(event.id)&&canonical(events.get(event.id))!==canonical(event))context.addIssue({code:'custom',path:['events'],message:'Identidade de evento repetida com dados conflitantes.'});events.set(event.id,event);}
});
export function sanitizeCloudDocument(value) {
  const input={...value,unitId:'',sourceFile:'Banco em nuvem',events:(value.events||[]).map(event=>({...event,sourceFile:'Banco em nuvem'}))};
  const result=cloudDocumentSchema.parse(input);
  result.events=[...new Map(result.events.map(event=>[event.id,event])).values()];
  result.complementaryId=[result.model,result.number,result.series,result.issuerTaxId,result.issueDate.slice(0,10)].join('|');
  return result;
}
export function cloudBatch(value) {
  const input=z.array(z.unknown()).min(1).max(2000).parse(value);
  return input.map(sanitizeCloudDocument);
}
export function fiscalIdentity(document) { return document.accessKey||document.complementaryId; }
export function canonical(value) {
  if(Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if(value&&typeof value==='object') return '{'+Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
  return JSON.stringify(value);
}
const fiscalBody=document=>{const copy={...document};for(const key of ['id','events','fiscalStatus','importedAt','sourceFile','complementaryId','unitId','category']) delete copy[key];return canonical(copy);};
function status(events,fallback) {
  if(events.some(event=>event.type==='cancelamento'&&(!event.sefazCode||['101','135','155'].includes(event.sefazCode)))) return 'cancelada';
  if(events.some(event=>event.type==='autorizacao'&&(!event.sefazCode||['100','150'].includes(event.sefazCode)))) return 'autorizada';
  return fallback;
}
// Conservative merge: no deletion, no header overwrite, no silent event replacement.
export function previewMerge(existing,incoming) {
  const documents=existing.map(document=>({...document})),items=[];
  const counts={new:0,history:0,same:0,conflict:0};
  for(const document of incoming) {
    const matches=documents.map((saved,index)=>({saved,index})).filter(({saved})=>(document.accessKey&&saved.accessKey===document.accessKey)||saved.complementaryId===document.complementaryId);
    let action='conflict',reason='Identidade fiscal ambígua ou dados diferentes; preservado o destino.';
    if(!matches.length) {
      let id=document.id;
      if(documents.some(saved=>saved.id===id)) id='cloud-'+fiscalIdentity(document);
      documents.push({...document,id});action='new';reason='Novo documento';
    } else if(matches.length===1) {
      const {saved,index}=matches[0];
      const eventConflict=document.events.some(event=>saved.events.some(old=>old.id===event.id&&canonical(old)!==canonical(event)));
      if(fiscalBody(saved)===fiscalBody(document)&&!eventConflict&&(!saved.accessKey||!document.accessKey||saved.accessKey===document.accessKey)) {
        const extra=document.events.filter(event=>!saved.events.some(old=>old.id===event.id));
        action=extra.length?'history':'same';reason=extra.length?'Somente eventos novos':'Já registrado';
        if(extra.length) {const events=[...saved.events,...extra];documents[index]={...saved,events,fiscalStatus:status(events,saved.fiscalStatus)};}
      }
    }
    counts[action]++;items.push({key:fiscalIdentity(document),number:document.number,action,reason});
  }
  return {documents,items,counts};
}
