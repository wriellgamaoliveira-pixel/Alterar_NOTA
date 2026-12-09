import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { bkNavigationItems, entryNotes, type NavigationItem } from './navigationItems';

/*
Material Line Icons · https://github.com/cyberalien/line-md
Copyright 2020 Vjacheslav Trushkin

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
function MenuIcon({ open }: { open: boolean }) {
  const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return <svg key={String(open)} aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" className={open ? '-scale-x-100' : ''}>
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
      {['M3 9l3 3l-3 3', 'M5 5h14', 'M10 12h9', 'M5 19h14'].map((d,i) => {
        const length = i % 2 ? 16 : 12;
        return <path key={d} d={d} strokeDasharray={length} strokeDashoffset={animate ? length : 0}>
          {animate && <animate fill="freeze" attributeName="stroke-dashoffset" begin={['0s','0.2s','0.5s','0.7s'][i]} dur={i % 2 ? '0.3s' : '0.2s'} to="0" />}
        </path>;
      })}
    </g>
  </svg>;
}

function link(item: NavigationItem) {
  return <NavLink key={item.id} to={item.path!} className={({ isActive }) =>
    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm ' + (isActive ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:bg-slate-800 hover:text-white')}>
    <item.icon size={16} />{item.title}
  </NavLink>;
}

export default function BKShell() {
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const label = open ? 'Recolher menu fiscal' : 'Expandir menu fiscal';
  return <div className="mx-auto flex max-w-[1900px] flex-col gap-3 px-3 py-4 sm:px-5 lg:flex-row">
    <aside className={'shrink-0 self-start rounded-2xl border border-slate-700 bg-slate-900 lg:sticky lg:top-20 ' + (open ? 'w-full p-3 lg:w-60' : 'w-11')}>
      <div className="flex items-center gap-2">
        <button type="button" title={label} aria-label={label} aria-expanded={open} aria-controls="fiscal-nav" onClick={() => setOpen(!open)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-sky-400 hover:bg-sky-500/10 focus-visible:outline-sky-400">
          <MenuIcon open={open} />
        </button>
        {open && <h2 className="text-sm font-bold text-white">Documentos fiscais de saída</h2>}
      </div>
      <div id="fiscal-nav" hidden={!open}>
        <nav aria-label="Documentos fiscais de saída" className="mt-2 space-y-1">{bkNavigationItems.map(link)}</nav>
        <h2 className="mt-3 border-t border-slate-700 px-3 pb-2 pt-4 text-sm font-bold text-white">Documentos fiscais de entrada</h2>
        <nav aria-label="Documentos fiscais de entrada">{link(entryNotes)}</nav>
      </div>
    </aside>
    <div className="min-w-0 flex-1"><Outlet /></div>
  </div>;
}
