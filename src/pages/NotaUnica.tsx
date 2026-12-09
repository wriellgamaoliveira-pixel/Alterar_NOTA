import ReportHeading from '@/components/shared/ReportHeading';
import ReportGrid, { type GridColumn } from '@/components/shared/ReportGrid';
import { useState, useCallback } from 'react';
import { useModule } from '@/context/ModuleContext';
import { processXmlFile } from '@/parsers/zipProcessor';
import UploadDropzone from '@/components/shared/UploadDropzone';
import { MODULES, type FiscalModule, type NotaFiscal, type Produto } from '@/types/fiscal';
import type { BKDocument } from '@/types/bk';
import { useBK } from '@/context/BKContext';
import { bkDocumentToNotaFiscal } from '@/services/bkFiscalAdapter';
import { openDanfe } from '@/services/danfe';
import {
  Building2,
  User,
  Receipt,
  AlertCircle,
} from 'lucide-react';

const dayLabel = (value: string) => new Date(value).toLocaleDateString('pt-BR');
const today = new Date();
const initialPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
const finalPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;

export default function NotaUnica() {
  const { activeModule } = useModule();
  return <NotaUnicaModule key={activeModule} activeModule={activeModule} />;
}

function NotaUnicaModule({ activeModule }: { activeModule: FiscalModule }) {
  const moduleName = MODULES.find(module => module.id === activeModule)?.name;
  const isService = activeModule === 'nfse';
  const isCommunication = activeModule === 'nfcom';
  const hasGoods = activeModule === 'nfe' || activeModule === 'nfce';
  const { documents } = useBK();
  const [notaAvulsa, setNota] = useState<NotaFiscal | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [results, setResults] = useState<BKDocument[]>([]);
  const [dateFrom, setDateFrom] = useState(initialPeriod); const [dateTo, setDateTo] = useState(finalPeriod); const [term, setTerm] = useState(''); const [limit, setLimit] = useState(50);
  const selectedDocument = results.find((item) => item.accessKey === selectedKey) || results[0];
  const nota = notaAvulsa || (selectedDocument ? bkDocumentToNotaFiscal(selectedDocument) : null);
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const handleFiles = useCallback(async (files: File[]) => {
    setError('');
    setNota(null);
    setLoading(true);

    try {
      const xmlFile = files.find(file => /\.xml$/i.test(file.name));
      if (!xmlFile) {
        setError('Por favor, selecione um arquivo XML');
        setLoading(false);
        return;
      }
      const result = await processXmlFile(xmlFile, activeModule);
      setNota(result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [activeModule]);

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '-';
    try {
      return new Date(dateStr).toLocaleDateString('pt-BR');
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8">
      <div className="mb-6">
        <ReportHeading title={<> Nota Única </>}>
            <p className="text-sm text-[#94a3b8]">{activeModule === 'nfe' ? 'Consulte uma NF-e da base BK ou carregue um XML.' : 'Carregue um XML de ' + moduleName + ' para visualizar os campos desse tipo.'}</p></ReportHeading>
      </div>

      {activeModule === 'nfe' && <section className="mb-5 rounded-xl border border-sky-500/30 bg-[#1e293b] p-4"><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[170px_170px_1fr_150px_auto]"><label className="text-xs text-[#94a3b8]">Data inicial<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white" /></label><label className="text-xs text-[#94a3b8]">Data final<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white" /></label><label className="text-xs text-[#94a3b8]">Número da nota ou fornecedor<input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Digite para consultar" className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white" /></label><label className="text-xs text-[#94a3b8]">Quantidade na lista<select value={limit} onChange={(event) => setLimit(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-3 py-2 text-white">{[10,20,50,100,200,500,1000,2000,5000].map((value) => <option key={value}>{value}</option>)}</select></label><button onClick={() => { const normalized = term.toLowerCase().trim(); setNota(null); setSelectedKey(''); setResults(documents.filter((item) => { const issueDay = item.issueDate.slice(0, 10); return activeModule === 'nfe' && item.model === '55' && (!dateFrom || issueDay >= dateFrom) && (!dateTo || issueDay <= dateTo) && (!normalized || `${item.number} ${item.issuerName}`.toLowerCase().includes(normalized)); }).slice(0, limit)); }} className="self-end rounded-lg bg-[#38bdf8] px-4 py-2 font-semibold text-[#0f172a]">Consultar banco</button></div></section>}

      {results.length > 0 && <label className="mb-5 block text-sm text-[#94a3b8]">Nota encontrada<select value={notaAvulsa ? '' : (selectedDocument?.accessKey || '')} onChange={(event) => { setNota(null); setSelectedKey(event.target.value); }} className="mt-2 w-full rounded-lg border border-[#334155] bg-[#1e293b] px-3 py-2 text-[#f1f5f9]"><option value="" disabled>Selecione uma nota</option>{results.map((item) => <option key={item.id} value={item.accessKey}>{item.number} — {item.issuerName} — {dayLabel(item.issueDate)}</option>)}</select></label>}

      {!nota && (
        <UploadDropzone
          onFilesSelected={handleFiles}
          accept=".xml"
          label="Arraste um arquivo XML aqui ou clique para selecionar"
          sublabel="Apenas arquivos XML de nota fiscal"
        />
      )}

      {loading && (
        <div className="mt-6 rounded-xl border border-[#334155] bg-[#1e293b] p-8 text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[#38bdf8] border-t-transparent" />
          <p className="text-sm text-[#94a3b8]">Processando XML...</p>
        </div>
      )}

      {error && (
        <div className="mt-6 flex items-center gap-3 rounded-xl border border-[#ef4444]/30 bg-[#ef4444]/10 p-4">
          <AlertCircle className="h-5 w-5 text-[#ef4444]" />
          <p className="text-sm text-[#ef4444]">{error}</p>
        </div>
      )}

      {nota && (
        <div className="mt-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#f1f5f9]">
              {moduleName} {nota.numero}{!isService && nota.serie ? ' · Série ' + nota.serie : ''}
            </h2>
            <div className="flex gap-2">{!notaAvulsa && selectedDocument && <><button onClick={() => openDanfe(selectedDocument)} className="rounded-lg bg-[#38bdf8] px-4 py-2 text-sm font-semibold text-[#0f172a]">Visualizar DANFE</button><button onClick={() => openDanfe(selectedDocument, true)} className="rounded-lg bg-[#22c55e] px-4 py-2 text-sm font-semibold text-white">Imprimir</button></>}<button
              onClick={() => { setNota(null); setError(''); setSelectedKey(''); setResults([]); }}
              className="rounded-lg border border-[#334155] bg-[#1e293b] px-4 py-2 text-sm text-[#f1f5f9] transition-colors hover:bg-[#334155]"
            >
              {activeModule === 'nfe' ? 'Voltar à consulta' : 'Ler outro XML'}
            </button></div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-[#334155] bg-[#1e293b] p-5">
              <div className="mb-3 flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#38bdf8]" />
                <h3 className="text-sm font-semibold text-[#f1f5f9]">Dados da Nota</h3>
              </div>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Chave</span>
                  <span className="max-w-[200px] truncate font-mono text-[#f1f5f9]">{nota.chave}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Número</span>
                  <span className="text-[#f1f5f9]">{nota.numero}</span>
                </div>
                {!isService && <>
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Série</span>
                  <span className="text-[#f1f5f9]">{nota.serie}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Modelo</span>
                  <span className="text-[#f1f5f9]">{nota.modelo}</span>
                </div>
                </>}
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Emissão</span>
                  <span className="text-[#f1f5f9]">{formatDate(nota.dataEmissao)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Tipo</span>
                  <span className="text-[#f1f5f9]">{nota.tipoOperacao}</span>
                </div>
                {!isCommunication && nota.naturezaOperacao && (
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Natureza</span>
                  <span className="text-[#f1f5f9]">{nota.naturezaOperacao}</span>
                </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#334155] bg-[#1e293b] p-5">
              <div className="mb-3 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#22c55e]" />
                <h3 className="text-sm font-semibold text-[#f1f5f9]">{isService ? 'Prestador' : 'Emitente'}</h3>
              </div>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">CNPJ</span>
                  <span className="font-mono text-[#f1f5f9]">{nota.emitente.cnpj}</span>
                </div>
                <div>
                  <span className="text-[#94a3b8]">Nome</span>
                  <p className="mt-0.5 text-[#f1f5f9]">{nota.emitente.nome}</p>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">IE</span>
                  <span className="text-[#f1f5f9]">{nota.emitente.ie}</span>
                </div>
                <div>
                  <span className="text-[#94a3b8]">Endereço</span>
                  <p className="mt-0.5 text-[#f1f5f9]">{nota.emitente.endereco}</p>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Município</span>
                  <span className="text-[#f1f5f9]">{nota.emitente.municipio} - {nota.emitente.uf}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#334155] bg-[#1e293b] p-5">
              <div className="mb-3 flex items-center gap-2">
                <User className="h-4 w-4 text-[#f59e0b]" />
                <h3 className="text-sm font-semibold text-[#f1f5f9]">{isService ? 'Tomador' : activeModule === 'nfce' ? 'Consumidor' : 'Destinatário'}</h3>
              </div>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Doc</span>
                  <span className="font-mono text-[#f1f5f9]">{nota.destinatario.cnpj || nota.destinatario.cpf || '-'}</span>
                </div>
                <div>
                  <span className="text-[#94a3b8]">Nome</span>
                  <p className="mt-0.5 text-[#f1f5f9]">{nota.destinatario.nome}</p>
                </div>
                {nota.destinatario.ie && (
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">IE</span>
                    <span className="text-[#f1f5f9]">{nota.destinatario.ie}</span>
                  </div>
                )}
                <div>
                  <span className="text-[#94a3b8]">Endereço</span>
                  <p className="mt-0.5 text-[#f1f5f9]">{nota.destinatario.endereco}</p>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94a3b8]">Município</span>
                  <span className="text-[#f1f5f9]">{nota.destinatario.municipio} - {nota.destinatario.uf}</span>
                </div>
              </div>
            </div>
          </div>

          {nota.comunicacao && <details open className="portal-grid-panel">
            <summary>Assinante e fatura da NFCom</summary>
            <dl className="portal-grid-record">
              <div><dt>Código do assinante</dt><dd>{nota.comunicacao.assinante || '—'}</dd></div>
              <div><dt>Número do contrato</dt><dd>{nota.comunicacao.contrato || '—'}</dd></div>
              <div><dt>Competência</dt><dd>{nota.comunicacao.competencia || '—'}</dd></div>
              <div><dt>Vencimento</dt><dd>{nota.comunicacao.vencimento || '—'}</dd></div>
              <div><dt>Tipo de faturamento (código)</dt><dd>{nota.comunicacao.tipoFaturamento || '—'}</dd></div>
            </dl>
          </details>}
          <details open className="portal-grid-panel">
            <summary>{hasGoods ? 'Itens / Produtos' : 'Serviços e itens'} ({nota.produtos.length})</summary>
            <ReportGrid report={'nota-unica-itens-' + activeModule} title="Itens / Produtos"
              rows={nota.produtos.map((product, index) => ({ ...product, gridId: index }))} rowKey={row => row.gridId}
              columns={([
                { id: 'nome', label: hasGoods ? 'Produto' : 'Serviço / item', value: row => row.nome, width: 250 },
                { id: 'ncm', label: 'NCM', value: row => row.ncm },
                { id: 'cfop', label: 'CFOP', value: row => row.cfop },
                { id: 'cclass', label: isCommunication ? 'cClass' : isService ? 'Item da lista de serviços' : 'Classificação', width: isService ? 200 : 135, value: row => row.cClass },
                { id: 'qtd', label: 'Qtd', value: row => row.quantidade, kind: 'number', aggregate: 'sum', width: 170 },
                { id: 'unit', label: 'V. Unit', value: row => row.valorUnitario, kind: 'currency' },
                { id: 'total', label: 'V. Total', value: row => row.valorTotal, kind: 'currency', aggregate: 'sum', width: 170 },
                { id: 'cst', label: 'CST', value: row => row.icms.cst },
                { id: 'icms', label: 'ICMS', value: row => row.icms.valor, kind: 'currency', aggregate: 'sum', width: 170 },
              ] satisfies GridColumn<Produto & { gridId: number }>[]).filter(column => !(!hasGoods && column.id === 'ncm') &&
                !(isService && ['cfop', 'qtd', 'unit', 'cst', 'icms'].includes(column.id)))} />
          </details>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: hasGoods ? 'Valor Produtos' : 'Valor dos serviços e itens', value: formatCurrency(nota.totais.valorProdutos), color: '#38bdf8' },
              ...(!isService ? [{ label: 'Valor ICMS', value: formatCurrency(nota.totais.valorICMS), color: '#ef4444' }] : []),
              ...(isService && nota.servico?.valorISS !== undefined ? [{ label: 'ISS informado', value: formatCurrency(nota.servico.valorISS), color: '#ef4444' }] : []),
              ...(activeModule === 'nfe' ? [{ label: 'Valor IPI', value: formatCurrency(nota.totais.valorIPI), color: '#f59e0b' }] : []),
              { label: 'Valor Total', value: formatCurrency(nota.totais.valorNota), color: '#22c55e' },
            ].map((item, idx) => (
              <div key={idx} className="rounded-xl border border-[#334155] bg-[#1e293b] p-4 text-center">
                <p className="text-xs text-[#94a3b8]">{item.label}</p>
                <p className="mt-1 text-xl font-bold" style={{ color: item.color, fontFamily: 'JetBrains Mono, monospace' }}>
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          {nota.infoAdicional && (
            <div className="rounded-xl border border-[#334155] bg-[#1e293b] p-5">
              <h3 className="mb-2 text-sm font-semibold text-[#f1f5f9]">Informações Adicionais</h3>
              <p className="text-sm text-[#94a3b8]">{nota.infoAdicional}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
