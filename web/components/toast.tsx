'use client';

import Link from 'next/link';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Icon } from './icons';

type Tone = 'ok' | 'warn' | 'bad';
interface ToastOpts {
  tone?: Tone;
  action?: { label: string; href?: string; onClick?: () => void };
}
interface ToastItem extends ToastOpts {
  id: number;
  msg: string;
}

const ToastContext = createContext<(msg: string, opts?: ToastOpts) => void>(() => {});

let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((msg: string, opts: ToastOpts = {}) => {
    const id = ++seq;
    setItems((xs) => [...xs.slice(-2), { id, msg, ...opts }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), opts.action ? 7000 : 4200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone ?? 'ok'}`}>
            <Icon name={t.tone === 'bad' || t.tone === 'warn' ? 'alert' : 'checkCircle'} />
            <span className="toast-msg">{t.msg}</span>
            {t.action?.href && <Link href={t.action.href}>{t.action.label}</Link>}
            {t.action?.onClick && (
              <button type="button" className="link-btn" onClick={t.action.onClick}>
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
