'use client';

import { useParams } from 'next/navigation';
import { HomeownerForm } from '@/components/homeowner-form';
import { Crumbs, Empty, PageHead } from '@/components/ui';
import { homeowner } from '@/lib/domain';
import { useStore } from '@/lib/store';

export default function EditHomeowner() {
  const { id } = useParams<{ id: string }>();
  const { db } = useStore();
  const h = homeowner(db, Number(id));
  if (!h)
    return (
      <div className="page">
        <Empty title="Homeowner not found" icon="search" />
      </div>
    );
  return (
    <div className="page page--narrow">
      <Crumbs items={[{ label: 'Homeowners', href: '/admin/homeowners' }, { label: h.name, href: `/admin/homeowners/${h.id}` }, { label: 'Edit' }]} />
      <PageHead title={`Edit ${h.name}`} />
      <HomeownerForm existing={h} />
    </div>
  );
}
