'use client';

import { useState } from 'react';
import { getIdDocuments } from '@/lib/actions/admin';
import { useAction } from '@/lib/data/provider';
import { Icon } from './icons';

/**
 * Submitted ID, blurred until an officer deliberately reveals it. Each reveal fetches a
 * short-lived signed URL (the view is logged server-side); the placeholder artwork stays
 * when a side has no image or the file can't be loaded.
 */
export function IdDocument({ homeownerId, name, side, missing }: { homeownerId: number; name: string; side: 'front' | 'back'; missing?: boolean }) {
  const { run, pending } = useAction();
  const [shown, setShown] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const reveal = async () => {
    const docs = await run(() => getIdDocuments(homeownerId));
    if (!docs) return;
    setSrc(docs[side]);
    setBroken(false);
    setShown(true);
  };
  const hide = () => {
    setShown(false);
    setSrc(null);
  };
  if (missing)
    return (
      <div className="idoc" style={{ display: 'grid', placeItems: 'center', textAlign: 'center', padding: 16 }}>
        <div>
          <Icon name="file" className="faint" />
          <p className="small muted mt-8">No {side} image on file (legacy application)</p>
        </div>
      </div>
    );
  const label = `${side === 'front' ? 'Front' : 'Back'} of ID submitted by ${name}${shown ? '' : ' (hidden)'}`;
  return (
    <figure className={shown ? 'idoc' : 'idoc is-hidden'} style={{ margin: 0 }}>
      {shown && src && !broken ? (
        <img src={src} alt={label} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} onError={() => setBroken(true)} />
      ) : (
        <Placeholder name={name} side={side} label={label} />
      )}
      {!shown && (
        <div className="idoc-gate">
          <button type="button" className="btn btn-secondary btn-sm" onClick={reveal} disabled={pending}>
            <Icon name="eye" /> Show {side}
          </button>
          <p>Private document · viewing is logged</p>
        </div>
      )}
      {shown && (
        <button type="button" className="btn btn-secondary btn-sm" style={{ position: 'absolute', right: 8, bottom: 8 }} onClick={hide}>
          <Icon name="eyeOff" /> Hide
        </button>
      )}
    </figure>
  );
}

/** Generic ID artwork, used while hidden and when a side has no loadable image. */
function Placeholder({ name, side, label }: { name: string; side: 'front' | 'back'; label: string }) {
  return (
    <svg viewBox="0 0 320 202" role="img" aria-label={label}>
      <rect width="320" height="202" fill="#e9efe9" />
      <rect width="320" height="34" fill="#2f5d50" />
      <text x="14" y="22" fill="#fff" fontSize="11" fontFamily="Arial" fontWeight="700" letterSpacing="1">
        SAMPLE GOVERNMENT ID
      </text>
      {side === 'front' ? (
        <>
          <rect x="16" y="50" width="78" height="96" rx="6" fill="#c9d6cf" />
          <circle cx="55" cy="84" r="17" fill="#9fb4aa" />
          <path d="M28 140c4-20 50-20 54 0" fill="#9fb4aa" />
          <text x="110" y="64" fontSize="9" fill="#5d6a65" fontFamily="Arial">
            NAME
          </text>
          <text x="110" y="80" fontSize="14" fill="#12201b" fontFamily="Arial" fontWeight="700">
            {name.toUpperCase().slice(0, 22)}
          </text>
          <text x="110" y="102" fontSize="9" fill="#5d6a65" fontFamily="Arial">
            ID NUMBER
          </text>
          <text x="110" y="117" fontSize="12" fill="#12201b" fontFamily="Arial">
            0000-0000-0000
          </text>
          <rect x="110" y="132" width="150" height="6" rx="3" fill="#c9d6cf" />
          <rect x="110" y="146" width="110" height="6" rx="3" fill="#c9d6cf" />
          <rect x="16" y="164" width="288" height="22" rx="4" fill="#dfe7e2" />
        </>
      ) : (
        <>
          <rect x="16" y="52" width="288" height="40" rx="4" fill="#12201b" opacity=".85" />
          {Array.from({ length: 46 }, (_, i) => (
            <rect key={i} x={24 + i * 6} y="112" width={i % 3 ? 2 : 4} height="46" fill="#12201b" />
          ))}
          <rect x="16" y="170" width="200" height="8" rx="4" fill="#c9d6cf" />
        </>
      )}
    </svg>
  );
}
