import type { PDFPageProxy } from 'pdfjs-dist';
import { segmentPrintedLines, splitLongBand } from './line-segmentation';
import type { LocalOcr } from './ia-setup';
import type { AiProgress } from './types';

// Some otherwise digital statements embed the issuer/CNPJ header as an image.
// OCR only that header gap, not the financial table already extracted as text.
export async function readImageHeader(page: PDFPageProxy, firstTextBaseline: number, ocr: LocalOcr, progress: (value: AiProgress) => void, signal: AbortSignal) {
  const original = page.getViewport({ scale:1 });
  const gap = original.height - firstTextBaseline - 12;
  if (gap < 80 || gap > original.height * 0.35) return '';
  const scale = Math.min(2,1600/original.width);
  const viewport = page.getViewport({scale});
  const canvas=document.createElement('canvas'); canvas.width=Math.ceil(viewport.width); canvas.height=Math.ceil(gap*scale);
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if (!context) return '';
  try {
    progress({message:'Lendo identificação do cabeçalho que está em imagem...'});
    await page.render({canvas,canvasContext:context,viewport,background:'#ffffff'}).promise;
    const bands=segmentPrintedLines(context.getImageData(0,0,canvas.width,canvas.height));
    if (bands.length>16) return '';
    const text:string[]=[];
    for (const band of bands) {
      const pieces:string[]=[];
      for (const piece of splitLongBand(canvas,band)) {
        signal.throwIfAborted(); pieces.push(await ocr.recognize(context.getImageData(piece.x,piece.y,piece.width,piece.height)));
      }
      text.push(pieces.join(' '));
    }
    return text.join('\n');
  } finally { canvas.width=0;canvas.height=0; }
}
