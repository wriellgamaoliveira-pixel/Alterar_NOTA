import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, ChevronRight, Columns3, Download, ListFilter } from 'lucide-react';
import { saveExcelFile } from '@/services/excelExport';
import { GridFilter, type FilterValue, type GridDirection } from './GridFilter';
import { useGridPreferences } from './gridPreferences';

type Value = string | number | null | undefined;
type Kind = 'text' | 'number' | 'currency' | 'date';
type Aggregate = 'sum' | 'average' | 'min' | 'max';
export interface GridColumn<Row> {
  id: string;
  label: string;
  value: (row: Row) => Value;
  kind?: Kind;
  format?: (value: Value) => string;
  render?: (row: Row) => ReactNode;
  width?: number;
  aggregate?: Aggregate;
  action?: boolean;
  heading?: (pageRows: readonly Row[]) => ReactNode;
}
type Props<Row> = {
  report: string;
  title: string;
  rows: readonly Row[];
  columns: readonly GridColumn<Row>[];
  rowKey: (row: Row) => string | number;
  details?: (row: Row) => ReactNode;
  toolbar?: ReactNode | ((filteredRows: readonly Row[]) => ReactNode);
  emptyMessage?: string;
  pageSizeLabel?: string;
};

const sizes = [10, 20, 30, 40, 50, 100, 200, 300, 400, 500] as const;
const aggregates = { sum: 'Soma', average: 'Média', min: 'Mínimo', max: 'Máximo' };
const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numeric = (kind?: Kind) => kind === 'number' || kind === 'currency';
const dateKey = (value: Value) => String(value ?? '').match(/^\d{4}-\d{2}-\d{2}(?=$|T| )/)?.[0];
const valueKey = (value: Value, kind?: Kind) => JSON.stringify((kind === 'date' ? dateKey(value) : undefined) ?? value ?? '');
const align = (kind?: Kind) => numeric(kind) ? 'numeric' : kind === 'date' ? 'date' : 'text';

function label<Row>(column: GridColumn<Row>, value: Value) {
  if (column.format) return column.format(value);
  const date = column.kind === 'date' ? dateKey(value) : undefined;
  if (date) return date.split('-').reverse().join('/');
  return column.kind === 'currency' && typeof value === 'number' ? currency.format(value) : String(value ?? '');
}

function aggregate<Row>(rows: readonly Row[], column: GridColumn<Row>, operation: Aggregate) {
  let count = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const row of rows) {
    const value = column.value(row);
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    count++;
    sum += value;
    min = Math.min(value, min);
    max = Math.max(value, max);
  }
  if (!count) return operation === 'sum' ? 0 : undefined;
  return { sum, average: sum / count, min, max }[operation];
}

export default function ReportGrid<Row>({ report, title, rows, columns, rowKey, details, toolbar, emptyMessage = 'Nenhum registro encontrado.', pageSizeLabel = 'Registros por página' }: Props<Row>) {
  const [preferences, savePreferences] = useGridPreferences(report);
  const [filters, setFilters] = useState<Record<string, ReadonlySet<string>>>({});
  const [sort, setSort] = useState<{ id: string; direction: GridDirection }>();
  const [aggregations, setAggregations] = useState<Record<string, Aggregate>>({});
  const [expanded, setExpanded] = useState<ReadonlySet<string | number>>(new Set());
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number | 'all'>(10);
  const [menu, setMenu] = useState<{ column: GridColumn<Row>; x: number; y: number; trigger: HTMLButtonElement }>();
  const [exportError, setExportError] = useState('');
  const [printing, setPrinting] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const id = useId();
  const visible = columns.filter(column => !preferences.hidden.includes(column.id));
  const shown = visible.length ? visible : columns.slice(0, 1);
  const exportColumns = shown.filter(column => !column.action);
  const filtered = useMemo(() => {
    const active = columns.filter(column => filters[column.id] !== undefined);
    const result = active.length ? rows.filter(row => active.every(column => filters[column.id].has(valueKey(column.value(row), column.kind)))) : rows;
    const order = columns.find(column => column.id === sort?.id);
    if (!order || !sort) return result;
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...result].sort((a, b) => {
      const left = order.value(a), right = order.value(b);
      if (left == null || left === '') return right == null || right === '' ? 0 : 1;
      if (right == null || right === '') return -1;
      const comparison = typeof left === 'number' && typeof right === 'number'
        ? left - right
        : collator.compare(String(left), String(right));
      return direction * comparison;
    });
  }, [columns, filters, rows, sort]);
  const values = useMemo(() => {
    if (!menu) return [];
    const column = menu.column;
    const found = new Map<string, FilterValue>();
    for (const row of rows) {
      const value = column.value(row);
      const key = valueKey(value, column.kind);
      if (!found.has(key)) found.set(key, { key, label: label(column, value) || '(Vazio)', date: column.kind === 'date' ? dateKey(value) : undefined });
    }
    return [...found.values()].sort((a, b) => collator.compare(a.label, b.label));
  }, [menu, rows]);
  const count = size === 'all' ? 1 : Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, count - 1);
  const displayRows = printing || size === 'all' ? filtered : filtered.slice(current * size, (current + 1) * size);
  const widths = shown.map(column => {
    const stored = preferences.widths[column.id];
    return Number.isFinite(stored) ? Math.max(60, Math.min(800, stored)) : column.width ?? 135;
  });
  const minWidth = widths.reduce((sum, width) => sum + width, 36);
  const colSpan = shown.length + 1;
  const totals = useMemo(() => new Map(columns.filter(column => column.aggregate || aggregations[column.id]).map(column => [
    column.id, aggregate(filtered, column, aggregations[column.id] ?? column.aggregate!),
  ])), [columns, filtered, aggregations]);

  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  useEffect(() => {
    const upper = top.current, body = bottom.current, target = table.current;
    if (!upper || !body || !target) return;
    const resize = () => {
      if (upper.firstElementChild instanceof HTMLElement) upper.firstElementChild.style.width = body.scrollWidth + 'px';
      upper.hidden = body.scrollWidth <= body.clientWidth;
      upper.scrollLeft = body.scrollLeft;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(body);
    observer.observe(target);
    resize();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuBox.current?.contains(event.target) && !menu.trigger.contains(event.target)) setMenu(undefined);
    };
    window.addEventListener('pointerdown', dismiss);
    return () => window.removeEventListener('pointerdown', dismiss);
  }, [menu]);

  function closeMenu() {
    menu?.trigger.focus();
    setMenu(undefined);
  }

  function setFilter(column: GridColumn<Row>, selection?: ReadonlySet<string>) {
    setFilters(previous => {
      const next = { ...previous };
      if (selection) next[column.id] = selection;
      else delete next[column.id];
      return next;
    });
    setPage(0);
    closeMenu();
  }

  function toggleRow(key: string | number) {
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function exportRows() {
    setExportError('');
    try {
      await saveExcelFile(report + '.xlsx', title, exportColumns.map(column => column.label),
        filtered.map(row => exportColumns.map(column => {
          const value = column.value(row);
          const iso = column.kind === 'date' ? dateKey(value) : undefined;
          return iso ? new Date(iso + 'T00:00:00Z') : value ?? '';
        })), exportColumns.flatMap((column, index) => column.kind === 'currency' ? [index] : []));
    } catch { setExportError('Não foi possível gerar o Excel.'); }
  }

  return <section className="portal-grid" aria-label={title}>
    <div className="portal-grid-toolbar print:hidden">
      <details className="portal-grid-columns"><summary title="Escolher colunas"><Columns3 size={16} /> Colunas</summary>
        <div className="portal-grid-menu">{columns.map(column => <label className="portal-grid-check" key={column.id}>
          <input type="checkbox" aria-label={'Exibir coluna ' + column.label}
            checked={shown.includes(column)} disabled={!column.action && exportColumns.length === 1 && shown.includes(column)} onChange={event => {
            const hidden = new Set(preferences.hidden);
            if (event.target.checked) hidden.delete(column.id);
            else hidden.add(column.id);
            savePreferences({ ...preferences, hidden: [...hidden] });
          }} /><span>{column.label}</span>
        </label>)}</div>
      </details>
      {typeof toolbar === 'function' ? toolbar(filtered) : toolbar}
      {(Object.keys(filters).length > 0 || sort) && <button type="button" onClick={() => { setFilters({}); setSort(undefined); setPage(0); }}>Limpar filtros e ordenação</button>}
      <button type="button" disabled={!exportColumns.length} onClick={() => void exportRows()}><Download size={14} /> Excel</button>
      {exportError && <span role="alert">{exportError}</span>}
    </div>
    <div ref={top} className="portal-grid-scroll-top print:hidden" aria-hidden="true" onScroll={event => {
      if (bottom.current && bottom.current.scrollLeft !== event.currentTarget.scrollLeft) bottom.current.scrollLeft = event.currentTarget.scrollLeft;
    }}><div /></div>
    <div ref={bottom} className="portal-grid-scroll" role="region" aria-label={'Grade de ' + title} tabIndex={0} onScroll={event => {
      if (top.current && top.current.scrollLeft !== event.currentTarget.scrollLeft) top.current.scrollLeft = event.currentTarget.scrollLeft;
    }}>
      <table ref={table} className="portal-report-table" style={{ minWidth }}>
        <colgroup><col style={{ width: 36 }} />{shown.map((column, index) => <col key={column.id} style={{ width: widths[index] }} />)}</colgroup>
        <thead><tr><th scope="col" aria-label="Detalhes" />{shown.map((column, index) => {
          const active = Boolean(filters[column.id]);
          const direction = sort?.id === column.id ? sort.direction : undefined;
          return <th key={column.id} scope="col" data-align={align(column.kind)} aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : undefined}>
            {column.action ? column.heading?.(displayRows) ?? column.label : <button type="button" title={column.label} className="portal-grid-heading" data-active={active || Boolean(direction)} aria-label={'Filtrar ' + column.label}
              aria-expanded={menu?.column.id === column.id} onClick={event => {
                const rect = event.currentTarget.getBoundingClientRect();
                setMenu(menu?.column.id === column.id ? undefined : { column, trigger: event.currentTarget, x: Math.max(8, Math.min(rect.left, window.innerWidth - 288)), y: Math.max(8, Math.min(rect.bottom, window.innerHeight - 330)) });
              }}><span>{column.label}</span><ListFilter size={12} />{direction && <span>{direction === 'asc' ? '↑' : '↓'}</span>}</button>}
            <span className="portal-grid-resize" role="separator" tabIndex={0} aria-label={'Redimensionar ' + column.label} aria-orientation="vertical"
              onKeyDown={event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                savePreferences({ ...preferences, widths: { ...preferences.widths, [column.id]: Math.max(60, Math.min(800, widths[index] + (event.key === 'ArrowRight' ? 10 : -10))) } });
              }}
              onPointerDown={event => {
                event.preventDefault();
                const handle = event.currentTarget;
                handle.setPointerCapture(event.pointerId);
                const start = event.clientX;
                const width = handle.closest('th')?.getBoundingClientRect().width ?? widths[index];
                const resize = (move: PointerEvent) => savePreferences({ ...preferences, widths: { ...preferences.widths, [column.id]: Math.max(60, Math.min(800, width + move.clientX - start)) } });
                const stop = () => handle.removeEventListener('pointermove', resize);
                handle.addEventListener('pointermove', resize);
                handle.addEventListener('lostpointercapture', stop, { once: true });
              }} />
          </th>;
        })}</tr></thead>
        <tbody>{displayRows.map(row => {
          const key = rowKey(row);
          const open = expanded.has(key);
          return <Fragment key={key}><tr data-grid-row>
            <td><button type="button" aria-label={open ? 'Recolher detalhes' : 'Expandir detalhes'} aria-expanded={open} onClick={() => toggleRow(key)}>
              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button></td>
            {shown.map(column => {
              const text = label(column, column.value(row));
              return <td key={column.id} data-align={align(column.kind)} title={text}>{column.render ? column.render(row) : text}</td>;
            })}
          </tr>{open && <tr data-grid-detail><td colSpan={colSpan}>{details ? details(row) : <dl className="portal-grid-record">
            {columns.filter(column => !column.action).map(column => <div key={column.id}><dt>{column.label}</dt>
              <dd>{label(column, column.value(row)) || '—'}</dd></div>)}
          </dl>}</td></tr>}</Fragment>;
        })}{!displayRows.length && <tr><td colSpan={colSpan}>{emptyMessage}</td></tr>}</tbody>
        {shown.some(column => totals.has(column.id)) && <tfoot><tr><td />{shown.map(column => <td key={column.id} data-align={align(column.kind)}>
          {totals.has(column.id) && <div className="portal-grid-total">
            <select aria-label={'Agregação de ' + column.label} value={aggregations[column.id] ?? column.aggregate}
              onChange={event => setAggregations(previous => ({ ...previous, [column.id]: event.target.value as Aggregate }))}>
              {Object.entries(aggregates).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select><output title={label(column, totals.get(column.id))}>{label(column, totals.get(column.id)) || '—'}</output>
          </div>}
        </td>)}</tr></tfoot>}
      </table>
    </div>
    <div className="portal-grid-toolbar print:hidden"><label htmlFor={id}>{pageSizeLabel}</label>
      <select id={id} value={size} onChange={event => { setSize(event.target.value === 'all' ? 'all' : Number(event.target.value)); setPage(0); }}>
        {sizes.map(value => <option key={value}>{value}</option>)}<option value="all">Tudo</option>
      </select>
      <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Anterior</button>
      <span>Página {current + 1} de {count} · {filtered.length} registro(s)</span>
      <button type="button" disabled={current + 1 >= count} onClick={() => setPage(current + 1)}>Próxima</button>
    </div>
    {menu && <div ref={menuBox} className="portal-grid-filter-anchor" style={{ left: menu.x, top: menu.y }}>
      <GridFilter key={menu.column.id} label={menu.column.label} values={values} selected={filters[menu.column.id]}
        apply={selection => setFilter(menu.column, selection)} close={closeMenu}
        sort={direction => { setSort({ id: menu.column.id, direction }); setPage(0); closeMenu(); }} />
    </div>}
  </section>;
}
