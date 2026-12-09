import MixedFiscalReport from '@/components/shared/MixedFiscalReport';
import ReportHeading from '@/components/shared/ReportHeading';
import ReportGrid from '@/components/shared/ReportGrid';
import { useState, useCallback, useMemo } from 'react';
import { useModule } from '@/context/ModuleContext';
import { processZipFile } from '@/parsers/zipProcessor';
import UploadDropzone from '@/components/shared/UploadDropzone';
import ProgressBar from '@/components/shared/ProgressBar';
import KpiCard from '@/components/shared/KpiCard';
import type { FiscalModule, NotaFiscal, ImpostoSummary, ImpostoRetido } from '@/types/fiscal';
import {
  Receipt,
  FolderOpen,
  DollarSign,
  AlertTriangle,
  Search,
  Printer,
  Download,
} from 'lucide-react';
import Papa from 'papaparse';
import { saveAs } from 'file-saver';
import { useBK } from '@/context/BKContext';
import { bkDocumentsToNotas } from '@/services/bkFiscalAdapter';

const today = new Date();
const initialPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
const finalPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;

export default function ResumoImposto() {
  const { activeModule, allReportModules } = useModule();
  if (allReportModules) return <MixedFiscalReport path="/resumo-imposto" render={(module, batch) =>
    <ResumoImpostoReport activeModule={module} batch={batch} />} />;
  return <ResumoImpostoReport key={activeModule} activeModule={activeModule} />;
}

function ResumoImpostoReport({ activeModule, batch }: { activeModule: FiscalModule; batch?: NotaFiscal[] }) {
  const { documents } = useBK();
  const [uploadedNotas, setUploadedNotas] = useState<NotaFiscal[]>([]);
  const [centralNotas, setCentralNotas] = useState<NotaFiscal[]>([]);
  const [dateFrom, setDateFrom] = useState(initialPeriod); const [dateTo, setDateTo] = useState(finalPeriod); const [limit, setLimit] = useState(100);
  const notas = centralNotas.length ? centralNotas : batch ?? uploadedNotas;
  const [progress, setProgress] = useState<{ current: number; total: number; message: string; status: 'idle' | 'processing' | 'completed' | 'error' }>({ current: 0, total: 0, message: '', status: 'idle' });
  const [filter, setFilter] = useState('');

  const handleFiles = useCallback(async (files: File[]) => {
    const zipFile = files.find(file => /\.zip$/i.test(file.name));
    if (!zipFile) {
      setProgress({ current: 0, total: 0, message: 'Selecione um arquivo ZIP', status: 'idle' });
      return;
    }
    setProgress({ current: 0, total: 100, message: 'Iniciando...', status: 'idle' });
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

  const { impostos, retidos, totalICMS, totalImpostos } = useMemo(() => {
    const impMap = new Map<string, ImpostoSummary>();
    const retMap = new Map<string, ImpostoRetido>();
    let totalICMS = 0;
    let totalImpostos = 0;

    notas.forEach(nota => {
      nota.produtos.forEach(prod => {
        const key = `${prod.icms.cst || '000'}_${prod.cfop}`;
        if (!impMap.has(key)) {
          impMap.set(key, {
            cstICMS: prod.icms.cst || '000',
            cfop: prod.cfop,
            descricao: getCSTDesc(prod.icms.cst),
            baseCalc: 0, valorICMS: 0, valorICMSST: 0, valorTotal: 0, quantidade: 0,
          });
        }
        const item = impMap.get(key)!;
        item.baseCalc += prod.icms.baseCalc;
        item.valorICMS += prod.icms.valor;
        item.valorICMSST += prod.icms.valorST;
        item.valorTotal += prod.valorTotal;
        item.quantidade++;

        totalICMS += prod.icms.valor;
        totalImpostos += prod.icms.valor + prod.ipi.valor + prod.pis.valor + prod.cofins.valor;

        if (prod.ipi.valor > 0) {
          const ipiKey = `IPI_${prod.ipi.cst}`;
          if (!retMap.has(ipiKey)) {
            retMap.set(ipiKey, { tipo: 'IPI', baseCalc: 0, aliquota: prod.ipi.aliquota, valor: 0 });
          }
          retMap.get(ipiKey)!.valor += prod.ipi.valor;
          retMap.get(ipiKey)!.baseCalc += prod.ipi.baseCalc;
        }
        if (prod.pis.valor > 0) {
          const pisKey = `PIS_${prod.pis.cst}`;
          if (!retMap.has(pisKey)) {
            retMap.set(pisKey, { tipo: 'PIS', baseCalc: 0, aliquota: prod.pis.aliquota, valor: 0 });
          }
          retMap.get(pisKey)!.valor += prod.pis.valor;
          retMap.get(pisKey)!.baseCalc += prod.pis.baseCalc;
        }
        if (prod.cofins.valor > 0) {
          const cofKey = `COFINS_${prod.cofins.cst}`;
          if (!retMap.has(cofKey)) {
            retMap.set(cofKey, { tipo: 'COFINS', baseCalc: 0, aliquota: prod.cofins.aliquota, valor: 0 });
          }
          retMap.get(cofKey)!.valor += prod.cofins.valor;
          retMap.get(cofKey)!.baseCalc += prod.cofins.baseCalc;
        }
      });
    });

    return {
      impostos: Array.from(impMap.values()).sort((a, b) => b.valorICMS - a.valorICMS),
      retidos: Array.from(retMap.values()),
      totalICMS,
      totalImpostos,
    };
  }, [notas]);

  const totalValor = useMemo(() => notas.reduce((sum, n) => sum + n.totais.valorNota, 0), [notas]);

  const filteredImpostos = useMemo(() => {
    if (!filter) return impostos;
    const f = filter.toLowerCase();
    return impostos.filter(i =>
      i.cstICMS.includes(f) || i.cfop.includes(f) || i.descricao.toLowerCase().includes(f)
    );
  }, [impostos, filter]);

  const exportCSV = () => {
    const data = impostos.map(i => ({
      CST_ICMS: i.cstICMS,
      CFOP: i.cfop,
      Descricao: i.descricao,
      Base_Calc: i.baseCalc.toFixed(2),
      Valor_ICMS: i.valorICMS.toFixed(2),
      Valor_ICMS_ST: i.valorICMSST.toFixed(2),
      Valor_Total: i.valorTotal.toFixed(2),
      Quantidade: i.quantidade,
    }));
    const csv = Papa.unparse(data, { delimiter: ';' });
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    saveAs(blob, `relatorio_imposto_${activeModule}_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  if (notas.length === 0) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-8">
        <div className="mb-6">
          <ReportHeading title={<> Relatório por Imposto </>}>
            <p className="text-sm text-[#94a3b8]">{activeModule === 'nfe' ? 'Consulte a base BK ou leia os XMLs de NF-e.' : 'Nenhum XML deste tipo carregado.'}</p></ReportHeading>
        </div>
        {activeModule === 'nfe' && <div className="mb-5 grid gap-3 rounded-xl border border-sky-500/30 bg-[#1e293b] p-4 sm:grid-cols-[180px_180px_180px_auto]"><label className="text-xs text-[#94a3b8]">Data inicial<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white" /></label><label className="text-xs text-[#94a3b8]">Data final<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white" /></label><label className="text-xs text-[#94a3b8]">Quantidade na tela<select value={limit} onChange={(event) => setLimit(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white">{[10,20,50,100,200,500,1000,2000,5000].map((value) => <option key={value}>{value}</option>)}</select></label><button onClick={() => setCentralNotas(bkDocumentsToNotas(documents.filter((item) => { const issueDay = item.issueDate.slice(0, 10); return activeModule === 'nfe' && (!dateFrom || issueDay >= dateFrom) && (!dateTo || issueDay <= dateTo); }).slice(0, limit)))} className="self-end rounded-lg bg-[#38bdf8] px-4 py-2 font-semibold text-[#0f172a]">Buscar no banco de dados</button></div>}
        {!batch && <UploadDropzone onFilesSelected={handleFiles} accept=".zip" label="Arraste um ZIP com XMLs aqui" sublabel="XMLs fiscais compactados em ZIP" />}
        {(progress.total > 0 || progress.message) && (
          <div className="mt-6">
            <ProgressBar progress={progress.total > 0 ? (progress.current / progress.total) * 100 : 0} message={progress.message} status={progress.status === "error" ? "error" : "processing"} />
          </div>
        )}
      </div>
    );
  }

  if (activeModule === 'nfse') {
    return <div className="mx-auto max-w-[1400px] px-6 py-8">
      <ReportHeading title="Impostos da NFS-e"><p className="text-sm text-slate-400">ISS informado no XML da nota de serviço.</p></ReportHeading>
      {!batch && <button type="button" className="bk-button-secondary my-4" onClick={() => setUploadedNotas([])}>Nova consulta</button>}
      <details open className="portal-grid-panel mt-4"><summary>Serviços e ISS</summary>
        <ReportGrid report="imposto-nfse" title="Serviços e ISS" rows={notas.map((nota, index) => ({ nota, index }))} rowKey={row => row.index}
          columns={[
            { id: 'numero', label: 'Número', value: row => row.nota.numero },
            { id: 'prestador', label: 'Prestador', value: row => row.nota.emitente.nome, width: 220 },
            { id: 'emissao', label: 'Emissão', value: row => row.nota.dataEmissao, kind: 'date' },
            { id: 'servico', label: 'Item da lista de serviços', value: row => row.nota.produtos[0]?.cClass === 'SEM_CLASS' ? '' : row.nota.produtos[0]?.cClass, width: 205 },
            { id: 'municipal', label: 'Código de tributação municipal', value: row => row.nota.servico?.codigoMunicipal, width: 210 },
            { id: 'valor', label: 'Valor do serviço', value: row => row.nota.totais.valorProdutos, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'iss', label: 'ISS informado', value: row => row.nota.servico?.valorISS, kind: 'currency', aggregate: 'sum', width: 175 },
          ]} />
      </details>
    </div>;
  }

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <div>
          <ReportHeading title={<> Relatório por Imposto </>}>
            <p className="text-sm text-[#94a3b8]">{notas.length} notas da {centralNotas.length ? 'base central' : 'importação avulsa'}</p></ReportHeading>
        </div>
        <div className="flex gap-2">
          <button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-[#334155] bg-[#1e293b] px-4 py-2 text-sm text-[#f1f5f9] hover:bg-[#334155]">
            <Printer className="h-4 w-4" /> Imprimir
          </button>
          <button onClick={exportCSV} className="flex items-center gap-2 rounded-lg bg-[#38bdf8] px-4 py-2 text-sm font-medium text-[#0f172a] hover:bg-[#0ea5e9]">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          {!batch && <button onClick={() => { setCentralNotas([]); setUploadedNotas([]); }} className="flex items-center gap-2 rounded-lg border border-[#334155] bg-[#1e293b] px-4 py-2 text-sm text-[#f1f5f9] hover:bg-[#334155]">Nova consulta</button>}
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={FolderOpen} label="Total Arquivos" value={notas.length} color="#38bdf8" />
        <KpiCard icon={DollarSign} label="Valor Total" value={formatCurrency(totalValor)} color="#22c55e" />
        <KpiCard icon={Receipt} label="Total ICMS" value={formatCurrency(totalICMS)} color="#f59e0b" />
        <KpiCard icon={AlertTriangle} label="Total Impostos" value={formatCurrency(totalImpostos)} color="#ef4444" />
      </div>

      <div className="mb-6 rounded-xl border border-[#334155] bg-[#1e293b] p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-semibold text-[#f1f5f9]">Tabela por CST ICMS + CFOP</h3>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
            <input type="text" placeholder="Filtrar CST ou CFOP..." value={filter} onChange={e => setFilter(e.target.value)} className="w-full rounded-lg border border-[#334155] bg-[#0f172a] py-2 pl-9 pr-3 text-sm text-[#f1f5f9] placeholder-[#475569] focus:border-[#38bdf8] focus:outline-none sm:w-72" />
          </div>
        </div>
        <ReportGrid report={'imposto-resumo-' + activeModule} title="Tabela por CST ICMS + CFOP" rows={filteredImpostos.map((row, index) => ({ ...row, gridIndex: index }))} rowKey={row => row.gridIndex} columns={[
            { id: 'cstICMS', label: 'CST ICMS', value: row => row.cstICMS },
            { id: 'cfop', label: 'CFOP', value: row => row.cfop },
            { id: 'descricao', label: 'Descrição', value: row => row.descricao, width: 260 },
            { id: 'quantidade', label: 'Qtd', value: row => row.quantidade, kind: 'number', aggregate: 'sum', width: 175 },
            { id: 'baseCalc', label: 'Base Calc', value: row => row.baseCalc, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'valorICMS', label: 'ICMS', value: row => row.valorICMS, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'valorICMSST', label: 'ICMS ST', value: row => row.valorICMSST, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'valorTotal', label: 'Valor Total', value: row => row.valorTotal, kind: 'currency', aggregate: 'sum', width: 175 },
          ]} />
      </div>

      {retidos.length > 0 && (
        <div className="rounded-xl border border-[#334155] bg-[#1e293b] p-5">
          <h3 className="mb-4 text-sm font-semibold text-[#f1f5f9]">Impostos Retidos</h3>
          <ReportGrid report={'imposto-retidos-' + activeModule} title="Impostos Retidos" rows={retidos.map((row, index) => ({ ...row, gridIndex: index }))} rowKey={row => row.gridIndex} columns={[
            { id: 'tipo', label: 'Tipo', value: row => row.tipo },
            { id: 'baseCalc', label: 'Base Calc', value: row => row.baseCalc, kind: 'currency', aggregate: 'sum', width: 175 },
            { id: 'aliquota', label: 'Alíquota', value: row => row.aliquota, kind: 'number', format: value => Number(value).toFixed(2) + '%' },
            { id: 'valor', label: 'Valor Retido', value: row => row.valor, kind: 'currency', aggregate: 'sum', width: 175 },
          ]} />
        </div>
      )}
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
