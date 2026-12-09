import { useState, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MODULES, type FiscalModule, type NotaFiscal } from '@/types/fiscal';
import { FISCAL_REPORTS, type FiscalReportPath } from '@/types/fiscalReports';
import { processFiscalZip, type FiscalZipResult } from '@/parsers/zipProcessor';
import UploadDropzone from './UploadDropzone';
import ProgressBar from './ProgressBar';

export default function MixedFiscalReport({ path, render }: {
  path: FiscalReportPath;
  render: (module: FiscalModule, notes: NotaFiscal[]) => ReactNode;
}) {
  const report = FISCAL_REPORTS[path];
  const [result, setResult] = useState<FiscalZipResult>();
  const [selection, setSelection] = useState<FiscalModule>('nfe');
  const [version, setVersion] = useState(0);
  const [progress, setProgress] = useState<{ current: number; total: number }>();
  const [error, setError] = useState('');
  const modules = MODULES.filter(module => report.modules.includes(module.id));

  async function importFiles(files: File[]) {
    if (progress) return;
    const zip = files.find(file => /\.zip$/i.test(file.name));
    if (!zip) { setError('Selecione um arquivo ZIP.'); return; }
    setError('');
    setProgress({ current: 0, total: 0 });
    try {
      const parsed = await processFiscalZip(zip, report.modules, (current, total) => setProgress({ current, total }));
      setResult(parsed);
      setVersion(value => value + 1);
      const first = modules.find(module => parsed.byModule[module.id].length);
      if (first) setSelection(first.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível ler o ZIP.');
    } finally { setProgress(undefined); }
  }

  return <section className="mx-auto max-w-[1450px] px-4 py-6 sm:px-6">
    <div className="space-y-3 print:hidden">
      <h1 className="text-xl font-semibold text-slate-100">{report.title} · Todos</h1>
      <p className="text-sm text-slate-400">Carregue um ZIP com XMLs. Cada tipo tem sua própria aba e seus próprios totais.</p>
      {progress ? <ProgressBar progress={progress.total ? progress.current / progress.total * 100 : 0}
        message="Identificando os tipos de documento…" status="processing" />
        : <UploadDropzone accept=".zip" label={result ? 'Carregar outro ZIP' : 'Carregar ZIP com XMLs'}
          sublabel={modules.map(module => module.name).join(' · ')} onFilesSelected={importFiles} />}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {result && <p role="status" className="text-sm text-slate-300">{result.processedFiles} de {result.totalFiles} XML(s) lidos neste relatório.</p>}
      {!!result?.errors.length && <details className="portal-grid-panel">
        <summary>{result.errors.length} arquivo(s) fora do escopo ou com erro</summary>
        <ul className="max-h-48 list-inside list-disc overflow-auto text-sm">{result.errors.map((message, index) => <li key={index}>{message}</li>)}</ul>
      </details>}
    </div>
    <Tabs value={selection} onValueChange={value => {
      const module = modules.find(candidate => candidate.id === value);
      if (module) setSelection(module.id);
    }} className="mt-4 min-w-0">
      <TabsList aria-label="Tipos de documento fiscal" className="h-auto max-w-full flex-wrap justify-start bg-slate-900 print:hidden">
        {modules.map(module => <TabsTrigger key={module.id} value={module.id}
          className="h-9 flex-none text-slate-200 data-[state=active]:bg-sky-900 data-[state=active]:text-white">
          {module.name}{result && ` (${result.byModule[module.id].length})`}
        </TabsTrigger>)}
      </TabsList>
      {modules.map(module => <TabsContent key={module.id + ':' + version} value={module.id} forceMount
        className="min-w-0 data-[state=inactive]:hidden">
        {render(module.id, result?.byModule[module.id] ?? emptyNotes)}
      </TabsContent>)}
    </Tabs>
  </section>;
}

const emptyNotes: NotaFiscal[] = [];
