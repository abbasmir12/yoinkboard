# Requirements: Protocol and Pairing

## Introduction
Crossboard needs a wire protocol shared by the desktop hub, the Android phone app and the fake phones used in testing.

This spec covers:
- one-time QR pairing;
- a mutually authenticated, forward-secret, encrypted session;
- versioned message types;
- chunked item transfer;
- the hub's device registry with pinned device numbers.

It does not cover clipboard capture, the UI, the AI layer or voice.

## Glossary
- **Hub:** the laptop app. It runs the WebSocket server and owns the device registry.
- **Phone:** a paired Android device, or a fake phone that implements the same protocol.
- **Static key:** a device's long-term X25519 key pair.
- **Pairing token:** a 16-byte random secret shown in the QR code. It is single use and expires.
- **Item:** one piece of transferred content: text (UTF-8) or an image.
- **Device number:** an integer from 1 to 9 assigned at pairing and kept until unpairing. Ctrl+Alt+N uses it.

---

## Requirement 1: Pairing QR payload
**User story:** As a user, I want to pair my phone by scanning one QR code, so that I don't have to type addresses or codes.

**Acceptance criteria**
1. WHEN the user starts pairing THE Hub SHALL generate a pairing token of 16 random bytes and display a `crossboard://pair` URI as a QR code. The URI contains the protocol version, host, port, the hub's static public key, the token, the hub name, and the expiry time.
2. THE Hub SHALL treat a pairing token as invalid after `pairingTokenTtlMs` (120 000 ms) or after one successful pairing, whichever comes first.
3. WHEN the Phone parses a pairing URI THE Phone SHALL reject it if any field is missing, malformed, of the wrong length, or has an unsupported major version.
4. THE pairing URI encoder and decoder SHALL round-trip every valid payload exactly.

## Requirement 2: Authenticated, forward-secret handshake
**User story:** As a user, I want only my paired phones to talk to my laptop, and I want a recorded session to stay unreadable later.

**Acceptance criteria**
1. WHEN a Phone connects THE Phone and Hub SHALL perform a three-message handshake (Noise-XK-style, X25519 + HKDF-SHA256 + XChaCha20-Poly1305) that authenticates the Hub's static key to the Phone and the Phone's static key to the Hub.
2. THE handshake SHALL mix fresh ephemeral keys from both sides into the session keys, so that a later compromise of static keys does not reveal past sessions.
3. IF the Hub's static key does not match the key the Phone expects THEN the Phone SHALL fail the handshake before sending any pairing token or item.
4. WHEN the handshake mode is `pair` THE Hub SHALL accept the Phone only if the pairing token is valid, comparing it in constant time.
5. WHEN the handshake mode is `resume` THE Hub SHALL accept the Phone only if the Phone's static key is in the registry.
6. IF any handshake message is malformed, fails decryption, or arrives after `handshakeTimeoutMs` (5000 ms) THEN the receiver SHALL close the connection without accepting further frames.
7. THE Phone and Hub SHALL derive identical, distinct send and receive keys for each direction.

## Requirement 3: Encrypted transport frames
**User story:** As a user, I want everything sent between my phone and laptop to be private and tamper-proof.

**Acceptance criteria**
1. AFTER the handshake THE sender SHALL encrypt every frame with XChaCha20-Poly1305 using its direction key and a per-direction counter. The counter starts at 0 and increases by exactly 1 per frame.
2. WHEN a receiver gets a frame whose counter is not the expected next value THE receiver SHALL reject it and close the connection. This covers replayed, reordered and dropped frames.
3. WHEN any byte of a ciphertext frame is modified THE receiver SHALL reject the frame.
4. FOR ALL plaintexts up to `maxFrameBytes`, decrypting an encrypted frame with the matching receive state SHALL return the original plaintext. (Round-trip property.)
5. THE receiver SHALL reject frames larger than `maxFrameBytes` before attempting decryption.

## Requirement 4: Versioned, validated messages
**User story:** As a developer, I want every message to be typed and checked, so that the phone, hub and fake phones cannot drift apart and malicious input cannot crash the hub.

**Acceptance criteria**
1. THE protocol SHALL define every message type in one shared module, with a schema validated at runtime.
2. WHEN a message fails schema validation THE receiver SHALL respond with an `error` message (code `bad_message`) and SHALL NOT act on it.
3. THE message encoder and decoder SHALL round-trip every valid message, including binary bodies.
4. WHEN a peer announces a different protocol major version THE receiver SHALL reject the connection with error code `unsupported_version`.

## Requirement 5: Chunked item transfer
**User story:** As a user, I want screenshots of several megabytes to arrive intact and quickly.

**Acceptance criteria**
1. WHEN a Phone sends an item THE Phone SHALL first send an `item.offer` with id, kind, MIME type, byte size, SHA-256, chunk count and source, then the content in `item.chunk` messages of at most `chunkBytes` (64 KiB).
2. THE Hub SHALL reject an offer whose size exceeds `maxTextBytes` (text) or `maxImageBytes` (image), or whose chunk count does not match its size.
3. THE reassembler SHALL produce the original bytes for any arrival order of the chunks, including duplicates. (Property.)
4. IF the reassembled bytes do not match the declared size or SHA-256, or a chunk index is out of range or has the wrong length, THEN the Hub SHALL discard the item and send `item.ack` with status `rejected`.
5. WHEN an item is complete and verified THE Hub SHALL store it as the Phone's latest item and send `item.ack` with status `stored`.
6. THE Hub SHALL limit each Phone to `maxInflightItems` incomplete items.

## Requirement 6: Device registry and pinned numbers
**User story:** As a user with several phones, I want each phone to keep its number and colour, so that Ctrl+Alt+2 always means the same phone.

**Acceptance criteria**
1. WHEN a Phone pairs THE Hub SHALL assign the lowest unused device number from 1 to 9, and a colour determined by that number.
2. WHILE a Phone stays paired THE Hub SHALL keep its device number through any sequence of connects, disconnects, and pairing or unpairing of other phones. (Property.)
3. THE Hub SHALL never assign the same device number to two paired Phones. (Property.)
4. IF nine Phones are already paired THEN the Hub SHALL reject a new pairing with error code `registry_full`.
5. WHEN a Phone is unpaired THE Hub SHALL remove its static key, free its number, and close its connection if one is open.
6. WHEN a Phone that is already paired pairs again with the same static key THE Hub SHALL keep its existing number.
7. THE registry SHALL serialise to and from disk without loss. (Round-trip property.) It SHALL store only public keys and metadata, never item content.

## Requirement 7: Paste target resolution
**User story:** As a user, I want Ctrl+Alt+V to paste right away when only one phone has something for me, and to show a picker otherwise.

**Acceptance criteria**
1. WHEN the user presses the general paste hotkey and exactly one paired Phone has a latest item THE Hub SHALL resolve to that item.
2. WHEN the user presses the general paste hotkey and more than one paired Phone has a latest item THE Hub SHALL resolve to a picker listing those Phones, sorted by most recent item first.
3. WHEN the user presses the hotkey for device number N THE Hub SHALL resolve to that Phone's latest item, or to `nothing` if it has none or N is unassigned.
4. THE resolver SHALL be a pure function of registry state and slot state. (Property tests cover the cases above.)
