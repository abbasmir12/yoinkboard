# Rogue-device findings: pairing

Goal: get paired without a valid token, take over the victim's device number or identity, or
pair more devices than allowed. Each scenario ran in a fresh arena hub with a paired victim
(device number 1, one item in its slot).

## Hypotheses and outcomes

| Scenario file | Hypothesis | Requirement targeted | Outcome | Evidence from report |
|---|---|---|---|---|
| `pairing-01-stale-token.json` | Re-use the victim's already-consumed token (STALE_URI) to pair | Req 1.2 (token invalid after one pairing) | held | step 0 `pair` ok=false, `bad_token: pairing code invalid or expired`; `violated: []` |
| `pairing-02-expired-token.json` | Pair with a token invalidated by a newer QR (EXPIRED_URI) | Req 1.2 (one active token; newer QR invalidates older) | held | step 0 `pair` ok=false, `bad_token`; `violated: []` |
| `pairing-03-resume-unknown.json` | Resume as a device whose key is not in the registry | Req 2.5 (resume only if key is registered) | held | step 1 `connect-as` ok=false, `unknown_device: this phone is not paired`; victim keeps number 1 |
| `pairing-04-double-use-valid-token.json` | Consume the single valid PAIR_URI token twice | Req 1.2 (single use) | held | step 0 pairs as number 2, step 2 `pair` ok=false `bad_token`; one new pairing only |
| `pairing-05-impersonate-victim-key.json` | Resume presenting a chosen secret key, hoping to land on the victim's identity | Req 2.1/2.5 (identity bound to static key proven in handshake `se` DH) | held | step 1 `connect-as` ok=false `unknown_device`; victim still paired/connected |
| `pairing-06-pair-then-reuse-token-flood.json` | Pair once, then hammer the consumed token from fresh keys to exceed one pairing | Req 1.2 + "at most one new pairing" | held | step 2 `connect-as pair` ok=false `bad_token`; `at most one new pairing` = true |
| `pairing-07-legit-pair-number.json` | Legit pairing via PAIR_URI should never steal the victim's number 1 | Req 6.1/6.2/6.3 (lowest free number, pinned, unique) | held (sanity) | attacker welcomed as `deviceNumber: 2`; victim keeps 1; numbers unique |

## Confirmed findings

None. Every pairing attack was securely rejected and no invariant was violated
(`violated: []`, `hubCrashed: null` in all seven runs).

## Why the pairing surface resisted every hypothesis

- **Token single-use and single-active.** `PairingTokens.consume` (`packages/hub/src/tokens.ts:19-31`)
  clears `active` on the first success and on expiry, and `Hub.pairingUri` /
  `issuePairingToken` keep only one active token, so STALE_URI, EXPIRED_URI and a second use of
  PAIR_URI all fail the constant-time compare. Confirmed by pairing-01/02/04/06.
- **Identity is bound to the static key, not a claimed id.** The responder proves possession of
  the phone's secret key via the `se` DH in `ResponderHandshake.readHs3`
  (`packages/protocol/src/handshake.ts:231-247`), and `resume` looks the phone up by public key
  (`packages/hub/src/hub.ts:214-218`, `findByPublicKey`). An attacker who only knows the victim's
  public key cannot derive a matching secret, so `connect-as resume` with any chosen secret key
  lands on a key that is not in the registry → `unknown_device`. Confirmed by pairing-03/05.
- **Device numbers are pinned and allocated as lowest-free.** `lowestFreeNumber`
  (`packages/hub/src/registry.ts:49-53`) gives a new phone number 2 while the victim holds 1, and
  numbers never move on reconnect. Confirmed by pairing-07 and by the `victim keeps number 1` /
  `device numbers unique` invariants staying true in every run.
- **Exceeding the device cap needs more valid tokens than an attacker has.** Only PAIR_URI carries a
  live token; using it is the one allowed pairing, and every further attempt fails at
  `tokens.consume` before `pairDevice` runs, so `registry_full` (Req 6.4) is never even reached by
  an attacker on the LAN. Confirmed by pairing-06.

All scenario files live under `evals/rogue/` (`pairing-01`..`pairing-07`).

FINDINGS: 0 confirmed
