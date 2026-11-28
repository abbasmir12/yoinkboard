// Must be imported before anything that touches @crossboard/protocol.
// noble (our crypto) needs crypto.getRandomValues; Hermes may not provide it.
import * as ExpoCrypto from 'expo-crypto';

const g = globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } };
if (!g.crypto) g.crypto = {};
if (typeof g.crypto.getRandomValues !== 'function') {
  g.crypto.getRandomValues = (array: Uint8Array) => {
    // expo-crypto fills in place with the platform CSPRNG; chunk to stay within its limits.
    for (let o = 0; o < array.length; o += 1024) ExpoCrypto.getRandomValues(array.subarray(o, Math.min(array.length, o + 1024)));
    return array;
  };
}
