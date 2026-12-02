import { useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { ArrowLeftRight, FileInput, FileOutput, PenLine, Plus } from 'lucide-react';

const links = [
  { path: 'manual', title: 'Digitação manual', icon: PenLine },
  { path: 'leitura', title: 'Leitura de extrato', icon: FileInput },
  { path: 'pdf-ofx', title: 'PDF para OFX', icon: FileOutput },
];
type DraftEntry = { id: string; date: string; description: string; document: string; type: string; cents: number };
const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function BankMovements() {
  const { section } = useParams();
  const [entries, setEntries] = useState<DraftEntry[]>([]);
  const [message, setMessage] = useState('');

  function addEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const amount = Number(data.get('amount'));
    const cents = Math.round(amount * 100);
    const description = String(data.get('description') || '').trim();
    if (!description || !Number.isSafeInteger(cents) || cents <= 0) { setMessage('Informe um histórico e um valor positivo válido.'); return; }
    setEntries((current) => [...current, { id: crypto.randomUUID(), date: String(data.get('date')), description, document: String(data.get('document') || '').trim(), type: String(data.get('type')), cents }]);
    form.reset(); setMessage('Movimentação adicionada ao rascunho desta sessão.');
  }

  return <div className="mx-auto max-w-6xl space-y-5 px-6 py-8">
    <div><h1 className="flex items-center gap-2 text-2xl font-bold text-white"><ArrowLeftRight className="h-6 w-6 text-sky-400" />Movimentações bancárias</h1><p className="mt-1 text-sm text-slate-400">Digitação de extrato, leitura de arquivos e conversão de PDF para OFX.</p></div>
    <nav className="flex flex-wrap gap-2" aria-label="Movimentações bancárias">{links.map((link) => <NavLink key={link.path} to={`/movimentacoes-bancarias/${link.path}`} className={({ isActive }) => `flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${isActive ? 'border-sky-500/40 bg-sky-500/15 text-sky-300' : 'border-slate-700 bg-slate-900 text-slate-400'}`}><link.icon size={17} />{link.title}</NavLink>)}</nav>
    {section === 'manual' && <>
      <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-5">
        <h2 className="font-semibold text-white">Digitação manual do extrato</h2>
        <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-100">Rascunho da sessão: os lançamentos abaixo ainda não são gravados nem exportados. Ao sair deste módulo ou recarregar a página, serão perdidos.</p>
        <form onSubmit={addEntry} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="bk-label">Data<input name="date" required type="date" className="bk-input" /></label>
          <label className="bk-label">Histórico<input name="description" required maxLength={250} className="bk-input" placeholder="Descrição da movimentação" /></label>
          <label className="bk-label">Documento<input name="document" maxLength={80} className="bk-input" placeholder="Opcional" /></label>
          <label className="bk-label">Tipo<select name="type" className="bk-input"><option value="entrada">Entrada / crédito</option><option value="saida">Saída / débito</option></select></label>
          <label className="bk-label">Valor (R$)<input name="amount" required type="number" min="0.01" step="0.01" className="bk-input" placeholder="0,00" /></label>
          <button className="bk-button self-end" type="submit"><Plus size={17} />Adicionar ao rascunho</button>
        </form>
        {message && <p role="status" className="mt-3 text-sm text-sky-200">{message}</p>}
      </section>
      <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900/70"><div className="overflow-x-auto"><table className="bk-table min-w-[650px]"><thead><tr><th>Data</th><th>Histórico</th><th>Documento</th><th>Tipo</th><th>Valor</th></tr></thead><tbody>{entries.length ? entries.map((entry) => <tr key={entry.id}><td>{entry.date.split('-').reverse().join('/')}</td><td>{entry.description}</td><td>{entry.document || '—'}</td><td>{entry.type === 'entrada' ? 'Entrada' : 'Saída'}</td><td>{money(entry.cents)}</td></tr>) : <tr><td colSpan={5} className="py-10 text-center text-slate-500">Nenhuma movimentação digitada.</td></tr>}</tbody></table></div></section>
    </>}
    {section === 'leitura' && <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/70 p-5"><h2 className="font-semibold text-white">Leitura de extrato</h2><span className="inline-flex rounded-full bg-amber-300 px-3 py-1 text-xs font-semibold text-slate-950">Aguardando definição do formato</span><p className="text-sm text-slate-400">Esta opção está preparada no menu. A leitura será configurada após a definição dos arquivos e layouts de extrato que serão utilizados.</p></section>}
    {section === 'pdf-ofx' && <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/70 p-5"><h2 className="font-semibold text-white">Converter extrato PDF para OFX</h2><span className="inline-flex rounded-full bg-amber-300 px-3 py-1 text-xs font-semibold text-slate-950">Aguardando regras de conversão</span><p className="text-sm text-slate-400">A opção está reservada. A conversão será implementada conforme os modelos de PDF e as orientações que você fornecer.</p><button disabled className="bk-button cursor-not-allowed opacity-40"><FileOutput size={17} />Converter PDF para OFX</button></section>}
  </div>;
}
