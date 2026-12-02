import type { BankTransaction, StatementCheck } from '@/services/banking/types';
import { signedCents } from '@/services/banking/statement-values';

interface Props { rows: BankTransaction[]; check?: StatementCheck; layout: string; disabled: boolean; onConfirm: () => void }
export default function StatementSummary({rows,check,layout,disabled,onConfirm}:Props) {
  const format=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const credits=rows.filter(row=>row.direction==='credit').reduce((sum,row)=>sum+signedCents(row),0);
  const debits=rows.filter(row=>row.direction==='debit').reduce((sum,row)=>sum-signedCents(row),0);
  const eligible=rows.filter(row=>row.automatic&&!row.warning&&!row.confirmed).length;
  const pending=rows.filter(row=>!row.confirmed).length;
  return <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 text-sm text-slate-200">
    <p className="font-semibold text-sky-200">{layout} · {rows.length} lançamento(s) · {pending} pendente(s)</p>
    <p>Créditos: {format(credits)} · Débitos: {format(debits)} · Resultado: {format(credits-debits)}</p>
    <p className={check?.status==='mismatch'?'text-orange-200':'text-slate-300'}>{check?.message||'Prévia alterada. A conciliação da leitura original não valida as alterações; confira as linhas editadas.'}</p>
    {!!eligible&&check&&check.status!=='mismatch'&&<button disabled={disabled} type="button" className="bk-button-secondary" onClick={onConfirm}>Confirmar {eligible} lançamento(s) com identificação segura</button>}
    <p className="text-xs text-slate-400">Linhas digitais com sinal/coluna inequívoca e saldos conciliados são conferidas automaticamente. OCR, conflitos e edições continuam sujeitos à revisão. Para registrar sua conferência de todo o lote, use “Marcar todas como conferidas” ao lado de salvar e confirme o aviso. Campos inválidos continuam pendentes.</p>
  </div>;
}
