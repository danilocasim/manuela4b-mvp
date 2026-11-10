import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell';

export default function ResidentLayout({ children }: { children: ReactNode }) {
  return <AppShell role="resident">{children}</AppShell>;
}
