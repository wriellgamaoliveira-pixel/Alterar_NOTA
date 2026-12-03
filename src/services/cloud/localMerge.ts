import type { BKDocument } from '@/types/bk';
import {canonical,previewMerge,sanitizeCloudDocument,type MergePreview} from '../../../shared/cloud-bk.mjs';
export function localCloudPreview(local:BKDocument[],incoming:BKDocument[]):MergePreview {
  // Keep original local objects (including local-only fields). Only new fiscal
  // events from a non-conflicting cloud record may augment an existing record.
  const valid:BKDocument[]=[],invalid:BKDocument[]=[];
  for(const document of local){try{valid.push(sanitizeCloudDocument(document));}catch{invalid.push(document);}}
  const accepted=incoming.filter(document=>!invalid.some(saved=>(document.accessKey&&document.accessKey===saved.accessKey)||document.complementaryId===saved.complementaryId));
  const blocked=incoming.filter(document=>!accepted.includes(document));
  const merged=previewMerge(valid,accepted.map(sanitizeCloudDocument));
  const documents=local.map(saved=>{
    const clean=valid.find(document=>document.id===saved.id);if(!clean)return saved;
    const updated=merged.documents.find(document=>(clean.accessKey&&document.accessKey===clean.accessKey)||document.complementaryId===clean.complementaryId);
    if(!updated)return saved;
    const originalEvents=saved.events||[];
    return {...saved,events:[...originalEvents,...updated.events.filter(event=>!originalEvents.some(old=>old.id===event.id))],fiscalStatus:updated.fiscalStatus};
  });
  const newDocuments=merged.documents.filter(document=>!valid.some(saved=>(document.accessKey&&document.accessKey===saved.accessKey)||document.complementaryId===saved.complementaryId));
  for(const document of newDocuments){let id=document.id;if(documents.some(saved=>saved.id===id))id=crypto.randomUUID();documents.push({...document,id});}
  return {documents,counts:{...merged.counts,conflict:merged.counts.conflict+blocked.length},items:[...merged.items,...blocked.map(document=>({key:document.accessKey||document.complementaryId,number:document.number,action:'conflict',reason:'Registro local fora do contrato de nuvem; preservado sem alterações.'}))]};
}
export const localFingerprint=(documents:BKDocument[])=>canonical(documents);
