'use client';

import { useEffect } from 'react';

/**
 * Charts keep their numbers in collapsed "Exact figures" tables. Closed <details>
 * content never prints, so expand them for the print/PDF pass and restore afterwards.
 * Runs for the in-page Print buttons and for ⌘P / Ctrl+P alike.
 */
export function PrintPrep() {
  useEffect(() => {
    const opened: HTMLDetailsElement[] = [];
    const before = () => {
      document.querySelectorAll<HTMLDetailsElement>('details.exact:not([open])').forEach((d) => {
        d.open = true;
        opened.push(d);
      });
    };
    const after = () => {
      for (const d of opened.splice(0)) d.open = false;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return null;
}
