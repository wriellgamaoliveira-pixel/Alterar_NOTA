import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {cloudClient,CLOUD_LABELS,type CloudRequest,type CloudSession} from '@/services/cloud/api';
import CloudTransfers from './CloudTransfers';
export default function CloudStorage() {
  const [session,setSession]=useState<CloudSession>(),[request,setRequest]=useState<CloudRequest|null>(),[mode,setMode]=useState<'local'|'cloud'>('local');
  const [companyName,setName]=useState(''),[cnpj,setCnpj]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const run=async(action:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await action();}catch(error){setMessage(error instanceof Error?error.message:'Nuvem indisponível.');}finally{setBusy(false);}};
  useEffect(()=>{if(!session)return;let active=true;const timer=setInterval(()=>{cloudClient.mine().then(value=>{if(active)setRequest(value);}).catch(()=>{if(active)setMessage('Não foi possível atualizar a solicitação. Consulte novamente; o modo local está preservado.');});},30000);return()=>{active=false;clearInterval(timer);};},[session]);
  return <section className="space-y-4 rounded-2xl border border-sky-500/30 bg-slate-900/70 p-5">
    <h2 className="text-xl font-bold text-white">Banco em nuvem</h2><p className="text-sm text-slate-400">Opcional. O armazenamento local é o padrão e continua disponível durante análise e criação. Pagamento e aprovação são conferidos pelo responsável.</p>
    <div className="flex flex-wrap gap-2"><button className="bk-button-secondary" aria-pressed={mode==='local'} onClick={()=>setMode('local')}>Usar armazenamento local</button><button disabled={busy||!cloudClient.base} className="bk-button" onClick={()=>void run(async()=>{const value=await cloudClient.session();setSession(value);setRequest(await cloudClient.mine());})}>Consultar minha solicitação / sessão</button>
      <button disabled={!cloudClient.base} className="bk-button-secondary" onClick={()=>cloudClient.login()}>{session?'Renovar sessão de nuvem':'Entrar na conta de nuvem'}</button></div>
    {!cloudClient.base&&<p role="status" className="text-sm text-amber-200">API de nuvem ainda não configurada. Nenhuma solicitação ou transferência foi enviada. Use o modo local.</p>}
    {session&&<><p className="text-xs text-slate-400">Conta de nuvem autenticada. A licença do Portal continua sendo necessária.</p><button disabled={busy} className="bk-button-secondary" onClick={()=>void run(async()=>{await cloudClient.logout();setSession(undefined);setRequest(undefined);setMode('local');})}>Sair da conta de nuvem</button>{session.admin&&<Link className="ml-3 text-sm text-sky-300 underline" to="/admin/nuvem">Painel administrativo da nuvem</Link>}
      {request?<div className="space-y-2 text-sm text-slate-300"><p className="font-semibold text-sky-200">{CLOUD_LABELS[request.status]}</p><p>{request.companyName} · CNPJ {request.cnpj}</p>{request.reason&&<p>Motivo: {request.reason}</p>}{request.errorCode&&<p role="status">Criação interrompida ({request.errorCode}). O responsável deve reconciliar a operação; use o armazenamento local.</p>}{request.status==='available'&&<button className="bk-button" onClick={()=>setMode('cloud')}>Usar banco em nuvem com sincronização manual</button>}</div>:
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={event=>{event.preventDefault();void run(async()=>setRequest(await cloudClient.request(companyName,cnpj.replace(/\D/g,''))));}}><label className="bk-label">Empresa contratante<input required maxLength={200} className="bk-input" value={companyName} onChange={event=>setName(event.target.value)}/></label><label className="bk-label">CNPJ da contratante<input required className="bk-input" value={cnpj} onChange={event=>setCnpj(event.target.value)}/></label><button disabled={busy} className="bk-button">Solicitar banco em nuvem</button></form>}
    </>}
    {mode==='cloud'&&session&&request?.status==='available'&&<CloudTransfers requestId={request.id}/>}
    {message&&<p role="status" className="text-sm text-amber-200">{message}</p>}
  </section>;
}
