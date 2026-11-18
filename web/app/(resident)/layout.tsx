import { Suspense, type ReactNode } from 'react';
import { LoadingScreen } from '@/components/progress';
import { AppShell } from '@/components/shell';
import { DataProvider } from '@/lib/data/provider';
import { loadResidentDb } from '@/lib/data/snapshot';
import { requireResident } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ResidentLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<LoadingScreen label="Loading your resident portal…" />}>
      <ResidentPortal>{children}</ResidentPortal>
    </Suspense>
  );
}

async function ResidentPortal({ children }: { children: ReactNode }) {
  const s = await requireResident();
  const db = await loadResidentDb(s);
  return (
    <DataProvider db={db} role="resident">
      <AppShell role="resident">{children}</AppShell>
    </DataProvider>
  );
}
