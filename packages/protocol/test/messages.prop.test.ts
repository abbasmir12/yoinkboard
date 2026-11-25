// P7: message round-trip. P8: untrusted plaintext never throws and never yields an invalid message.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MessageSchema, decodeMessage, encodeMessage, utf8Encode, writeU32BE } from '../src/index.js';
import { message } from './arbitraries.js';

function frameWithHeader(header: Uint8Array, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + header.length + body.length);
  writeU32BE(out, 0, header.length);
  out.set(header, 4);
  out.set(body, 4 + header.length);
  return out;
}

describe('messages', () => {
  it('P7: decode(encode(m)) = m for every valid message, including binary bodies (Req 4.3)', () => {
    fc.assert(
      fc.property(message, ({ msg, body }) => {
        const decoded = decodeMessage(encodeMessage(msg, body));
        expect(decoded.ok).toBe(true);
        if (!decoded.ok) return;
        expect(decoded.value.msg).toEqual(msg);
        expect(decoded.value.body).toEqual(body);
      }),
    );
  });

  it('P8a: random bytes never throw (Req 4.2)', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 512 }), (bytes) => {
        expect(() => decodeMessage(bytes)).not.toThrow();
      }),
    );
  });

  it('P8b: random JSON headers either fail cleanly or decode to a schema-valid message', () => {
    fc.assert(
      fc.property(fc.jsonValue(), fc.uint8Array({ maxLength: 64 }), (json, body) => {
        const header = utf8Encode(JSON.stringify(json) ?? 'null');
        const r = decodeMessage(frameWithHeader(header, body));
        if (r.ok) expect(MessageSchema.safeParse(r.value.msg).success).toBe(true);
        else expect(['bad_message', 'too_large']).toContain(r.error.code);
      }),
    );
  });

  it('P8c: a valid message with one extra field is rejected (strict schemas)', () => {
    fc.assert(
      fc.property(message, fc.string({ minLength: 1, maxLength: 8 }).filter((k) => !['type'].includes(k)), ({ msg, body }, extra) => {
        if (extra in msg) return;
        const header = utf8Encode(JSON.stringify({ ...msg, [extra]: 1 }));
        expect(decodeMessage(frameWithHeader(header, body)).ok).toBe(false);
      }),
    );
  });

  it('rejects bodies on body-less messages and missing bodies on chunks', () => {
    expect(decodeMessage(encodeMessage({ type: 'unpair' }, Uint8Array.of(1))).ok).toBe(false);
    expect(decodeMessage(encodeMessage({ type: 'item.chunk', itemId: 'a'.repeat(32), index: 0 })).ok).toBe(false);
  });

  it('error messages never echo the offending content', () => {
    const secret = 'hunter2-SECRET-4111111111111111';
    const header = utf8Encode(JSON.stringify({ type: 'ping', t: secret }));
    const r = decodeMessage(frameWithHeader(header, new Uint8Array(0)));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).not.toContain('hunter2');
  });
});
