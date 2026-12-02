import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { segmentPrintedLines, splitLongBand } from './line-segmentation';
import type { LocalOcr } from './ia-setup';
import type { AiProgress } from './types';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
export async function readStatementPdf(file: File, ocr: LocalOcr, progress: (value: AiProgress) => void, signal: AbortSignal, forceOcr = false) {
  if (file.size > 50 * 1024 * 1024) throw new Error('PDF maior que 50 MB. Divida o arquivo para reduzir o uso de memória.');
  const data = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(data.subarray(0, 1024)).indexOf('%PDF-') < 0) throw new Error('O arquivo selecionado não é um PDF reconhecível.');
  const loading = getDocument({ data, isEvalSupported: false, useSystemFonts: true });
  const abort = () => { void loading.destroy(); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 100) throw new Error('Este processamento local aceita até 100 páginas por vez. Divida o PDF.');
    const text: string[] = [];
    for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(pageIndex);
      const content = await page.getTextContent();
      const items = content.items.filter((item) => 'str' in item).sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
      const lines: { y: number; parts: { x: number; str: string }[] }[] = [];
      for (const item of items) {
        let line = lines.at(-1);
        if (!line || Math.abs(line.y - item.transform[5]) > 3) { line = { y: item.transform[5], parts: [] }; lines.push(line); }
        line.parts.push({ x: item.transform[4], str: item.str });
      }
      const native = lines.map((line) => line.parts.sort((a, b) => a.x - b.x).map((part) => part.str).join(' ')).join('\n');
      if (!forceOcr && native.replace(/\s/g, '').length >= 20) {
        text.push(native); progress({ message: `Página ${pageIndex}/${pdf.numPages}: texto do PDF extraído localmente.`, percent: Math.round(pageIndex * 100 / pdf.numPages) });
      } else {
        const original = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1600 / original.width, Math.sqrt(4000000 / (original.width * original.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        try {
          await page.render({ canvas, canvasContext: context, viewport, background: '#ffffff' }).promise;
          const bands = segmentPrintedLines(context.getImageData(0, 0, canvas.width, canvas.height));
          if (!bands.length || bands.length > 300) throw new Error(`Não foi possível separar as linhas da página ${pageIndex}. Confira orientação e qualidade da digitalização.`);
          for (const [index, band] of bands.entries()) {
            const words: string[] = [];
            for (const piece of splitLongBand(canvas, band)) {
              signal.throwIfAborted();
              words.push(await ocr.recognize(context.getImageData(piece.x, piece.y, piece.width, piece.height)));
            }
            text.push(words.join(' '));
            progress({ message: `OCR local — página ${pageIndex}/${pdf.numPages}, linha ${index + 1}/${bands.length}`, percent: Math.round(((pageIndex - 1) + (index + 1) / bands.length) * 100 / pdf.numPages) });
          }
        } finally { canvas.width = 0; canvas.height = 0; }
      }
      page.cleanup();
    }
    return text.join('\n');
  } catch (error) {
    if (signal.aborted) throw new Error('Leitura cancelada.');
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('PDF protegido por senha. Abra e salve uma cópia autorizada sem senha antes de importar.');
    throw error;
  } finally { signal.removeEventListener('abort', abort); await loading.destroy(); }
}
