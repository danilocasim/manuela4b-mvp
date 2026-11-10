import { codeBlock, emailHtml } from './layout';

/**
 * Supabase Auth (GoTrue) email templates, E1–E4. They use Go template variables,
 * are served by the web app at /email-templates/<name>.html (MAILER_TEMPLATES_*)
 * and written to supabase/templates for the local stack.
 */
const confirmLink = (type: string, next: string) => `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=${type}&next=${next}`;

export const AUTH_TEMPLATES: Record<string, string> = {
  'confirmation.html': emailHtml({
    preheader: 'Confirm your email to finish your Manuela 4B application.',
    heading: 'Confirm your email',
    body: '<p style="margin:0">Thanks for applying for a Manuela 4B portal account. Confirm this email address so an HOA officer can review your application.</p>',
    button: { label: 'Confirm email', href: confirmLink('signup', '/application') },
    footnote: "The link expires in 10 minutes. Didn't apply? You can ignore this email.",
  }),
  'recovery.html': emailHtml({
    preheader: 'Your Manuela 4B password reset code.',
    heading: 'Reset your password',
    body: `<p style="margin:0">Enter this code on the reset page. It expires in <strong>10 minutes</strong>.</p>${codeBlock('{{ .Token }}')}<p style="margin:0">Never share this code — HOA officers will never ask for it.</p>`,
    footnote: "Didn't ask to reset your password? You can ignore this email; your password stays the same.",
  }),
  'invite.html': emailHtml({
    preheader: 'Set your Manuela 4B portal password.',
    heading: 'Set your password',
    body: '<p style="margin:0">An HOA officer created your Manuela 4B portal account. Set a password to sign in.</p>',
    button: { label: 'Set password', href: confirmLink('invite', '/auth/set-password') },
    footnote: 'The link expires in 10 minutes. If it expired, use “Forgot password” on the sign-in page.',
  }),
  'email_change.html': emailHtml({
    preheader: 'Confirm your new email address.',
    heading: 'Confirm your new email',
    body: '<p style="margin:0">Confirm that <strong>{{ .NewEmail }}</strong> should be used for your Manuela 4B account.</p>',
    button: { label: 'Confirm new email', href: confirmLink('email_change', '/profile') },
    footnote: "Didn't request this change? Ignore this email and change your password.",
  }),
  'magic_link.html': emailHtml({
    preheader: 'Your Manuela 4B sign-in code.',
    heading: 'Your sign-in code',
    body: `<p style="margin:0">Use this code to finish signing in.</p>${codeBlock('{{ .Token }}')}`,
    footnote: "Didn't try to sign in? You can ignore this email.",
  }),
};
