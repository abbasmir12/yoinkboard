// Transport plaintext codec: u32be headerLength || header JSON (UTF-8) || body bytes.
import { EMPTY, readU32BE, utf8Decode, utf8Encode, writeU32BE } from './bytes.js';
import { LIMITS } from './constants.js';
import { BODY_MESSAGE_TYPES, MessageSchema, type Message } from './messages.js';
import { err, ok, type Result } from './result.js';

export interface DecodedMessage {
  readonly msg: Message;
  readonly body: Uint8Array;
}

/** Encodes a trusted, locally built message. Throws on programming errors (oversized header). */
export function encodeMessage(msg: Message, body: Uint8Array = EMPTY): Uint8Array {
  const header = utf8Encode(JSON.stringify(msg));
  if (header.length > LIMITS.maxHeaderBytes) throw new RangeError('header too large');
  const out = new Uint8Array(4 + header.length + body.length);
  writeU32BE(out, 0, header.length);
  out.set(header, 4);
  out.set(body, 4 + header.length);
  return out;
}

/** Decodes untrusted plaintext. Never throws; errors never echo content. */
export function decodeMessage(bytes: Uint8Array): Result<DecodedMessage> {
  if (bytes.length < 4) return err('bad_message', 'truncated header length');
  const headerLength = readU32BE(bytes, 0);
  if (headerLength > LIMITS.maxHeaderBytes) return err('too_large', 'header too large');
  if (4 + headerLength > bytes.length) return err('bad_message', 'truncated header');

  const text = utf8Decode(bytes.subarray(4, 4 + headerLength));
  if (text === null) return err('bad_message', 'header is not valid UTF-8');

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return err('bad_message', 'header is not valid JSON');
  }

  const parsed = MessageSchema.safeParse(json);
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join('.') ?? '';
    return err('bad_message', `schema violation at '${where}'`);
  }

  const body = bytes.subarray(4 + headerLength);
  const needsBody = BODY_MESSAGE_TYPES.has(parsed.data.type);
  if (needsBody && body.length === 0) return err('bad_message', 'missing body');
  if (!needsBody && body.length !== 0) return err('bad_message', 'unexpected body');

  return ok({ msg: parsed.data, body });
}
