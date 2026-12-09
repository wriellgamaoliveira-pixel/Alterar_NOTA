import { createContext, useContext, useEffect, useState } from 'react';

export const GridOwnerContext = createContext<string | null>(null);
export const GridCompanyContext = createContext('base-local');

export interface GridPreferences {
  hidden: string[];
  widths: Record<string, number>;
}

export function useGridPreferences(report: string) {
  const owner = useContext(GridOwnerContext);
  const company = useContext(GridCompanyContext);
  const key = owner ? 'portal-grid-v1:' + JSON.stringify([owner, company, report]) : null;
  const [saved, setSaved] = useState<{ key: string | null; value: GridPreferences }>(() => read(key));
  const current = saved.key === key ? saved : read(key);

  useEffect(() => {
    if (!saved.key || saved.key !== key) return;
    try { localStorage.setItem(saved.key, JSON.stringify(saved.value)); } catch { /* Preferences are optional. */ }
  }, [key, saved]);

  return [current.value, (value: GridPreferences) => setSaved({ key, value })] as const;
}

function read(key: string | null) {
  try {
    const value = key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null;
    if (Array.isArray(value?.hidden) && value.widths && typeof value.widths === 'object') {
      return { key, value: { hidden: value.hidden.filter((id: unknown) => typeof id === 'string'), widths: value.widths } as GridPreferences };
    }
  } catch { /* Use defaults for unavailable or malformed storage. */ }
  return { key, value: { hidden: [], widths: {} } };
}
