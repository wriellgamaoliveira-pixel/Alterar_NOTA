import { useNavigate, useLocation } from 'react-router-dom';
import { useModule } from '@/context/ModuleContext';
import { MODULES } from '@/types/fiscal';
import { supportsAllFiscalModules } from '@/types/fiscalReports';
import { FileSpreadsheet } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import RadialMenu from './RadialMenu';
import { navigationItems } from './navigationItems';

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeModule, setActiveModule, allReportModules, selectAllReportModules } = useModule();
  const showAll = supportsAllFiscalModules(location.pathname);
  const allSelected = showAll && allReportModules;
  const currentModule = allSelected ? { name: 'Todos', color: '#cbd5e1' } : MODULES.find(module => module.id === activeModule);

  return <>
    <nav className="sticky top-0 z-50 border-b border-[#334155] bg-[#0f172a]/80 backdrop-blur-md" aria-label="Cabeçalho do Portal Fiscal">
      <div className="mx-auto flex max-w-[1900px] flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <button className="flex items-center gap-2 rounded-md focus-visible:outline focus-visible:outline-sky-300" onClick={() => navigate('/')}>
            <FileSpreadsheet className="h-7 w-7 text-[#38bdf8]" />
            <span className="text-lg font-semibold text-[#f1f5f9]">Portal Fiscal XML</span>
          </button>
          <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ backgroundColor: `${currentModule?.color}20`, color: currentModule?.color, border: `1px solid ${currentModule?.color}40` }}>{currentModule?.name}</span>
        </div>
        <Select value={allSelected ? 'all' : activeModule} onValueChange={value => {
          if (value === 'all' && showAll) { selectAllReportModules(); return; }
          const module = MODULES.find(candidate => candidate.id === value);
          if (module) setActiveModule(module.id);
        }}>
          <SelectTrigger aria-label="Módulo fiscal" className="h-9 w-[140px] border-[#334155] bg-[#1e293b] text-[#f1f5f9]"><SelectValue /></SelectTrigger>
          <SelectContent className="border-[#334155] bg-[#1e293b]">{MODULES.map((module) => <SelectItem key={module.id} value={module.id} className="text-[#f1f5f9] focus:bg-[#334155] focus:text-[#f1f5f9]"><div className="flex items-center gap-2"><div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: module.color }} />{module.name}</div></SelectItem>)}
            {showAll && <SelectItem value="all" className="text-slate-100 focus:bg-slate-700 focus:text-white">Todos</SelectItem>}
          </SelectContent>
        </Select>
      </div>
    </nav>
    <RadialMenu key={`${location.pathname}-${activeModule}`} items={navigationItems(activeModule)} pathname={location.pathname} onNavigate={navigate} />
  </>;
}
