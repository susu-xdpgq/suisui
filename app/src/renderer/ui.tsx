import { useEffect, useRef, type ReactNode } from 'react';
import type { Person } from '../shared/types';
import { Icon } from './icons';

export function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}

export function Avatar({ person, large = false }: { person: Person; large?: boolean }) {
  return <span className={`avatar tone-${person.tone}${large ? ' avatar-large' : ''}`} aria-hidden="true">{Array.from(person.name)[0] || '友'}</span>;
}

export function DateLabel({ date, year = false }: { date: string; year?: boolean }) {
  const d = new Date(`${date}T12:00:00`);
  return <>{d.toLocaleDateString('zh-CN', { ...(year ? { year: 'numeric' as const } : {}), month: 'long', day: 'numeric', weekday: 'short' })}</>;
}

export function Modal({ title, children, onClose, className = '', footer, busy = false, labelledBy = 'dialog-title' }: { title: string; children: ReactNode; onClose: () => void; className?: string; footer?: ReactNode; busy?: boolean; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) close.current();
      if (event.key !== 'Tab') return;
      const controls = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]') ?? []).filter(element => element.offsetParent !== null);
      if (!controls.length) { event.preventDefault(); return; }
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || !ref.current?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !ref.current?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [busy]);
  return <div className={`modal-backdrop ${className}`} onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={ref}>
      <header className="modal-header"><div><span className="eyebrow">重要日子</span><h2 id={labelledBy}>{title}</h2></div><button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="关闭面板"><Icon name="close"/></button></header>
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-footer">{footer}</footer>}
    </div>
  </div>;
}
