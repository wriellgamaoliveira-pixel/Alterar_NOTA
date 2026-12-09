import ReportGrid from '@/components/shared/ReportGrid';
import { amountToCents } from '@/services/banking/statement-parser';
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
  const [onlyPending, setOnlyPending] = useState(false);
  const displayed = rows.map((row,index) => ({...row, line: index + 1, issues: transactionIssues(row)}))
    .filter(row => !onlyPending || !row.confirmed);
  const showLot = rows.some(row => row.lotId !== undefined);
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
    <ReportGrid report={'banco-conferencia-' + (account.companyId || 'sessao')} title="Conferência do extrato"
      rows={displayed} rowKey={row => row.id} pageSizeLabel="Linhas por página"
      emptyMessage={rows.length ? 'Nenhuma linha pendente.' : 'As movimentações aparecerão após a leitura ou inclusão manual.'}
      toolbar={<><label className="flex items-center gap-2">
        <input type="checkbox" checked={onlyPending} onChange={event => setOnlyPending(event.target.checked)} />Mostrar somente pendentes</label>
        <span>O OFX utiliza todos os lançamentos da prévia.</span></>}
      columns={[
        { id:'checked', label:'Conferida', value:row => row.confirmed ? 'Sim' : 'Não', width:100, render:row =>
          <input aria-label={'Conferir linha ' + row.line} type="checkbox" checked={row.confirmed} onChange={event => update(row.id, {confirmed:event.target.checked})} /> },
        { id:'date', label:'Data', value:row => row.date, kind:'date', width:150, render:row =>
          <input aria-label={'Data linha ' + row.line} aria-invalid={row.issues.includes('date')} type="date" className="bk-input portal-grid-editor"
            value={row.date} onChange={event => update(row.id, {date:event.target.value})} /> },
        { id:'history', label:'Histórico', value:row => row.description, width:255, render:row =>
          <input aria-label={'Histórico linha ' + row.line} aria-invalid={row.issues.includes('description')} className="bk-input portal-grid-editor"
            value={row.description} onChange={event => update(row.id, {description:event.target.value})} /> },
        { id:'doc', label:'DOC / Documento', value:row => row.documentId, width:155, render:row =>
          <input aria-label={'Documento linha ' + row.line} className="bk-input portal-grid-editor" placeholder="Não informado"
            value={row.documentId || ''} onChange={event => update(row.id, {documentId:event.target.value})} /> },
        ...(showLot ? [{ id:'lot', label:'Lote', value:(row: typeof displayed[number]) => row.lotId, width:125, render:(row: typeof displayed[number]) =>
          <input aria-label={'Lote linha ' + row.line} className="bk-input portal-grid-editor" placeholder="Não informado"
            value={row.lotId || ''} onChange={event => update(row.id, {lotId:event.target.value})} /> }] : []),
        { id:'amount', label:'Valor (R$)', kind:'currency', width:175, aggregate:'sum', value:row => {
          const cents = amountToCents(row.amount);
          return cents === null ? undefined : cents / 100;
        }, render:row => <input aria-label={'Valor linha ' + row.line} aria-invalid={row.issues.includes('amount')} className="bk-input portal-grid-editor"
          value={row.amount} onChange={event => update(row.id, {amount:event.target.value})} /> },
        { id:'direction', label:'Crédito / débito', width:165, value:row => row.direction === 'credit' ? 'Crédito / entrada' : row.direction === 'debit' ? 'Débito / saída' : 'Conferir sinal',
          render:row => <select aria-label={'Tipo linha ' + row.line} aria-invalid={row.issues.includes('direction')} className="bk-input portal-grid-editor"
            value={row.direction} onChange={event => update(row.id, {direction:event.target.value as BankTransaction['direction']})}>
            <option value="">Conferir sinal</option><option value="credit">Crédito / entrada</option><option value="debit">Débito / saída</option>
          </select> },
        { id:'action', label:'Ação', action:true, value:() => '', render:row =>
          <button type="button" onClick={() => onRows(rows.filter(value => value.id !== row.id))}>Remover</button> },
      ]}
      details={row => <div className="space-y-1">
        <p className="font-semibold">Texto de origem / observação</p><p>{row.source || 'Linha manual'}</p>
        {row.evidence && <p className="text-sky-200">{row.evidence}</p>}
        {row.warning && <p className="text-amber-200">{row.warning}</p>}
        {row.issues.length > 0 && <p className="text-orange-200">Corrija: {row.issues.map(issue => ({date:'data',description:'histórico',amount:'valor',direction:'crédito/débito'})[issue]).join(', ')}.</p>}
      </div>} />
    <button type="button" className="bk-button-secondary" onClick={() => onRows([...rows, { id: crypto.randomUUID(), date: '', description: '', amount: '', direction: '', confirmed: false, source: '' }])}>Adicionar linha de conferência</button>
  </fieldset>;
}
