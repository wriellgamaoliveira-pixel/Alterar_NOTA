import {useState} from 'react';
import {useBK} from '@/context/BKContext';
import {cloudClient,type CloudPreview} from '@/services/cloud/api';
import {sanitizeCloudDocument} from '../../../shared/cloud-bk.mjs';
import {localCloudPreview,localFingerprint} from '@/services/cloud/localMerge';
import type {BKDocument} from '@/types/bk';

interface LocalPreview {fingerprint:string;incoming:BKDocument[];preview:ReturnType<typeof localCloudPreview>}
export default function CloudTransfers({requestId}:{requestId:string}) {
  const {documents,applyCloudDocuments,storageBusy,storageReady}=useBK();
  const [selected,setSelected]=useState<string[]>([]),[search,setSearch]=useState(''),[page,setPage]=useState(0),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [preview,setPreview]=useState<CloudPreview>(),[batch,setBatch]=useState<BKDocument[]>([]),[local,setLocal]=useState<LocalPreview>();
  const filtered=documents.filter(document=>`${document.number} ${document.issuerName} ${document.accessKey}`.toLowerCase().includes(search.toLowerCase()));
  const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/50)-1));
  const run=async(action:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await action();}catch(error){setMessage(error instanceof Error?error.message:'Não foi possível concluir.');}finally{setBusy(false);}};
  function selectAll(){if(filtered.length>2000){setMessage('Refine a busca para selecionar no máximo 2.000 notas por envio. Nenhuma seleção foi cortada.');return;}setSelected(filtered.map(document=>document.id));setPreview(undefined);}
  return <section className="space-y-4 rounded-xl border border-slate-700 p-4">
    <h3 className="font-semibold text-white">Sincronização manual do BK</h3>
    <p className="text-sm text-slate-400">Somente as notas selecionadas: identificação fiscal, emitente/destinatário, itens básicos, valores, pesos, referências, identificação de embarque e eventos. XML/PDF, caminhos de pasta, cadastros mestres, configuração CFOP, endereços, informações adicionais e detalhes tributários brutos dos itens permanecem locais. Recursos que dependem desses detalhes continuam exigindo o original. Unidades são reconhecidas pelo CNPJ no cadastro local, sem criar cadastros.</p>
    <label className="bk-label">Buscar notas locais<input className="bk-input" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}}/></label>
    <div className="flex flex-wrap gap-2"><button disabled={busy} className="bk-button-secondary" onClick={selectAll}>Selecionar filtradas</button><button disabled={busy} className="bk-button-secondary" onClick={()=>{setSelected([]);setPreview(undefined);}}>Limpar seleção</button><span className="text-sm text-slate-300">{selected.length} selecionada(s)</span></div>
    <div className="max-h-72 overflow-auto"><table className="bk-table"><thead><tr><th>Selecionar</th><th>Nota</th><th>Emitente</th><th>Emissão</th></tr></thead><tbody>{filtered.slice(currentPage*50,(currentPage+1)*50).map(document=><tr key={document.id}><td><input aria-label={`Enviar nota ${document.number}`} type="checkbox" disabled={busy} checked={selected.includes(document.id)} onChange={event=>{setSelected(ids=>event.target.checked?[...ids,document.id]:ids.filter(id=>id!==document.id));setPreview(undefined);}}/></td><td>{document.number}</td><td>{document.issuerName}</td><td>{document.issueDate.slice(0,10)}</td></tr>)}</tbody></table></div>
    <div className="flex items-center gap-3 text-xs text-slate-300"><button className="bk-button-secondary" disabled={!currentPage||busy} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage+1} de {Math.max(1,Math.ceil(filtered.length/50))}</span><button className="bk-button-secondary" disabled={busy||(currentPage+1)*50>=filtered.length} onClick={()=>setPage(currentPage+1)}>Próxima</button></div>
    <label className="flex items-start gap-2 text-sm text-slate-300"><input type="checkbox" checked={consent} disabled={busy} onChange={event=>setConsent(event.target.checked)}/>Autorizo enviar os dados estruturados selecionados à API da minha empresa para gerar a prévia. Nada será gravado no banco da empresa até minha confirmação.</label>
    <div className="flex flex-wrap gap-2">
      <button disabled={busy||!consent||!selected.length||storageBusy||!storageReady} className="bk-button" onClick={()=>void run(async()=>{
        const next=documents.filter(document=>selected.includes(document.id)).map(sanitizeCloudDocument);if(next.length>2000)throw new Error('Selecione até 2.000 notas por envio.');
        const result=await cloudClient.preview(requestId,next);setBatch(next);setPreview(result);setLocal(undefined);
      })}>Gerar prévia de envio</button>
      <button disabled={busy||storageBusy||!storageReady} className="bk-button-secondary" onClick={()=>void run(async()=>{
        const incoming=await cloudClient.documents(requestId);setLocal({incoming,fingerprint:localFingerprint(documents),preview:localCloudPreview(documents,incoming)});setPreview(undefined);
      })}>Consultar nuvem e preparar importação local</button>
    </div>
    {preview&&<div className="space-y-2 rounded-lg bg-slate-950/50 p-3 text-sm text-slate-300"><h4 className="font-semibold text-white">Prévia: local → nuvem</h4><Counts value={preview.counts}/><p>Conflitos serão ignorados; a versão do destino será preservada.</p><PreviewRows items={preview.items}/><button disabled={busy||!consent} className="bk-button" onClick={()=>void run(async()=>{
      if(!window.confirm('Gravar as notas novas e eventos desta prévia no banco em nuvem? Conflitos não serão sobrescritos.'))return;
      const result=await cloudClient.commit(requestId,batch,preview);setPreview(undefined);setMessage(`Gravação confirmada: ${result.counts.new} nova(s), ${result.counts.history} histórico(s), ${result.counts.conflict} conflito(s) preservados.`);
    })}>Confirmar gravação na nuvem</button></div>}
    {local&&<div className="space-y-2 rounded-lg bg-slate-950/50 p-3 text-sm text-slate-300"><h4 className="font-semibold text-white">Prévia: nuvem → cópia local</h4><Counts value={local.preview.counts}/><p>Não substitui cadastros, configuração nem XMLs locais. Conflitos permanecem na versão local.</p><PreviewRows items={local.preview.items}/><button disabled={busy||storageBusy} className="bk-button" onClick={()=>void run(async()=>{
      if(!window.confirm('Adicionar as notas novas e eventos ao BK local conforme esta prévia? Registros locais em conflito serão preservados.'))return;
      const result=await applyCloudDocuments(local.fingerprint,local.incoming);setLocal(undefined);setMessage(result);
    })}>Confirmar importação no BK local</button></div>}
    {message&&<p role="status" className="text-sm text-amber-200">{message}</p>}
    <p className="text-xs text-slate-500">O BK local continua sendo a cópia de trabalho. Alterações, exclusões e novas notas locais não são enviadas automaticamente. Saia da conta ou use o modo local a qualquer momento.</p>
  </section>;
}
function Counts({value}:{value:CloudPreview['counts']}){return <p>Novas: {value.new} · Históricos: {value.history} · Já registradas: {value.same} · Conflitos: {value.conflict}</p>;}
function PreviewRows({items}:{items:CloudPreview['items']}){return <div className="max-h-56 overflow-auto"><table className="bk-table"><thead><tr><th>Nota</th><th>Resultado</th></tr></thead><tbody>{items.map((item,index)=><tr key={`${item.key}-${index}`}><td>{item.number}</td><td>{item.reason}</td></tr>)}</tbody></table></div>;}
