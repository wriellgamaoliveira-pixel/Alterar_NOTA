import { Routes, Route, Navigate } from 'react-router-dom';
import { ModuleProvider } from '@/context/ModuleContext';
import Navbar from '@/components/shared/Navbar';
import Home from '@/pages/Home';
import NotaUnica from '@/pages/NotaUnica';
import ResumoCClass from '@/pages/ResumoCClass';
import ResumoImposto from '@/pages/ResumoImposto';
import AlteracaoLote from '@/pages/AlteracaoLote';
import RelatorioCST from '@/pages/RelatorioCST';
import ExportarXmlPorIE from '@/pages/ExportarXmlPorIE';
import DashboardApuracao from '@/pages/DashboardApuracao';
import EntradaDifal from '@/pages/EntradaDifal';
import RelatorioFaturamentoMensal from '@/pages/RelatorioFaturamentoMensal';
import { BKProvider, useBK } from '@/context/BKContext';
import { GridCompanyContext } from '@/components/shared/gridPreferences';
import { useMemo, type ReactNode } from 'react';
import BKShell from '@/components/shared/BKShell';
import BKImport from '@/pages/BKImport';
import BKDocuments from '@/pages/BKDocuments';
import BKConfigPage from '@/pages/BKConfig';
import SolicitarAcesso from '@/pages/SolicitarAcesso';
import AccessGate from '@/components/shared/AccessGate';
import LocalStorageSettings from '@/pages/LocalStorageSettings';
import BankMovements from '@/pages/BankMovements';
import CompanySettings from '@/pages/CompanySettings';
import CloudAdmin from '@/pages/CloudAdmin';

function GridCompanyScope({ children }: { children: ReactNode }) {
  const { units } = useBK();
  const scope = useMemo(() => JSON.stringify(units.map(unit => unit.id).sort()), [units]);
  return <GridCompanyContext.Provider value={scope}>{children}</GridCompanyContext.Provider>;
}

function App() {
  return (
    <AccessGate><ModuleProvider>
      <BKProvider>
        <GridCompanyScope>
        <div className="min-h-screen bg-[#0f172a]">
          <Navbar />
          <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/solicitar-acesso" element={<SolicitarAcesso />} />
            <Route path="/armazenamento" element={<LocalStorageSettings />} />
            <Route path="/configuracao/empresas" element={<CompanySettings />} />
            <Route path="/admin/nuvem" element={<CloudAdmin />} />
            <Route path="/movimentacoes-bancarias" element={<Navigate to="/movimentacoes-bancarias/manual" replace />} />
            <Route path="/movimentacoes-bancarias/:section" element={<BankMovements />} />
            <Route path="/nota-unica" element={<NotaUnica />} />
            <Route path="/resumo-cclass" element={<ResumoCClass />} />
            <Route path="/resumo-imposto" element={<ResumoImposto />} />
            <Route path="/alteracao-lote" element={<AlteracaoLote />} />
            <Route path="/relatorio-cst" element={<RelatorioCST />} />
            <Route path="/apuracao" element={<DashboardApuracao />} />
            <Route path="/apuracao/dashboard" element={<DashboardApuracao />} />
            <Route path="/apuracao/difal" element={<EntradaDifal />} />
            <Route path="/relatorios/faturamento-mensal" element={<RelatorioFaturamentoMensal />} />
            <Route path="/nfe/exportar-xml-por-ie" element={<ExportarXmlPorIE />} />
            <Route path="/nfce/exportar-xml-por-ie" element={<ExportarXmlPorIE />} />
            <Route path="/bk" element={<BKShell />}>
              <Route index element={<BKImport />} />
              <Route path="importacao" element={<BKImport />} />
              <Route path="entradas/notas" element={<section className="rounded-2xl border border-slate-700 bg-slate-900 p-5"><h1 className="text-xl font-bold text-white">Notas de entrada</h1><p className="mt-2 text-sm text-slate-300">Em desenvolvimento</p></section>} />
              <Route path=":category" element={<BKDocuments />} />
              <Route path="configuracao" element={<BKConfigPage />} />
            </Route>
          </Routes>
          </main>
        </div>
        </GridCompanyScope>
      </BKProvider>
    </ModuleProvider></AccessGate>
  );
}

export default App;
