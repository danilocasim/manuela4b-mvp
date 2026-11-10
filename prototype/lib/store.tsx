'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { buildDb } from './seed';
import type { CheckoutIntent, Db } from './types';

interface Store {
  db: Db;
  /** Copy-on-write mutation. Recipes must stay pure (StrictMode may run them twice). */
  update: (recipe: (draft: Db) => void) => void;
  reset: () => void;
  checkout: CheckoutIntent | null;
  setCheckout: (c: CheckoutIntent | null) => void;
  /** Epoch ms until which the payment step-up code is valid (one checkout consumes it). */
  payAuthUntil: number;
  setPayAuthUntil: (t: number) => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Db>(buildDb);
  const [checkout, setCheckout] = useState<CheckoutIntent | null>(null);
  const [payAuthUntil, setPayAuthUntil] = useState(0);

  const update = useCallback((recipe: (draft: Db) => void) => {
    setDb((prev) => {
      const next = structuredClone(prev);
      recipe(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setDb(buildDb());
    setCheckout(null);
    setPayAuthUntil(0);
  }, []);

  const value = useMemo(
    () => ({ db, update, reset, checkout, setCheckout, payAuthUntil, setPayAuthUntil }),
    [db, update, reset, checkout, payAuthUntil],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
}
