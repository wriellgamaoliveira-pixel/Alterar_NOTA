import JSZip from 'jszip';
import type { NotaFiscal } from '@/types/fiscal';
import { parseNFE } from './nfeParser';
import { parseNFCE } from './nfceParser';
import { parseNFCOM } from './nfcomParser';
import { parseNFSE } from './nfseParser';
import type { FiscalModule } from '@/types/fiscal';
import { detectFiscalDocument } from './fiscalDocumentType';

export interface ProcessResult {
  notas: NotaFiscal[];
  errors: string[];
  totalFiles: number;
  processedFiles: number;
}

export interface FiscalZipResult extends ProcessResult {
  byModule: Record<FiscalModule, NotaFiscal[]>;
}

export async function processZipFile(
  file: File,
  module: FiscalModule,
  onProgress?: (current: number, total: number, message: string) => void
): Promise<ProcessResult> {
  return processFiscalZip(file, [module], onProgress);
}

export async function processFiscalZip(
  file: File,
  modules: readonly FiscalModule[],
  onProgress?: (current: number, total: number, message: string) => void
): Promise<FiscalZipResult> {
  const zip = await JSZip.loadAsync(file);
  const xmlFiles: JSZip.JSZipObject[] = [];

  zip.forEach((relativePath, zipEntry) => {
    if (!zipEntry.dir && /\.xml$/i.test(relativePath)) {
      xmlFiles.push(zipEntry);
    }
  });

  const total = xmlFiles.length;
  const notas: NotaFiscal[] = [];
  const byModule: FiscalZipResult['byModule'] = { nfe: [], nfce: [], nfcom: [], nfse: [] };
  const errors: string[] = [];

  for (let i = 0; i < xmlFiles.length; i++) {
    const zipEntry = xmlFiles[i];
    onProgress?.(i + 1, total, `Processando ${zipEntry.name}...`);

    try {
      const content = await zipEntry.async('string');
      const doc = new DOMParser().parseFromString(content, 'text/xml');
      const module = detectFiscalDocument(doc);
      if (!modules.includes(module)) throw new Error('Tipo de documento fora do escopo deste relatório.');
      const nota = parseXML(content, module);
      if (nota) {
        notas.push(nota);
        byModule[module].push(nota);
      }
    } catch (err) {
      errors.push(`${zipEntry.name}: ${(err as Error).message}`);
    }

    await new Promise(resolve => setTimeout(resolve, 10));
  }

  return {
    notas,
    byModule,
    errors,
    totalFiles: total,
    processedFiles: notas.length,
  };
}

export function parseXML(xmlContent: string, module: FiscalModule): NotaFiscal | null {
  switch (module) {
    case 'nfe':
      return parseNFE(xmlContent);
    case 'nfce':
      return parseNFCE(xmlContent);
    case 'nfcom':
      return parseNFCOM(xmlContent);
    case 'nfse':
      return parseNFSE(xmlContent);
    default:
      throw new Error(`Modulo nao suportado: ${module}`);
  }
}

export async function processXmlFile(file: File, module: FiscalModule): Promise<NotaFiscal> {
  const content = await file.text();
  const actual = detectFiscalDocument(new DOMParser().parseFromString(content, 'text/xml'));
  if (actual !== module) throw new Error('Este XML pertence a outro tipo de nota. Troque o módulo fiscal para visualizar.');
  const nota = parseXML(content, module);
  if (!nota) {
    throw new Error('Nao foi possivel processar o XML');
  }
  return nota;
}

export async function processMultipleXmls(
  files: File[],
  module: FiscalModule,
  onProgress?: (current: number, total: number, message: string) => void
): Promise<ProcessResult> {
  const notas: NotaFiscal[] = [];
  const errors: string[] = [];
  const total = files.length;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i + 1, total, `Processando ${file.name}...`);

    try {
      const content = await file.text();
      const nota = parseXML(content, module);
      if (nota) {
        notas.push(nota);
      }
    } catch (err) {
      errors.push(`${file.name}: ${(err as Error).message}`);
    }

    await new Promise(resolve => setTimeout(resolve, 10));
  }

  return {
    notas,
    errors,
    totalFiles: total,
    processedFiles: notas.length,
  };
}
