import ReportHeading from '@/components/shared/ReportHeading';
import ReportGrid, { type GridColumn } from '@/components/shared/ReportGrid';
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Eye, FileOutput, History, MoreHorizontal, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useBK } from '@/context/BKContext';
import { CATEGORY_LABELS, type BKCategory, type BKDocument, type FiscalStatus } from '@/types/bk';
import { saveExcelFile } from '@/services/excelExport';
import { openDanfe } from '@/services/danfe';

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const number = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const date = (value?: string) => {
  if (!value) return '—';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : new Date(value).toLocaleDateString('pt-BR');
};
const dateTime = (value?: string) => value ? new Date(value).toLocaleString('pt-BR') : '—';
const statusLabel = { autorizada: 'Autorizada', cancelada: 'Cancelada', pendente: 'Pendente' };
const printDanfe = (item: BKDocument) => { void legacyPrintDanfe; openDanfe(item); };
const today = new Date();
const initialPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
const finalPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;

const referenceColumns: GridColumn<BKDocument>[] = [
  { id: 'number', label: 'Número', value: item => item.number },
  { id: 'key', label: 'Chave', value: item => item.accessKey, width: 180 },
  { id: 'recipient', label: 'Destinatário', value: item => item.recipientName, width: 200 },
  { id: 'date', label: 'Emissão', value: item => item.issueDate, kind: 'date' },
  { id: 'weight', label: 'Peso (kg)', value: item => item.netWeight || item.commercialQuantity, kind: 'number', aggregate: 'sum' },
  { id: 'value', label: 'Valor', value: item => item.invoiceValue, kind: 'currency', aggregate: 'sum', width: 175 },
];

function FiscalStatusFilter({ value, onChange }: { value: FiscalStatus[]; onChange: (value: FiscalStatus[]) => void }) {
  const options: Array<{ value: FiscalStatus; label: string }> = [{ value: 'autorizada', label: 'Autorizadas' }, { value: 'cancelada', label: 'Canceladas' }, { value: 'pendente', label: 'Pendentes' }];
  return <details className="relative"><summary className="bk-input cursor-pointer list-none">{value.length ? value.map((status) => statusLabel[status]).join(', ') : 'Todas as situações'}</summary><div className="absolute z-30 mt-1 w-full min-w-48 rounded-lg border border-slate-600 bg-slate-900 p-3 shadow-xl">{options.map((option) => <label key={option.value} className="flex cursor-pointer items-center gap-2 py-1 text-sm text-slate-200"><input type="checkbox" checked={value.includes(option.value)} onChange={(event) => onChange(event.target.checked ? [...value, option.value] : value.filter((status) => status !== option.value))} />{option.label}</label>)}<button type="button" onClick={() => onChange([])} className="mt-2 text-xs text-sky-300">Limpar seleção</button></div></details>;
}

function legacyPrintDanfe(item: BKDocument) {
  const popup = window.open('', '_blank', 'noopener,noreferrer');
  if (!popup) return;
  const productRows = item.products.map((product) => `<tr><td>${product.code || ''}</td><td>${product.description}</td><td>${product.ncm || ''}</td><td>${product.cfop}</td><td>${product.unit || ''}</td><td>${number(product.quantity)}</td><td>${money(product.unitValue)}</td><td>${money(product.totalValue)}</td></tr>`).join('');
  const installments = item.installments.map((installment) => `<span>${installment.number} — ${date(installment.dueDate)} — ${money(installment.value)}</span>`).join('');
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>DANFE ${item.number}</title><style>@page{size:A4 portrait;margin:8mm}*{box-sizing:border-box}body{font:10px Arial;color:#111;margin:0}.danfe{border:1px solid #111;padding:5px}.head{display:grid;grid-template-columns:28% 42% 30%;min-height:90px}.box{border:1px solid #111;padding:5px}.center{text-align:center}h1{font-size:22px;margin:4px}h2{font-size:12px;margin:0 0 4px}.label{font-size:8px;color:#444;text-transform:uppercase}.grid{display:grid;grid-template-columns:repeat(4,1fr)}.span2{grid-column:span 2}.key{font:14px monospace;letter-spacing:1px}table{width:100%;border-collapse:collapse;margin-top:5px}th,td{border:1px solid #111;padding:3px;text-align:left}th{font-size:8px;background:#eee}.totals{display:grid;grid-template-columns:repeat(5,1fr)}.installments{display:flex;gap:14px;flex-wrap:wrap}@media print{button{display:none}}</style></head><body><button onclick="print()">Imprimir / Salvar PDF</button><div class="danfe"><div class="head"><div class="box center"><h2>SEZAM ZAAD</h2><strong>${item.issuerName}</strong><br>${item.issuerAddress || ''}<br>${item.issuerCity || ''} / ${item.issuerUf || ''}</div><div class="box center"><h1>DANFE</h1>Documento Auxiliar da Nota Fiscal Eletrônica<br><strong>${item.operationType === 'entrada' ? '0 - ENTRADA' : '1 - SAÍDA'}</strong><br>Nº ${item.number} — Série ${item.series}</div><div class="box"><div class="label">Chave de acesso</div><div class="key">${item.accessKey.replace(/(.{4})/g, '$1 ')}</div><div class="label">Protocolo de autorização</div>${item.authorizationProtocol || ''} — ${dateTime(item.authorizationDate)}</div></div><div class="grid"><div class="box span2"><div class="label">Natureza da operação</div>${item.operationNature}</div><div class="box"><div class="label">CNPJ emitente</div>${item.issuerTaxId}</div><div class="box"><div class="label">Inscrição estadual</div>${item.issuerIe || ''}</div><div class="box span2"><div class="label">Destinatário</div>${item.recipientName}</div><div class="box"><div class="label">CNPJ/CPF</div>${item.recipientTaxId || ''}</div><div class="box"><div class="label">Emissão / saída</div>${dateTime(item.issueDate)} / ${dateTime(item.exitDate)}</div><div class="box span2"><div class="label">Endereço destinatário</div>${item.recipientAddress || ''} — ${item.recipientCity || ''}/${item.recipientUf || ''}</div><div class="box"><div class="label">Transportador</div>${item.carrierName || ''}</div><div class="box"><div class="label">Volumes / peso B / peso L</div>${number(item.volumeQuantity)} / ${number(item.grossWeight)} / ${number(item.netWeight)}</div></div><div class="box"><div class="label">Fatura / duplicatas</div>${item.invoiceNumber || ''} — Original ${money(item.originalValue || 0)} — Desconto ${money(item.invoiceDiscount || 0)} — Líquido ${money(item.netInvoiceValue || 0)}<div class="installments">${installments}</div></div><table><thead><tr><th>Código</th><th>Produto / serviço</th><th>NCM</th><th>CFOP</th><th>UN</th><th>Quantidade</th><th>Valor unit.</th><th>Total</th></tr></thead><tbody>${productRows}</tbody></table><div class="totals"><div class="box"><div class="label">Base ICMS</div>${money(item.icmsBase)}</div><div class="box"><div class="label">Valor ICMS</div>${money(item.icmsValue)}</div><div class="box"><div class="label">Valor IPI</div>${money(item.ipiValue)}</div><div class="box"><div class="label">Valor produtos</div>${money(item.productsValue)}</div><div class="box"><div class="label">Valor da nota</div><strong>${money(item.invoiceValue)}</strong></div></div><div class="box"><div class="label">Informações adicionais</div>${item.additionalInfo || ''}</div></div></body></html>`);
  popup.document.close();
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true"><div className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-2xl border border-slate-600 bg-slate-900 shadow-2xl"><div className="sticky top-0 flex items-center justify-between border-b border-slate-700 bg-slate-900 p-4"><h2 className="font-semibold text-white">{title}</h2><button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"><X className="h-5 w-5" /></button></div><div className="p-5">{children}</div></div></div>;
}

import { useModule } from '@/context/ModuleContext';
import { MODULES } from '@/types/fiscal';

export default function BKDocuments() {
  const { activeModule } = useModule();
  const services = useParams().category === 'servicos';
  if (services && activeModule !== 'nfcom') return <section className="p-4"><h1 className="text-xl font-bold">Serviços</h1><p>Selecione NFCom para consultar as notas de comunicação de saída. A classificação de serviços dos demais modelos ainda está em desenvolvimento.</p></section>;
  return <ModuleDocuments key={activeModule + String(services)} module={MODULES.find(m => m.id === activeModule)!} />;
}

function ModuleDocuments({ module }: { module: typeof MODULES[number] }) {
  const params = useParams();
  const services = params.category === 'servicos';
  const category = (services ? 'outras-saidas' : params.category || 'remessa') as BKCategory;
  const heading = services ? 'Serviços' : CATEGORY_LABELS[category];
  const { documents: allDocuments, units, deadlineDays, warningDays, saveDocument, deleteDocuments } = useBK();
  const documents = useMemo(() => allDocuments.filter(d => (d.model || '55') === module.model), [allDocuments, module]);
  const [search, setSearch] = useState(''); const [unit, setUnit] = useState('all'); const [fiscal, setFiscal] = useState<FiscalStatus[]>([]); const [link, setLink] = useState('all'); const [averb, setAverb] = useState('all');
  const [column, setColumn] = useState('all'); const [columnValue, setColumnValue] = useState(''); const [selected, setSelected] = useState<string[]>([]); const [active, setActive] = useState<BKDocument>(); const [history, setHistory] = useState<BKDocument>(); const [manual, setManual] = useState(false); const [indicators, setIndicators] = useState(false); const [message, setMessage] = useState('');
  const [dateFrom, setDateFrom] = useState(initialPeriod); const [dateTo, setDateTo] = useState(finalPeriod);
  const [query, setQuery] = useState<{ category: BKCategory; dateFrom: string; dateTo: string; search: string; unit: string; fiscal: FiscalStatus[]; link: string; averb: string; column: string; columnValue: string }>();

  const exportDocuments = useMemo(() => query ? documents.filter((item) => item.category === 'exportacao' && item.fiscalStatus !== 'cancelada') : [], [documents, query]);
  const exportReferenceMap = useMemo(() => { const map = new Map<string, BKDocument[]>(); exportDocuments.forEach((item) => item.references.forEach((reference) => map.set(reference, [...(map.get(reference) || []), item]))); return map; }, [exportDocuments]);
  function referencesFor(item: BKDocument) { return exportReferenceMap.get(item.accessKey) || []; }
  function deadline(item: BKDocument) { const limit = new Date(`${item.issueDate.slice(0, 10)}T12:00:00`); limit.setDate(limit.getDate() + deadlineDays); return limit; }
  function deadlineState(item: BKDocument) {
    if (item.fiscalStatus === 'cancelada') return 'Cancelada'; if (referencesFor(item).length) return 'Averbada';
    const today = new Date(); today.setHours(0, 0, 0, 0); const limit = deadline(item); limit.setHours(0, 0, 0, 0); const diff = Math.round((limit.getTime() - today.getTime()) / 86400000);
    if (diff < 0) return 'Vencida'; if (diff === 0) return 'No limite do prazo'; if (diff <= warningDays) return 'Perto de vencer'; return 'No prazo';
  }
  function remitColumns(): GridColumn<BKDocument>[] {
    return [
      { id: 'deadline', label: 'Data limite', value: item => deadline(item).toISOString(), kind: 'date' },
      { id: 'deadline-status', label: 'Situação prazo', value: item => deadlineState(item) },
    ];
  }
  const activeQuery = query?.category === category ? query : undefined;
  const allMatching = useMemo(() => documents.filter((item) => {
    if (!activeQuery) return false;
    if (services ? item.operationType !== 'saida' : item.category !== category) return false;
    const haystack = `${item.number} ${item.issuerName} ${item.accessKey} ${item.cfops.join(' ')}`.toLowerCase();
    if (activeQuery.search && !haystack.includes(activeQuery.search.toLowerCase())) return false;
    const issueDay = item.issueDate.slice(0, 10);
    if ((activeQuery.dateFrom && issueDay < activeQuery.dateFrom) || (activeQuery.dateTo && issueDay > activeQuery.dateTo)) return false;
    if (activeQuery.unit !== 'all' && item.unitId !== activeQuery.unit) return false; if (activeQuery.fiscal.length && !activeQuery.fiscal.includes(item.fiscalStatus)) return false;
    if (activeQuery.link === 'linked' && !item.shipmentId) return false; if (activeQuery.link === 'available' && item.shipmentId) return false;
    const averbStatus = category === 'remessa' ? ((exportReferenceMap.get(item.accessKey)?.length || 0) ? 'averbada' : item.fiscalStatus === 'cancelada' ? 'cancelada' : 'nao-averbada') : 'all';
    if (activeQuery.averb !== 'all' && averbStatus !== activeQuery.averb) return false;
    if (activeQuery.columnValue) { const values: Record<string, string> = { number: item.number, issuer: item.issuerName, recipient: item.recipientName, key: item.accessKey, cfop: item.cfops.join(' ') }; if (activeQuery.column !== 'all' && !values[activeQuery.column]?.toLowerCase().includes(activeQuery.columnValue.toLowerCase())) return false; }
    return true;
  }), [activeQuery, category, documents, exportReferenceMap, services]);

  const selectedDocs = selected.length ? allMatching.filter((item) => selected.includes(item.id)) : allMatching;
  const weightFiltered = allMatching.reduce((sum, item) => sum + (item.netWeight || item.commercialQuantity), 0);
  const weightTotal = documents.filter((item) => item.category === category).reduce((sum, item) => sum + (item.netWeight || item.commercialQuantity), 0);
  async function downloadExcel(items: BKDocument[]) {
    const headers = ['Número da nota', 'Fornecedor', 'Unidade emitente', 'Nome do destinatário', 'CNPJ destinatário', 'Nome do transportador', 'CNPJ transportador', 'Chave da nota', 'Data de emissão', 'Data de averbação', 'Situação do prazo', 'CFOP', 'Tipo', 'Situação fiscal', 'Averbação', 'Referências', 'Produtos da nota', 'Peso do produto (kg)', 'Valor da nota (R$)', 'Situação fiscal / notas de exportação', 'Dados adicionais da nota'];
    const rows = items.map((item) => {
      const relatedExports = referencesFor(item);
      const exportNumbers = relatedExports.length ? relatedExports.map((reference) => reference.number).join('; ') : item.category === 'exportacao' && item.fiscalStatus === 'autorizada' ? item.number : '—';
      const averbation = item.category === 'remessa' ? (relatedExports.length ? `Averbada — NF-e ${exportNumbers}` : item.fiscalStatus === 'cancelada' ? 'Cancelada' : 'Não averbada') : item.category === 'exportacao' ? 'Nota de exportação' : 'Não se aplica';
      const referenceValues = item.category === 'remessa' ? relatedExports.map((reference) => reference.accessKey).join('; ') : item.references.join('; ');
      const averbationDate = item.category === 'remessa' ? relatedExports.map((reference) => reference.issueDate).sort()[0] : item.category === 'exportacao' ? item.authorizationDate || item.issueDate : undefined;
      const products = item.products.map((product) => `${product.code ? `${product.code} — ` : ''}${product.description} | Qtd.: ${number(product.quantity)} ${product.unit || ''} | CFOP: ${product.cfop || '—'}`).join('\n');
      const exportFiscalStatus = exportNumbers !== '—' ? `OK — NF-e ${exportNumbers}` : statusLabel[item.fiscalStatus];
      return [item.number, item.issuerName, units.find((candidate) => candidate.id === item.unitId)?.nome || '—', item.recipientName || '—', item.recipientTaxId || '—', item.carrierName || '—', item.carrierTaxId || '—', item.accessKey || 'Manual', date(item.issueDate), date(averbationDate), item.category === 'remessa' ? deadlineState(item) : 'Não se aplica', item.cfops.join('; '), item.operationType === 'saida' ? 'Saída' : 'Entrada', statusLabel[item.fiscalStatus], averbation, referenceValues || '—', products || '—', item.netWeight || item.commercialQuantity, item.invoiceValue, exportFiscalStatus, item.additionalInfo || '—'];
    });
    await saveExcelFile(`documentos-bk-${params.category}-${new Date().toISOString().slice(0, 10)}.xlsx`, heading, headers, rows, [18], [16, 20]);
    setMessage(`${items.length} documento(s) exportado(s) para Excel.`);
  }
  const cards = (() => {
    if (category !== 'remessa') return [];
    const groups = [
      { label: 'Exportação averbada', color: 'bg-emerald-700', items: allMatching.filter((item) => referencesFor(item).length) },
      { label: 'Pendente fora do prazo', color: 'bg-red-600', items: allMatching.filter((item) => deadlineState(item) === 'Vencida') },
      { label: 'Pendente ainda no prazo', color: 'bg-orange-500', items: allMatching.filter((item) => ['No prazo', 'Perto de vencer', 'No limite do prazo'].includes(deadlineState(item))) },
      { label: 'Cancelada', color: 'bg-slate-500', items: allMatching.filter((item) => item.fiscalStatus === 'cancelada') },
    ];
    const total = allMatching.reduce((sum, item) => sum + item.invoiceValue, 0);
    return groups.map((group) => ({ ...group, value: group.items.reduce((sum, item) => sum + item.invoiceValue, 0), weight: group.items.reduce((sum, item) => sum + (item.netWeight || item.commercialQuantity), 0), percentage: total ? group.items.reduce((sum, item) => sum + item.invoiceValue, 0) / total * 100 : 0 }));
  })();

  function remove(ids: string[]) { if (!ids.length || !window.confirm(`Excluir ${ids.length} documento(s)?`)) return; const result = deleteDocuments(ids); setMessage(result.message); if (result.ok) setSelected([]); }
  function createManual(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget); const key = String(data.get('key') || '').replace(/\D/g, ''); const numberValue = String(data.get('number') || ''); const issueDate = String(data.get('date') || ''); const unitId = String(data.get('unit') || ''); const selectedUnit = units.find((item) => item.id === unitId); const cfop = String(data.get('cfop') || '').replace(/\D/g, '');
    const item: BKDocument = { id: key || `manual-${Date.now()}`, accessKey: key, complementaryId: `55|${numberValue}|1|${selectedUnit?.cnpj || ''}|${issueDate}`, number: numberValue, series: '1', model: '55', operationNature: 'Lançamento manual', operationType: 'saida', issueDate, issuerName: String(data.get('issuer') || selectedUnit?.nome || ''), issuerTaxId: selectedUnit?.cnpj || '', recipientName: '', unitId, cfops: [cfop], category, products: [], references: [], netWeight: Number(data.get('weight')) || 0, grossWeight: 0, volumeQuantity: 0, commercialQuantity: 0, invoiceValue: Number(data.get('value')) || 0, productsValue: Number(data.get('value')) || 0, freightValue: 0, insuranceValue: 0, discountValue: 0, icmsBase: 0, icmsValue: 0, ipiValue: 0, pisValue: 0, cofinsValue: 0, otherValue: 0, fiscalStatus: 'pendente', events: [], sourceFile: 'Cadastro manual', importedAt: new Date().toISOString(), installments: [], manual: true };
    saveDocument(item); setManual(false); setMessage('Documento manual salvo.');
  }

  return <div className="space-y-4">
    <details open className="portal-grid-panel"><summary>Filtros de documentos</summary><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[170px_170px_170px_1fr_auto]"><label className="bk-label">Data inicial<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="bk-input" /></label><label className="bk-label">Data final<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="bk-input" /></label><div className="self-end text-xs text-slate-400">A quantidade limita somente a tela. O Excel sempre recebe todos os registros da consulta.</div><button onClick={() => { setQuery({ category, dateFrom, dateTo, search, unit, fiscal: [...fiscal], link, averb, column, columnValue });  setSelected([]); }} className="bk-button self-end"><Search className="h-4 w-4" />Consultar banco</button></div></details>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><ReportHeading title={<> {heading} </>}>
            <p className="mt-1 text-sm text-slate-400">{services ? 'Notas de comunicação de saída da base central de NFCom.' : `Departamento calculado sobre a base central de ${module.name}.`} A nota não é copiada nem salva novamente.</p></ReportHeading></div><div className="flex gap-2">{module.id === 'nfe' && <button onClick={() => setManual(true)} className="bk-button-secondary"><Plus className="h-4 w-4" />Incluir manual</button>}<button onClick={() => void downloadExcel(selectedDocs.length ? selectedDocs : allMatching)} className="bk-button"><Download className="h-4 w-4" />Excel fiscal</button></div></div>
    {category === 'remessa' && <section className="rounded-xl border border-slate-700 bg-slate-900/70"><button onClick={() => setIndicators(!indicators)} className="flex w-full items-center justify-between p-4 text-left font-semibold text-white">Indicadores de Averbação {indicators ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>{indicators && <div className="grid gap-3 border-t border-slate-700 p-4 sm:grid-cols-2 lg:grid-cols-4">{cards.map((card) => <div key={card.label} className="rounded-xl border border-slate-700 bg-slate-950/60 p-4"><div className={`mb-3 h-1.5 rounded ${card.color}`} /><p className="text-xs font-semibold text-slate-300">{card.label}</p><p className="mt-1 text-lg font-bold text-white">{money(card.value)}</p><p className="text-xs text-slate-400">{card.percentage.toFixed(1)}% · {card.items.length} nota(s) · {number(card.weight)} kg</p></div>)}</div>}</section>}
    <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-4"><div className="grid gap-2 md:grid-cols-2 xl:grid-cols-7"><label className="relative xl:col-span-2"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input className="bk-input pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Número, fornecedor, chave ou CFOP" /></label><select className="bk-input" value={link} onChange={(e) => setLink(e.target.value)}><option value="all">Todos os vínculos</option><option value="linked">Vinculadas</option><option value="available">Disponíveis</option></select><select className="bk-input" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="all">Todas as unidades</option>{units.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select><FiscalStatusFilter value={fiscal} onChange={setFiscal} />{category === 'remessa' && <select className="bk-input" value={averb} onChange={(e) => setAverb(e.target.value)}><option value="all">Toda averbação</option><option value="averbada">Averbadas</option><option value="nao-averbada">Não averbadas</option><option value="cancelada">Canceladas</option></select>}<select className="bk-input" value={column} onChange={(e) => setColumn(e.target.value)}><option value="all">Filtro por coluna</option><option value="number">Número</option><option value="issuer">Fornecedor</option><option value="recipient">Destinatário</option><option value="key">Chave</option><option value="cfop">CFOP</option></select><input className="bk-input" disabled={column === 'all'} value={columnValue} onChange={(e) => setColumnValue(e.target.value)} placeholder="Valor da coluna" /></div>{category === 'remessa' && <p className="mt-3 text-xs text-slate-400">Peso filtrado: <strong className="text-sky-300">{number(weightFiltered)} kg</strong> · Total geral: <strong className="text-white">{number(weightTotal)} kg</strong></p>}</section>
    {message && <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">{message}</div>}
    {selected.length > 0 && <div className="flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-100"><span>{selected.length} selecionado(s)</span><button onClick={() => remove(selected)} className="flex items-center gap-1"><Trash2 className="h-4 w-4" />Excluir em lote</button></div>}
    <div className="portal-grid-panel">
      <ReportGrid key={category} report={'bk-documentos-' + params.category} title={heading}
        rows={allMatching} rowKey={item => item.id} emptyMessage="Nenhum documento encontrado nesta categoria."
        columns={[
          { id: 'actions', label: 'Ações', action: true, value: () => '', width: 135, render: item => <div className="flex gap-1">
            <button type="button" title="Visualizar" aria-label="Visualizar" onClick={() => setActive(item)}><Eye size={14} /></button>
            {module.id === 'nfe' && <button type="button" title="DANFE"  aria-label="DANFE" onClick={() => printDanfe(item)}><Printer size={14} /></button>}
            <button type="button" title="Histórico" aria-label="Histórico" onClick={() => setHistory(item)}><History size={14} /></button>
            <button type="button" title="Excluir" aria-label="Excluir" onClick={() => remove([item.id])}><MoreHorizontal size={14} /></button>
          </div> },
          { id: 'selection', label: 'Seleção', action: true, value: () => '', width: 75,
            heading: pageRows => <input type="checkbox" aria-label="Selecionar documentos da página"
              checked={pageRows.length > 0 && pageRows.every(row => selected.includes(row.id))}
              onChange={event => {
                const ids = new Set(pageRows.map(row => row.id));
                const checked = event.target.checked;
                setSelected(current => checked ? [...new Set([...current, ...ids])] : current.filter(id => !ids.has(id)));
              }} />,
            render: item => <input type="checkbox" aria-label={'Selecionar ' + module.name + ' ' + item.number} checked={selected.includes(item.id)}
              onChange={event => {
                const checked = event.target.checked;
                setSelected(current => checked ? [...current, item.id] : current.filter(id => id !== item.id));
              }} /> },
          { id: 'number', label: 'Número', value: item => item.number },
          { id: 'supplier', label: 'Fornecedor', value: item => item.issuerName, width: 210 },
          { id: 'unit', label: 'Unidade emitente', value: item => units.find(unit => unit.id === item.unitId)?.nome || '—' },
          { id: 'key', label: 'Chave', value: item => item.accessKey || 'Manual', width: 185 },
          { id: 'date', label: 'Emissão', value: item => item.issueDate, kind: 'date' },
          ...(category === 'remessa' ? remitColumns() : []),
          { id: 'cfop', label: 'CFOP', value: item => item.cfops.join(', ') },
          { id: 'type', label: 'Tipo', value: item => item.operationType === 'saida' ? 'Saída' : 'Entrada' },
          { id: 'fiscal', label: 'Situação fiscal', value: item => statusLabel[item.fiscalStatus], render: item =>
            <span className={'bk-status bk-status-' + item.fiscalStatus}>{statusLabel[item.fiscalStatus]}</span> },
          { id: 'registration', label: 'Averbação', value: item => category !== 'remessa' ? '—' :
            referencesFor(item).length ? 'Averbada' : item.fiscalStatus === 'cancelada' ? 'Cancelada' : 'Não averbada' },
          { id: 'refs', label: 'Referências', value: item => referencesFor(item).length || item.references.length, kind: 'number' },
          { id: 'weight', label: 'Peso', value: item => item.netWeight || item.commercialQuantity,
            kind: 'number', aggregate: 'sum', width: 175, format: value => value == null ? '—' : number(Number(value)) + ' kg' },
          { id: 'value', label: 'Valor', value: item => item.invoiceValue, kind: 'currency', aggregate: 'sum', width: 175 },
          { id: 'source', label: 'Origem', value: item => item.manual ? 'Manual' : item.sourceFile },
          { id: 'shipping', label: 'Embarque', value: item => item.shipmentId || 'Disponível' },
        ]}
        details={item => {
          const references = referencesFor(item);
          return references.length ? <ReportGrid report={'bk-referencias-' + category} title="Notas de exportação referenciadoras"
            rows={references} rowKey={row => row.id} columns={referenceColumns} /> : <dl className="portal-grid-record">
              <div><dt>Emitente</dt><dd>{item.issuerName}</dd></div>
              <div><dt>Chave</dt><dd>{item.accessKey || 'Manual'}</dd></div>
              <div><dt>Referências do XML</dt><dd>{item.references.join(', ') || '—'}</dd></div>
            </dl>;
        }} />
    </div>
    {active && <Modal title={`${module.name} ${active.number}`} onClose={() => setActive(undefined)}><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[['Chave', active.accessKey], ['Emitente', active.issuerName], ['Destinatário', active.recipientName], ['Natureza', active.operationNature], ['Emissão', dateTime(active.issueDate)], ['Protocolo', active.authorizationProtocol || '—'], ['CFOP', active.cfops.join(', ')], ['Peso líquido', `${number(active.netWeight)} kg`], ['Valor', money(active.invoiceValue)]].map(([label, value]) => <div key={label} className="rounded-lg border border-slate-700 bg-slate-950/50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 break-all text-sm text-slate-200">{value}</p></div>)}</div>{module.id === 'nfe' && <button onClick={() => printDanfe(active)} className="bk-button mt-5"><FileOutput className="h-4 w-4" />Visualizar DANFE</button>}</Modal>}
    {history && <Modal title={`Histórico fiscal — ${module.name} ${history.number}`} onClose={() => setHistory(undefined)}><div className="mb-4 grid gap-3 sm:grid-cols-3"><div className="rounded-lg bg-slate-950 p-3"><p className="text-xs text-slate-500">Situação atual</p><p className="font-semibold text-white">{statusLabel[history.fiscalStatus]}</p></div><div className="rounded-lg bg-slate-950 p-3"><p className="text-xs text-slate-500">Eventos</p><p className="font-semibold text-white">{history.events.length}</p></div><div className="rounded-lg bg-slate-950 p-3"><p className="text-xs text-slate-500">Chave resumida</p><p className="font-mono text-sm text-white">{history.accessKey ? `${history.accessKey.slice(0, 8)}…${history.accessKey.slice(-8)}` : 'Manual'}</p></div></div><div className="space-y-3 border-l-2 border-slate-700 pl-5">{[...history.events].sort((a,b) => Date.parse(b.date) - Date.parse(a.date)).map((event) => <div key={event.id} className="relative rounded-lg border border-slate-700 bg-slate-950/60 p-4 before:absolute before:-left-[27px] before:top-5 before:h-3 before:w-3 before:rounded-full before:bg-sky-400"><p className="font-semibold text-white">{dateTime(event.date)} — {event.type === 'autorizacao' ? 'Autorizada' : event.type === 'cancelamento' ? 'Cancelada' : 'Outro evento'}</p><p className="mt-1 text-xs text-slate-400">Protocolo: {event.protocol || '—'} · Status SEFAZ: {event.sefazCode || '—'}</p>{event.reason && <p className="mt-2 text-sm text-slate-300">{event.reason}</p>}<p className="mt-2 text-xs text-slate-500">Arquivo: {event.sourceFile}</p></div>)}{!history.events.length && <p className="text-slate-500">Documento manual sem eventos fiscais.</p>}</div></Modal>}
    {manual && <Modal title="Incluir NF-e manualmente" onClose={() => setManual(false)}><form onSubmit={createManual} className="grid gap-4 sm:grid-cols-2"><label className="bk-label">Número<input required name="number" className="bk-input" /></label><label className="bk-label">Data de emissão<input required name="date" type="date" className="bk-input" /></label><label className="bk-label">Fornecedor / emitente<input required name="issuer" className="bk-input" /></label><label className="bk-label">Unidade emitente<select required name="unit" className="bk-input"><option value="">Selecione</option>{units.map((item) => <option key={item.id} value={item.id}>{item.nome} — {item.cidade}/{item.uf}</option>)}</select></label><label className="bk-label sm:col-span-2">Chave da nota (44 dígitos)<input name="key" maxLength={54} className="bk-input" /></label><label className="bk-label">CFOP<input required name="cfop" maxLength={4} className="bk-input" /></label><label className="bk-label">Peso do produto (kg)<input name="weight" type="number" step="0.001" className="bk-input" /></label><label className="bk-label">Valor da nota (R$)<input required name="value" type="number" step="0.01" className="bk-input" /></label><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setManual(false)} className="bk-button-secondary">Cancelar</button><button className="bk-button"><Plus className="h-4 w-4" />Salvar documento</button></div></form></Modal>}
  </div>;
}
