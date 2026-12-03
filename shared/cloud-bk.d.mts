import type { BKDocument } from '../src/types/bk';
export const CLOUD_SCOPE: string;
export function sanitizeCloudDocument(value: unknown): BKDocument;
export function cloudBatch(value: unknown): BKDocument[];
export function fiscalIdentity(document: BKDocument): string;
export function canonical(value: unknown): string;
export interface MergePreview { documents: BKDocument[]; items: {key:string;number:string;action:string;reason:string}[]; counts:{new:number;history:number;same:number;conflict:number} }
export function previewMerge(existing: BKDocument[],incoming: BKDocument[]): MergePreview;
