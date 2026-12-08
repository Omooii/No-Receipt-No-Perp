# Audit — No Receipt, No Perp (8 Dec 2026)

**AI-assisted self-audit, not an independent third-party audit.** Scope: every
source, test, README, submission draft, lessons file, licence, evidence file and
screenshot in this folder. No registration, submission, GitHub push, hosting,
posting, spending, wallet connection/signing or real-fund trading was performed.

Display title casing verified as **No Receipt, No Perp** in the README H1, app
`<title>`, app H1 and docs. Planned GitHub repository name recorded in
`SUBMISSION.md` as **`No-Receipt-No-Perp`** (capital N/R/N/P); the local folder
and path commands remain lowercase `no-receipt-no-perp`.

## Verdict

Ready for the next steps Tatang approved — GitHub push under
`No-Receipt-No-Perp`, static hosting and video — **after** the hosted copy is
checked with the live feed and the screenshot/video show that live state.
Not ready to submit until at least one public GitHub/demo/video link exists,
Tatang registers/logs in himself, and he approves the final submission text.
Deadline: 9 Dec 2026 04:00 WIB.

## Axis 1 — standards / code / security

### High — fixed

1. **Guard approved invalid/non-finite trades.** Reproduced before fixing:
   side `banana`, entry `Infinity`, TP `Infinity`, balance `NaN`, price age
   `NaN`, and short TP 150% (negative TP price) all returned `approved:true`.
   Fix in `risk.js`: side allow-list; finite checks for entry, balance,
   collateral, leverage, volatility, price age and derived values; TP/SL
   bounded to sane percentages. Regression tests added first (3 failing),
   then passing.
2. **Close-position race could double-count PnL.** `closePosition` was async
   and cleared the position only after hashing, so manual + TP/SL auto-close
   (or a double tap) could both settle. It also mutated balance before the
   hash succeeded, so a `crypto.subtle` failure could be retried into a
   double count. Fix: `closing` lock, button disabled while minting, and
   balance/journal/position mutate only after hashing succeeds; failure
   leaves the position open with an HTTPS/localhost message.

### Medium — fixed

3. **Stored-XSS / crash surface from `localStorage`.** Journal fields were
   interpolated into `innerHTML` unescaped, and corrupted JSON or invalid
   balance/position/journal shapes crashed startup or rendering. Fix:
   guarded storage reads, shape validation for balance/position/journal,
   HTML escaping for journal/guard/grid/market rendering, quota/private-mode
   safe saves, journal capped at 30 in state as well as storage.
4. **Price polling races and weak feed validation.** Overlapping 5s polls had
   no timeout; a slow older response could overwrite a newer one. Jupiter
   `priceChange24h: NaN` silently became 0% volatility (loosening the
   leverage cap), `Infinity` prices were accepted, and Coinbase HTTP errors
   were parsed as data with partial application. Fix: in-flight poll guard,
   8s abort timeout, finite/bounded price + change validation, safe-integer
   block id, `res.ok` checks, and atomic apply (all rows validated before
   any price is written).
5. **Stale-price close paths.** TP/SL auto-close could fire from a stale live
   price after feed failure, and manual stale exits were labelled as normal
   live receipts. Fix: auto-close is skipped when the live price is stale;
   manual stale exits are labelled `(stale exit)` on the receipt.
6. **Receipt canonicalization gaps.** Only top-level keys were sorted;
   nested key order changed the hash, and `NaN`/`undefined` were silently
   coerced/dropped by `JSON.stringify` (hash collisions with `null`/missing).
   Fix: recursive canonicalization, `-0` normalization, and rejection of
   non-finite/unsupported values. Regression tests added.
7. **Verify result erased within a second.** The 1s render rebuilt the
   journal `innerHTML`, wiping the verify message and stealing button focus.
   Fix: journal/market render caching by signature and persisted verify
   results. Wording corrected to “matches stored hash (local check, not a
   signature)” — a local hash beside the record cannot prove authorship.

### Low — fixed

8. Accessibility: `aria-live` on feed banner and guard verdict,
   `aria-pressed` on side/market toggles, visible focus outlines, 40px
   minimum chip/preset/receipt targets, reduced-motion rule, TP/SL input
   `max=100`.
9. Claim accuracy: “one phone screen/single-screen” → mobile-first
   one-column flow (the page scrolls); “SOL/BTC/ETH perps” → live reference
   prices (token/spot reference, not a perp venue mark price), with UI labels
   changed to `SOL ref` / “reference price · paper perp”; “auto-close on live
   ticks” → checked on 5s polls; unverified “Portal wBTC/wETH” mint names
   removed; screenshot captioned as the labelled offline demo state;
   test-count claims updated 11 → 14 everywhere.
10. Secret/debug grep: no secrets, API keys, passwords, private keys,
    `eval`, `Function`, `document.write`, TODO/FIXME found. Remaining
    `innerHTML` uses are escaped or static; remaining `localStorage` uses are
    guarded.

### Remaining risks (accepted / to verify at hosting)

- Fresh live-endpoint re-check from this VM timed out during the audit
  (15s read timeout), so live Jupiter availability was **not** re-proven
  today. `evidence-live-check.txt` records the build-day HTTP 200 + CORS
  check with prices/block ids. The hosted demo must be opened in a networked
  browser and show the live banner before video/submission; if Jupiter is
  unreachable there, the labelled Coinbase fallback or demo mode will show —
  honest, but weaker for judging.
- Price staleness is measured from fetch receipt time; the API provides a
  block id but no source timestamp, so a cached upstream response could
  reset the age. Mitigated by block-id display, not eliminated.
- Receipts are local SHA-256 hashes: tamper-evident only against the stored
  hash, not signed, not on-chain. Devnet memo anchoring remains unimplemented.
- Liquidation/fee/volatility models are labelled beginner estimates, not a
  venue quote; no funding-rate modelling; one position at a time.
- `crypto.subtle` requires HTTPS or localhost; on plain HTTP hosting the
  close flow now fails safe with a message instead of corrupting state.

## Axis 2 — spec / judging

Against the verified official facts (main track $50,000 / 6 winners; working
end-to-end demo; real user/problem; reason it belongs on Solana; execution
quality; at least one GitHub/demo/video link; disclose hackathon-built work):

- **Real user/problem:** clear — beginners liquidated by oversized leverage,
  missing stops and max-loss blindness. Strong action present: one-tap
  blocked-trade refusal with named reasons, then safe example → paper open →
  close → verifiable receipt. This is a closed loop, not a read-only monitor.
- **Working demo:** yes locally; 14/14 tests pass; mobile screenshot retaken
  after audit fixes (still the labelled offline demo state in this VM).
- **Why Solana:** honest but the weakest axis. Mainnet is read-only Jupiter
  reference pricing over Solana mints with block id; execution is paper;
  receipt is a local hash designed for devnet memo anchoring. No mainnet
  execution, traction or users are claimed — correctly, per Tatang's rules —
  but judges may score the Solana reason as thin versus venue-integrated
  entries. Do not overclaim to compensate.
- **Disclosure:** README and submission draft state built from scratch during
  the hackathon, paper/local-receipt labels, and estimate labels.
- **Title:** Tatang approved **No Receipt, No Perp**; casing verified above.
  Collision check recorded in `SUBMISSION.md` (quick web search, not a
  trademark search).
- **Missing for submission:** public link(s), registration/login by Tatang,
  final text approval. None were done in this audit, by instruction.

## Verification performed

- `node --check app.js`, `node --check risk.js` — pass.
- `node --test "tests/*.test.mjs"` — **14/14 pass** (11 original + 3 audit
  regression tests; the 3 were confirmed failing before the fixes).
- Local HTTP serve + headless Chromium mobile screenshot (390px) reviewed;
  `screenshot-mobile.png` replaced with the audited UI.
- Fresh Jupiter endpoint check attempted; timed out from this VM (see risks).
