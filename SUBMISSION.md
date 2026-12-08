# No Receipt, No Perp — Solana Perps & Prediction Markets

Prepared submission package for the main track. The project was built from scratch during the hackathon sprint on 8 Dec 2026.

## Short description

A risk-first Solana perp terminal for beginners: a deterministic guard blocks unsafe leveraged trades before they open, and every closed paper trade gets a verifiable SHA-256 receipt.

## Long description

Perp terminals assume expertise. Beginners choose 20x leverage, oversize collateral, skip the stop-loss, and meet liquidation first-hand. No Receipt, No Perp flips the order: the guard decides first.

On one mobile screen the user sees live SOL/BTC/ETH reference prices from Jupiter's Price API (Solana mints, with Solana block id when provided; not a perp venue mark price), picks Long/Short, collateral, leverage, take-profit and stop-loss — and the guard evaluates the trade deterministically. Leverage is capped by today's volatility (10x max, tighter as the 24h move grows), stop-loss and take-profit are mandatory, risk:reward below 1 is refused, a stop too close to liquidation is refused, any trade that can lose more than 2% of the balance is refused, and a stale price locks new trades entirely. Blocked trades come back with plain-language reasons; the built-in "Try a blocked trade" preset demonstrates a refusal in one tap.

Only a passing trade opens a clearly labelled paper position, with live PnL and TP/SL auto-close. Closing mints a receipt — canonical trade JSON plus its SHA-256 hash — stored in the journal with in-browser verification. The payload is designed to anchor as a Solana memo/devnet attestation, practical because Solana fees make per-trade receipts viable for small beginner trades. The production path is routing guard-approved orders to a Solana perp venue with this guard as the pre-trade risk layer.

Network split: Solana mainnet is read-only market data only; execution is paper; receipts are local SHA-256 hashes (devnet-anchorable). No mainnet transaction, wallet signing, or real funds. Liquidation and fee figures are labelled estimates. Receipts are local hashes, not on-chain transactions. Built from scratch during this hackathon.

## Verification

- Unit tests: `node --test "tests/*.test.mjs"` — 14/14 passing.
- AI-assisted self-audit: see `AUDIT.md`; High/Medium findings were fixed and regression-tested.
- Live endpoint evidence: see `evidence-live-check.txt`.
- Demo flow: blocked 20x trade with named reasons, safe example, paper position open/close, SHA-256 receipt verification.

## Links

- GitHub repo: https://github.com/Omooii/No-Receipt-No-Perp
- Live demo (GitHub Pages): https://omooii.github.io/No-Receipt-No-Perp/
- Video: https://youtube.com/shorts/cVBSOpGIqR8
- Solana receiving/payout address: `BhCMVDryUsrT5FV3RZwNjKWpft2FjNSLaDxS2L2m1ZDA`
