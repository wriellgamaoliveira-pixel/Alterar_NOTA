import wasmUrl from 'node-unrar-js/esm/js/unrar.wasm?url';
import { createExtractorFromData } from 'node-unrar-js/esm/index.esm';

let wasm: ArrayBuffer | undefined;

export async function rarXmlFiles(file: File) {
  if (!wasm) {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error('Não foi possível carregar o leitor RAR.');
    wasm = await response.arrayBuffer();
  }
  const data = await file.arrayBuffer();
  const extractor = await createExtractorFromData({ wasmBinary: wasm, data });
  const list = extractor.getFileList();
  const headers = [...list.fileHeaders];
  if (list.arcHeader.flags.volume) throw new Error('RAR dividido em partes. Extraia os XMLs primeiro.');
  if (headers.some(h => h.flags.encrypted)) throw new Error('RAR protegido por senha. Extraia os XMLs primeiro.');
  if (headers.reduce((size,h) => size + h.unpSize, 0) > 256 * 1024 ** 2)
    throw new Error('RAR acima de 256 MB descompactados. Divida a seleção.');
  const entries = extractor.extract({ files: h => !h.flags.directory && /\.xml$/i.test(h.name) });
  const files: File[] = [];
  for (const entry of entries.files) {
    if (entry.extraction) files.push(new File([new Uint8Array(entry.extraction)], entry.fileHeader.name));
  }
  return files;
}
