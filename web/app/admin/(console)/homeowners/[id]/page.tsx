import { env } from '@/lib/env';
import { septemberHistorySample } from './month-history-sample';
import HomeownerProfile from './profile-client';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { NEXT_PUBLIC_SUPABASE_URL, PAYMONGO_MODE } = env();
  const sample = id === String(septemberHistorySample.homeownerId) &&
    NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '') === 'https://api-manuela4b.46.225.143.160.sslip.io' &&
    PAYMONGO_MODE === 'test' ? septemberHistorySample : undefined;
  return <HomeownerProfile id={id} sample={sample} />;
}
