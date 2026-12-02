import type { BankAccount, BankTransaction } from '@/services/banking/types';

interface Props {
  account: BankAccount; onAccount: (value: BankAccount) => void;
  rows: BankTransaction[]; onRows: (rows: BankTransaction[]) => void; disabled: boolean;
}
export default function TransactionReview({ account, onAccount, rows, onRows, disabled }: Props) {
  function update(id: string, values: Partial<BankTransaction>) {
    onRows(rows.map((row) => row.id === id ? { ...row, ...values, confirmed: values.confirmed ?? false } : row));
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="bk-label">Banco (3 dígitos)<input className="bk-input" maxLength={3} inputMode="numeric" value={account.bankId} onChange={(event) => onAccount({ ...account, bankId: event.target.value })} /></label>
      <label className="bk-label">Agência<input className="bk-input" value={account.branchId} onChange={(event) => onAccount({ ...account, branchId: event.target.value })} /></label>
      <label className="bk-label">Conta<input className="bk-input" value={account.accountId} onChange={(event) => onAccount({ ...account, accountId: event.target.value })} /></label>
      <label className="bk-label">Tipo de conta<select className="bk-input" value={account.type} onChange={(event) => onAccount({ ...account, type: event.target.value as BankAccount['type'] })}><option value="CHECKING">Conta corrente</option><option value="SAVINGS">Poupança</option></select></label>
      <label className="bk-label">Saldo final real (R$)<input className="bk-input" placeholder="Ex.: -123,45 ou 0,00" value={account.closingBalance} onChange={(event) => onAccount({ ...account, closingBalance: event.target.value })} /></label>
      <label className="bk-label">Data do saldo final<input type="date" className="bk-input" value={account.balanceDate} onChange={(event) => onAccount({ ...account, balanceDate: event.target.value })} /></label>
    </div>
    <p className="text-xs text-amber-200">Compare as linhas com o PDF e marque cada uma como conferida. O OCR pode confundir datas, sinais e valores, mesmo quando parecem válidos. Datas sem ano usam o ano de referência. Remova saldos/cabeçalhos confundidos com lançamentos.</p>
    <div className="overflow-x-auto"><table className="bk-table min-w-[950px]"><thead><tr><th>Conferida</th><th>Data</th><th>Histórico</th><th>Valor (R$)</th><th>Crédito / débito</th><th>Ação</th></tr></thead><tbody>{rows.map((row, index) => <tr key={row.id}>
      <td><input aria-label={`Conferir linha ${index + 1}`} type="checkbox" checked={row.confirmed} onChange={(event) => update(row.id, { confirmed: event.target.checked })} /></td>
      <td><input aria-label={`Data linha ${index + 1}`} type="date" className="bk-input min-w-36" value={row.date} onChange={(event) => update(row.id, { date: event.target.value })} /></td>
      <td><input aria-label={`Histórico linha ${index + 1}`} className="bk-input min-w-64" value={row.description} onChange={(event) => update(row.id, { description: event.target.value })} /><details className="mt-1 whitespace-normal text-xs text-slate-400"><summary>Texto de origem / observação</summary><p>{row.source || 'Linha manual'}</p>{row.warning && <p className="text-amber-200">{row.warning}</p>}</details></td>
      <td><input aria-label={`Valor linha ${index + 1}`} className="bk-input min-w-28" value={row.amount} onChange={(event) => update(row.id, { amount: event.target.value })} /></td>
      <td><select aria-label={`Tipo linha ${index + 1}`} className="bk-input min-w-36" value={row.direction} onChange={(event) => update(row.id, { direction: event.target.value as BankTransaction['direction'] })}><option value="">Conferir sinal</option><option value="credit">Crédito / entrada</option><option value="debit">Débito / saída</option></select></td>
      <td><button type="button" className="bk-button-secondary text-xs" onClick={() => onRows(rows.filter((value) => value.id !== row.id))}>Remover</button></td>
    </tr>)}{!rows.length && <tr><td colSpan={6} className="py-8 text-center text-slate-500">As movimentações aparecerão após a leitura ou inclusão manual.</td></tr>}</tbody></table></div>
    <button type="button" className="bk-button-secondary" onClick={() => onRows([...rows, { id: crypto.randomUUID(), date: '', description: '', amount: '', direction: '', confirmed: false, source: '' }])}>Adicionar linha de conferência</button>
  </fieldset>;
}
