import { BriefcaseBusiness, Home, FileText, BarChart3, Receipt, Edit3, FolderTree, Landmark, ChartNoAxesCombined, MessageCircle, FileInput, FileOutput, PackageCheck, ReceiptText, RotateCcw, Settings2, ShoppingCart, Files, Database, ArrowLeftRight, PenLine, Building2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { FiscalModule } from '@/types/fiscal';

export interface NavigationItem {
  id: string;
  title: string;
  icon: LucideIcon;
  path?: string;
  action?: () => void;
  children?: NavigationItem[];
}

export const bkNavigationItems: NavigationItem[] = [
  { id: 'importacao', title: 'Importação XML', path: '/bk/importacao', icon: FileInput },
  { id: 'remessa', title: 'Remessa', path: '/bk/remessa', icon: PackageCheck },
  { id: 'exportacao', title: 'Exportação', path: '/bk/exportacao', icon: FileOutput },
  { id: 'venda-interna', title: 'Venda Interna', path: '/bk/venda-interna', icon: ShoppingCart },
  { id: 'servicos', title: 'Serviços', path: '/bk/servicos', icon: BriefcaseBusiness },
  { id: 'outras-saidas', title: 'Outras Saídas', path: '/bk/outras-saidas', icon: ReceiptText },
  { id: 'devolucao', title: 'Devolução', path: '/bk/devolucao', icon: RotateCcw },
  { id: 'configuracao', title: 'Configuração CFOP', path: '/bk/configuracao', icon: Settings2 },
];

export const entryNotes = { id: 'entradas', title: 'Notas', path: '/bk/entradas/notas', icon: FileText };

export function navigationItems(module: FiscalModule): NavigationItem[] {
  const invoiceModule = module === 'nfe' || module === 'nfce';
  return [
    { id: 'inicio', title: 'Início', path: '/', icon: Home },
    { id: 'bk', title: 'Notas fiscais', icon: Landmark, children: [...bkNavigationItems, { ...entryNotes, title: 'Entradas · Notas' }] },
    { id: 'documentos', title: 'Documentos', icon: Files, children: [
      { id: 'nota', title: 'Nota Única', path: '/nota-unica', icon: FileText },
      { id: 'lote', title: 'Alteração Lote', path: '/alteracao-lote', icon: Edit3 },
      ...(invoiceModule ? [{ id: 'xml', title: 'Exportar XML', path: `/${module}/exportar-xml-por-ie`, icon: FolderTree }] : []),
    ] },
    { id: 'relatorios', title: 'Relatórios', icon: ChartNoAxesCombined, children: [
      { id: 'cclass', title: 'cClass', path: '/resumo-cclass', icon: BarChart3 },
      { id: 'imposto', title: 'Imposto', path: '/resumo-imposto', icon: Receipt },
      { id: 'faturamento', title: 'Faturamento', path: '/relatorios/faturamento-mensal', icon: ChartNoAxesCombined },
    ] },
    { id: 'apuracao', title: 'Apuração', icon: BarChart3, children: [
      { id: 'dashboard', title: 'Apuração', path: '/apuracao/dashboard', icon: BarChart3 },
      { id: 'difal', title: 'Entrada DIFAL', path: '/apuracao/difal', icon: Receipt },
    ] },
    { id: 'acesso', title: 'Solicitar acesso', path: '/solicitar-acesso', icon: MessageCircle },
    { id: 'configuracao', title: 'Configuração', icon: Settings2, children: [
      { id: 'armazenamento', title: 'Banco e armazenamento', path: '/armazenamento', icon: Database },
      { id: 'empresas', title: 'Dados da Empresa', path: '/configuracao/empresas', icon: Building2 },
    ] },
    { id: 'bancario', title: 'Mov. bancárias', icon: ArrowLeftRight, children: [
      { id: 'bancario-manual', title: 'Digitação manual', path: '/movimentacoes-bancarias/manual', icon: PenLine },
      { id: 'bancario-leitura', title: 'Leitura de extrato', path: '/movimentacoes-bancarias/leitura', icon: FileInput },
      { id: 'bancario-pdf', title: 'PDF para OFX', path: '/movimentacoes-bancarias/pdf-ofx', icon: FileOutput },
    ] },
  ];
}
