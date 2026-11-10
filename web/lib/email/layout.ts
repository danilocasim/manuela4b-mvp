/**
 * Branded, inline-styled email HTML (no external images or CSS), matching the
 * portal's palette. Shared by app emails (Resend API) and the GoTrue templates.
 */
export const BRAND = { brand: '#0f6b5a', dark: '#0a2620', ink: '#12201b', muted: '#5d6a65', line: '#e3e1d8', bg: '#faf9f6', accent: '#d08a1e' };

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function emailHtml(o: { preheader: string; heading: string; body: string; button?: { label: string; href: string }; footnote?: string }): string {
  const button = o.button
    ? `<tr><td style="padding:8px 0 4px"><a href="${o.button.href}" style="display:inline-block;background:${BRAND.brand};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">${o.button.label}</a></td></tr>`
    : '';
  const foot = o.footnote ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:${BRAND.muted}">${o.footnote}</p>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${o.heading}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:${BRAND.ink}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${o.preheader}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:0 4px 14px"><span style="display:inline-block;background:${BRAND.dark};color:#ffffff;border-radius:9px;padding:6px 10px;font-weight:700;font-size:14px;letter-spacing:.2px">Manuela 4B</span>
<span style="font-size:13px;color:${BRAND.muted};padding-left:6px">Homeowners Association</span></td></tr>
<tr><td style="background:#ffffff;border:1px solid ${BRAND.line};border-radius:14px;padding:26px 24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td><h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:${BRAND.ink}">${o.heading}</h1></td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:${BRAND.ink}">${o.body}</td></tr>
${button}
</table>
${foot}
</td></tr>
<tr><td style="padding:14px 4px 0;font-size:12px;line-height:1.5;color:${BRAND.muted}">Manuela 4B Homeowners Association<br>This is an automated message from the HOA portal.</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export const codeBlock = (code: string) =>
  `<div style="margin:14px 0;font-size:30px;font-weight:700;letter-spacing:8px;font-variant-numeric:tabular-nums;color:${BRAND.dark};background:${BRAND.bg};border:1px solid ${BRAND.line};border-radius:12px;padding:14px 0;text-align:center">${code}</div>`;

export const table = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0;border-collapse:collapse;font-size:14px">${rows
    .map(([k, v]) => `<tr><td style="padding:7px 0;border-bottom:1px solid ${BRAND.line};color:${BRAND.muted}">${k}</td><td style="padding:7px 0;border-bottom:1px solid ${BRAND.line};text-align:right;font-weight:600">${v}</td></tr>`)
    .join('')}</table>`;
