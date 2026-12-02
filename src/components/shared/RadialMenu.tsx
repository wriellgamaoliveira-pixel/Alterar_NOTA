import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { ChevronRight, Menu, X } from 'lucide-react';
import type { NavigationItem } from './navigationItems';
import { arcPoint, fanAngles, fanSlice } from './radialGeometry';
import './radialMenu.css';

interface Props { items: NavigationItem[]; pathname: string; onNavigate: (path: string) => void }

export default function RadialMenu({ items, pathname, onNavigate }: Props) {
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const [selected, setSelected] = useState<string>();
  const [pinned, setPinned] = useState(false);
  const [compact, setCompact] = useState(() => window.innerWidth < 780 || window.innerHeight < 790);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const finishTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const panelId = useId();
  const current = items.find((item) => item.id === selected);
  const children = current?.children || [];
  const listSubmenu = compact || children.length > 5;
  const active = (item: NavigationItem): boolean => item.path === pathname || Boolean(item.children?.some(active));

  function cancelTimers() { clearTimeout(openTimer.current); clearTimeout(closeTimer.current); clearTimeout(finishTimer.current); }
  function open(pin = false) { cancelTimers(); setPinned(pin); setPhase('open'); }
  function close(returnFocus = false) {
    cancelTimers(); setPinned(false); setPhase('closing');
    finishTimer.current = setTimeout(() => { setPhase('closed'); setSelected(undefined); }, 300);
    if (returnFocus) trigger.current?.focus();
  }
  function keepOpen() { clearTimeout(closeTimer.current); }
  function scheduleClose() {
    clearTimeout(openTimer.current);
    if (!pinned && !root.current?.contains(document.activeElement)) {
      closeTimer.current = setTimeout(() => close(), 250);
    }
  }
  function choose(item: NavigationItem) {
    keepOpen();
    if (item.children?.length) { setSelected(item.id); return; }
    close();
    if (item.path) onNavigate(item.path);
    else item.action?.();
  }
  function hover(item: NavigationItem) { keepOpen(); setSelected(item.children?.length ? item.id : undefined); }
  function keyActivate(event: KeyboardEvent<SVGGElement>, item: NavigationItem) {
    if (event.key === 'Tab' && !event.shiftKey && selected === item.id && item.children?.length) {
      const first = document.getElementById(`${panelId}-sub`)?.querySelector<HTMLElement | SVGElement>('button, [tabindex="0"]');
      if (first) { event.preventDefault(); first.focus(); return; }
    }
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(item); }
  }
  function blur(event: FocusEvent) {
    if (!root.current?.contains(event.relatedTarget as Node | null) && !pinned) {
      clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => close(), 250);
    }
  }

  useEffect(() => {
    const resize = () => setCompact(window.innerWidth < 780 || window.innerHeight < 790);
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); clearTimeout(openTimer.current); clearTimeout(closeTimer.current); clearTimeout(finishTimer.current); };
  }, []);

  useEffect(() => {
    if (phase !== 'open') return;
    function outside(event: PointerEvent) { if (!root.current?.contains(event.target as Node)) close(); }
    function escape(event: globalThis.KeyboardEvent) { if (event.key === 'Escape') { event.preventDefault(); close(true); } }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  });

  const submenuSpan = Math.min(100, children.length * 28);
  const maxCenter = 90 - submenuSpan / 2;
  const center = Math.max(-maxCenter, Math.min(maxCenter, (items.findIndex((item) => item.id === selected) + 0.5) * 180 / items.length - 90));
  const sector = (item: NavigationItem, index: number, count: number, submenu = false) => {
    const angles = fanAngles(index, count, submenu ? center : 0, submenu ? submenuSpan : 180);
    const point = arcPoint(submenu ? 294 : 144, angles.middle);
    const isSelected = selected === item.id;
    return <g key={item.id} role="button" tabIndex={phase === 'open' ? 0 : -1} aria-label={item.title} aria-expanded={item.children ? isSelected : undefined} aria-controls={item.children ? `${panelId}-sub` : undefined} aria-current={item.path === pathname ? 'page' : undefined} className={`radial-sector ${isSelected || active(item) ? 'is-active' : ''}`} onClick={() => choose(item)} onKeyDown={(event) => keyActivate(event, item)} onFocus={() => { keepOpen(); if (!submenu) hover(item); }} onPointerEnter={(event) => { if (event.pointerType === 'mouse') { if (submenu) keepOpen(); else hover(item); } }}>
      <title>{item.title}</title>
      <path d={fanSlice(submenu ? 220 : 60, submenu ? 366 : 212, angles.start, angles.end)} />
      <g className="radial-label" transform={`translate(${point.x} ${point.y}) rotate(${angles.middle})`} aria-hidden="true">
        <item.icon x={-10} y={-22} width={20} height={20} />
        <text x={0} y={14} textAnchor="middle">{item.title}</text>
      </g>
    </g>;
  };

  return <div ref={root} className={`radial-root ${compact ? 'is-compact' : ''}`} onPointerEnter={keepOpen} onPointerLeave={scheduleClose} onBlur={blur}>
    <button ref={trigger} className="radial-trigger" aria-label={phase === 'open' ? 'Fechar menu de navegação' : 'Abrir menu de navegação'} aria-expanded={phase === 'open'} aria-controls={panelId} title="Menu de navegação" onPointerEnter={(event) => { if (event.pointerType !== 'mouse') return; keepOpen(); if (phase !== 'open') openTimer.current = setTimeout(() => open(), 150); }} onPointerLeave={() => clearTimeout(openTimer.current)} onClick={() => { if (phase === 'open' && pinned) close(); else open(true); }}>
      {phase === 'open' ? <X size={21} /> : <><Menu size={21} /><ChevronRight size={14} /></>}
    </button>
    {phase !== 'closed' && <div id={panelId} className={`radial-panels ${phase === 'open' ? 'is-open' : ''}`} aria-label="Navegação principal" inert={phase !== 'open'}>
      {!compact ? <svg className="radial-canvas" viewBox="0 0 410 760" aria-label="Menu em leque">
        <path className="radial-corridor" d={fanSlice(0.1, children.length && !listSubmenu ? 370 : 215, -90, 90)} onPointerEnter={keepOpen} />
        <g className="radial-main">{items.map((item, index) => sector(item, index, items.length))}</g>
        {children.length > 0 && !listSubmenu && <g key={selected} id={`${panelId}-sub`} className="radial-sub" style={{ transformOrigin: `${arcPoint(212, center).x}px ${arcPoint(212, center).y}px` }}>{children.map((item, index) => sector(item, index, children.length, true))}</g>}
      </svg> : <nav className="radial-list radial-primary" aria-label="Navegação principal">{items.map((item) => <button key={item.id} className={selected === item.id || active(item) ? 'is-active' : ''} aria-expanded={item.children ? selected === item.id : undefined} aria-controls={item.children ? `${panelId}-sub` : undefined} aria-current={item.path === pathname ? 'page' : undefined} onClick={() => choose(item)} onPointerEnter={(event) => { if (event.pointerType === 'mouse') hover(item); }} onFocus={keepOpen}><item.icon size={18} /><span>{item.title}</span>{item.children && <ChevronRight size={14} />}</button>)}</nav>}
      {children.length > 0 && listSubmenu && <nav id={`${panelId}-sub`} key={selected} className="radial-list radial-sublist" aria-label={current?.title} onPointerEnter={keepOpen}>
        <p>{current?.title}</p>{children.map((item) => <button key={item.id} aria-current={item.path === pathname ? 'page' : undefined} className={active(item) ? 'is-active' : ''} onClick={() => choose(item)} onFocus={keepOpen}><item.icon size={18} /><span>{item.title}</span></button>)}
      </nav>}
    </div>}
  </div>;
}
