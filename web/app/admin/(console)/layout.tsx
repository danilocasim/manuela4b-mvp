import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell';
import { DataProvider } from '@/lib/data/provider';
import { loadAdminDb } from '@/lib/data/snapshot';
import { requireAdmin } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const s = await requireAdmin();
  const db = await loadAdminDb(s);
  return (
    <DataProvider db={db} role="admin">
      <AppShell role="admin">{children}</AppShell>
    </DataProvider>
  );
}
