import ReportHeading from '@/components/shared/ReportHeading';
import ReportGrid from '@/components/shared/ReportGrid';
import { useMemo, useRef, useState } from 'react';
import { FolderOpen, Play, Save, Upload } from 'lucide-react';
import { useBK } from '@/context/BKContext';
import { parseBKXml } from '@/parsers/bkParser';
import type { BKPreviewItem } from '@/types/bk';
import { resolveImportUnit } from '@/services/bkImportUnit';

const resultLabel: Record<BKPreviewItem['result'], string> = {
  pronta: 'Pronta para importar', atualizar: 'Atualizar histórico', incluido: 'Incluído na nova nota',
  registrado: 'Já registrado', inconsistencia: 'Com inconsistência', 'fora-periodo': 'Fora do período',
};

import { useModule } from '@/context/ModuleContext';
import { MODULES, type FiscalModule } from '@/types/fiscal';

export default function BKImport() {
  const { activeModule } = useModule();
  return <ImportForm key={activeModule} moduleId={activeModule} />;
}

function ImportForm({ moduleId }: { moduleId: FiscalModule }) {
  const label = MODULES.find(entry => entry.id === moduleId)!.name;
  const { documents, config, units, importBatch } = useBK();
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [preview, setPreview] = useState<BKPreviewItem[]>([]);
  const [progress, setProgress] = useState({ active: false, current: 0, total: 0, file: '', status: '' });
  const [message, setMessage] = useState('');

  const previewRows = useMemo(() => preview.map(item => ({
    ...item,
    document: item.parsed?.kind === 'document' ? item.parsed.document : undefined,
    date: item.parsed?.kind === 'document' ? item.parsed.document.issueDate
      : item.parsed?.kind === 'event' ? item.parsed.event.date : undefined,
  })), [preview]);
  const readyCount = useMemo(() => preview.filter((item) => ['pronta', 'atualizar', 'incluido'].includes(item.result)).length, [preview]);

  async function readFiles(fileList: FileList | null) {
    const files = Array.from(fileList || []).filter((file) => file.name.toLowerCase().endsWith('.xml'));
    if (!files.length) { setMessage('Nenhum arquivo XML foi selecionado.'); return; }
    setMessage('');
    setPreview([]);
    setProgress({ active: true, current: 0, total: files.length, file: '', status: 'Lendo arquivos localmente…' });
    const parsed: BKPreviewItem[] = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      setProgress({ active: true, current: index + 1, total: files.length, file: file.webkitRelativePath || file.name, status: 'Analisando XML' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      try {
        const result = parseBKXml(await file.text(), file.webkitRelativePath || file.name, config, moduleId);
        const fiscalDate = result.kind === 'document' ? result.document.issueDate : result.event.date;
        const day = fiscalDate.slice(0, 10);
        let status: BKPreviewItem['result'] = 'pronta';
        let detail = 'Validação concluída';
        let requiresUnitConfirmation = false;
        if ((from && day < from) || (to && day > to)) {
          status = 'fora-periodo'; detail = 'Data fiscal fora do intervalo escolhido';
        } else if (result.kind === 'document') {
          const { unit, canConfirmWithoutUnit } = resolveImportUnit(result.document.issuerTaxId, units);
          if (!unit) {
            status = 'inconsistencia';
            detail = 'Emitente não vinculado às unidades cadastradas. Confira se esta nota de fornecedor deve ser importada sem unidade.';
            requiresUnitConfirmation = canConfirmWithoutUnit;
            if (!canConfirmWithoutUnit) detail = 'CNPJ/CPF do emitente ausente ou com formato inválido.';
          }
          else {
            result.document.unitId = unit.id;
            const saved = documents.find((item) =>
              (result.document.accessKey && item.accessKey === result.document.accessKey) || item.complementaryId === result.document.complementaryId);
            status = saved ? (result.document.events.some((event) => !saved.events.some((old) => old.id === event.id)) ? 'atualizar' : 'registrado') : 'pronta';
            detail = status === 'registrado' ? 'Nota e eventos já registrados' : `Unidade: ${unit.nome}`;
          }
        } else {
          const saved = documents.find((item) => item.accessKey === result.accessKey);
          const selected = parsed.find((item) => item.parsed?.kind === 'document' && item.parsed.document.accessKey === result.accessKey);
          if (!saved && !selected) { status = 'inconsistencia'; detail = 'NF-e correspondente não foi encontrada no sistema nem nesta seleção'; }
          else if (saved?.events.some((event) => event.id === result.event.id)) { status = 'registrado'; detail = 'Evento já consta no histórico'; }
          else { status = saved ? 'atualizar' : 'incluido'; detail = saved ? 'Novo evento para nota existente' : 'Evento será anexado à NF-e desta seleção'; }
        }
        parsed.push({ id: `${file.name}-${index}`, fileName: file.webkitRelativePath || file.name, parsed: result, result: status, message: detail, requiresUnitConfirmation });
      } catch (error) {
        parsed.push({ id: `${file.name}-${index}`, fileName: file.webkitRelativePath || file.name, result: 'inconsistencia', message: error instanceof Error ? error.message : 'Falha ao ler XML' });
      }
    }
    const reconciled = parsed.map((item) => {
      if (item.parsed?.kind !== 'event' || item.result !== 'inconsistencia') return item;
      const eventKey = item.parsed.accessKey;
      const hasSelectedDocument = parsed.some((candidate) => candidate.parsed?.kind === 'document' && candidate.parsed.document.accessKey === eventKey);
      return hasSelectedDocument ? { ...item, result: 'incluido' as const, message: 'Evento será anexado à NF-e desta seleção' } : item;
    });
    setPreview(reconciled);
    setProgress({ active: false, current: files.length, total: files.length, file: '', status: 'Prévia concluída' });
  }

  function save() {
    const accepted = preview.filter((item) => ['pronta', 'atualizar', 'incluido'].includes(item.result) && item.parsed);
    const incomingDocuments = accepted.flatMap((item) => item.parsed?.kind === 'document' ? [item.parsed.document] : []);
    const events = accepted.flatMap((item) => item.parsed?.kind === 'event' ? [{ accessKey: item.parsed.accessKey, event: item.parsed.event }] : []);
    const withoutUnit = incomingDocuments.filter((item) => !item.unitId);
    if (withoutUnit.length && !window.confirm(`Confirmar a gravação de ${withoutUnit.length} nota(s) sem unidade identificada? O emitente original será preservado e nenhuma unidade será cadastrada automaticamente.`)) return;
    importBatch(incomingDocuments, events);
    setPreview((items) => items.map((item) => accepted.some((acceptedItem) => acceptedItem.id === item.id) ? { ...item, result: 'registrado', message: 'Gravado com segurança' } : item));
    setMessage(`${incomingDocuments.length} ${label} e ${events.length} evento(s) processados. Histórico e duplicidades foram preservados.`);
  }

  function confirmWithoutUnit(id: string) {
    setPreview((items) => items.map((item) => {
      if (item.id !== id || !item.requiresUnitConfirmation || item.parsed?.kind !== 'document') return item;
      const incoming = item.parsed.document;
      const saved = documents.find((document) => (incoming.accessKey && document.accessKey === incoming.accessKey) || document.complementaryId === incoming.complementaryId);
      const result = saved ? (incoming.events.some((event) => !saved.events.some((old) => old.id === event.id)) ? 'atualizar' : 'registrado') : 'pronta';
      return { ...item, result, requiresUnitConfirmation: false, message: 'Conferida pelo usuário: importação sem unidade vinculada. Emitente original preservado.' };
    }));
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-700 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><ReportHeading title={<> Importação XML · {label} </>}>
            <p className="mt-1 text-sm text-slate-400">Leitura local em duas etapas. Nada é salvo antes da sua confirmação.</p></ReportHeading></div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => fileInput.current?.click()} className="bk-button"><Upload className="h-4 w-4" />Selecionar XMLs</button>
            <button onClick={() => folderInput.current?.click()} className="bk-button-secondary"><FolderOpen className="h-4 w-4" />Selecionar pasta N:\</button>
            <input ref={fileInput} className="hidden" type="file" accept=".xml,text/xml" multiple onChange={(event) => readFiles(event.target.files)} />
            <input ref={(node) => { folderInput.current = node; node?.setAttribute('webkitdirectory', ''); }} className="hidden" type="file" multiple onChange={(event) => readFiles(event.target.files)} />
          </div>
        </div>
        <details open className="portal-grid-panel mt-4"><summary>Período da importação</summary><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <label className="bk-label">Data inicial<input className="bk-input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="bk-label">Data final<input className="bk-input" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </div></details>
      </section>

      {progress.active && <aside className="fixed bottom-5 right-5 z-[80] w-80 rounded-xl border border-sky-500/40 bg-slate-950 p-4 shadow-2xl">
        <div className="flex items-center gap-2 text-sm font-semibold text-white"><Play className="h-4 w-4 text-sky-400" />{progress.status}</div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-sky-500 transition-all" style={{ width: `${(progress.current / progress.total) * 100}%` }} /></div>
        <p className="mt-2 text-xs text-slate-400">{progress.current} de {progress.total} — {Math.round((progress.current / progress.total) * 100)}%</p>
        <p className="mt-1 truncate text-xs text-slate-500">{progress.file}</p>
      </aside>}

      {message && <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">{message}</div>}

      <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 p-4">
          <div><h2 className="font-semibold text-white">Prévia da importação</h2><p className="text-xs text-slate-400">{preview.length} analisado(s), {readyCount} apto(s) para gravação</p></div>
          <button disabled={!readyCount} onClick={save} className="bk-button disabled:cursor-not-allowed disabled:opacity-40"><Save className="h-4 w-4" />Gravar notas e atualizações</button>
        </div>
        <ReportGrid report={moduleId === 'nfe' ? 'bk-importacao' : 'bk-importacao-' + moduleId} title="Prévia da importação" rows={previewRows} rowKey={item => item.id}
          emptyMessage="Selecione XMLs ou uma pasta para gerar a prévia."
          columns={[
            { id: 'file', label: 'Arquivo', value: item => item.fileName, width: 220 },
            { id: 'kind', label: 'Tipo', value: item => item.parsed?.kind === 'event' ? 'Evento fiscal' : item.document ? label : 'Não identificado' },
            { id: 'number', label: 'Número', value: item => item.document?.number },
            { id: 'supplier', label: 'Emitente / fornecedor', value: item => item.document?.issuerName, width: 230 },
            { id: 'unit', label: 'Unidade', value: item => units.find(unit => unit.id === item.document?.unitId)?.nome },
            { id: 'date', label: 'Data', value: item => item.date, kind: 'date' },
            { id: 'cfop', label: 'CFOP', value: item => item.document?.cfops.join(', ') },
            ...(moduleId === 'nfcom' ? [
              { id: 'class', label: 'cClass', value: (item: typeof previewRows[number]) => item.document?.products.map(p => p.cClass).filter(Boolean).join(', ') },
              { id: 'series', label: 'Série', value: (item: typeof previewRows[number]) => item.document?.series },
              { id: 'recipient', label: 'Destinatário', value: (item: typeof previewRows[number]) => item.document?.recipientName },
            ] : []),
            { id: 'category', label: 'Categoria', value: item => item.document?.category },
            { id: 'weight', label: moduleId === 'nfcom' ? 'Quantidade' : 'Peso (kg)', value: item => moduleId === 'nfcom' ? item.document?.commercialQuantity : item.document ? item.document.netWeight || item.document.commercialQuantity : undefined,
              kind: 'number', aggregate: 'sum', width: 170 },
            { id: 'amount', label: 'Valor', value: item => item.document?.invoiceValue, kind: 'currency', aggregate: 'sum', width: 170 },
            { id: 'status', label: 'Validação', value: item => resultLabel[item.result], width: 185, render: item =>
              <span title={item.message} className={item.result === 'inconsistencia' ? 'text-red-300' : 'text-slate-200'}>{resultLabel[item.result]}</span> },
          ]}
          details={item => <div className="space-y-2"><p>{item.message}</p>{item.requiresUnitConfirmation &&
            <button type="button" onClick={() => confirmWithoutUnit(item.id)} className="bk-button-secondary text-xs">Confirmar importação sem unidade</button>}
          </div>} />
      </section>
    </div>
  );
}
