'use client';

import { useState } from 'react';
import { resendConfirmation } from '@/lib/actions/auth';
import { Icon } from './icons';
import { Notice } from './ui';

/** Sends the signup confirmation link again (GoTrue limits it to one per minute). */
export function ResendConfirmation({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  if (state === 'sent') return <Notice tone="ok">If that email has a pending application, a new confirmation link is on its way.</Notice>;
  return (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={state === 'busy'}
      onClick={async () => {
        setState('busy');
        await resendConfirmation(email).catch(() => null);
        setState('sent');
      }}
    >
      <Icon name="mail" /> {state === 'busy' ? 'Sending…' : 'Resend confirmation link'}
    </button>
  );
}
