# No Receipt, No Perp

**A risk-first Solana perp terminal for beginners: the guard blocks unsafe trades before they open, and every closed paper trade gets a verifiable SHA-256 receipt.**

- Repository: https://github.com/Omooii/No-Receipt-No-Perp
- Live demo (GitHub Pages): https://omooii.github.io/No-Receipt-No-Perp/
- Demo video: https://youtube.com/shorts/cVBSOpGIqR8
- Network split: Solana mainnet read-only prices · paper execution · local SHA-256 receipt (not an on-chain transaction)

## The problem

Perp terminals are built for experts. A beginner picks 20x leverage, posts too much collateral, sets no stop-loss, and learns what liquidation means by being liquidated. The information that would have saved them — liquidation distance, max loss, whether leverage fits today's volatility — exists, but it is buried or shown after the fact.

## The strong action

One closed loop in a mobile-first, one-column flow:

1. **Live reference price** for SOL / BTC / ETH (Jupiter Price API v3 over Solana mints, with Solana block id; token/spot reference, not a perp venue mark price).
2. Choose **Long/Short**, collateral, leverage, take-profit and stop-loss.
3. The **guard** evaluates the trade deterministically and either **passes** it or **blocks** it with plain-language reasons. Try the built-in *"Try a blocked trade"* preset: 20x, $1,000 collateral, 8% stop → refused, with five named reasons.
4. Only a passing trade opens a clearly labelled **paper position**. TP/SL auto-close is checked on 5-second price polls; manual close anytime.
5. Closing mints a **receipt**: canonical JSON of the trade + SHA-256 hash in the journal, with a **Verify receipt** button that recomputes the hash in-browser. Changing a field without also changing the stored hash makes verification fail; this is a local integrity check, not a signature or proof of authorship.

Guard rules (all unit-tested):

- Beginner hard cap 10x leverage; volatility cap tightens it further (24h move ≤2% → 10x, ≤4% → 7x, ≤7% → 5x, ≤12% → 3x, else 2x).
- Stop-loss and take-profit are mandatory; risk:reward below 1 is refused.
- Stop-loss must sit well inside the liquidation distance.
- **Max-loss lock:** a trade that can lose more than 2% of the paper balance is refused.
- Stale live price (>30s) locks new trades. Offline demo prices are labelled `DEMO PRICE` everywhere, including on receipts.

## Why Solana

- Prices come from **Jupiter's Price API** over Solana mainnet mints, with a Solana block id when the API provides one.
- The receipt is designed to become an on-chain artifact: the canonical payload is exactly what a Solana **memo / devnet attestation** would carry, and Solana's low fees make per-trade receipts practical for small beginner trades where they would be absurd on expensive chains.
- The natural production path is routing guard-approved orders to a Solana perp venue (e.g. Jupiter Perps) with the guard as a pre-trade risk layer — the guard logic is venue-agnostic and already deterministic.

## Run it

Static site, no build step, no API key, no wallet:

```bash
# from the repository root
python3 -m http.server 8791
# open http://127.0.0.1:8791/
```

Tests (Node ≥ 18, zero dependencies):

```bash
node --test "tests/*.test.mjs"
# 14 tests: approved example, blocked example, liquidation math,
# volatility cap, max-loss lock, stale-price lock, PnL floor, receipt hashing
```

## Architecture

| File | Role |
|---|---|
| `index.html` / `styles.css` | Mobile-first one-column UI (max-width 480px) |
| `app.js` | Price polling (5s), position lifecycle, journal, receipt mint/verify |
| `risk.js` | Pure deterministic risk engine — same code in browser and tests |
| `tests/risk.test.mjs` | 14 unit tests over the guard, PnL and receipt hashing |
| `AUDIT.md` | AI-assisted self-audit, fixes and remaining risks |
| `SUBMISSION.md` | Submission description, links and verification summary |
| `LESSONS.md` | Build lessons and follow-up notes |
| `evidence-live-check.txt` | Recorded live-endpoint verification from build day |

Price sources, in order: Jupiter Price API v3 via `lite-api.jup.ag` (keyless, CORS-enabled; `api.jup.ag` sends no CORS header so browsers cannot read it), then Coinbase Exchange public spot as a **labelled fallback**, then a clearly labelled offline demo simulator. The UI always names its current source and update time.

## Network split (mainnet read-only / paper execution / local receipt)

| Layer | Network | What happens |
|---|---|---|
| Market data | **Solana mainnet, read-only** | Jupiter Price API over mainnet mints; no transaction is ever sent |
| Execution | **Paper** | Positions, PnL and balance are local simulation; no venue order, no funds |
| Receipt | **Local SHA-256 hash** | Designed to anchor later as a devnet memo attestation; not an on-chain tx today |

No mainnet transaction, wallet signing, or real funds are used anywhere.

## Safety & honesty

- **Paper trading only.** No wallet connection, no signing, no real funds, no orders sent anywhere.
- Liquidation price uses an isolated-margin estimate (0.5% maintenance margin) and fees a 0.06% round-trip estimate — both labelled estimates in the UI, not venue quotes.
- Receipts are **local SHA-256 hashes**, not on-chain transactions. Nothing here fakes a transaction signature.
- No users, revenue, or traction are claimed. Paper balance ($10,000) and journal live in `localStorage`.

## Limitations

- One open position at a time; no funding-rate modelling; TP/SL checked on 5s polls, not tick-perfect.
- Volatility input is the 24h change magnitude — a blunt but honest beginner proxy.
- Devnet memo anchoring of receipts is designed-for but not implemented in this sprint build.

## Disclosure

Built from scratch during the **Solana Perps & Prediction Markets** hackathon sprint (8 Dec 2026). No pre-existing codebase was reused; the risk engine, UI, tests and docs were all written for this entry.

MIT licence — see `LICENSE`.
