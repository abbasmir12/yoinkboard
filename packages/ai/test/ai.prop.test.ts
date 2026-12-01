// S1–S4, V1–V2, A1–A2 from .kiro/specs/voice-assistant/design.md
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildDecisionRequest,
  fallbackDecision,
  luhnValid,
  next,
  parseDecision,
  scanSecrets,
  DECISIONS,
  type AEvent,
  type AState,
} from '../src/index.js';

// ---- generators -------------------------------------------------------------------------------
const digit = fc.integer({ min: 0, max: 9 });

/** Luhn-valid card numbers of 13..19 digits, not all one repeated digit. */
const cardDigits = fc
  .tuple(fc.integer({ min: 12, max: 18 }), fc.array(digit, { minLength: 18, maxLength: 18 }))
  .map(([n, ds]) => {
    const body = ds.slice(0, n);
    if (body.every((d) => d === body[0])) body[0] = (body[0]! + 1) % 10;
    for (let check = 0; check < 10; check++) {
      const s = body.join('') + check;
      if (luhnValid(s)) return s;
    }
    throw new Error('unreachable');
  })
  .filter((s) => !/^(\d)\1+$/.test(s));

const grouped = (s: string, sep: string) => s.replace(/(\d{4})(?=\d)/g, `$1${sep}`);

const b62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const alnum = (n: number) => fc.string({ unit: fc.constantFrom(...b62), minLength: n, maxLength: n });
const apiKey = fc.oneof(
  alnum(32).map((s) => `sk-or-v1-${s}`),
  alnum(36).map((s) => `ghp_${s}`),
  fc.string({ unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'), minLength: 16, maxLength: 16 }).map((s) => `AKIA${s}`),
  alnum(35).map((s) => `AIza${s}`),
  alnum(24).map((s) => `xoxb-${s}`),
);

const WORDS = ['the', 'meeting', 'moved', 'to', 'friday', 'please', 'review', 'draft', 'error', 'build', 'failed', 'because', 'of', 'missing', 'module', 'react', 'lunch', 'tomorrow', 'thanks', 'link', 'shared', 'folder', 'version', 'release', 'notes'];
const prose = fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 40 }).map((w) => w.join(' '));

// ---- secret filter ----------------------------------------------------------------------------
describe('secret filter', () => {
  it('S1: every Luhn-valid card number, plain or grouped, is flagged as card', () => {
    fc.assert(
      fc.property(cardDigits, fc.constantFrom('', ' ', '-'), prose, prose, (card, sep, before, after) => {
        const r = scanSecrets(`${before} ${sep ? grouped(card, sep) : card} ${after}`);
        expect(r.categories).toContain('card');
      }),
    );
  });

  it('S2: API keys and PEM private keys are flagged', () => {
    fc.assert(
      fc.property(apiKey, prose, (key, ctx) => {
        expect(scanSecrets(`${ctx} ${key} ${ctx}`).categories).toContain('api_key');
      }),
    );
    expect(scanSecrets('-----BEGIN OPENSSH PRIVATE KEY-----\nb3Blbn\n-----END OPENSSH PRIVATE KEY-----').categories).toContain('private_key');
    expect(scanSecrets('Your verification code is 482913').categories).toContain('otp');
    expect(scanSecrets('482913 is your Google code').categories).toContain('otp');
    expect(scanSecrets('password: hunter2!!').categories).toContain('password');
  });

  it('S3: ordinary prose is never flagged', () => {
    fc.assert(
      fc.property(prose, (p) => {
        expect(scanSecrets(p).flagged).toBe(false);
      }),
    );
    expect(scanSecrets('Order #1234 shipped on 2026-11-28, 3 items').flagged).toBe(false);
  });

  it('S4: the result never contains any part of the input', () => {
    fc.assert(
      fc.property(fc.oneof(apiKey, cardDigits, prose), (input) => {
        const out = JSON.stringify(scanSecrets(input));
        for (let i = 0; i + 6 <= input.length; i += 3) {
          const piece = input.slice(i, i + 6);
          if (/^[a-z_ ]+$/.test(piece)) continue; // category names are fixed lowercase words
          expect(out).not.toContain(piece);
        }
      }),
    );
  });
});

// ---- decision model ---------------------------------------------------------------------------
describe('decision model', () => {
  it('V1: the decision request never contains item content', () => {
    const SENTINEL = 'ITEM-CONTENT-SENTINEL-7f3a';
    fc.assert(
      fc.property(fc.constantFrom('text' as const, 'image' as const), fc.string({ maxLength: 80 }), fc.string({ maxLength: 40 }), (kind, transcript, deviceName) => {
        // An "item" exists with sentinel content, but the request builder has no way to receive it.
        const item = { kind, text: SENTINEL, ocr: SENTINEL, bytes: new TextEncoder().encode(SENTINEL) };
        const req = buildDecisionRequest({ kind: item.kind, source: 'screenshot', deviceName, question: 'Want me to look at it?', transcript });
        const all = JSON.stringify(req);
        if (!transcript.includes(SENTINEL) && !deviceName.includes(SENTINEL)) expect(all).not.toContain(SENTINEL);
        expect(Object.keys(req).sort()).toEqual(['system', 'user']);
      }),
    );
  });

  it('V2: parseDecision never throws; accepted output is allowlisted and bounded', () => {
    const near = fc.record({
      decision: fc.oneof(fc.constantFrom(...DECISIONS), fc.string()),
      instruction: fc.string({ maxLength: 400 }),
      reply: fc.string({ maxLength: 120 }),
    });
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.jsonValue().map((j) => JSON.stringify(j)), near.map((n) => JSON.stringify(n)), near.map((n) => '```json\n' + JSON.stringify(n) + '\n```')), (raw) => {
        const d = parseDecision(raw);
        if (d) {
          expect(DECISIONS).toContain(d.decision);
          expect(d.instruction.length).toBeLessThanOrEqual(300);
          expect(d.reply.length).toBeLessThanOrEqual(80);
        }
      }),
    );
  });

  it('fallback understands common replies', () => {
    expect(fallbackDecision('yes tell me what this error means')).toMatchObject({ decision: 'analyze', instruction: 'tell me what this error means' });
    expect(fallbackDecision('yeah sure')).toMatchObject({ decision: 'analyze' });
    expect(fallbackDecision("no don't send it")).toMatchObject({ decision: 'skip' });
    expect(fallbackDecision('leave it for now')).toMatchObject({ decision: 'later' });
    expect(fallbackDecision('')).toMatchObject({ decision: 'unclear' });
  });
});

// ---- state machine ----------------------------------------------------------------------------
const event: fc.Arbitrary<AEvent> = fc.oneof(
  fc.constant({ type: 'item' } as const),
  fc.constant({ type: 'spoken' } as const),
  fc.constant({ type: 'speechEnd' } as const),
  fc.constant({ type: 'noSpeech' } as const),
  fc.boolean().map((empty) => ({ type: 'transcribed', empty }) as const),
  fc.record({ decision: fc.constantFrom(...DECISIONS), reasked: fc.boolean() }).map((r) => ({ type: 'decided', ...r }) as const),
  fc.constant({ type: 'analyzeClicked' } as const),
  fc.constant({ type: 'openClicked' } as const),
  fc.constant({ type: 'micClicked' } as const),
  fc.boolean().map((ok) => ({ type: 'gate', ok }) as const),
  fc.constant({ type: 'answerDone' } as const),
  fc.constant({ type: 'followUp' } as const),
  fc.constant({ type: 'dismiss' } as const),
);

describe('assistant state machine', () => {
  it('A1: answering is only reached through a passed privacy gate (or a follow-up of an answer)', () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 40 }), (events) => {
        let s: AState = 'idle';
        let gatePassedThisSession = false;
        for (const e of events) {
          const prev = s;
          s = next(s, e);
          if (prev === 'gating' && e.type === 'gate' && e.ok) gatePassedThisSession = true;
          if (s === 'prompting' || s === 'closed') gatePassedThisSession = false;
          if (s === 'answering') expect(gatePassedThisSession).toBe(true);
        }
      }),
    );
  });

  it('A2: a skip or later decision never leads directly to analysis', () => {
    fc.assert(
      fc.property(fc.constantFrom('skip' as const, 'later' as const), fc.boolean(), (decision, reasked) => {
        expect(next('deciding', { type: 'decided', decision, reasked })).toBe('closed');
      }),
    );
  });
});
