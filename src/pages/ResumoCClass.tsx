import MixedFiscalReport from '@/components/shared/MixedFiscalReport';
import ReportHeading from '@/components/shared/ReportHeading';
import { useState, useCallback, useMemo } from 'react';
import { useModule } from '@/context/ModuleContext';
import { processZipFile } from '@/parsers/zipProcessor';
import UploadDropzone from '@/components/shared/UploadDropzone';
import ProgressBar from '@/components/shared/ProgressBar';
import ReportGrid, { type GridColumn } from '@/components/shared/ReportGrid';
import KpiCard from '@/components/shared/KpiCard';
import type { NotaFiscal, CClassSummary, CFOPSummary, ItemRelatorio, FiscalModule, Produto } from '@/types/fiscal';
import {
  FolderOpen,
  TrendingUp,
  Search,
  Printer,
  Download,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import Papa from 'papaparse';
import { saveAs } from 'file-saver';
import { useBK } from '@/context/BKContext';
import { bkDocumentsToNotas } from '@/services/bkFiscalAdapter';
import { describeNFComCClass } from '@/services/nfcomCClassDescriptions';
import { CATEGORY_LABELS, type BKCategory, type BKCFOPConfig } from '@/types/bk';

const today = new Date();
const initialPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
const finalPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;

type ReportItem = ItemRelatorio & { rowId: number };

const summaryColumns: GridColumn<CClassSummary>[] = [
  { id: 'code', label: 'Classificação', value: row => row.cClass },
  { id: 'description', label: 'Descrição', value: row => row.descricao, width: 320 },
  { id: 'count', label: 'Qtd Itens', value: row => row.quantidade, kind: 'number', aggregate: 'sum' },
  { id: 'total', label: 'Valor Total', value: row => row.valorTotal, kind: 'currency', aggregate: 'sum', width: 175 },
  { id: 'percent', label: '%', value: row => row.percentual, kind: 'number', format: value => Number(value).toFixed(1) + '%' },
];
const cfopColumns: GridColumn<CFOPSummary>[] = [
  { id: 'cfop', label: 'CFOP', value: row => row.cfop || 'Sem CFOP' },
  { id: 'quantity', label: 'Qtd', value: row => row.quantidade, kind: 'number', aggregate: 'sum' },
  { id: 'value', label: 'Valor', value: row => row.valorTotal, kind: 'currency', aggregate: 'sum', width: 175 },
];
const itemColumns: GridColumn<ReportItem>[] = [
  { id: 'arquivo', label: 'Arquivo', value: row => row.arquivo },
  { id: 'emitente', label: 'Emitente', value: row => row.emitente, width: 200 },
  { id: 'produto', label: 'Produto', value: row => row.produto, width: 260 },
  { id: 'ncm', label: 'NCM', value: row => row.ncm },
  { id: 'cClass', label: 'Classificação', value: row => row.cClass },
  { id: 'cfop', label: 'CFOP', value: row => row.cfop.trim() || 'Sem CFOP' },
  { id: 'valor', label: 'Valor', value: row => row.valor, kind: 'currency', aggregate: 'sum', width: 175 },
  { id: 'icms', label: 'ICMS', value: row => row.icms, kind: 'currency', aggregate: 'sum', width: 175 },
  { id: 'pis', label: 'PIS', value: row => row.pis, kind: 'currency', aggregate: 'sum', width: 175 },
  { id: 'cofins', label: 'COFINS', value: row => row.cofins, kind: 'currency', aggregate: 'sum', width: 175 },
];

function classificationForCFOP(cfop: string, config: BKCFOPConfig) {
  const normalized = cfop.replace(/\D/g, '');
  const match = (Object.entries(config) as Array<[Exclude<BKCategory, 'outras-saidas'>, string[]]>).find(([, values]) => values.includes(normalized));
  return match ? CATEGORY_LABELS[match[0]] : 'SEM_CLASS';
}

export default function ResumoCClass() {
  const { activeModule, allReportModules } = useModule();
  if (allReportModules) return <MixedFiscalReport path="/resumo-cclass" render={(module, batch) =>
    <ResumoCClassReport activeModule={module} batch={batch} />} />;
  return <ResumoCClassReport key={activeModule} activeModule={activeModule} />;
}

function ResumoCClassReport({ activeModule, batch }: { activeModule: FiscalModule; batch?: NotaFiscal[] }) {
  const { documents, config } = useBK();
  const isNFCom = activeModule === 'nfcom';
  const isService = activeModule === 'nfse';
  const reportTitle = isNFCom ? 'Relatório por cClass da NFCom'
    : isService ? 'Classificação de serviços da NFS-e' : 'Relatório por classificação CFOP';
  const classificationLabel = isNFCom ? 'cClass' : isService ? 'Item da lista de serviços' : 'Classificação';
  const detailColumns = itemColumns
    .filter(column => !((isNFCom || isService) && column.id === 'ncm') && !(isService && ['cfop', 'icms'].includes(column.id)))
    .map(column => column.id === 'cClass' ? { ...column, label: classificationLabel, width: isService ? 200 : column.width }
      : isService && column.id === 'produto' ? { ...column, label: 'Serviço' } : column);
  const classifyItem = useCallback((product: Produto) =>
    isNFCom || isService ? product.cClass : classificationForCFOP(product.cfop, config),
  [isNFCom, isService, config]);
  const [uploadedNotas, setUploadedNotas] = useState<NotaFiscal[]>([]);
  const [centralNotas, setCentralNotas] = useState<NotaFiscal[]>([]);
  const [dateFrom, setDateFrom] = useState(initialPeriod); const [dateTo, setDateTo] = useState(finalPeriod); const [limit, setLimit] = useState(100);
  const notas = centralNotas.length ? centralNotas : batch ?? uploadedNotas;
  const [progress, setProgress] = useState<{ current: number; total: number; message: string; status: 'idle' | 'processing' | 'completed' | 'error' }>({ current: 0, total: 0, message: '', status: 'idle' });
  const [filter, setFilter] = useState('');
  const [chartSelection, setChartSelection] = useState<string[]>([]);

  function toggleClass(code: string) {
    setChartSelection(current => current.includes(code) ? current.filter(value => value !== code) : [...current, code]);
  }

  const handleFiles = useCallback(async (files: File[]) => {
    const zipFile = files.find(file => /\.zip$/i.test(file.name));
    if (!zipFile) {
      setProgress({ current: 0, total: 0, message: 'Selecione um arquivo ZIP', status: 'idle' });
      return;
    }
    setProgress({ current: 0, total: 100, message: 'Iniciando processamento...', status: 'idle' });

    try {
      const result = await processZipFile(zipFile, activeModule, (current, total, message) => {
        setProgress({ current, total, message, status: 'idle' });
      });
      setUploadedNotas(result.notas);
      setProgress({ current: result.processedFiles, total: result.totalFiles, message: result.errors.length ? result.errors[0] : 'Leitura concluída.', status: result.processedFiles ? 'completed' : 'error' });
    } catch (err) {
      setProgress({ current: 0, total: 0, message: (err as Error).message, status: 'idle' });
    }
  }, [activeModule]);

  const cClassData = useMemo(() => {
    const map = new Map<string, CClassSummary>();
    let totalValor = 0;
    let totalItens = 0;

    notas.forEach(nota => {
      nota.produtos.forEach(prod => {
        totalValor += prod.valorTotal;
        totalItens++;
        const cClass = classifyItem(prod);
        if (!map.has(cClass)) {
          map.set(cClass, {
            cClass,
            descricao: isNFCom ? describeNFComCClass(cClass) : isService && cClass !== 'SEM_CLASS' ? 'Item informado na NFS-e' : getCClassDesc(cClass),
            quantidade: 0,
            valorTotal: 0,
            percentual: 0,
            cfops: new Map(),
          });
        }
        const item = map.get(cClass)!;
        item.quantidade++;
        item.valorTotal += prod.valorTotal;

        const cfop = prod.cfop.trim();
        if (!item.cfops.has(cfop)) {
          item.cfops.set(cfop, { cfop, quantidade: 0, valorTotal: 0, notas: new Map() });
        }
        const cfopItem = item.cfops.get(cfop)!;
        cfopItem.quantidade++;
        cfopItem.valorTotal += prod.valorTotal;
      });
    });

    map.forEach(item => {
      item.percentual = totalValor > 0 ? (item.valorTotal / totalValor) * 100 : 0;
    });

    return { list: Array.from(map.values()), totalValor, totalItens };
  }, [notas, classifyItem, isNFCom, isService]);

  const itensList = useMemo<ReportItem[]>(() => {
    const items: ReportItem[] = [];
    notas.forEach(nota => {
      nota.produtos.forEach(prod => {
        items.push({
          rowId: items.length,
          arquivo: nota.numero,
          chave: nota.chave,
          emitente: nota.emitente.nome,
          produto: prod.nome,
          ncm: prod.ncm,
          cClass: classifyItem(prod),
          cfop: prod.cfop,
          valor: prod.valorTotal,
          icms: prod.icms.valor,
          ipi: prod.ipi.valor,
          pis: prod.pis.valor,
          cofins: prod.cofins.valor,
        });
      });
    });
    return items;
  }, [notas, classifyItem]);

  const chartData = useMemo(() => {
    return [...cClassData.list]
      .sort((a, b) => b.valorTotal - a.valorTotal)
      .slice(0, 12)
      .map(item => ({
        name: item.cClass.length > 15 ? item.cClass.substring(0, 15) + '...' : item.cClass,
        valor: item.valorTotal,
        fullName: item.cClass,
      }));
  }, [cClassData]);

  const visibleSummary = useMemo(() => cClassData.list
    .filter(item => !chartSelection.length || chartSelection.includes(item.cClass))
    .sort((a, b) => b.valorTotal - a.valorTotal), [cClassData, chartSelection]);

  const filteredItems = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase('pt-BR');
    return itensList.filter(item =>
      (!chartSelection.length || chartSelection.includes(item.cClass)) &&
      [item.produto, item.ncm, item.cClass, item.cfop.trim() || 'Sem CFOP', item.emitente]
        .some(value => value.toLocaleLowerCase('pt-BR').includes(query)));
  }, [itensList, filter, chartSelection]);

  const exportCSV = () => {
    const csv = Papa.unparse(filteredItems.map(({ rowId, ...item }) => { void rowId; return item; }), { delimiter: ';', header: true });
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    saveAs(blob, `relatorio_cclass_${activeModule}_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  if (notas.length === 0) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-8">
        <div className="mb-6">
          <ReportHeading title={<> {reportTitle} </>}>
            <p className="text-sm text-[#94a3b8]">{activeModule === 'nfe' ? 'Consulte a base BK ou leia os XMLs de NF-e.' : 'Nenhum XML deste tipo carregado.'}</p></ReportHeading>
        </div>
        {activeModule === 'nfe' && <details open className="portal-grid-panel"><summary>Filtros da consulta</summary><div className="mb-5 grid gap-3 rounded-xl border border-sky-500/30 bg-[#1e293b] p-4 sm:grid-cols-[180px_180px_180px_auto]"><label className="text-xs text-[#94a3b8]">Data inicial<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white" /></label><label className="text-xs text-[#94a3b8]">Data final<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white" /></label><label className="text-xs text-[#94a3b8]">Quantidade na tela<select value={limit} onChange={(event) => setLimit(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white">{[10,20,50,100,200,500,1000,2000,5000].map((value) => <option key={value}>{value}</option>)}</select></label><button onClick={() => setCentralNotas(bkDocumentsToNotas(documents.filter((item) => { const issueDay = item.issueDate.slice(0, 10); return activeModule === 'nfe' && (!dateFrom || issueDay >= dateFrom) && (!dateTo || issueDay <= dateTo); }).slice(0, limit)))} className="self-end rounded-lg bg-[#38bdf8] px-4 py-2 font-semibold text-[#0f172a]">Buscar no banco de dados</button></div></details>}
        {!batch && <UploadDropzone
          onFilesSelected={handleFiles}
          accept=".zip"
          label="Arraste um arquivo ZIP com XMLs aqui"
          sublabel="Aceita apenas arquivos ZIP contendo XMLs fiscais"
        />}
        {(progress.total > 0 || progress.message) && (
          <div className="mt-6">
            <ProgressBar
              progress={progress.total > 0 ? (progress.current / progress.total) * 100 : 0}
              message={progress.message}
              status={progress.status === "error" ? "error" : "processing"}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <div>
          <ReportHeading title={<> {reportTitle} </>}>
            <p className="text-sm text-[#94a3b8]">{notas.length} notas da {centralNotas.length ? 'base central' : 'importação avulsa'}</p></ReportHeading>
        </div>
        <div className="flex gap-2">
          <button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-[#334155] bg-[#1e293b] px-4 py-2 text-sm text-[#f1f5f9] transition-colors hover:bg-[#334155]">
            <Printer className="h-4 w-4" /> Imprimir
          </button>
          <button onClick={exportCSV} className="flex items-center gap-2 rounded-lg bg-[#38bdf8] px-4 py-2 text-sm font-medium text-[#0f172a] transition-colors hover:bg-[#0ea5e9]">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          {!batch && <button onClick={() => { setCentralNotas([]); setUploadedNotas([]); setChartSelection([]); setProgress({ current: 0, total: 0, message: '', status: 'idle' }); }} className="flex items-center gap-2 rounded-lg border border-[#334155] bg-[#1e293b] px-4 py-2 text-sm text-[#f1f5f9] transition-colors hover:bg-[#334155]">Nova consulta</button>}
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={FolderOpen} label="Total Arquivos" value={notas.length} color="#38bdf8" />
        <KpiCard icon={TrendingUp} label="Média por Nota" value={formatCurrency(cClassData.totalValor / notas.length || 0)} color="#8b5cf6" />
      </div>

      <details open className="portal-grid-panel mb-6 print:hidden">
        <summary>{isNFCom ? 'Top 12 códigos cClass por valor' : isService ? 'Top 12 códigos de serviço por valor' : 'Top 12 classificações CFOP por valor'}</summary>
        <div className="portal-grid-toolbar mb-2" aria-label="Filtrar classificações pelo gráfico">
          {chartData.map(item => <button key={item.fullName} type="button" aria-pressed={chartSelection.includes(item.fullName)} onClick={() => toggleClass(item.fullName)}>{item.fullName}</button>)}
          {chartSelection.length > 0 && <button type="button" onClick={() => setChartSelection([])}>Limpar seleção do gráfico</button>}
        </div>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData} layout="vertical" margin={{ left: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis type="number" stroke="#94a3b8" tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} />
            <YAxis type="category" dataKey="name" stroke="#94a3b8" width={120} tick={{ fontSize: 11 }} />
            <Tooltip
              contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px', color: '#f1f5f9' }}
              formatter={(value: number) => formatCurrency(value)}
            />
            <Bar dataKey="valor" fill="#38bdf8" radius={[0, 4, 4, 0]} cursor="pointer" onClick={(_, index) => { const item = chartData[index]; if (item) toggleClass(item.fullName); }}>
              {chartData.map((item, idx) => (
                <Cell key={item.fullName} opacity={!chartSelection.length || chartSelection.includes(item.fullName) ? 1 : 0.25} fill={['#38bdf8', '#22c55e', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#84cc16', '#f97316', '#ec4899', '#14b8a6', '#a855f7', '#eab308'][idx % 12]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </details>

      <details open className="portal-grid-panel mb-6">
        <summary>{isNFCom ? 'Resumo por cClass do XML' : isService ? 'Resumo por item da lista de serviços' : 'Resumo por classificação da Configuração CFOP'}</summary>
        <ReportGrid report={`cclass-${activeModule}-resumo`} title="Resumo por classificação"
          rows={visibleSummary} columns={summaryColumns.map(column => column.id === 'code' ? { ...column, label: classificationLabel, width: isService ? 200 : column.width } : column)} rowKey={row => row.cClass}
          details={isService ? undefined : row => <ReportGrid report={`cclass-${activeModule}-cfop`} title={`CFOP de ${row.cClass}`}
            rows={[...row.cfops.values()].sort((a, b) => b.valorTotal - a.valorTotal)}
            columns={cfopColumns} rowKey={item => item.cfop} />} />
      </details>

      <details open className="portal-grid-panel">
        <summary>Itens ({filteredItems.length})</summary>
        <ReportGrid report={`cclass-${activeModule}-itens`} title="Itens por classificação" rows={filteredItems}
          columns={detailColumns} rowKey={item => item.rowId}
          toolbar={<label className="portal-grid-search"><Search size={14} />
            <input type="search" aria-label="Filtrar itens" placeholder={isService ? 'Serviço, código, prestador...' : isNFCom ? 'Item, cClass, CFOP...' : 'Produto, NCM, CFOP...'} value={filter} onChange={event => setFilter(event.target.value)} />
          </label>}
          details={item => <dl className="portal-grid-record">
            {detailColumns.map(column => <div key={column.id}><dt>{column.label}</dt><dd>{column.kind === 'currency'
              ? formatCurrency(Number(column.value(item))) : column.value(item) || '—'}</dd></div>)}
          </dl>} />
      </details>
    </div>
  );
}

function getCClassDesc(cClass: string): string {
  const map: Record<string, string> = {
    'SEM_CLASS': 'Sem Classificacao',
    'Remessa': 'CFOP configurado como Remessa',
    'Exportação': 'CFOP configurado como Exportação',
    'Venda Interna': 'CFOP configurado como Venda Interna',
    'Devolução': 'CFOP configurado como Devolução',
    'MERCADORIA': 'Mercadoria para Revenda',
    'MATERIA_PRIMA': 'Materia Prima',
    'EMBALAGEM': 'Embalagem',
    'SERVICO': 'Servicos',
    'ATIVO': 'Ativo Imobilizado',
    'USO_CONSUMO': 'Uso e Consumo',
  };
  return map[cClass] || cClass;
}
