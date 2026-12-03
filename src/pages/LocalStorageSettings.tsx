import { useState } from 'react';
import { Database, Download, FolderOpen, RefreshCw, Upload } from 'lucide-react';
import { useBK } from '@/context/BKContext';
import CloudStorage from '@/components/cloud/CloudStorage';

export default function LocalStorageSettings() {
  const { folderName, autoSyncMinutes, lastSync, storageReady, storageBusy, storageError,
    selectStorageFolder, syncStorageFolder, exportPortableBackup, importPortableBackup, setAutoSyncMinutes } = useBK();
  const [syncMinutes, setSyncMinutes] = useState(autoSyncMinutes);
  const [message, setMessage] = useState('');

  async function run(action: () => Promise<string>) {
    try { setMessage(await action()); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível concluir a operação.'); }
  }

  return <div className="mx-auto max-w-6xl space-y-5 px-6 py-8">
    <h1 className="text-2xl font-bold text-white">Armazenamento e banco local</h1>
    <section className="rounded-2xl border border-sky-500/30 bg-slate-900/70 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><div className="flex items-center gap-2"><Database className="h-5 w-5 text-sky-400" /><h2 className="text-xl font-bold text-white">Armazenamento local</h2></div><p className="mt-1 text-sm text-slate-400">IndexedDB para velocidade e um arquivo portátil <strong className="text-slate-300">bk-documentos.json</strong> na pasta escolhida.</p></div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${storageError ? 'bg-red-300 text-slate-950' : storageReady ? 'bg-emerald-300 text-slate-950' : 'bg-amber-300 text-slate-950'}`}>{storageError ? 'Navegador incompatível' : storageReady ? 'IndexedDB pronto' : 'Inicializando…'}</span>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_220px]">
        <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-4"><p className="text-xs text-slate-500">Pasta configurada</p><p className="mt-1 font-semibold text-white">{folderName || 'Nenhuma pasta selecionada'}</p><p className="mt-1 text-xs text-slate-500">Última sincronização: {lastSync ? new Date(lastSync).toLocaleString('pt-BR') : 'ainda não realizada'}</p></div>
        <label className="bk-label">Pesquisar automaticamente a cada<input className="bk-input" type="number" min={1} max={1440} value={syncMinutes} onChange={(event) => setSyncMinutes(Number(event.target.value))} onBlur={() => setAutoSyncMinutes(syncMinutes)} /><span className="font-normal text-slate-500">minutos, enquanto a página estiver aberta</span></label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={storageBusy || Boolean(storageError)} onClick={() => void run(selectStorageFolder)} className="bk-button"><FolderOpen className="h-4 w-4" />Escolher pasta do BK</button>
        <button disabled={storageBusy || !folderName} onClick={() => void run(async () => (await syncStorageFolder(true)).message)} className="bk-button-secondary"><RefreshCw className={`h-4 w-4 ${storageBusy ? 'animate-spin' : ''}`} />Sincronizar agora</button>
        <button disabled={storageBusy || !folderName} onClick={() => void run(exportPortableBackup)} className="bk-button-secondary"><Download className="h-4 w-4" />Substituir backup na pasta</button>
        <button disabled={storageBusy || !folderName} onClick={() => void run(importPortableBackup)} className="bk-button-secondary"><Upload className="h-4 w-4" />Ler backup da pasta</button>
      </div>
      {storageError && <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{storageError}</p>}
      <p className="mt-4 text-xs leading-relaxed text-slate-500">Para usar em outro computador, copie a pasta com o arquivo <strong>bk-documentos.json</strong>, abra esta página no Chrome ou Edge e clique em “Escolher pasta do BK”. O arquivo será carregado para o IndexedDB daquele navegador.</p>
    </section>
    <CloudStorage/>
    {message && <div role="status" className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">{message}</div>}
  </div>;
}
