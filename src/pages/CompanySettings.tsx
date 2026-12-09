import ReportHeading from '@/components/shared/ReportHeading';
import ReportGrid from '@/components/shared/ReportGrid';
import { useEffect, useRef, useState } from 'react';
import { Building2, Download, Pencil, Plus, Save, Search } from 'lucide-react';
import { saveAs } from 'file-saver';
import { Link } from 'react-router-dom';
import { useBK } from '@/context/BKContext';
import type { BKUnit } from '@/types/bk';
import { companiesToCsv, lookupCompany, sanitizeCnpj } from '@/services/companyData';

const emptyCompany = (): BKUnit => ({ id: '', nome: '', cnpj: '', razaoSocial: '', uf: '', cidade: '', fonteCadastro: 'manual' });
const fields: { key: keyof BKUnit; label: string; required?: boolean; type?: 'email' }[] = [
  { key: 'nome', label: 'Nome da unidade', required: true }, { key: 'razaoSocial', label: 'Razão social', required: true },
  { key: 'nomeFantasia', label: 'Nome fantasia' }, { key: 'inscricaoEstadual', label: 'Inscrição estadual' },
  { key: 'situacaoCadastral', label: 'Situação cadastral' }, { key: 'cep', label: 'CEP' },
  { key: 'logradouro', label: 'Logradouro' }, { key: 'numero', label: 'Número' }, { key: 'complemento', label: 'Complemento' },
  { key: 'bairro', label: 'Bairro' }, { key: 'cidade', label: 'Cidade', required: true }, { key: 'uf', label: 'UF', required: true },
  { key: 'email', label: 'E-mail', type: 'email' }, { key: 'telefone', label: 'Telefone' },
  { key: 'cnaePrincipal', label: 'CNAE principal' }, { key: 'cnaeDescricao', label: 'Descrição do CNAE' },
  { key: 'cnaesSecundarios', label: 'CNAEs secundários' },
];

export default function CompanySettings() {
  const { units, saveUnit, storageReady, storageError } = useBK();
  const [company, setCompany] = useState<BKUnit>(emptyCompany);
  const [message, setMessage] = useState('');
  const [querying, setQuerying] = useState(false);
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  function changeCompany(value: BKUnit) {
    request.current?.abort(); request.current = undefined; setQuerying(false);
    setCompany(value); setMessage('');
  }

  async function lookup() {
    const controller = new AbortController();
    request.current?.abort(); request.current = controller; setQuerying(true); setMessage('Consultando BrasilAPI...');
    try {
      const result = await lookupCompany(company.cnpj, controller.signal);
      if (request.current !== controller) return;
      setCompany((current) => ({ ...current, ...result, nome: current.nome || result.nomeFantasia || result.razaoSocial || '' }));
      setMessage('Dados recebidos da BrasilAPI. Revise os campos e clique em Salvar empresa. Nada foi salvo automaticamente.');
    } catch (error) {
      if (request.current === controller) setMessage(error instanceof Error ? error.message : 'Não foi possível consultar.');
    } finally { if (request.current === controller) { request.current = undefined; setQuerying(false); } }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true);
    try {
      const next = { ...company, id: company.id || crypto.randomUUID() };
      const result = await saveUnit(next); setMessage(result.message);
      if (result.ok) setCompany({ ...next, cnpj: sanitizeCnpj(next.cnpj) });
    } catch { setMessage('Falha ao salvar. Confira o armazenamento local e tente novamente.'); }
    finally { setSaving(false); }
  }

  function exportCsv(companies: BKUnit[]) {
    saveAs(new Blob([companiesToCsv(companies)], { type: 'text/csv;charset=utf-8;' }), 'dados-empresas.csv');
  }

  return <div className="mx-auto max-w-6xl space-y-5 px-6 py-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><ReportHeading title={<> <span className="inline-flex items-center gap-2"><Building2 className="h-6 w-6 text-sky-400" />Dados da Empresa</span> </>}>
            <p className="mt-1 text-sm text-slate-400">Cadastro de empresas e unidades usado como referência pelo Portal Fiscal.</p></ReportHeading></div><Link className="bk-button-secondary" to="/armazenamento">Banco e armazenamento</Link></div>
    <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold text-white">{company.id ? 'Editar empresa / unidade' : 'Nova empresa / unidade'}</h2><button type="button" disabled={saving} onClick={() => changeCompany(emptyCompany())} className="bk-button-secondary"><Plus size={16} />Novo cadastro</button></div>
      <form onSubmit={save} className="space-y-4">
        <div className="flex flex-wrap items-end gap-3"><label className="bk-label min-w-64">CNPJ (14 dígitos)<input required maxLength={18} inputMode="numeric" className="bk-input" value={company.cnpj} disabled={querying || saving} onChange={(event) => setCompany((current) => ({ ...current, cnpj: event.target.value, fonteCadastro: 'manual', consultadoEm: undefined }))} placeholder="00.000.000/0000-00" /></label><button type="button" disabled={querying || saving || !company.cnpj.trim()} onClick={() => void lookup()} className="bk-button-secondary disabled:opacity-50"><Search size={16} />{querying ? 'Consultando...' : 'Consultar CNPJ — BrasilAPI'}</button><a href="https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/" target="_blank" rel="noopener noreferrer" className="text-sm text-sky-300 underline">Conferir no site oficial da Receita</a></div>
        <p className="text-xs text-slate-400">Preencha manualmente ou consulte a BrasilAPI, serviço alternativo com dados públicos. A consulta envia somente o CNPJ; não é uma consulta direta ao site da Receita e não resolve o captcha. Revise os dados antes de salvar.</p>
        <fieldset disabled={querying || saving} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map((field) => <label key={field.key} className="bk-label">{field.label}{field.required ? ' *' : ''}<input required={field.required} type={field.type || 'text'} maxLength={field.key === 'uf' ? 2 : 500} className="bk-input" value={String(company[field.key] ?? '')} onChange={(event) => setCompany((current) => ({ ...current, [field.key]: event.target.value, fonteCadastro: 'manual' }))} /></label>)}</fieldset>
        <div className="flex flex-wrap gap-2"><button disabled={saving || querying || !storageReady || Boolean(storageError)} className="bk-button disabled:opacity-50"><Save size={16} />{saving ? 'Salvando...' : 'Salvar empresa'}</button><button type="button" disabled={!company.cnpj || saving || querying} onClick={() => exportCsv([company])} className="bk-button-secondary disabled:opacity-50"><Download size={16} />CSV da prévia</button></div>
        <p className="text-xs text-slate-500">Os campos e o e-mail ficam na base local compartilhada com as unidades do BK e no backup já configurado. Documentos importados continuam usando os dados originais do XML. Sem envio de e-mails automático.</p>
      </form>
      {message && <p role="status" className="mt-4 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">{message}</p>}
      {storageError && <p role="alert" className="mt-3 text-sm text-red-300">{storageError}</p>}
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900/70"><div className="flex flex-wrap items-center justify-between gap-3 p-4"><h2 className="font-semibold text-white">Empresas / unidades cadastradas ({units.length})</h2><button disabled={!units.length} onClick={() => exportCsv(units)} className="bk-button-secondary disabled:opacity-50"><Download size={16} />Exportar cadastro CSV</button></div><ReportGrid report="cadastro-empresas" title="Empresas cadastradas" rows={units} rowKey={row => row.id}
      emptyMessage="Nenhuma empresa cadastrada." columns={[
        { id: 'edit', label: 'Ação', value: () => '', action: true, width: 80, render: unit =>
          <button type="button" disabled={saving} onClick={() => changeCompany({ ...unit, razaoSocial: unit.razaoSocial || '' })} className="bk-icon" aria-label={'Editar ' + unit.nome}><Pencil size={14} /></button> },
        { id: 'cnpj', label: 'CNPJ', value: row => row.cnpj, width: 150 },
        { id: 'nome', label: 'Unidade', value: row => row.nome },
        { id: 'razao', label: 'Razão social', value: row => row.razaoSocial || 'Não informada', width: 210 },
        { id: 'cidade', label: 'Cidade / UF', value: row => [row.cidade, row.uf].filter(Boolean).join(' / '), width: 160 },
        { id: 'email', label: 'E-mail', value: row => row.email || '—', width: 190 },
      ]} /></section>
  </div>;
}
