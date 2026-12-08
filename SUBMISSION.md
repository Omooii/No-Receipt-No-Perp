# Submission draft — Solana Perps & Prediction Markets

Status: DRAFT ONLY. Title “No Receipt, No Perp” approved by Tatang 8 Dec 2026. Not registered, not submitted; Tatang approves final text before anything is sent.
Deadline: 9 Dec 2026 04:00 WIB. Main track $50,000 / 6 winners.

## Title options (collision check 8 Dec 2026)

Quick web search found no existing product named "No Receipt, No Perp", "ReceiptGuard", "Guarded Perp" or "Perp Receipt". Nearby names to avoid: Guardrail (AI-agent perp stop switch, Solana devnet), Halley (perp risk layer), Perpboard, Perk. Our title describes the action and does not collide.

1. **No Receipt, No Perp** ← recommended: memorable, states the rule, matches the receipt mechanic.
2. Guard First, Perp Second — clear but flat.
3. Blocked Before Liquidated — descriptive, less ownable.

## Short description (one line)

A risk-first Solana perp terminal for beginners: a deterministic guard blocks unsafe leveraged trades before they open, and every closed paper trade gets a verifiable SHA-256 receipt.

## Long description

Perp terminals assume expertise. Beginners choose 20x leverage, oversize collateral, skip the stop-loss, and meet liquidation first-hand. No Receipt, No Perp flips the order: the guard decides first.

On one mobile screen the user sees live SOL/BTC/ETH reference prices from Jupiter's Price API (Solana mints, with Solana block id when provided; not a perp venue mark price), picks Long/Short, collateral, leverage, take-profit and stop-loss — and the guard evaluates the trade deterministically. Leverage is capped by today's volatility (10x max, tighter as the 24h move grows), stop-loss and take-profit are mandatory, risk:reward below 1 is refused, a stop too close to liquidation is refused, any trade that can lose more than 2% of the balance is refused, and a stale price locks new trades entirely. Blocked trades come back with plain-language reasons; the built-in "Try a blocked trade" preset demonstrates a refusal in one tap.

Only a passing trade opens a clearly labelled paper position, with live PnL and TP/SL auto-close. Closing mints a receipt — canonical trade JSON plus its SHA-256 hash — stored in the journal with in-browser verification. The payload is designed to anchor as a Solana memo/devnet attestation, practical because Solana fees make per-trade receipts viable for small beginner trades. The production path is routing guard-approved orders to a Solana perp venue with this guard as the pre-trade risk layer.

Network split: Solana mainnet is read-only market data only; execution is paper; receipts are local SHA-256 hashes (devnet-anchorable). No mainnet transaction, wallet signing, or real funds. Liquidation and fee figures are labelled estimates. Receipts are local hashes, not on-chain transactions. Built from scratch during this hackathon.

## Demo script (60–90s)

1. Open app — live SOL price + Solana block id visible. (5s)
2. Tap "Try a blocked trade" — guard refuses 20x with named reasons. (15s)
3. Tap "Safe example" — guard passes, show max loss locked at $9.18, liquidation distance. (15s)
4. Open paper long, show live PnL card. (15s)
5. Close position — receipt appears; tap Verify → hash matches. (15s)
6. Show `node --test` 14/14 and README safety section. (10s)

## Links

- GitHub repo: https://github.com/Omooii/No-Receipt-No-Perp
- Live demo (GitHub Pages): https://omooii.github.io/No-Receipt-No-Perp/
- Video: local file `no-receipt-no-perp-demo.mp4` prepared for Tatang to upload; public video URL to be added after upload
- Solana receiving/payout address for this entry (confirmed by Tatang 8 Dec 2026): `BhCMVDryUsrT5FV3RZwNjKWpft2FjNSLaDxS2L2m1ZDA`
