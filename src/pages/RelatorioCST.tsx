import type { NotaFiscal } from '@/types/fiscal';
import MixedFiscalReport from '@/components/shared/MixedFiscalReport';
import ReportHeading from '@/components/shared/ReportHeading';
import ReportGrid from '@/components/shared/ReportGrid';
import { useState, useCallback, useMemo } from 'react';
import { useModule } from '@/context/ModuleContext';
import { processZipFile } from '@/parsers/zipProcessor';
import { parseNFEItensFlat } from '@/parsers/nfeParser';
import { parseNFCEItensFlat } from '@/parsers/nfceParser';
import UploadDropzone from '@/components/shared/UploadDropzone';
import ProgressBar from '@/components/shared/ProgressBar';
import KpiCard from '@/components/shared/KpiCard';
import {
  FileText,
  FolderOpen,
  DollarSign,
  BarChart3,
  Search,
  Printer,
  Download,
  AlertCircle,
} from 'lucide-react';
import Papa from 'papaparse';
import { saveAs } from 'file-saver';

interface CSTItem {
  cst: string;
  ncm: string;
  cfop: string;
  produto: string;
  baseCalc: number;
  icms: number;
  icmsST: number;
  valorTotal: number;
  aliquota: number;
  cClass: string;
}

interface CSTSummary {
  cst: string;
  descricao: string;
  quantidade: number;
  baseCalc: number;
  icms: number;
  icmsST: number;
  valorTotal: number;
}

export default function RelatorioCST() {
  const { activeModule, allReportModules } = useModule();

  if (allReportModules) return <MixedFiscalReport path="/relatorio-cst" render={(module, batch) =>
    module === 'nfe' || module === 'nfce' ? <CSTReport activeModule={module} batch={batch} /> : null} />;
  if (activeModule !== 'nfe' && activeModule !== 'nfce') {
    return (
      <div className="mx-auto max-w-[600px] px-6 py-16 text-center">
        <AlertCircle className="mx-auto mb-4 h-12 w-12 text-[#f59e0b]" />
        <ReportHeading title={<> Módulo não suportado </>}>
            <p className="mt-2 text-[#94a3b8]">O relatório CST está disponível apenas para NF-e e NFC-e. Selecione um desses módulos no navbar.</p></ReportHeading>
      </div>
    );
  }

  return <CSTReport key={activeModule} activeModule={activeModule} />;
}

function CSTReport({ activeModule, batch }: { activeModule: 'nfe' | 'nfce'; batch?: NotaFiscal[] }) {
  const [uploadedItems, setItems] = useState<CSTItem[]>([]);
  const parsedBatch = useMemo(() => batch?.flatMap(note => note.xmlContent
    ? activeModule === 'nfe' ? parseNFEItensFlat(note.xmlContent) : parseNFCEItensFlat(note.xmlContent)
    : []), [activeModule, batch]);
  const items = parsedBatch ?? uploadedItems;
  const [notasCount, setNotasCount] = useState(0);
  const [progress, setProgress] = useState<{ current: number; total: number; message: string; status: 'idle' | 'processing' | 'completed' | 'error' }>({ current: 0, total: 0, message: '', status: 'idle' });
  const [filter, setFilter] = useState('');

  const handleFiles = useCallback(async (files: File[]) => {
    const zipFile = files.find(file => /\.zip$/i.test(file.name));
    if (!zipFile) {
      setProgress({ current: 0, total: 0, message: 'Selecione um ZIP', status: 'idle' });
      return;
    }
    setProgress({ current: 0, total: 100, message: 'Iniciando...', status: 'idle' });

    try {
      const result = await processZipFile(zipFile, activeModule, (current, total, message) => {
        setProgress({ current, total, message, status: 'idle' });
      });

      const allItems: CSTItem[] = [];
      result.notas.forEach(nota => {
        if (nota.xmlContent) {
          const flat = activeModule === 'nfe'
            ? parseNFEItensFlat(nota.xmlContent)
            : parseNFCEItensFlat(nota.xmlContent);
          allItems.push(...flat);
        }
      });

      setItems(allItems);
      setNotasCount(result.processedFiles);
      setProgress({ current: result.processedFiles, total: result.totalFiles, message: result.errors.length ? result.errors[0] : 'Leitura concluída.', status: result.processedFiles ? 'completed' : 'error' });
    } catch (err) {
      setProgress({ current: 0, total: 0, message: (err as Error).message, status: 'idle' });
    }
  }, [activeModule]);

  const cstSummary = useMemo<CSTSummary[]>(() => {
    const map = new Map<string, CSTSummary>();
    items.forEach(item => {
      if (!map.has(item.cst)) {
        map.set(item.cst, { cst: item.cst, descricao: getCSTDesc(item.cst), quantidade: 0, baseCalc: 0, icms: 0, icmsST: 0, valorTotal: 0 });
      }
      const s = map.get(item.cst)!;
      s.quantidade++;
      s.baseCalc += item.baseCalc;
      s.icms += item.icms;
      s.icmsST += item.icmsST;
      s.valorTotal += item.valorTotal;
    });
    return Array.from(map.values()).sort((a, b) => b.valorTotal - a.valorTotal);
  }, [items]);

  const totalValor = useMemo(() => items.reduce((s, i) => s + i.valorTotal, 0), [items]);
  const totalICMS = useMemo(() => items.reduce((s, i) => s + i.icms, 0), [items]);

  const filteredItems = useMemo(() => {
    let data = items;
    if (filter) {
      const f = filter.toLowerCase();
      data = data.filter(i =>
        i.cst.includes(f) || i.ncm.includes(f) || i.cfop.includes(f) ||
        i.produto.toLowerCase().includes(f) || i.cClass.toLowerCase().includes(f)
      );
    }
    return data;
  }, [items, filter]);

  const exportCSV = () => {
    const csv = Papa.unparse(items, { delimiter: ';' });
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    saveAs(blob, `relatorio_cst_${activeModule}_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-8">
        <div className="mb-6">
          <ReportHeading title={<> Relatório CST {activeModule === 'nfe' ? 'NF-e' : 'NFC-e'} </>}>
            <p className="text-sm text-[#94a3b8]">Faça upload de um ZIP com XMLs para análise de CST</p></ReportHeading>
        </div>
        {!batch && <UploadDropzone onFilesSelected={handleFiles} accept=".zip" label="Arraste um ZIP com XMLs aqui" sublabel={`XMLs de ${activeModule === 'nfe' ? 'NF-e modelo 55' : 'NFC-e modelo 65'}`} />}
        {(progress.total > 0 || progress.message) && (
          <div className="mt-6">
            <ProgressBar progress={progress.total > 0 ? (progress.current / progress.total) * 100 : 0} message={progress.message} status={progress.status === "error" ? "error" : "processing"} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <div>
          <ReportHeading title={<> Relatório CST {activeModule === 'nfe' ? 'NF-e' : 'NFC-e'} </>}>
            <p className="text-sm text-[#94a3b8]">{batch?.length ?? notasCount} notas, {items.length} itens</p></ReportHeading>
        </div>
        <div className="flex gap-2">
          <button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-[#334155] bg-[#1e293b] px-4 py-2 text-sm text-[#f1f5f9] hover:bg-[#334155]">
            <Printer className="h-4 w-4" /> Imprimir
          </button>
          <button onClick={exportCSV} className="flex items-center gap-2 rounded-lg bg-[#38bdf8] px-4 py-2 text-sm font-medium text-[#0f172a] hover:bg-[#0ea5e9]">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          {!batch && <button onClick={() => { setItems([]); setProgress({ current: 0, total: 0, message: '', status: 'idle' }); }} className="flex items-center gap-2 rounded-lg border border-[#334155] bg-[#1e293b] px-4 py-2 text-sm text-[#f1f5f9] hover:bg-[#334155]">
            Novo Upload
          </button>}
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={FolderOpen} label="Total Notas" value={batch?.length ?? notasCount} color="#38bdf8" />
        <KpiCard icon={DollarSign} label="Valor Total" value={formatCurrency(totalValor)} color="#22c55e" />
        <KpiCard icon={BarChart3} label="Total ICMS" value={formatCurrency(totalICMS)} color="#f59e0b" />
        <KpiCard icon={FileText} label="Total Itens" value={items.length} color="#8b5cf6" />
      </div>

      <div className="mb-6 rounded-xl border border-[#334155] bg-[#1e293b] p-5">
        <h3 className="mb-4 text-sm font-semibold text-[#f1f5f9]">Resumo por CST</h3>
        <ReportGrid report={'cst-resumo-' + activeModule} title="Resumo por CST" rows={cstSummary.map((row, index) => ({ ...row, gridIndex: index }))} rowKey={row => row.gridIndex} columns={[
            { id: 'cst', label: 'CST', value: row => row.cst },
            { id: 'descricao', label: 'Descrição', value: row => row.descricao, width: 260 },
            { id: 'quantidade', label: 'Qtd', value: row => row.quantidade, kind: 'number', aggregate: 'sum', width: 175 },
            { id: 'baseCalc', label: 'Base Calc', value: row => row.baseCalc, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'icms', label: 'ICMS', value: row => row.icms, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'icmsST', label: 'ICMS ST', value: row => row.icmsST, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'valorTotal', label: 'Valor Total', value: row => row.valorTotal, kind: 'currency', aggregate: 'sum', width: 175 },
          ]} />
      </div>

      <div className="rounded-xl border border-[#334155] bg-[#1e293b] p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-semibold text-[#f1f5f9]">Itens Detalhados ({filteredItems.length})</h3>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
            <input type="text" placeholder="Filtrar..." value={filter} onChange={e => setFilter(e.target.value)} className="w-full rounded-lg border border-[#334155] bg-[#0f172a] py-2 pl-9 pr-3 text-sm text-[#f1f5f9] placeholder-[#475569] focus:border-[#38bdf8] focus:outline-none sm:w-72" />
          </div>
        </div>
        <ReportGrid report={'cst-itens-' + activeModule} title="Itens Detalhados" rows={filteredItems.map((row, index) => ({ ...row, gridIndex: index }))} rowKey={row => row.gridIndex} columns={[
            { id: 'produto', label: 'Produto', value: row => row.produto, width: 260 },
            { id: 'ncm', label: 'NCM', value: row => row.ncm },
            { id: 'cfop', label: 'CFOP', value: row => row.cfop },
            { id: 'cClass', label: 'cClass', value: row => row.cClass },
            { id: 'cst', label: 'CST', value: row => row.cst },
            { id: 'aliquota', label: 'Alíq', value: row => row.aliquota, kind: 'number', format: value => Number(value).toFixed(2) + '%' },
            { id: 'baseCalc', label: 'Base Calc', value: row => row.baseCalc, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'icms', label: 'ICMS', value: row => row.icms, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'valorTotal', label: 'Valor', value: row => row.valorTotal, kind: 'currency', aggregate: 'sum', width: 175 },
          ]} />

      </div>
    </div>
  );
}

function getCSTDesc(cst: string): string {
  const map: Record<string, string> = {
    '00': 'Tributada integralmente',
    '10': 'Tributada com ICMS ST',
    '20': 'Com reducao de base calc',
    '30': 'Isenta ou nao tributada ST',
    '40': 'Isenta',
    '41': 'Nao tributada',
    '50': 'Suspensao',
    '51': 'Diferimento',
    '60': 'ICMS cobrado por ST',
    '70': 'Com reducao de BC e ICMS ST',
    '90': 'Outras',
    '101': 'Tributada SN com permissao credito',
    '102': 'Tributada SN sem permissao credito',
    '103': 'Isencao SN para faixa receita bruta',
    '201': 'Tributada SN com permissao credito e ST',
    '202': 'Tributada SN sem permissao credito e ST',
    '203': 'Isencao SN para faixa receita bruta e ST',
    '300': 'Imune',
    '400': 'Nao tributada SN',
    '500': 'ICMS cobrado por ST ou FCP',
    '900': 'Outros SN',
  };
  return map[cst] || 'CST ' + cst;
}
