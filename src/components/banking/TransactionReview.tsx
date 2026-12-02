import type { BankAccount, BankTransaction } from '@/services/banking/types';
import { useId, useState } from 'react';
import { BANK_OPTIONS } from '@/services/banking/statement-metadata';
import { transactionIssues } from '@/services/banking/ofx-writer';

interface Props {
  account: BankAccount; onAccount: (value: BankAccount) => void;
  rows: BankTransaction[]; onRows: (rows: BankTransaction[]) => void; disabled: boolean;
  companies?: {id:string;cnpj:string;nome:string;razaoSocial?:string}[];
  statementLoaded?: boolean;
}
export default function TransactionReview({ account, onAccount, rows, onRows, disabled, companies=[],statementLoaded=false }: Props) {
  const banksId=useId();
  const [pageIndex,setPage]=useState(0),[pageSize,setPageSize]=useState(50),[onlyPending,setOnlyPending]=useState(false);
  const displayed=rows.map((row,index)=>({row,index})).filter(({row})=>!onlyPending||!row.confirmed);
  const showLot=rows.some(row=>row.lotId!==undefined);
  const pages=Math.max(1,Math.ceil(displayed.length/pageSize)); const page=Math.min(pageIndex,pages-1);
  function update(id: string, values: Partial<BankTransaction>) {
    onRows(rows.map((row) => row.id === id ? { ...row, ...values, automatic:values.confirmed===undefined?false:row.automatic, confirmed: values.confirmed ?? false } : row));
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="bk-label">Banco (3 dígitos)<input className="bk-input" list={banksId} placeholder="Qual é o banco deste extrato?" maxLength={3} inputMode="numeric" value={account.bankId} onChange={(event) => onAccount({ ...account, bankId: event.target.value })} /><datalist id={banksId}>{BANK_OPTIONS.map(([code,name])=><option key={code} value={code}>{name}</option>)}</datalist></label>
      <label className="bk-label">Agência<input className="bk-input" value={account.branchId} onChange={(event) => onAccount({ ...account, branchId: event.target.value })} /></label>
      <label className="bk-label">Conta<input className="bk-input" value={account.accountId} onChange={(event) => onAccount({ ...account, accountId: event.target.value })} /></label>
      <label className="bk-label">Tipo de conta<select className="bk-input" value={account.type} onChange={(event) => onAccount({ ...account, type: event.target.value as BankAccount['type'] })}><option value="CHECKING">Conta corrente</option><option value="SAVINGS">Poupança</option></select></label>
      <label className="bk-label">Saldo final real (R$)<input className="bk-input" placeholder="Ex.: -123,45 ou 0,00" value={account.closingBalance} onChange={(event) => onAccount({ ...account, closingBalance: event.target.value })} /></label>
      <label className="bk-label">Data do saldo final<input type="date" className="bk-input" value={account.balanceDate} onChange={(event) => onAccount({ ...account, balanceDate: event.target.value })} /></label>
      {!!companies.length&&<label className="bk-label">Empresa cadastrada<select className="bk-input" value={account.companyId||''} onChange={event=>{const company=companies.find(company=>company.id===event.target.value);onAccount({...account,companyId:company?.id,holderName:company?(company.razaoSocial||company.nome):account.holderName,holderTaxId:company?.cnpj||account.holderTaxId});}}><option value="">Selecione a empresa, se necessário</option>{companies.map(company=><option key={company.id} value={company.id}>{company.razaoSocial||company.nome}</option>)}</select></label>}
      <label className="bk-label">Empresa / titular do extrato<input className="bk-input" placeholder="De qual empresa ou titular é este extrato?" value={account.holderName||''} onChange={event=>onAccount({...account,holderName:event.target.value,companyId:undefined})} /></label>
      <label className="bk-label">CNPJ do titular (opcional)<input className="bk-input" placeholder="Preencha apenas se conhecido" value={account.holderTaxId||''} onChange={event=>onAccount({...account,holderTaxId:event.target.value,companyId:undefined})} /></label>
    </div>
    {(statementLoaded||rows.length>0)&&(!account.bankId||!account.accountId||!account.holderName)&&<p className="text-sm text-amber-200">{!account.bankId?'Qual é o banco? Não foi identificado com segurança. ':''}{!account.accountId?'Informe agência e conta, ausentes na leitura. ':''}{!account.holderName?'Qual empresa/titular está importando este extrato? Selecione o cadastro ou informe acima.':''}</p>}
    <p className="text-xs text-slate-400">Sem CNPJ no documento, utilize o cadastro da empresa ou informe o titular. CNPJ de favorecido de Pix não é usado como titular da conta. O CNPJ é opcional no OFX.</p>
    <p className="text-xs text-amber-200">Confira as linhas pendentes. O OCR pode confundir datas, sinais e valores. Linhas com identificação segura podem ser confirmadas juntas; edições retiram a confirmação da linha.</p>
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300"><label className="flex items-center gap-2"><input type="checkbox" checked={onlyPending} onChange={event=>{setOnlyPending(event.target.checked);setPage(0);}}/>Mostrar somente pendentes</label><label className="flex items-center gap-2">Linhas por página<select aria-label="Linhas por página" className="bk-input w-24" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(0);}}>{[50,100,200,500].map(size=><option key={size}>{size}</option>)}</select></label><span>Lista paginada. O OFX utiliza todos os lançamentos da prévia.</span></div>
    <div className="overflow-x-auto"><table className="bk-table min-w-[1100px]"><thead><tr><th>Conferida</th><th>Data</th><th>Histórico</th><th>DOC / Documento</th>{showLot&&<th>Lote</th>}<th>Valor (R$)</th><th>Crédito / débito</th><th>Ação</th></tr></thead><tbody>{displayed.slice(page*pageSize,(page+1)*pageSize).map(({row,index}) => {
      const issues=transactionIssues(row);
      return <tr key={row.id} className={issues.length?'bg-orange-500/10':undefined}>
      <td><input aria-label={`Conferir linha ${index + 1}`} type="checkbox" checked={row.confirmed} onChange={(event) => update(row.id, { confirmed: event.target.checked })} /></td>
      <td><input aria-label={`Data linha ${index + 1}`} aria-invalid={issues.includes('date')} type="date" className="bk-input min-w-36" value={row.date} onChange={(event) => update(row.id, { date: event.target.value })} /></td>
      <td><input aria-label={`Histórico linha ${index + 1}`} aria-invalid={issues.includes('description')} className="bk-input min-w-64" value={row.description} onChange={(event) => update(row.id, { description: event.target.value })} /><details className="mt-1 whitespace-normal text-xs text-slate-400"><summary>Texto de origem / observação</summary><p>{row.source || 'Linha manual'}</p>{row.evidence&&<p className="text-sky-200">{row.evidence}</p>}{row.warning && <p className="text-amber-200">{row.warning}</p>}</details>{issues.length>0&&<p className="mt-1 text-xs text-orange-200">Corrija: {issues.map(issue=>({date:'data',description:'histórico',amount:'valor',direction:'crédito/débito'})[issue]).join(', ')}.</p>}</td>
      <td><input aria-label={`Documento linha ${index + 1}`} className="bk-input min-w-36" placeholder="Não informado" value={row.documentId||''} onChange={event=>update(row.id,{documentId:event.target.value})}/></td>
      {showLot&&<td><input aria-label={`Lote linha ${index + 1}`} className="bk-input min-w-28" placeholder="Não informado" value={row.lotId||''} onChange={event=>update(row.id,{lotId:event.target.value})}/></td>}
      <td><input aria-label={`Valor linha ${index + 1}`} aria-invalid={issues.includes('amount')} className="bk-input min-w-28" value={row.amount} onChange={(event) => update(row.id, { amount: event.target.value })} /></td>
      <td><select aria-label={`Tipo linha ${index + 1}`} aria-invalid={issues.includes('direction')} className="bk-input min-w-36" value={row.direction} onChange={(event) => update(row.id, { direction: event.target.value as BankTransaction['direction'] })}><option value="">Conferir sinal</option><option value="credit">Crédito / entrada</option><option value="debit">Débito / saída</option></select></td>
      <td><button type="button" className="bk-button-secondary text-xs" onClick={() => onRows(rows.filter((value) => value.id !== row.id))}>Remover</button></td>
    </tr>;})}{!displayed.length && <tr><td colSpan={showLot?8:7} className="py-8 text-center text-slate-500">{rows.length?'Nenhuma linha pendente.':'As movimentações aparecerão após a leitura ou inclusão manual.'}</td></tr>}</tbody></table></div>
    <div className="flex items-center gap-3 text-xs text-slate-300"><button className="bk-button-secondary" disabled={!page} onClick={()=>setPage(page-1)}>Anterior</button><span>Página {page+1} de {pages}</span><button className="bk-button-secondary" disabled={page+1>=pages} onClick={()=>setPage(page+1)}>Próxima</button></div>
    <button type="button" className="bk-button-secondary" onClick={() => onRows([...rows, { id: crypto.randomUUID(), date: '', description: '', amount: '', direction: '', confirmed: false, source: '' }])}>Adicionar linha de conferência</button>
  </fieldset>;
}
