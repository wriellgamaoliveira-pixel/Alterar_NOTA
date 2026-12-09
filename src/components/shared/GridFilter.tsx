import { useState } from 'react';

export interface FilterValue { key: string; label: string; date?: string }
export type GridDirection = 'asc' | 'desc';
type Props = {
  label: string;
  values: FilterValue[];
  selected?: ReadonlySet<string>;
  apply: (keys: Set<string> | undefined) => void;
  sort: (direction: GridDirection) => void;
  close: () => void;
};

export function GridFilter({ label, values, selected, apply, sort, close }: Props) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState(() => new Set(selected ?? values.map(value => value.key)));
  const [openDates, setOpenDates] = useState<ReadonlySet<string>>(new Set());
  const query = search.trim().toLocaleLowerCase('pt-BR');
  const matches = values.filter(value => value.label.toLocaleLowerCase('pt-BR').includes(query) || value.date?.includes(query));
  const dated = matches.filter(value => value.date);
  const others = matches.filter(value => !value.date);

  function toggle(entries: FilterValue[], checked: boolean) {
    setDraft(previous => {
      const next = new Set(previous);
      for (const entry of entries) {
        if (checked) next.add(entry.key);
        else next.delete(entry.key);
      }
      return next;
    });
  }

  const checkbox = (text: string, entries: FilterValue[]) => {
    const count = entries.filter(entry => draft.has(entry.key)).length;
    return <label className="portal-grid-check" title={text}>
      <input type="checkbox" checked={entries.length > 0 && count === entries.length}
        ref={node => { if (node) node.indeterminate = count > 0 && count < entries.length; }}
        onChange={event => toggle(entries, event.target.checked)} />
      <span>{text}</span>
    </label>;
  };

  const groupDates = (entries: FilterValue[], level: 'year' | 'month' | 'day') => {
    const end = { year: 4, month: 7, day: 10 }[level];
    const groups = new Map<string, FilterValue[]>();
    for (const entry of entries) {
      const key = entry.date!.slice(0, end);
      const group = groups.get(key) ?? [];
      group.push(entry);
      groups.set(key, group);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, group]) => {
      const text = level === 'year' ? key : key.slice(-2);
      if (level === 'day') return <div key={key}>{checkbox(text, group)}</div>;
      const open = openDates.has(key);
      return <div key={key}>
        <button type="button" className="portal-grid-date-toggle" aria-label={(open ? 'Recolher ' : 'Expandir ') + key}
          aria-expanded={open} onClick={() => setOpenDates(previous => {
            const next = new Set(previous);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
          })}>{open ? '▾' : '▸'}</button>
        {checkbox(text, group)}
        {open && <div className="pl-4">{groupDates(group, level === 'year' ? 'month' : 'day')}</div>}
      </div>;
    });
  };

  return <div role="dialog" aria-label={'Filtro de ' + label} className="portal-grid-menu" onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <div className="portal-grid-actions">
      <button type="button" onClick={() => sort('asc')}>Crescente</button>
      <button type="button" onClick={() => sort('desc')}>Decrescente</button>
    </div>
    <input type="search" aria-label={'Buscar valores de ' + label} placeholder="Buscar valores" value={search} onChange={event => setSearch(event.target.value)} />
    <label className="portal-grid-check">
      <input type="checkbox" disabled={!matches.length}
        checked={matches.length > 0 && draft.size === matches.length && matches.every(value => draft.has(value.key))}
        onChange={event => setDraft(new Set(event.target.checked ? matches.map(value => value.key) : []))} />
      <span>Marcar todos</span>
    </label>
    <div className="portal-grid-values">
      {groupDates(dated, 'year')}
      {others.map(value => <div key={value.key}>{checkbox(value.label, [value])}</div>)}
      {!matches.length && <p>Nenhum valor encontrado.</p>}
    </div>
    <div className="portal-grid-actions">
      <button type="button" onClick={() => { setSearch(''); setDraft(new Set(values.map(value => value.key))); }}>Limpar</button>
      <button type="button" onClick={() => apply(draft.size === values.length && values.every(value => draft.has(value.key)) ? undefined : draft)}>Aplicar</button>
      <button type="button" onClick={close}>Fechar</button>
    </div>
  </div>;
}
