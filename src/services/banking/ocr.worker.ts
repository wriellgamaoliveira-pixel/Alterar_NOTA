import wasmUrl from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import wasmModuleUrl from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs?url';

const MODEL = 'Xenova/trocr-small-printed';
const REVISION = '56c1626ea0b4aab378f3228235be2e824d4256bd';
let recognize: ((data: Uint8ClampedArray, width: number, height: number) => Promise<string>) | undefined;
let initialization: Promise<void> | undefined;

async function initialize(id: number) {
  const { env, pipeline, RawImage } = await import('@huggingface/transformers');
  const cache = await caches.open('portal-fiscal-ocr-v1');
  env.allowLocalModels = false; env.useFSCache = false; env.useBrowserCache = false;
  env.useCustomCache = true;
  env.customCache = {
    match: (request: RequestInfo | URL) => cache.match(request),
    put: async (request: RequestInfo | URL, response: Response) => { await cache.put(request, response.clone()); },
  };
  const wasmRequest = new URL(wasmUrl, self.location.href).href;
  let wasm = await cache.match(wasmRequest);
  if (!wasm) {
    wasm = await fetch(wasmRequest);
    if (!wasm.ok) throw new Error('Falha ao baixar o runtime WASM.');
    await cache.put(wasmRequest, wasm.clone());
  }
  const wasmEnv = env.backends.onnx.wasm;
  if (!wasmEnv) throw new Error('Runtime WASM indisponível.');
  wasmEnv.numThreads = 1;
  wasmEnv.proxy = false;
  // Keep the Emscripten loader and binary on the same pinned runtime version.
  wasmEnv.wasmPaths = { mjs: new URL(wasmModuleUrl, self.location.href).href, wasm: wasmRequest };
  wasmEnv.wasmBinary = new Uint8Array(await wasm.arrayBuffer());
  const reported = new Map<string, number>();
  const engine = await pipeline('image-to-text', MODEL, { device: 'wasm', dtype: 'q8', revision: REVISION,
    progress_callback: (event) => {
      if (event.status === 'progress') {
        const percent = Math.round(event.progress);
        if (reported.get(event.file) === percent) return;
        reported.set(event.file, percent);
        self.postMessage({ id, progress: { message: `Preparando IA: ${event.file}`, percent } });
      }
    },
  });
  recognize = async (data, width, height) => {
    const result = await engine(new RawImage(data, width, height, 4), { max_new_tokens: 96 });
    const first = Array.isArray(result[0]) ? result[0][0] : result[0];
    return first?.generated_text || '';
  };
}

self.onmessage = async ({ data }: MessageEvent<{ id: number; type: 'init' | 'recognize'; buffer?: ArrayBuffer; width?: number; height?: number }>) => {
  try {
    if (!initialization) initialization = initialize(data.id).catch((error) => { initialization = undefined; throw error; });
    await initialization;
    const text = data.type === 'recognize' && data.buffer && recognize ? await recognize(new Uint8ClampedArray(data.buffer), data.width!, data.height!) : '';
    self.postMessage({ id: data.id, result: text });
  } catch (error) {
    // Do not log PDF text, account details or model inputs.
    self.postMessage({ id: data.id, error: 'Não foi possível preparar ou executar o OCR. Verifique internet, espaço e memória disponíveis e tente novamente.', diagnostic: import.meta.env.DEV && error instanceof Error ? error.message.split('?')[0].slice(0, 400) : undefined });
  }
};
