// L1–L5 from .kiro/specs/link-actions/design.md
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildDecisionRequest, detectLink, fallbackDecision, fmtStart, next, parseStart } from '../src/index.js';

const ID = 'dQw4w9WgXcQ';

describe('link detection', () => {
  it('L1: every YouTube link form becomes a canonical watch or shorts URL, keeping the start time', () => {
    const cases: [string, string][] = [
      [`https://youtu.be/${ID}?si=AbCdEf123`, `https://www.youtube.com/watch?v=${ID}`],
      [`https://www.youtube.com/watch?v=${ID}&feature=share&pp=x`, `https://www.youtube.com/watch?v=${ID}`],
      [`https://m.youtube.com/watch?v=${ID}&t=83`, `https://www.youtube.com/watch?v=${ID}&t=83s`],
      [`https://youtu.be/${ID}?t=1m23s`, `https://www.youtube.com/watch?v=${ID}&t=83s`],
      [`https://youtube.com/shorts/${ID}?si=zz`, `https://www.youtube.com/shorts/${ID}`],
      [`Check this out https://youtu.be/${ID}!`, `https://www.youtube.com/watch?v=${ID}`],
      [`www.youtube.com/watch?v=${ID}`, `https://www.youtube.com/watch?v=${ID}`],
    ];
    for (const [input, url] of cases) expect(detectLink(input), input).toMatchObject({ kind: 'youtube', url, host: input.includes('youtu.be') ? 'youtu.be' : expect.any(String) });
    expect(detectLink(`https://www.youtube.com/@channel`)).toMatchObject({ kind: 'web' }); // not a video
    expect(detectLink(`https://youtu.be/${ID}?t=90`)!.youtube).toEqual({ id: ID, startSec: 90, shorts: false });
    expect(fmtStart(83)).toBe('1:23');
    expect(fmtStart(3723)).toBe('1:02:03');
    expect(parseStart('1h2m3s')).toBe(3723);
    expect(parseStart('abc')).toBeUndefined();
  });

  it('L2: only http(s) is ever returned; credentials-in-URL and non-links are rejected', () => {
    for (const bad of ['javascript:alert(1)', 'file:///C:/Windows', 'intent://x#Intent;end', 'data:text/html,hi', 'https://youtube.com@evil.example/watch?v=x', 'hello world', 'just some text with no link', 'http://nodot', `https://a.com https://b.com`]) {
      expect(detectLink(bad), bad).toBeNull();
    }
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.webUrl(), fc.webUrl().map((u) => `look ${u}`)), (s) => {
        const l = detectLink(s);
        if (l) {
          const u = new URL(l.url);
          expect(['http:', 'https:']).toContain(u.protocol);
          expect(u.username + u.password).toBe('');
        }
      }),
    );
  });

  it('L3: tracking parameters are removed; credential-like parameters are flagged as private', () => {
    const l = detectLink('https://shop.example.com/item?id=7&utm_source=x&utm_medium=y&fbclid=z&gclid=q')!;
    expect(l.url).toBe('https://shop.example.com/item?id=7');
    expect(l.privateParams).toBe(false);
    for (const p of ['https://app.example.com/reset?token=abc', 'https://example.com/login?code=123', 'https://example.com/auth/callback?x=1', 'https://s3.example.com/f?X-Amz-Signature=aa']) {
      expect(detectLink(p)!.privateParams, p).toBe(true);
    }
  });

  it('L4: look-alike (IDN) hosts are shown in punycode and flagged', () => {
    const l = detectLink('https://уoutube.com/watch?v=dQw4w9WgXcQ')!; // Cyrillic у
    expect(l.kind).toBe('web');
    expect(l.host.startsWith('xn--')).toBe(true);
    expect(l.lookalike).toBe(true);
    expect(detectLink('https://github.com/x')!.lookalike).toBe(false);
  });

  it('L5: the decision model learns only that it is a link, never the URL; voice fallback for links', () => {
    fc.assert(
      fc.property(fc.webUrl(), fc.constantFrom('youtube' as const, 'web' as const), fc.string({ maxLength: 60 }), (url, link, transcript) => {
        const req = buildDecisionRequest({ kind: 'text', source: 'auto', deviceName: 'Phone', question: 'Want me to open it?', transcript, link });
        if (!transcript.includes(url)) expect(JSON.stringify(req)).not.toContain(url);
        expect(req.user).toContain(link === 'youtube' ? 'YouTube video' : 'website');
      }),
    );
    expect(fallbackDecision('yes', { link: true }).decision).toBe('open');
    expect(fallbackDecision('yeah play it on the laptop', { link: true }).decision).toBe('open');
    expect(fallbackDecision('what is this video about?', { link: true }).decision).toBe('analyze');
    expect(fallbackDecision('no thanks', { link: true }).decision).toBe('skip');
    expect(fallbackDecision('open it').decision).not.toBe('open'); // never for non-links
    // The Open button closes the prompt; it never jumps into analysis.
    for (const s of ['prompting', 'listening', 'waiting', 'blocked'] as const) expect(next(s, { type: 'openClicked' })).toBe('closed');
    expect(next('answering', { type: 'openClicked' })).toBe('answering');
    expect(next('deciding', { type: 'decided', decision: 'open', reasked: false })).toBe('closed');
  });
});
