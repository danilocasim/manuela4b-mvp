'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from '@/components/toast';
import { setClock } from '@/lib/dates';
import type { ActionResult } from '@/lib/actions/result';
import type { Db, Role } from '@/lib/types';

interface DataCtx {
  db: Db;
  role: Role;
}

const Ctx = createContext<DataCtx | null>(null);

/**
 * Holds the server-loaded, role-scoped snapshot. Mutations are Server Actions;
 * they call refresh() so this snapshot reloads after every change. The snapshot
 * also refreshes every 60 s so notifications and boards stay current.
 */
export function DataProvider({ db, role, children }: { db: Db; role: Role; children: ReactNode }) {
  setClock(db.now);
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && !document.querySelector('dialog[open], [role="dialog"]')) router.refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [router]);
  const value = useMemo(() => ({ db, role }), [db, role]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): DataCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData must be used inside <DataProvider>');
  return c;
}

/**
 * Runs a Server Action and reports failures as a toast with the action's message.
 * Resolves to the action's data, or null when it failed.
 */
export function useAction() {
  const toast = useToast();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<ActionResult<T>>, success?: string | ((data: T) => string)): Promise<T | null> => {
      if (running.current) return null;
      running.current = true;
      setPending(true);
      try {
        const r = await fn();
        if (!r.ok) {
          toast(r.error, { tone: 'bad' });
          return null;
        }
        if (success) toast(typeof success === 'function' ? success(r.data) : success);
        return r.data;
      } catch {
        toast('Something went wrong. Check your connection and try again.', { tone: 'bad' });
        return null;
      } finally {
        running.current = false;
        setPending(false);
      }
    },
    [toast],
  );
  return { run, pending };
}
