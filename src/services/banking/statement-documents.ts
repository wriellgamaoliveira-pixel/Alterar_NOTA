import { normalizeBankText } from './statement-values.ts';
import type { StatementLine } from './types';

type ReferenceKind = 'documentId' | 'lotId';
export interface ReferenceColumn { kind: ReferenceKind; center: number; start: number; end: number }
const heading = /\blote\s*\/\s*(?:documento|docto|dcto|doc)\b|\b(?:documento|docto|dcto|doc|lote|data|dia|historico|lancamento|credito|debito|valor|saldo)\b/g;

// Only explicitly labelled columns are used. Arbitrary numbers in a history,
// account, date or counterparty tax ID are never guessed to be a document.
export function referenceColumnsOf(line: StatementLine): ReferenceColumn[] {
  const headers = line.parts.flatMap(part => {
    const text = normalizeBankText(part.text);
    return [...text.matchAll(heading)].map(match => ({
      word: match[0], start:part.x+part.width*match.index!/Math.max(1,text.length), center: part.x + part.width * (match.index! + match[0].length / 2) / Math.max(1,text.length),
    }));
  }).sort((a,b)=>a.center-b.center);
  return headers.flatMap((header,index) => {
    const kind: ReferenceKind | undefined = header.word==='lote'?'lotId':/documento|docto|dcto|\bdoc\b/.test(header.word)?'documentId':undefined;
    if (!kind) return [];
    return [{kind,center:header.center,
      start:Math.max(header.start-10,index?(headers[index-1].center+header.center)/2:-Infinity),
      end:index+1<headers.length?(header.center+headers[index+1].center)/2:Infinity}];
  });
}

export function columnReferences(line: StatementLine, columns: ReferenceColumn[]) {
  const result: Partial<Record<ReferenceKind,string>> = {};
  for (const column of columns) {
    const value=line.parts.filter(part=>part.x>=column.start&&part.x<column.end).map(part=>part.text.trim()).filter(Boolean).join(' ').trim();
    result[column.kind]=/^[-–—]*$/.test(value)?'':value;
  }
  return result;
}

// Generic/OCR/card readers can use a written label, but not an unlabelled ID.
export function labelledReferences(text: string) {
  const result: Partial<Record<ReferenceKind,string>> = {};
  const combined=/\blote\s*\/\s*(?:documento|docto|dcto|doc)\.?\s*[:=#]\s*([\w./-]+)/i.exec(text);
  if(combined) result.documentId=combined[1];
  const doc=/\b(?:documento|docto|dcto|doc)\.?\s*[:=#]\s*([\w./-]+)/i.exec(text);
  const lot=/\blote\s*[:=#]\s*([\w./-]+)/i.exec(text);
  if(doc) result.documentId=doc[1];
  if(lot) result.lotId=lot[1];
  for(const key of ['documentId','lotId'] as const) if(/^[-.]+$/.test(result[key]||'')) result[key]='';
  return result;
}
