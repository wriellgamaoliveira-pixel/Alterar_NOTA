import { saveAs } from 'file-saver';
import type { BankAccount, BankReview, BankTransaction } from './types';
import { createOfx, validateOfx } from './ofx-writer';

type Writable = { write: (value: string) => Promise<void>; close: () => Promise<void>; abort: () => Promise<void> };
type SaveHandle = { createWritable: () => Promise<Writable> };
type PickerWindow = Window & { showSaveFilePicker?: (options: object) => Promise<SaveHandle> };

async function write(handle: SaveHandle, text: string) {
  const stream = await handle.createWritable();
  try { await stream.write(text); await stream.close(); }
  catch (error) { await stream.abort().catch(() => undefined); throw error; }
}
export async function saveOfx(account: BankAccount, rows: BankTransaction[]) {
  validateOfx(account, rows);
  // Invoke the picker directly from the user's click, before hashing FITIDs.
  const picker = (window as PickerWindow).showSaveFilePicker;
  const handle = picker ? await picker.call(window, { suggestedName: 'extrato-conferido.ofx', types: [{ description: 'Extrato OFX', accept: { 'application/x-ofx': ['.ofx'] } }] }) : undefined;
  const text = await createOfx(account, rows);
  if (handle) await write(handle, text);
  else saveAs(new Blob([text], { type: 'application/x-ofx;charset=utf-8' }), 'extrato-conferido.ofx');
  return handle ? 'OFX salvo no local escolhido.' : 'Download OFX solicitado. O navegador define a pasta de destino.';
}
export async function savePortableReview(review: BankReview) {
  if (!window.showDirectoryPicker) {
    saveAs(new Blob([JSON.stringify(review)], { type: 'application/json' }), 'rascunho-bancario.json');
    return 'Cópia portátil solicitada por download. O navegador define a pasta.';
  }
  const directory = await window.showDirectoryPicker({ mode: 'readwrite' });
  const name = 'rascunho-bancario.json';
  try {
    await directory.getFileHandle(name);
    if (!window.confirm('Já existe rascunho-bancario.json nesta pasta. Substituir esta cópia?')) return 'Cópia não substituída.';
  } catch (error) { if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error; }
  const handle = await directory.getFileHandle(name, { create: true });
  await write(handle as unknown as SaveHandle, JSON.stringify(review));
  return 'Cópia portátil salva. A localização interna do IndexedDB continua sendo gerenciada pelo navegador.';
}
