import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const R = require("../risk.js");

const base = {
  side: "long", entry: 100, collateral: 100, leverage: 3,
  tpPct: 6, slPct: 3, volatilityPct: 3, balance: 10000, priceAgeSec: 2
};

test("approved example: safe 3x long passes every guard", () => {
  const r = R.evaluateTrade(base);
  assert.equal(r.approved, true);
  assert.deepEqual(r.blocks, []);
  assert.equal(r.notional, 300);
  assert.ok(Math.abs(r.maxLoss - (300 * 0.03 + 300 * 0.0006)) < 1e-9);
});

test("blocked example: 20x with wide stop is refused with reasons", () => {
  const r = R.evaluateTrade({ ...base, leverage: 20, collateral: 1000, slPct: 8, tpPct: 4, volatilityPct: 9 });
  assert.equal(r.approved, false);
  assert.ok(r.blocks.length >= 3, r.blocks.join(" | "));
  assert.ok(r.blocks.some((b) => b.includes("hard cap")));
  assert.ok(r.blocks.some((b) => b.includes("volatility cap")));
});

test("liquidation estimate: long below entry, short above, symmetric distance", () => {
  const long = R.liquidationPrice("long", 100, 5);
  const short = R.liquidationPrice("short", 100, 5);
  assert.ok(Math.abs(long - 80.5) < 1e-9);
  assert.ok(Math.abs(short - 119.5) < 1e-9);
});

test("leverage cap tightens as volatility rises", () => {
  assert.equal(R.leverageCap(1), 10);
  assert.equal(R.leverageCap(3), 7);
  assert.equal(R.leverageCap(6), 5);
  assert.equal(R.leverageCap(10), 3);
  assert.equal(R.leverageCap(20), 2);
  assert.equal(R.leverageCap(-6), 5);
});

test("max-loss lock: risking over 2% of balance is blocked", () => {
  const r = R.evaluateTrade({ ...base, collateral: 2000, leverage: 5, slPct: 4, tpPct: 8, volatilityPct: 1 });
  assert.equal(r.approved, false);
  assert.ok(r.blocks.some((b) => b.includes("risk lock")));
});

test("missing stop-loss or take-profit is blocked", () => {
  assert.equal(R.evaluateTrade({ ...base, slPct: 0 }).approved, false);
  assert.equal(R.evaluateTrade({ ...base, tpPct: 0 }).approved, false);
});

test("stop too close to liquidation is blocked", () => {
  const r = R.evaluateTrade({ ...base, leverage: 10, slPct: 8, tpPct: 16, volatilityPct: 1 });
  assert.equal(r.approved, false);
  assert.ok(r.blocks.some((b) => b.includes("liquidation")));
});

test("stale live price locks new trades; labelled demo price does not", () => {
  const stale = R.evaluateTrade({ ...base, priceAgeSec: 45 });
  assert.equal(stale.approved, false);
  assert.ok(stale.blocks.some((b) => b.includes("stale")));
  const demo = R.evaluateTrade({ ...base, priceAgeSec: 9999, demoPrice: true });
  assert.equal(demo.approved, true);
  assert.ok(demo.warnings.some((w) => w.includes("DEMO PRICE")));
});

test("risk:reward below 1 is blocked", () => {
  const r = R.evaluateTrade({ ...base, tpPct: 2, slPct: 3 });
  assert.equal(r.approved, false);
  assert.ok(r.blocks.some((b) => b.includes("Risk:reward")));
});

test("paper PnL: long gains, short gains, loss floored at collateral", () => {
  const pos = { side: "long", entry: 100, qty: 3, notional: 300, collateral: 100 };
  assert.ok(Math.abs(R.positionPnl(pos, 110).pnl - (30 - 0.18)) < 1e-9);
  const short = { ...pos, side: "short" };
  assert.ok(Math.abs(R.positionPnl(short, 90).pnl - (30 - 0.18)) < 1e-9);
  assert.equal(R.positionPnl(pos, 10).pnl, -100);
});

test("receipt payload is canonical and hash-stable", () => {
  const a = R.receiptPayload({ b: 2, a: 1, side: "long" });
  const b = R.receiptPayload({ side: "long", a: 1, b: 2 });
  assert.equal(a, b);
  const h1 = createHash("sha256").update(a).digest("hex");
  const h2 = createHash("sha256").update(b).digest("hex");
  assert.equal(h1, h2);
  assert.match(h1, /^[0-9a-f]{64}$/);
  const tampered = R.receiptPayload({ a: 1, b: 3, side: "long" });
  assert.notEqual(createHash("sha256").update(tampered).digest("hex"), h1);
});

test("invalid side and non-finite inputs are blocked", () => {
  for (const patch of [
    { side: "banana" }, { entry: Infinity }, { tpPct: Infinity },
    { balance: NaN }, { priceAgeSec: NaN }, { collateral: Infinity },
    { leverage: NaN }, { volatilityPct: Infinity }
  ]) assert.equal(R.evaluateTrade({ ...base, ...patch }).approved, false, JSON.stringify(patch));
});

test("impossible TP/SL percentages are blocked", () => {
  assert.equal(R.evaluateTrade({ ...base, side: "short", tpPct: 150 }).approved, false);
  assert.equal(R.evaluateTrade({ ...base, slPct: 150, tpPct: 200 }).approved, false);
});

test("receipt payload canonicalizes nested objects and rejects non-finite values", () => {
  assert.equal(
    R.receiptPayload({ a: { b: 2, a: 1 }, z: [{ d: 4, c: 3 }] }),
    R.receiptPayload({ z: [{ c: 3, d: 4 }], a: { a: 1, b: 2 } })
  );
  assert.throws(() => R.receiptPayload({ a: NaN }), /finite/);
  assert.throws(() => R.receiptPayload({ a: undefined }), /unsupported/);
});
