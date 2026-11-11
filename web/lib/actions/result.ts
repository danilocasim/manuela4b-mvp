/** Server Actions return results instead of throwing, so the UI can show the right copy. */
export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string; code?: string; field?: string };

export const ok = <T,>(data: T): ActionResult<T> => ({ ok: true, data });
export const fail = (error: string, code?: string, field?: string): ActionResult<never> => ({ ok: false, error, code, field });

/** Postgres function error codes (P0001 messages) → resident/officer copy. */
export const COPY: Record<string, string> = {
  forbidden: "You don't have access to do that.",
  not_active_resident: 'Only active residents can do that.',
  not_found: "That record doesn't exist anymore. Refresh the page.",
  not_pending: 'This application was already handled.',
  email_unconfirmed: "The applicant hasn't confirmed their email yet.",
  pending_use_applications: 'Pending applications are approved from the Applications queue.',
  invalid_status: 'Choose active or inactive.',
  invalid_due: 'Enter ₱0 or more.',
  invalid_method: 'Choose GCash or Maya.',
  reference_required: 'Enter the wallet reference number.',
  future_date: "The payment date can't be in the future.",
  invalid_period: 'That billing month is not open for this household.',
  already_settled: 'That month is already settled. Refresh to see the latest receipt.',
  locked_paymongo: "PayMongo receipts can't be edited.",
  archived: 'Restore the receipt before editing it.',
  invalid_amount: 'Enter an amount from ₱0.01 to ₱100,000.',
  invalid_facility: 'Choose a facility.',
  invalid_hours: 'Choose hours between 6:00 AM and 10:00 PM.',
  past_slot: 'That time has already passed. Pick a later slot.',
  too_far: 'Bookings open up to six months ahead.',
  slot_taken: 'Those hours were just taken. Pick another slot.',
  past_date: 'Pick-up cannot be in the past.',
  invalid_range: 'Return must be on or after pick-up.',
  too_long: 'Bookings are limited to 14 days.',
  empty_cart: 'Add at least one item.',
  item_unavailable: 'One of the items is not available to borrow right now.',
  invalid_qty: 'Choose a quantity of 1 or more.',
  not_enough_stock: 'Not enough units are free for those dates anymore. Adjust the quantities.',
  invalid_state: 'That booking changed in the meantime. Refresh and try again.',
  outside_dates: 'Pick-up is only possible within the booking dates.',
  invalid_action: 'That action is not available.',
  invalid_name: 'Enter a name.',
  invalid_stock: 'Whole number, 0 or more.',
  invalid_rate: 'Enter ₱0 or more, or leave blank.',
  rate_required: 'Set a daily rate (₱0 for free) before enabling.',
  stock_required: 'Add usable stock before enabling.',
  stock_below_peak: "Stock can't go below what is already promised at the busiest point.",
  too_many_photos: 'Attach up to 5 photos.',
  invalid_incident_date: "The incident date can't be in the future.",
  location_required: 'Say where it happened.',
  incident_fields_required: 'Fill in the category, location and urgency.',
  reply_too_long: 'Keep the reply under 5,000 characters.',
  too_many_members: 'List up to 12 household members.',
  not_payable: 'This item has nothing left to pay.',
  nothing_due: 'Nothing is due for this item.',
  step_up_required: 'Confirm the email code first.',
  duplicate_name_address: 'A homeowner with this name already exists at this address.',
  duplicate_email: 'This email belongs to another homeowner.',
  phone_taken: 'This mobile number is already used by another account (it can be used to sign in). Use a different number, or sign in to that account.',
};

export function dbError(err: { message?: string; code?: string } | null | undefined): ActionResult<never> {
  const msg = err?.message ?? '';
  if (err?.code === '23505') {
    if (msg.includes('homeowners_name_address_uq')) return fail(COPY.duplicate_name_address, 'duplicate_name_address', 'name');
    if (msg.includes('homeowners_email_uq')) return fail(COPY.duplicate_email, 'duplicate_email', 'email');
    if (msg.includes('profiles_phone_e164_key')) return fail(COPY.phone_taken, 'phone_taken', 'contact');
    return fail('That record already exists.', 'duplicate');
  }
  if (err?.code === '23P01') return fail(COPY.slot_taken, 'slot_taken');
  if (err?.code === '42501') return fail(COPY[msg] ?? COPY.forbidden, msg || 'forbidden');
  if (COPY[msg]) return fail(COPY[msg], msg);
  console.error('[action] database error', err);
  return fail('Something went wrong on our side. Try again in a moment.', 'internal');
}
