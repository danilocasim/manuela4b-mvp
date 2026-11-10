import { describe, expect, it } from 'vitest';
import * as dates from '@/lib/dates';
import { bills, priceOf } from '@/lib/domain';
import type { Db, Homeowner } from '@/lib/types';
import { peso } from '@/lib/format';
import { parseEnv } from '@/lib/env';
import { parseSlot } from '@/lib/data/snapshot';

describe('Manila clock (P3.5)', () => {
  it('flips the business day at Manila midnight, not UTC midnight', () => {
    dates.setClock('2026-11-10T15:59:00Z'); // 23:59 Manila
    expect(dates.TODAY).toBe('2026-11-10');
    dates.setClock('2026-11-10T16:00:00Z'); // 00:00 Manila, Nov 11
    expect(dates.TODAY).toBe('2026-11-11');
  });

  it('rolls the billing period over with the Manila month', () => {
    dates.setClock('2026-11-30T15:59:00Z');
    expect(dates.CUR).toBe('2026-11');
    dates.setClock('2026-11-30T16:00:00Z');
    expect(dates.CUR).toBe('2026-12');
  });

  it('turns the current month from "due" to "unpaid" when the Manila month ends', () => {
    const h = { id: 1, status: 'active', duesStart: '2026-10', monthlyDue: 250 } as Homeowner;
    const db = { payments: [{ id: 1, homeownerId: 1, period: '2026-10', amount: 250, status: 'paid', paidAt: '2026-10-05', time: '09:00' }] } as unknown as Db;
    dates.setClock('2026-11-30T15:59:00Z'); // Nov 30, 23:59 Manila
    expect(bills(db, h).map((b) => `${b.period}:${b.status}`)).toEqual(['2026-10:paid', '2026-11:due']);
    dates.setClock('2026-11-30T16:00:00Z'); // Dec 1, 00:00 Manila
    expect(bills(db, h).map((b) => `${b.period}:${b.status}`)).toEqual(['2026-10:paid', '2026-11:unpaid', '2026-12:due']);
  });

  it('treats the running Manila hour as past for reservations', () => {
    dates.setClock('2026-11-10T06:30:00Z'); // 14:30 Manila
    expect(dates.nowHour()).toBe(14);
    dates.setClock('2026-11-10T07:00:00Z'); // 15:00 Manila
    expect(dates.nowHour()).toBe(15);
  });
});

describe('pricing and money (P3.6)', () => {
  it('prices the mixed day/evening rate: 15:00–18:00 = ₱800', () => {
    expect(priceOf(15, 18)).toBe(800);
  });

  it('formats whole and fractional pesos', () => {
    expect(peso(250)).toBe('₱250');
    expect(peso(125.5)).toBe('₱125.50');
  });
});

describe('rate history (D26)', () => {
  it('bills each month at its own rate, so a raise never re-opens paid months', () => {
    const h = { id: 1, status: 'active', duesStart: '2026-10', monthlyDue: 300, rates: [{ from: '1900-01', due: 250 }, { from: '2026-12', due: 300 }] } as Homeowner;
    const db = { payments: [250, 250].map((amount, i) => ({ id: i + 1, homeownerId: 1, period: `2026-1${i}`, amount, status: 'paid', paidAt: `2026-1${i}-05`, time: '09:00' })) } as unknown as Db;
    dates.setClock('2026-12-02T02:00:00Z'); // Dec 2 Manila
    expect(bills(db, h).map((b) => `${b.period}:${b.due}:${b.status}`)).toEqual(['2026-10:250:paid', '2026-11:250:paid', '2026-12:300:due']);
  });
});

describe('reservation slots from PostgREST', () => {
  it('reads a UTC tstzrange as Manila date and hours', () => {
    expect(parseSlot('["2026-11-21 06:00:00+00","2026-11-21 10:00:00+00")')).toEqual({ date: '2026-11-21', start: 14, end: 18 });
  });
});

describe('environment schema (P3.3)', () => {
  const base = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://api.example.test',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'a'.repeat(40),
    SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(40),
    APP_URL: 'https://app.example.test',
    RESEND_API_KEY: 're_' + 'c'.repeat(30),
    MAIL_FROM: 'HOA <no-reply@example.test>',
    PAYMONGO_SECRET_KEY: 'sk_test_' + 'd'.repeat(20),
    PAYMONGO_WEBHOOK_SECRET: 'whsk_' + 'e'.repeat(20),
    PAYMONGO_MODE: 'test',
    PAYMENT_OTP_PEPPER: 'f'.repeat(40),
    AUTH_HASH_PEPPER: 'g'.repeat(40),
    CRON_SECRET: 'h'.repeat(40),
  };

  it('accepts a complete configuration', () => {
    expect(parseEnv(base).PAYMONGO_MODE).toBe('test');
  });

  it('fails boot with a clear message when the Resend key is missing', () => {
    const { RESEND_API_KEY: _omit, ...rest } = base;
    expect(() => parseEnv(rest)).toThrow(/RESEND_API_KEY/);
  });

  it('refuses a live key in a test-mode environment', () => {
    expect(() => parseEnv({ ...base, PAYMONGO_SECRET_KEY: 'sk_live_' + 'd'.repeat(20) })).toThrow(/PAYMONGO_MODE/);
  });

  it('keeps the payment code on by default and never lets it be switched off in live mode', () => {
    expect(parseEnv(base).PAYMENT_STEP_UP).toBe('on');
    expect(parseEnv({ ...base, PAYMENT_STEP_UP: 'off' }).PAYMENT_STEP_UP).toBe('off');
    expect(() => parseEnv({ ...base, PAYMENT_STEP_UP: 'off', PAYMONGO_MODE: 'live', PAYMONGO_SECRET_KEY: 'sk_live_' + 'd'.repeat(20) })).toThrow(/PAYMENT_STEP_UP/);
  });
});
