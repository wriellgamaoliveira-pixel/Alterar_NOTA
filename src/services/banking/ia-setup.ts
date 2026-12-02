import type { AiProgress } from './types';
import { readBankValue, writeBankValue } from './db-manager';

export class LocalOcr {
  private worker = new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' });
  private nextId = 0;
  private pending = new Map<number, { resolve: (text: string) => void; reject: (error: Error) => void; timer?: ReturnType<typeof setTimeout>; arm: () => void }>();
  private closed = false;
  private progress: (progress: AiProgress) => void;
  get available() { return !this.closed; }
  constructor(progress: (progress: AiProgress) => void) {
    this.progress = progress;
    this.worker.onmessage = ({ data }) => {
      const call = this.pending.get(data.id); if (!call) return;
      if (data.progress) { call.arm(); this.progress(data.progress); return; }
      clearTimeout(call.timer);
      this.pending.delete(data.id);
      if (data.error) call.reject(new Error(data.error)); else call.resolve(data.result);
    };
    this.worker.onerror = () => this.dispose('A ferramenta de IA foi interrompida. Tente preparar novamente.');
  }
  private call(type: 'init' | 'recognize', payload: object = {}, transfer: Transferable[] = []) {
    if (this.closed) return Promise.reject(new Error('OCR encerrado. Prepare as ferramentas novamente.'));
    return new Promise<string>((resolve, reject) => {
      const id = ++this.nextId;
      const call = { resolve, reject, timer: undefined as ReturnType<typeof setTimeout> | undefined, arm: () => {} };
      call.arm = () => {
        clearTimeout(call.timer);
        call.timer = setTimeout(() => this.dispose('A IA ficou sem responder. Verifique a conexão e tente preparar novamente.'), 180000);
      };
      call.arm();
      this.pending.set(id, call);
      try { this.worker.postMessage({ id, type, ...payload }, transfer); }
      catch { this.dispose('Não foi possível enviar a imagem ao OCR local. Prepare novamente.'); }
    });
  }
  async setup() {
    if (!window.isSecureContext || !('caches' in window) || !('indexedDB' in window)) throw new Error('Use um navegador atualizado em HTTPS com armazenamento local permitido.');
    const previous = await readBankValue<boolean>('ai-ready-v1');
    this.progress({ message: previous ? 'Carregando ferramentas de IA do cache local...' : 'Configurando banco de dados local e preparando ferramentas de IA... (isso pode levar alguns minutos na primeira vez)' });
    await this.call('init');
    await writeBankValue('ai-ready-v1', true);
    this.progress({ message: '✅ Sistema configurado e pronto para uso!' });
  }
  recognize(image: ImageData) {
    return this.call('recognize', { buffer: image.data.buffer, width: image.width, height: image.height }, [image.data.buffer]);
  }
  dispose(message = 'Operação cancelada.') {
    this.closed = true; this.worker.terminate();
    this.pending.forEach((call) => { clearTimeout(call.timer); call.reject(new Error(message)); }); this.pending.clear();
  }
}
