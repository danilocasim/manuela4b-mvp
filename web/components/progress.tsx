import type { ComponentPropsWithoutRef } from 'react';

function Spinner() {
  return <span className="progress-spinner" aria-hidden="true" />;
}

export function ActionButton({ pendingLabel, disabled, children, type = 'button', ...props }: ComponentPropsWithoutRef<'button'> & { pendingLabel?: string }) {
  return (
    <>
      <button {...props} type={type} disabled={disabled || !!pendingLabel} aria-busy={pendingLabel ? true : undefined}>
        {pendingLabel ? <><Spinner /> {pendingLabel}</> : children}
      </button>
      <span className="sr-only" role="status">{pendingLabel}</span>
    </>
  );
}

export function LoadingScreen({ label = 'Loading Manuela 4B…' }: { label?: string }) {
  return (
    <div className="loading-screen" role="status">
      <Spinner /> {label}
    </div>
  );
}
