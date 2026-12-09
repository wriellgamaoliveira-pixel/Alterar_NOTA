import React, { createContext, useContext, useState, useCallback } from 'react';
import type { FiscalModule } from '@/types/fiscal';
import { MODULES } from '@/types/fiscal';

interface ModuleContextType {
  activeModule: FiscalModule;
  setActiveModule: (module: FiscalModule) => void;
  allReportModules: boolean;
  selectAllReportModules: () => void;
  getModulePath: (path: string) => string;
}

const ModuleContext = createContext<ModuleContextType | undefined>(undefined);

export function ModuleProvider({ children }: { children: React.ReactNode }) {
  const [activeModule, setActiveModuleState] = useState<FiscalModule>(() => {
    const saved = localStorage.getItem('portal-fiscal-active-module');
    return MODULES.find(module => module.id === saved)?.id ?? 'nfe';
  });
  const [allReportModules, setAllReportModules] = useState(false);
  const selectAllReportModules = useCallback(() => setAllReportModules(true), []);

  const setActiveModule = useCallback((module: FiscalModule) => {
    setAllReportModules(false);
    setActiveModuleState(module);
    localStorage.setItem('portal-fiscal-active-module', module);
  }, []);

  const getModulePath = useCallback((path: string) => {
    return path;
  }, []);

  return (
    <ModuleContext.Provider value={{ activeModule, setActiveModule, allReportModules, selectAllReportModules, getModulePath }}>
      {children}
    </ModuleContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useModule() {
  const context = useContext(ModuleContext);
  if (!context) {
    throw new Error('useModule must be used within ModuleProvider');
  }
  return context;
}
