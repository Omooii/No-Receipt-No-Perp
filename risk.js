// No Receipt, No Perp — deterministic risk engine.
// Pure functions, no I/O. Loaded by the browser app and by node --test.
(function (global) {
  "use strict";

  var MAINTENANCE_MARGIN_RATE = 0.005; // 0.5% of notional, labelled estimate
  var ROUND_TRIP_FEE_RATE = 0.0006;    // 0.06% of notional, labelled estimate
  var MAX_LEVERAGE = 10;               // beginner hard cap
  var MAX_RISK_FRACTION = 0.02;        // max loss per trade: 2% of paper balance
  var MIN_COLLATERAL = 5;
  var STALE_AFTER_SEC = 30;

  // Leverage cap shrinks as 24h volatility grows.
  function leverageCap(volatilityPct) {
    var raw = Number(volatilityPct);
    var v = Number.isFinite(raw) ? Math.abs(raw) : Infinity;
    if (v <= 2) return 10;
    if (v <= 4) return 7;
    if (v <= 7) return 5;
    if (v <= 12) return 3;
    return 2;
  }

  // Isolated-margin liquidation estimate.
  // Long:  liq = entry * (1 - 1/leverage + mmr)
  // Short: liq = entry * (1 + 1/leverage - mmr)
  function liquidationPrice(side, entry, leverage) {
    var dist = 1 / leverage - MAINTENANCE_MARGIN_RATE;
    return side === "long" ? entry * (1 - dist) : entry * (1 + dist);
  }

  function evaluateTrade(input) {
    var side = input.side;
    var entry = Number(input.entry);
    var collateral = Number(input.collateral);
    var leverage = Number(input.leverage);
    var tpPct = Number(input.tpPct);
    var slPct = Number(input.slPct);
    var volatilityRaw = Number(input.volatilityPct);
    var volatilityPct = Number.isFinite(volatilityRaw) ? Math.abs(volatilityRaw) : NaN;
    var balance = Number(input.balance);
    var priceAgeSec = Number(input.priceAgeSec);
    var demoPrice = Boolean(input.demoPrice);

    var blocks = [];
    var warnings = [];

    if (side !== "long" && side !== "short") blocks.push("Side must be long or short.");
    if (!Number.isFinite(entry) || entry <= 0) blocks.push("No valid live price yet — wait for the price feed.");
    if (!Number.isFinite(balance) || balance <= 0) blocks.push("Paper balance is invalid.");
    if (!Number.isFinite(volatilityPct)) blocks.push("Volatility data is invalid.");
    if (!demoPrice && (!Number.isFinite(priceAgeSec) || priceAgeSec < 0 || priceAgeSec > STALE_AFTER_SEC)) {
      blocks.push(Number.isFinite(priceAgeSec) ? "Price is stale (" + Math.round(priceAgeSec) + "s old). New trades stay locked until it refreshes." : "Price timestamp is invalid. New trades stay locked until it refreshes.");
    }
    if (!Number.isFinite(collateral) || collateral < MIN_COLLATERAL) blocks.push("Collateral must be at least $" + MIN_COLLATERAL + " paper USD.");
    if (Number.isFinite(collateral) && Number.isFinite(balance) && collateral > balance) blocks.push("Collateral exceeds your paper balance.");
    if (!Number.isFinite(leverage) || leverage < 1) blocks.push("Leverage must be at least 1x.");
    if (leverage > MAX_LEVERAGE) blocks.push("Leverage " + leverage + "x exceeds the beginner hard cap of " + MAX_LEVERAGE + "x.");

    var cap = leverageCap(volatilityPct);
    if (leverage > cap) {
      blocks.push("Leverage " + leverage + "x exceeds the volatility cap of " + cap + "x (24h move " + volatilityPct.toFixed(1) + "%).");
    }
    if (!Number.isFinite(slPct) || slPct <= 0 || slPct >= 100) blocks.push("A stop-loss between 0% and 100% is mandatory. No stop, no trade.");
    if (!Number.isFinite(tpPct) || tpPct <= 0 || tpPct > 100) blocks.push("A take-profit between 0% and 100% is mandatory so the exit is decided before entry.");

    var notional = collateral * leverage;
    var qty = entry > 0 ? notional / entry : 0;
    var liq = entry > 0 && leverage >= 1 ? liquidationPrice(side, entry, leverage) : 0;
    var liqDistancePct = leverage >= 1 ? (1 / leverage - MAINTENANCE_MARGIN_RATE) * 100 : 0;
    var feeEstimate = notional * ROUND_TRIP_FEE_RATE;
    var lossAtStop = notional * (slPct / 100) + feeEstimate;
    var maxLoss = Math.min(collateral, lossAtStop);
    var gainAtTarget = notional * (tpPct / 100) - feeEstimate;
    var riskReward = lossAtStop > 0 ? gainAtTarget / lossAtStop : 0;
    if (![notional, qty, liq, feeEstimate, lossAtStop, maxLoss, gainAtTarget, riskReward].every(Number.isFinite)) {
      blocks.push("Trade size is too large to evaluate safely.");
    }

    if (slPct > 0 && liqDistancePct > 0 && slPct >= liqDistancePct * 0.8) {
      blocks.push("Stop-loss (" + slPct + "%) sits too close to liquidation (" + liqDistancePct.toFixed(1) + "% away). Widen the margin or cut leverage.");
    }
    if (balance > 0 && maxLoss > balance * MAX_RISK_FRACTION) {
      blocks.push("Max loss $" + maxLoss.toFixed(2) + " exceeds the 2%-of-balance risk lock ($" + (balance * MAX_RISK_FRACTION).toFixed(2) + ").");
    }
    if (tpPct > 0 && slPct > 0 && riskReward < 1) {
      blocks.push("Risk:reward is " + riskReward.toFixed(2) + " — you would risk more than you can gain. Fix TP/SL.");
    }
    if (volatilityPct > 0 && liqDistancePct < volatilityPct * 1.5) {
      warnings.push("Liquidation is only " + liqDistancePct.toFixed(1) + "% away vs a " + volatilityPct.toFixed(1) + "% 24h move — one normal day can wipe this position.");
    }
    if (demoPrice) warnings.push("Offline demo price — this receipt will be labelled DEMO PRICE, not live.");

    var score = 100;
    score -= blocks.length * 35;
    score -= warnings.length * 10;
    score -= Math.max(0, leverage - cap) * 5;
    score = Math.max(0, Math.min(100, Math.round(score)));

    return {
      approved: blocks.length === 0,
      blocks: blocks,
      warnings: warnings,
      score: score,
      notional: notional,
      qty: qty,
      liquidationPrice: liq,
      liquidationDistancePct: liqDistancePct,
      maxLoss: maxLoss,
      gainAtTarget: gainAtTarget,
      feeEstimate: feeEstimate,
      riskReward: riskReward,
      leverageCap: cap,
      tpPrice: side === "long" ? entry * (1 + tpPct / 100) : entry * (1 - tpPct / 100),
      slPrice: side === "long" ? entry * (1 - slPct / 100) : entry * (1 + slPct / 100)
    };
  }

  // Paper PnL for an open position at a mark price. Loss is floored at
  // collateral (isolated margin: you can never owe more than you posted).
  function positionPnl(position, markPrice) {
    if (!position || (position.side !== "long" && position.side !== "short") ||
        ![markPrice, position.entry, position.qty, position.notional, position.collateral].every(function (n) { return Number.isFinite(Number(n)); }) ||
        Number(markPrice) <= 0 || Number(position.entry) <= 0 || Number(position.qty) < 0 ||
        Number(position.notional) < 0 || Number(position.collateral) <= 0) {
      return { pnl: 0, pnlPctOnCollateral: 0 };
    }
    var dir = position.side === "long" ? 1 : -1;
    var raw = dir * (markPrice - position.entry) * position.qty;
    var fees = position.notional * ROUND_TRIP_FEE_RATE;
    var pnl = Math.max(-position.collateral, raw - fees);
    return { pnl: pnl, pnlPctOnCollateral: position.collateral > 0 ? (pnl / position.collateral) * 100 : 0 };
  }

  // Canonical receipt payload: recursively stable key order so the hash is
  // reproducible. Non-finite/unsupported values are rejected instead of being
  // silently coerced to null/dropped by JSON.stringify.
  function canonicalValue(value) {
    if (value === null || typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw new Error("receipt numbers must be finite");
      return Object.is(value, -0) ? 0 : value;
    }
    if (Array.isArray(value)) return value.map(canonicalValue);
    if (value && typeof value === "object") {
      var out = {};
      Object.keys(value).sort().forEach(function (k) { out[k] = canonicalValue(value[k]); });
      return out;
    }
    throw new Error("unsupported receipt value");
  }
  function receiptPayload(record) {
    if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("unsupported receipt value");
    return JSON.stringify(canonicalValue(record));
  }

  var api = {
    MAINTENANCE_MARGIN_RATE: MAINTENANCE_MARGIN_RATE,
    ROUND_TRIP_FEE_RATE: ROUND_TRIP_FEE_RATE,
    MAX_LEVERAGE: MAX_LEVERAGE,
    MAX_RISK_FRACTION: MAX_RISK_FRACTION,
    STALE_AFTER_SEC: STALE_AFTER_SEC,
    leverageCap: leverageCap,
    liquidationPrice: liquidationPrice,
    evaluateTrade: evaluateTrade,
    positionPnl: positionPnl,
    receiptPayload: receiptPayload
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RiskEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
