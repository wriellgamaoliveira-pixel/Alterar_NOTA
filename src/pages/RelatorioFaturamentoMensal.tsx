import ReportHeading from '@/components/shared/ReportHeading';
import ReportGrid from '@/components/shared/ReportGrid';
import { useMemo, useState } from 'react';
import { BarChart3, CalendarDays, Search } from 'lucide-react';
import { useBK } from '@/context/BKContext';

const parseCfops = (value: string) => [...new Set(value.split(/[;,\s]+/).map((cfop) => cfop.replace(/\D/g, '')).filter(Boolean))];
const fiscalStatuses = [
  { value: 'autorizada', label: 'Autorizadas' },
  { value: 'cancelada', label: 'Canceladas' },
  { value: 'pendente', label: 'Pendentes' },
] as const;

function dateInput(value: Date) {
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 10);
}

function defaultStart() {
  const now = new Date();
  return dateInput(new Date(now.getFullYear(), now.getMonth() - 11, 1));
}

function monthsInRange(start: string, end: string) {
  if (!start || !end || start > end) return [];
  const cursor = new Date(`${start}T12:00:00`);
  const final = new Date(`${end}T12:00:00`);
  cursor.setDate(1); final.setDate(1);
  const months: string[] = [];
  while (cursor <= final) {
    months.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

const monthLabel = (month: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${month}-01T12:00:00`));

export default function RelatorioFaturamentoMensal() {
  const { documents: allDocuments, storageReady } = useBK();
  const documents = useMemo(() => allDocuments.filter(d => !d.model || d.model === '55'), [allDocuments]);
  const [startInput, setStartInput] = useState(defaultStart);
  const [endInput, setEndInput] = useState(() => dateInput(new Date()));
  const [statusInput, setStatusInput] = useState<string[]>(['autorizada']);
  const [cfopInput, setCfopInput] = useState<string[]>([]);
  const [cfopTextInput, setCfopTextInput] = useState('');
  const [query, setQuery] = useState(() => ({ start: defaultStart(), end: dateInput(new Date()), statuses: ['autorizada'], cfops: [] as string[] }));
  const invalidPeriod = startInput > endInput;
  const availableCfops = useMemo(() => [...new Set(documents.filter((document) => document.category === 'exportacao').flatMap((document) => document.cfops))].sort(), [documents]);

  const rows = useMemo(() => {
    const grouped = new Map<string, { month: string; invoices: number; total: number }>();
    monthsInRange(query.start, query.end).forEach((month) => grouped.set(month, { month, invoices: 0, total: 0 }));
    documents
      .filter((document) => (query.cfops.length ? document.cfops.some((cfop) => query.cfops.includes(cfop)) : document.category === 'exportacao') && query.statuses.includes(document.fiscalStatus) && document.invoiceValue > 0 && document.issueDate.slice(0, 10) >= query.start && document.issueDate.slice(0, 10) <= query.end)
      .forEach((document) => {
        const month = document.issueDate.slice(0, 7);
        const current = grouped.get(month) || { month, invoices: 0, total: 0 };
        current.invoices += 1;
        current.total += document.invoiceValue;
        grouped.set(month, current);
      });
    return [...grouped.values()].sort((a, b) => b.month.localeCompare(a.month));
  }, [documents, query]);

  const hasInvoices = rows.some(row => row.invoices > 0);

  return <div className="mx-auto max-w-6xl space-y-6 px-6 py-8">
    <div><ReportHeading title={<> <span className="inline-flex items-center gap-2"><BarChart3 className="h-6 w-6 text-sky-400" />Relatórios</span> </>}>
            <p className="mt-1 text-sm text-slate-400">Faturamento mensal por notas de Exportação ou pelos CFOPs que você informar.</p></ReportHeading></div>

    <details open className="portal-grid-panel"><summary>Filtros da consulta</summary><div className="flex flex-wrap items-end gap-4"><label className="bk-label">Data inicial<input type="date" value={startInput} onChange={(event) => setStartInput(event.target.value)} className="bk-input" /></label><label className="bk-label">Data final<input type="date" value={endInput} onChange={(event) => setEndInput(event.target.value)} className="bk-input" /></label><button disabled={invalidPeriod || statusInput.length === 0} onClick={() => setQuery({ start: startInput, end: endInput, statuses: statusInput, cfops: [...new Set([...cfopInput, ...parseCfops(cfopTextInput)])] })} className="bk-button disabled:cursor-not-allowed disabled:opacity-50"><Search className="h-4 w-4" />Consultar</button></div><fieldset className="mt-4"><legend className="mb-2 text-sm font-medium text-slate-200">Situação fiscal</legend><div className="flex flex-wrap gap-2">{fiscalStatuses.map((status) => <label key={status.value} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${statusInput.includes(status.value) ? 'border-sky-400/60 bg-sky-500/15 text-sky-200' : 'border-slate-700 text-slate-400'}`}><input type="checkbox" className="mr-2 accent-sky-400" checked={statusInput.includes(status.value)} onChange={() => setStatusInput((current) => current.includes(status.value) ? current.filter((value) => value !== status.value) : [...current, status.value])} />{status.label}</label>)}</div></fieldset><fieldset className="mt-4"><div className="flex flex-wrap items-center gap-x-3 gap-y-1"><legend className="text-sm font-medium text-slate-200">CFOP</legend><button type="button" onClick={() => { setCfopInput([]); setCfopTextInput(''); }} className="text-xs text-sky-300 hover:text-sky-200">Todos de Exportação</button><span className="text-xs text-slate-500">{cfopInput.length || parseCfops(cfopTextInput).length ? 'A consulta usará os CFOPs selecionados ou digitados' : 'Sem código informado: somente categoria Exportação'}</span></div><label className="bk-label mt-3 max-w-xl">Digitar CFOPs<input value={cfopTextInput} onChange={(event) => setCfopTextInput(event.target.value)} className="bk-input" placeholder="Ex.: 7501; 7504; 5101; 5102" /><span className="mt-1 text-xs font-normal text-slate-500">Separe por ponto e vírgula, vírgula ou espaço.</span></label><div className="mt-2 flex max-h-36 flex-wrap gap-2 overflow-y-auto pr-1">{availableCfops.length ? availableCfops.map((cfop) => <label key={cfop} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${cfopInput.includes(cfop) ? 'border-sky-400/60 bg-sky-500/15 text-sky-200' : 'border-slate-700 text-slate-400'}`}><input type="checkbox" className="mr-2 accent-sky-400" checked={cfopInput.includes(cfop)} onChange={() => setCfopInput((current) => current.includes(cfop) ? current.filter((value) => value !== cfop) : [...current, cfop])} />{cfop}</label>) : <p className="text-sm text-slate-500">Os CFOPs aparecerão após a importação de notas de Exportação.</p>}</div></fieldset><div className="mt-4 flex gap-2 rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-xs text-slate-400"><CalendarDays className="h-4 w-4 shrink-0 text-sky-300" /><p>O período inicial já vem preenchido com os últimos 12 meses. Sem CFOP informado, a consulta traz a categoria Exportação. Ao informar códigos, ela procura esses CFOPs diretamente na base, inclusive CFOPs de outros departamentos.</p></div>{invalidPeriod && <p className="mt-2 text-sm text-red-300">A data inicial deve ser anterior ou igual à data final.</p>}{statusInput.length === 0 && <p className="mt-2 text-sm text-red-300">Selecione ao menos uma situação fiscal.</p>}</details>

    <details open className="portal-grid-panel">
      <summary>Faturamento mensal</summary>
      <ReportGrid report="faturamento-mensal" title="Faturamento mensal" rows={rows} rowKey={row => row.month} columns={[
        { id: 'month', label: 'Mês de emissão', value: row => row.month + '-01', kind: 'date', format: value => monthLabel(String(value).slice(0, 7)), width: 220 },
        { id: 'invoices', label: 'Notas encontradas', value: row => row.invoices, kind: 'number', aggregate: 'sum', width: 185 },
        { id: 'total', label: 'Faturamento', value: row => row.total, kind: 'currency', aggregate: 'sum', width: 195 },
      ]} />
      {storageReady && !hasInvoices && <p className="p-4 text-center text-sm text-slate-400">Nenhuma NF-e de Exportação foi encontrada para os filtros selecionados.</p>}
    </details>
  </div>;
}
