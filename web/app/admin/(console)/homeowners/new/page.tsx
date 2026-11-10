'use client';

import { HomeownerForm } from '@/components/homeowner-form';
import { Crumbs, PageHead } from '@/components/ui';

export default function NewHomeowner() {
  return (
    <div className="page page--narrow">
      <Crumbs items={[{ label: 'Homeowners', href: '/admin/homeowners' }, { label: 'Add homeowner' }]} />
      <PageHead title="Add homeowner" lede="For households that pay dues but don't use the portal yet." />
      <HomeownerForm />
    </div>
  );
}
