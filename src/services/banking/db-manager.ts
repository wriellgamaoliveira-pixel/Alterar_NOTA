import type { BankReview } from './types';
const DB_NAME = 'portal-fiscal-bank-ai';
const STORE = 'local';

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Não foi possível abrir o banco bancário local. Verifique as permissões de armazenamento.'));
    request.onblocked = () => reject(new Error('Feche outras abas antigas do Portal e tente novamente.'));
  });
}

export async function readBankValue<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readonly');
    const request = transaction.objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Falha na leitura do banco local.'));
    transaction.oncomplete = () => db.close();
    transaction.onabort = () => { db.close(); reject(new Error('Leitura local interrompida.')); };
  });
}

export async function writeBankValue(key: string, value: unknown) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(value, key);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onabort = () => { db.close(); reject(new Error('Falha ao gravar. Verifique o espaço disponível no navegador.')); };
    transaction.onerror = () => { db.close(); reject(new Error('Não foi possível salvar no banco local.')); };
  });
}
export const readReview = () => readBankValue<BankReview>('review');
export const saveReview = (review: BankReview) => writeBankValue('review', review);
