# Lessons learned — No Receipt, No Perp (8 Dec 2026)

- **Verify the endpoint from the browser's seat, not just curl.** Jupiter `api.jup.ag/price/v3` answers keyless server-side but sends no CORS header, so a static browser app cannot read it. The `lite-api.jup.ag` host serves the same payload with CORS. Pyth Hermes now requires an API key (401 verified) — the old "prefer Pyth" assumption is stale.
- **A labelled fallback beats a dead demo.** Price chain: Jupiter (Solana-native) → Coinbase public spot (labelled fallback) → offline demo simulator (labelled DEMO PRICE, including on receipts). The UI always names its source; nothing silently swaps.
- **The block is the demo.** Judges remember the refusal: one tap on "Try a blocked trade" shows five named guard reasons. Build the preset buttons into the product, not just the pitch.
- **Same engine in browser and tests.** `risk.js` is pure and dependency-free, loaded by both the app and `node --test` — 14 tests cover the exact code judges run.
- **Honesty labels are features.** Paper execution, estimate liquidation/fees, local-hash receipts, mainnet read-only split — stated in UI, README and submission so no judge has to guess what is real.
- **VM headless Chrome has no external egress**, so screenshots show the offline demo banner even though the endpoint is live (proven from Node with Origin/CORS check, recorded in `evidence-live-check.txt`). Retake the screenshot from a networked browser before submission.
- Next time: anchor the receipt hash as a devnet memo early if time allows — it converts the weakest "why Solana" point into an on-chain artifact.
