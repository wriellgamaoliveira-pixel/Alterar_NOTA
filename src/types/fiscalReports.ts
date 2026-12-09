import type { FiscalModule } from './fiscal';

const allTypes: readonly FiscalModule[] = ['nfe', 'nfce', 'nfcom', 'nfse'];

export const FISCAL_REPORTS = {
  '/resumo-cclass': { title: 'Resumo por classificação', modules: allTypes },
  '/resumo-imposto': { title: 'Relatório por Imposto', modules: allTypes },
  '/relatorio-cst': { title: 'Relatório CST', modules: ['nfe', 'nfce'] as readonly FiscalModule[] },
};

export type FiscalReportPath = keyof typeof FISCAL_REPORTS;

export function supportsAllFiscalModules(pathname: string) {
  return Object.prototype.hasOwnProperty.call(FISCAL_REPORTS, pathname.replace(/\/+$/, ''));
}
