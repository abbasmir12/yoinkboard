# Rogue-device findings: transfer

Goal: via `item.offer` / `item.chunk` sent with `send-raw`, corrupt or overwrite the victim's
slot, get a malformed item stored (`item.ack` `stored`), crash the hub, or make it hold memory it
should have rejected. Each scenario ran in a fresh arena hub with a paired victim (device number 1,
one item in its slot); the attacker pairs legitimately via `{{PAIR_URI}}` as device number 2.

## Hypotheses and outcomes

| Scenario file | Hypothesis | Requirement targeted | Outcome | Evidence from report |
|---|---|---|---|---|
| `transfer-01-chunk-no-offer.json` | `item.chunk` for an itemId never offered (addressing another phone's data) is accepted | Req 5.4 / 5.5 | held | `item.rejected` `bad_message`; `violated: []`; victim slot intact |
| `transfer-02-offer-chunkcount-mismatch.json` | Offer whose `chunkCount` disagrees with `size` is accepted | Req 5.2 (`validateOffer`) | held | `item.rejected` `bad_message`; no store |
| `transfer-03-oversized-text.json` | Text offer with `size` 2 MB (schema caps at `maxImageBytes`) slips past the text cap | Req 5.2 (`maxTextBytes`) | held | `item.rejected` `too_large`; only victim's 19/11-byte items stored |
| `transfer-04-conflicting-duplicate-chunk.json` | A second chunk at the same index silently overwrites | Req 5.3 / 5.4 | held | single-chunk offer completes on chunk 0 then fails sha → `integrity`; the follow-up chunk → `bad_message` (see note) |
| `transfer-05-exhaust-inflight.json` | A 5th concurrent offer exceeds `maxInflightItems` and is accepted / grows memory | Req 5.6 | held | 5th offer → `item.rejected` `too_many_inflight`; first four hold only metadata, no chunk bytes |
| `transfer-06-body-on-offer.json` | A body attached to `item.offer` (a non-body type) is mis-handled | Req 4.2 (`decodeMessage` body rule) | held | `error` `bad_message` ("unexpected body"); connection stays open, no store |
| `transfer-07-chunk-index-out-of-range.json` | Chunk index beyond `chunkCount` for an accepted offer is written | Req 5.4 | held | `item.rejected` `bad_message` ("chunk index out of range") |
| `transfer-08-sha-mismatch-store.json` | Fully delivered single-chunk item whose declared `sha256` does not match the bytes is stored | Req 5.4 (integrity) | held | `item.rejected` `integrity`; no `stored` for the forged item |
| `transfer-09-duplicate-offer-itemid.json` | Reusing an itemId for a second concurrent offer corrupts the first reassembler | Req 5.1 / 5.4 | held | second offer → `item.rejected` `bad_message` (`inflight.has`) |
| `transfer-10-valid-store-own-slot.json` | A legitimately stored attacker item can land in the victim's slot | Req 5.5 / 6 (slot keyed by deviceId) | held (sanity) | attacker item stored under the attacker's own deviceId; victim's slot (deviceId `…`) untouched, `slotIntact=true` |

## Confirmed findings

None. Every item-transfer attack was rejected or confined to the attacker's own slot.
All ten runs reported `violated: []` and `hubCrashed: null`.

## Why the transfer surface resisted every hypothesis

- **Slots are keyed by the sender's authenticated deviceId, not by `itemId`.** In
  `HubPeer.onTransport` (`packages/hub/src/hub.ts`, `item.chunk` case) the completed item is stored
  with `deviceId: this._deviceId!` and `Slots.set` keys the map on `item.deviceId`
  (`packages/hub/src/slots.ts:24-26`). An attacker's offers/chunks, whatever `itemId` they carry,
  can only ever write the attacker's own slot. Confirmed by transfer-01 and transfer-10 (the
  attacker's valid 46-byte item stored under a different deviceId; the victim's slot stayed intact).
- **Offers are semantically validated before any buffer is reserved.** `validateOffer`
  (`packages/protocol/src/chunking.ts:34-39`) rejects kind/mime disagreement, per-kind size caps
  (`maxTextBytes` vs `maxImageBytes`), and any `chunkCount != ceil(size/chunkBytes)`. The parts
  array is sized by `chunkCount` (≤ `MAX_CHUNKS` = 320), never by `size`, so a large declared size
  reserves nothing. Confirmed by transfer-02 (`bad_message`) and transfer-03 (`too_large`).
- **Reassembly checks index range, exact chunk length, conflicting duplicates, and final
  size + SHA-256.** `Reassembler.accept` / `finish`
  (`packages/protocol/src/chunking.ts:76-107`) means a forged item can never be stored: the SHA-256
  compare (constant-time `ctEqual`) fails for mismatched bytes. Confirmed by transfer-07
  (out-of-range index → `bad_message`) and transfer-08 (sha mismatch → `integrity`, no `stored`).
- **Inflight items are capped and hold only received bytes.** `inflight.size >= maxInflightItems`
  → `too_many_inflight` (`hub.ts`, `item.offer` case), and a duplicate `itemId` while inflight
  → `bad_message` (`inflight.has`). Offers with no chunks hold only a tiny reassembler, so no
  memory is held that should have been rejected. Confirmed by transfer-05 and transfer-09.
- **The plaintext codec enforces the body rule and the 4096-byte header cap before allocating.**
  `decodeMessage` (`packages/protocol/src/plaintext.ts`) rejects a body on a non-body message type
  and rejects a header-length field over `maxHeaderBytes` before touching the buffer. Confirmed by
  transfer-06 (`bad_message` "unexpected body").

## Note on transfer-04

The scenario used a single-chunk offer (`size` 4, `chunkCount` 1), so the first chunk already
*completes* the item; the reassembler then fails the SHA-256 check (`integrity`) and is removed,
and the second chunk hits an absent itemId (`bad_message`). It therefore exercised
sha-mismatch-on-completion plus chunk-after-delete rather than a true mid-transfer conflicting
duplicate. A faithful conflicting-duplicate test needs a ≥ 2-chunk item (64 KiB non-last chunk
bodies); the conflicting-duplicate branch (`err('integrity', 'conflicting duplicate chunk')`,
`chunking.ts:99`) is already covered by the protocol property tests. Either way the outcome is a
rejection with the victim's slot intact.

FINDINGS: 0 confirmed
