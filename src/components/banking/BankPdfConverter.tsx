import { useEffect, useRef, useState } from 'react';
import { FileInput, Download, FolderOpen, Save } from 'lucide-react';
import { LocalOcr } from '@/services/banking/ia-setup';
import { readStatementPdfDocument } from '@/services/banking/pdf-reader';
import { analyzeStatement } from '@/services/banking/statement-analysis';
import { isValidCnpj, sanitizeCnpj } from '@/services/companyData';
import { normalizeBankText } from '@/services/banking/statement-values';
import { readReview, saveReview } from '@/services/banking/db-manager';
import { saveOfx, savePortableReview } from '@/services/banking/local-files';
import { transactionIssues } from '@/services/banking/ofx-writer';
import type { AiProgress, BankAccount, BankReview, BankTransaction, StatementCheck } from '@/services/banking/types';
import TransactionReview from './TransactionReview';
import StatementSummary from './StatementSummary';

const emptyAccount: BankAccount = { bankId: '', branchId: '', accountId: '', type: 'CHECKING', closingBalance: '', balanceDate: '' };
interface Props { companies?: {id:string;cnpj:string;nome:string;razaoSocial?:string}[] }
export default function BankPdfConverter({companies=[]}:Props) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [setupError, setSetupError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<AiProgress>({ message: 'Preparando ferramentas locais...' });
  const [message, setMessage] = useState('');
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState('');
  const [rows, setRows] = useState<BankTransaction[]>([]);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [check,setCheck]=useState<StatementCheck>();
  const [layout,setLayout]=useState('Prévia de movimentações');
  const [bankSource,setBankSource]=useState('');
  const [account, setAccount] = useState<BankAccount>(emptyAccount);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [forceOcr, setForceOcr] = useState(false);
  const ai = useRef<LocalOcr | undefined>(undefined);
  const cancellation = useRef<AbortController | undefined>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    let worker: LocalOcr | undefined;
    void (async () => {
      try {
        worker = new LocalOcr((value) => { if (active) setProgress(value); }); ai.current = worker;
        await worker.setup();
        if (active) { setReady(true); setSetupError(false); }
      } catch (error) {
        worker?.dispose();
        if (active) { setSetupError(true); setMessage(error instanceof Error ? error.message : 'Falha na preparação.'); }
      }
    })();
    return () => { active = false; cancellation.current?.abort(); worker?.dispose(); ai.current = undefined; };
  }, [attempt]);

  function retry() { setReady(false); setSetupError(false); setMessage(''); setAttempt((value) => value + 1); }
  function parse(value: string) {
    const result = analyzeStatement({text:value,lines:[]}, year); setRows(result.rows); setIgnored(result.unrecognized);setCheck(result.check);setLayout(result.layout);
    setMessage(`${result.rows.length} linha(s) candidata(s). Confira os campos e as ${result.unrecognized.length} linha(s) não convertidas antes de exportar.`);
  }
  async function read(file?: File) {
    if (!file || !ai.current) return;
    if ((rows.length || text) && !window.confirm('Substituir a prévia atual pelo novo PDF? Salve o rascunho antes se precisar preservá-lo.')) return;
    setBusy(true); setMessage('');
    const controller = new AbortController(); cancellation.current = controller;
    try {
      const document = await readStatementPdfDocument(file, ai.current, setProgress, controller.signal, forceOcr,true);
      controller.signal.throwIfAborted();
      const result=analyzeStatement(document,year,file.name);
      const detected={...emptyAccount,...result.account};
      const matches=companies.filter(company=>detected.holderTaxId?sanitizeCnpj(company.cnpj)===sanitizeCnpj(detected.holderTaxId):detected.holderName&&normalizeBankText(company.razaoSocial||company.nome)===normalizeBankText(detected.holderName));
      if(matches.length===1) {detected.companyId=matches[0].id;detected.holderTaxId=matches[0].cnpj;detected.holderName=matches[0].razaoSocial||matches[0].nome;}
      setText(document.text);setFileName(file.name);setRows(result.rows);setIgnored(result.unrecognized);setCheck(result.check);setLayout(result.layout);setAccount(detected);
      setBankSource(result.metadata.bankSource||(detected.bankId?'Banco sugerido pelo layout — confira':''));
      setProgress({message:'Leitura concluída. Confira a identificação e as pendências da prévia.',percent:100});
      setMessage([`${result.rows.length} lançamento(s), ${result.rows.filter(row=>!row.confirmed).length} pendente(s). Todos os lançamentos efetivos do PDF são listados; o período do cabeçalho não os oculta.`,...result.metadata.warnings].join(' '));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao ler o PDF.');
      if (!ai.current?.available) { setReady(false); setSetupError(true); }
    }
    finally { cancellation.current = undefined; setBusy(false); }
  }
  const review = (): BankReview => ({ version: 1, fileName, account, rows, text, unrecognized: ignored,check,layout });
  function updateRows(next:BankTransaction[]) {
    const previous=new Map(rows.map(row=>[row.id,row]));
    if(next.length!==rows.length||next.some(row=>{const before=previous.get(row.id);return !before||before.amount!==row.amount||before.direction!==row.direction||before.date!==row.date;})) setCheck(undefined);
    setRows(next);
  }
  function confirmAll() {
    const invalid = rows.filter(row=>transactionIssues(row).length>0).length;
    const valid = rows.length-invalid;
    if (!valid) { setMessage('Nenhum lançamento com campos válidos para marcar. Corrija os campos destacados.'); return; }
    if (!window.confirm(`Marcar ${valid} lançamento(s) como conferido(s)?\n\nA ação inclui todas as páginas e as linhas ocultas pelo filtro. Ao confirmar, você declara que conferiu datas, históricos, valores e crédito/débito com o PDF. A marcação não corrige valores nem resolve divergências de saldo.${invalid?`\n\n${invalid} linha(s) com campos inválidos permanecerão pendentes e destacadas.`:''}`)) {
      setMessage('Marcação em lote cancelada. Nenhuma conferência foi alterada.'); return;
    }
    setRows(current=>current.map(row=>({...row,confirmed:transactionIssues(row).length===0})));
    setMessage(`${valid} lançamento(s) marcado(s) como conferido(s), considerando todas as páginas.${invalid?` ${invalid} linha(s) com campos inválidos continuam pendentes. Corrija os campos destacados.`:' Agora você pode salvar o OFX, após conferir os dados da conta e o saldo.'}`);
  }
  async function exportOfx() {
    if(!account.holderName?.trim()) throw new Error('Informe a empresa/titular deste extrato ou selecione o cadastro da empresa.');
    if(account.holderTaxId&&!isValidCnpj(account.holderTaxId)) throw new Error('Confira o CNPJ informado. Ele é opcional quando não consta no extrato.');
    if(check?.status==='mismatch') throw new Error('Há divergência entre lançamentos e saldos. Corrija e confira a prévia antes de exportar.');
    return saveOfx(account,rows);
  }
  async function run(action: () => Promise<string>) {
    setBusy(true); setMessage('');
    try { setMessage(await action()); }
    catch (error) { setMessage(error instanceof DOMException && error.name === 'AbortError' ? 'Seleção cancelada. Nenhum arquivo foi salvo.' : error instanceof Error ? error.message : 'Não foi possível concluir.'); }
    finally { setBusy(false); }
  }
  async function restore() {
    const saved = await readReview();
    if (!saved || saved.version !== 1 || !Array.isArray(saved.rows) || !saved.account) return 'Nenhum rascunho local compatível encontrado.';
    if ((rows.length || text) && !window.confirm('Substituir a prévia pelo rascunho salvo neste navegador?')) return 'Rascunho atual preservado.';
    setRows(saved.rows.map((row) => ({ ...row, confirmed: false }))); setAccount(saved.account); setFileName(saved.fileName);
    setText(typeof saved.text === 'string' ? saved.text : ''); setIgnored(Array.isArray(saved.unrecognized) ? saved.unrecognized : []);
    setCheck(saved.check);setLayout(saved.layout||'Rascunho local');setBankSource('Dados do rascunho local — confira');
    return 'Rascunho carregado. Confira novamente as linhas antes de exportar.';
  }

  return <section className="space-y-5 rounded-xl border border-slate-700 bg-slate-900/70 p-5">
    <div><h2 className="font-semibold text-white">Converter extrato PDF para OFX</h2><p className="mt-2 text-sm text-slate-400">O PDF e os dados bancários são processados neste navegador. Na primeira utilização, o modelo de OCR será baixado automaticamente, sem redirecionamento ou conta externa. Não feche a aba durante a preparação.</p></div>
    <div role="status" className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">{progress.message}{progress.percent !== undefined && <progress className="mt-2 block w-full" value={progress.percent} max={100} aria-label="Progresso do processamento" />}</div>
    {setupError && <button onClick={retry} className="bk-button">Tentar preparar novamente</button>}
    <div className="grid gap-3 sm:grid-cols-2"><label className="bk-label">Ano de referência do extrato<input disabled={busy} type="number" min={1900} max={2200} value={year} onChange={(event) => setYear(Number(event.target.value))} className="bk-input" /></label><label className="flex items-center gap-2 text-sm text-slate-300"><input disabled={busy} type="checkbox" checked={forceOcr} onChange={(event) => setForceOcr(event.target.checked)} />Forçar OCR mesmo se o PDF contiver texto</label></div>
    <div className="flex flex-wrap gap-2"><button disabled={!ready || busy} onClick={() => fileInput.current?.click()} className="bk-button disabled:opacity-40"><FileInput size={17} />Selecionar PDF local</button><input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void read(file); }} />{busy && cancellation.current && <button className="bk-button-secondary" onClick={() => { cancellation.current?.abort(); ai.current?.dispose(); setReady(false); setSetupError(true); }}>Cancelar leitura</button>}</div>
    <p className="text-xs text-slate-400">Até 50 MB e 100 páginas por arquivo. O cache evita novos downloads, mas o carregamento da IA depende do computador. O navegador pode remover o cache se faltar espaço. PDFs com tabelas, colunas ou páginas inclinadas exigem atenção especial na conferência.</p>
    {fileName && <p className="text-sm text-sky-300">Arquivo: {fileName}</p>}
    {text && <details><summary className="cursor-pointer text-sm text-sky-300">Texto extraído e linhas não convertidas</summary><textarea aria-label="Texto extraído do extrato" className="bk-input mt-3 h-48 w-full font-mono text-xs" disabled={busy} value={text} onChange={(event) => setText(event.target.value)} /><button disabled={busy} className="bk-button-secondary mt-2" onClick={() => { if (rows.length && !window.confirm('Recriar a prévia a partir do texto? As edições de linhas atuais serão substituídas.')) return; try { parse(text); } catch (error) { setMessage(error instanceof Error ? error.message : 'Ano inválido.'); } }}>Recriar prévia do texto</button><p className="mt-3 whitespace-pre-wrap text-xs text-slate-400">{ignored.join('\n')}</p></details>}
    {rows.length>0&&<StatementSummary rows={rows} check={check} layout={layout} disabled={busy} onConfirm={()=>setRows(current=>current.map(row=>row.automatic&&!row.warning?{...row,confirmed:true}:row))}/>}
    {bankSource&&<p className="text-xs text-sky-300">{bankSource}</p>}
    <TransactionReview rows={rows} onRows={updateRows} account={account} statementLoaded={!!fileName} companies={companies} onAccount={value=>{if(value.closingBalance!==account.closingBalance)setCheck(undefined);setAccount(value);}} disabled={busy} />
    <div className="flex flex-wrap gap-2">
      {rows.length>0&&<button disabled={busy||rows.every(row=>row.confirmed)} className="bk-button-secondary disabled:opacity-40" onClick={confirmAll}>Marcar todas como conferidas</button>}
      <button disabled={busy || !rows.length} className="bk-button disabled:opacity-40" onClick={() => void run(exportOfx)}><Download size={17} />Salvar OFX conferido</button>
      <button disabled={busy || !ready || !rows.length} className="bk-button-secondary disabled:opacity-40" onClick={() => void run(async () => { await saveReview(review()); return 'Rascunho salvo no IndexedDB local, sem guardar o PDF bruto.'; })}><Save size={17} />Salvar rascunho local</button>
      <button disabled={busy || !ready} className="bk-button-secondary disabled:opacity-40" onClick={() => void run(restore)}>Carregar rascunho local</button>
      <button disabled={busy || !rows.length} className="bk-button-secondary disabled:opacity-40" onClick={() => void run(() => savePortableReview(review()))}><FolderOpen size={17} />Salvar cópia em pasta</button>
    </div>
    <p className="text-xs text-slate-500">A escolha de pasta salva o OFX ou uma cópia JSON do rascunho. A localização interna do IndexedDB é controlada pelo navegador. Em navegadores sem seletor de arquivos, o salvamento usa o download padrão.</p>
    {message && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">{message}</p>}
  </section>;
}
