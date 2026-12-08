"use strict";
// No Receipt, No Perp — paper perp terminal with a blocking risk guard.
// Live prices: Jupiter Price API v3 (keyless tier, Solana mainnet mints, READ-ONLY).
// Execution is paper only; receipts are local SHA-256 hashes (devnet-anchorable).
// No wallet, no signing, no real funds anywhere in this file.

const MARKETS = [
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", demo: 59.5 },
  { symbol: "BTC", mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", demo: 47046 },
  { symbol: "ETH", mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", demo: 1433 }
];
// lite-api host: same Jupiter Price v3 payload, keyless, and it sends CORS
// headers (api.jup.ag does not, so browsers cannot read it directly).
const PRICE_URL = "https://lite-api.jup.ag/price/v3?ids=" + MARKETS.map((m) => m.mint).join(",");
const POLL_MS = 5000; // 0.2 req/s, inside Jupiter's keyless 0.5 req/s tier

function storageGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function storageJson(key, fallback) {
  try { const v = JSON.parse(storageGet(key) || "null"); return v ?? fallback; } catch { return fallback; }
}
function validPosition(pos) {
  if (!pos || !MARKETS.some((m) => m.symbol === pos.market)) return null;
  if (pos.side !== "long" && pos.side !== "short") return null;
  const nums = [pos.entry, pos.collateral, pos.leverage, pos.notional, pos.qty, pos.tpPrice, pos.slPrice, pos.liquidationPrice, pos.maxLoss];
  if (!nums.every((n) => Number.isFinite(Number(n)) && Number(n) > 0)) return null;
  return pos;
}
function validJournal(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((j) => j && j.record && typeof j.record === "object" &&
    typeof j.hash === "string" && /^[0-9a-f]{64}$/.test(j.hash) &&
    MARKETS.some((m) => m.symbol === j.record.market) &&
    (j.record.side === "long" || j.record.side === "short") &&
    [j.record.entry, j.record.exit, j.record.pnl, j.record.leverage].every((n) => Number.isFinite(Number(n)))
  ).slice(0, 30);
}
const storedBalance = Number(storageGet("nrnp.balance"));
const state = {
  market: "SOL",
  side: "long",
  balance: Number.isFinite(storedBalance) && storedBalance > 0 && storedBalance <= 1e9 ? storedBalance : 10000,
  prices: {},        // symbol -> {price, change24h, blockId, at}
  history: {},       // symbol -> [prices]
  liveEver: false,
  demoMode: false,
  closing: false,
  verifyResults: {},
  position: validPosition(storageJson("nrnp.position", null)),
  journal: validJournal(storageJson("nrnp.journal", []))
};

const $ = (id) => document.getElementById(id);
const fmt = (n, d = 2) => Number.isFinite(Number(n))
  ? "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "$—";
const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const priceFmt = (n) => fmt(n, n >= 1000 ? 0 : 2);

function save() {
  state.journal = state.journal.slice(0, 30);
  try {
    localStorage.setItem("nrnp.balance", String(state.balance));
    localStorage.setItem("nrnp.position", JSON.stringify(state.position));
    localStorage.setItem("nrnp.journal", JSON.stringify(state.journal));
  } catch { /* private mode/quota: paper session continues in memory */ }
}

function current() { return state.prices[state.market]; }
function priceAgeSec() {
  const p = current();
  return p ? (Date.now() - p.at) / 1000 : 9999;
}

function applyPrice(symbol, price, change24h, blockId, source) {
  state.prices[symbol] = { price, change24h, blockId: blockId || null, source, at: Date.now() };
  (state.history[symbol] = state.history[symbol] || []).push(price);
  if (state.history[symbol].length > 60) state.history[symbol].shift();
}

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { headers: { accept: "application/json" }, signal: ctrl.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}
async function fetchJupiter() {
  const data = await fetchJson(PRICE_URL);
  const rows = [];
  for (const m of MARKETS) {
    const row = data?.[m.mint];
    const price = Number(row?.usdPrice), change = Number(row?.priceChange24h);
    if (Number.isFinite(price) && price > 0 && Number.isFinite(change) && Math.abs(change) <= 1000) {
      const blockId = Number.isSafeInteger(Number(row.blockId)) && Number(row.blockId) > 0 ? Number(row.blockId) : null;
      rows.push([m.symbol, price, change, blockId, "Jupiter Price API v3 · Solana mainnet (read-only)"]);
    }
  }
  if (!rows.length) throw new Error("empty price response");
  rows.forEach((r) => applyPrice(...r));
}

// Fallback live source (public, keyless, CORS *): Coinbase Exchange spot.
// Labelled as fallback in the UI; never silently swapped.
async function fetchCoinbase() {
  const rows = [];
  for (const m of MARKETS) {
    const [tick, stats] = await Promise.all([
      fetchJson(`https://api.exchange.coinbase.com/products/${m.symbol}-USD/ticker`),
      fetchJson(`https://api.exchange.coinbase.com/products/${m.symbol}-USD/stats`)
    ]);
    const price = Number(tick?.price), open = Number(stats?.open);
    if (Number.isFinite(price) && price > 0 && Number.isFinite(open) && open > 0) {
      rows.push([m.symbol, price, ((price - open) / open) * 100, null, "Coinbase Exchange spot (fallback)"]);
    }
  }
  if (!rows.length) throw new Error("empty coinbase response");
  rows.forEach((r) => applyPrice(...r));
}

let pollInFlight = false;
async function pollPrices() {
  if (pollInFlight) return;
  pollInFlight = true;
  try {
    try { await fetchJupiter(); } catch { await fetchCoinbase(); }
    state.liveEver = true;
    state.demoMode = false;
  } catch (err) {
    if (!state.liveEver) {
      // Honest offline fallback: clearly labelled demo prices, random walk.
      state.demoMode = true;
      for (const m of MARKETS) {
        const prev = state.prices[m.symbol]?.price || m.demo;
        const next = prev * (1 + (Math.random() - 0.5) * 0.004);
        state.prices[m.symbol] = { price: next, change24h: Number.isFinite(state.prices[m.symbol]?.change24h) ? state.prices[m.symbol].change24h : 2.4, blockId: null, at: Date.now() };
        (state.history[m.symbol] = state.history[m.symbol] || []).push(next);
        if (state.history[m.symbol].length > 60) state.history[m.symbol].shift();
      }
    }
    // If live prices existed, keep them; the guard locks new trades when stale.
  }
  pollInFlight = false;
  render();
  maybeAutoClose();
}

function inputs() {
  const p = current();
  return {
    side: state.side,
    entry: p ? p.price : 0,
    collateral: Number($("collateral").value),
    leverage: Number($("leverage").value),
    tpPct: Number($("tp").value),
    slPct: Number($("sl").value),
    volatilityPct: p ? Math.abs(p.change24h) : 0,
    balance: state.balance,
    priceAgeSec: priceAgeSec(),
    demoPrice: state.demoMode
  };
}

let marketsSignature = "";
function renderMarkets() {
  const sig = state.market + "|" + MARKETS.map((m) => {
    const p = state.prices[m.symbol];
    return p ? p.price.toFixed(2) + ":" + p.change24h.toFixed(1) : "-";
  }).join("|");
  if (sig === marketsSignature) return;
  marketsSignature = sig;
  $("markets").innerHTML = MARKETS.map((m) => {
    const p = state.prices[m.symbol];
    const chg = p ? (p.change24h >= 0 ? "+" : "") + p.change24h.toFixed(1) + "%" : "…";
    return `<button type="button" data-m="${m.symbol}" aria-pressed="${m.symbol === state.market}" class="${m.symbol === state.market ? "active" : ""}">${m.symbol} ref<small>${p ? priceFmt(p.price) : "—"} · ${escapeHtml(chg)}</small></button>`;
  }).join("");
  document.querySelectorAll("#markets button").forEach((b) =>
    b.addEventListener("click", () => { state.market = b.dataset.m; render(); }));
}

function drawSpark() {
  const c = $("spark"), ctx = c.getContext("2d");
  const h = state.history[state.market] || [];
  ctx.clearRect(0, 0, c.width, c.height);
  if (h.length < 2) return;
  const min = Math.min(...h), max = Math.max(...h), span = max - min || 1;
  ctx.beginPath();
  h.forEach((v, i) => {
    const x = (i / (h.length - 1)) * (c.width - 8) + 4;
    const y = c.height - 8 - ((v - min) / span) * (c.height - 16);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.strokeStyle = h[h.length - 1] >= h[0] ? "#22c55e" : "#f04438";
  ctx.lineWidth = 3; ctx.stroke();
}

function render() {
  const p = current();
  $("balance").textContent = fmt(state.balance, 0);
  renderMarkets();
  $("pairLabel").textContent = state.market + " reference price · paper perp";
  $("price").textContent = p ? priceFmt(p.price) : "—";
  const chg = $("chg24");
  if (p) {
    chg.textContent = "24h " + (p.change24h >= 0 ? "+" : "") + p.change24h.toFixed(2) + "%";
    chg.className = "chg " + (p.change24h >= 0 ? "up" : "down");
  }
  drawSpark();

  const banner = $("feedBanner");
  if (state.demoMode) {
    banner.className = "banner warn";
    banner.textContent = "⚠ OFFLINE DEMO PRICE — live feed unreachable. Paper trades still work and receipts are labelled DEMO PRICE.";
    $("source").textContent = "Source: offline demo simulator (not a market price) · " + new Date().toLocaleTimeString();
  } else if (p && priceAgeSec() > RiskEngine.STALE_AFTER_SEC) {
    banner.className = "banner bad";
    banner.textContent = "⛔ Price stale (" + Math.round(priceAgeSec()) + "s). Guard locked new trades until the feed refreshes.";
    $("source").textContent = "Source: " + p.source + " · last update " + new Date(p.at).toLocaleTimeString();
  } else if (p) {
    banner.className = "banner ok";
    banner.textContent = "● Live price · " + p.source + (p.blockId ? " · Solana block " + p.blockId : "");
    $("source").textContent = "Source: " + p.source + " · updated " + new Date(p.at).toLocaleTimeString() + " · refreshes every 5s";
  }

  $("levLabel").textContent = $("leverage").value + "x";
  const r = RiskEngine.evaluateTrade(inputs());
  $("capLabel").textContent = p ? "(volatility cap " + r.leverageCap + "x)" : "";
  const verdict = $("guardVerdict");
  verdict.textContent = r.approved ? "✓ GUARD PASS — trade may open" : "⛔ GUARD BLOCKED — trade refused";
  verdict.className = r.approved ? "pass" : "block";
  $("guardCard").className = "card guard " + (r.approved ? "pass" : "block");
  $("guardScore").textContent = "risk score " + r.score + "/100";
  const items = [
    ...r.blocks.map((b) => `<li class="block">${escapeHtml(b)}</li>`),
    ...r.warnings.map((w) => `<li class="warn">${escapeHtml(w)}</li>`)
  ];
  if (!items.length) items.push('<li class="ok">Stop-loss, take-profit, leverage cap and max-loss lock all satisfied.</li>');
  $("guardList").innerHTML = items.join("");
  $("guardGrid").innerHTML = [
    ["Position size", fmt(r.notional, 0)],
    ["Max loss (locked)", fmt(r.maxLoss)],
    ["Liquidation est.", p ? priceFmt(r.liquidationPrice) + " (" + r.liquidationDistancePct.toFixed(1) + "% away)" : "—"],
    ["Gain at TP", fmt(r.gainAtTarget)],
    ["Risk : reward", r.riskReward ? "1 : " + r.riskReward.toFixed(2) : "—"],
    ["Fee estimate", fmt(r.feeEstimate)]
  ].map(([k, v]) => `<div><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`).join("");

  const openBtn = $("openBtn");
  openBtn.disabled = !r.approved || Boolean(state.position);
  openBtn.textContent = state.position
    ? "Position open — close it first"
    : r.approved ? `Open paper ${state.side} ${state.market}` : "Blocked by guard — fix the red lines";

  renderPosition();
  renderJournal();
}

function renderPosition() {
  const pos = state.position;
  $("positionCard").hidden = !pos;
  if (!pos) return;
  const p = state.prices[pos.market];
  const mark = p ? p.price : pos.entry;
  const { pnl, pnlPctOnCollateral } = RiskEngine.positionPnl(pos, mark);
  $("posTitle").textContent = `${pos.side === "long" ? "▲ Long" : "▼ Short"} ${pos.market}-PERP · ${pos.leverage}x paper`;
  const pnlEl = $("posPnl");
  pnlEl.textContent = (pnl >= 0 ? "+" : "") + fmt(pnl) + " (" + pnlPctOnCollateral.toFixed(1) + "%)";
  pnlEl.className = pnl >= 0 ? "pos" : "neg";
  $("closeBtn").disabled = state.closing;
  $("closeBtn").textContent = state.closing ? "Minting receipt…" : "Close position & mint receipt";
  $("posGrid").innerHTML = [
    ["Entry", priceFmt(pos.entry)], ["Mark", priceFmt(mark)],
    ["Collateral", fmt(pos.collateral, 0)], ["Size", fmt(pos.notional, 0)],
    ["Take-profit", priceFmt(pos.tpPrice)], ["Stop-loss", priceFmt(pos.slPrice)],
    ["Liquidation est.", priceFmt(pos.liquidationPrice)], ["Max loss", fmt(pos.maxLoss)]
  ].map(([k, v]) => `<div><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`).join("");
}

let journalSignature = "";
function renderJournal() {
  $("journalCount").textContent = state.journal.length ? state.journal.length + " receipt(s)" : "";
  const sig = JSON.stringify(state.journal) + JSON.stringify(state.verifyResults);
  if (sig === journalSignature) return;
  journalSignature = sig;
  if (!state.journal.length) {
    $("journal").innerHTML = '<p class="muted">No closed trades yet. Close a paper position and its SHA-256 receipt lands here.</p>';
    return;
  }
  $("journal").innerHTML = state.journal.map((j, i) => `
    <div class="receipt">
      <div class="row"><strong>${j.record.side === "long" ? "▲" : "▼"} ${escapeHtml(j.record.market)} paper perp ${escapeHtml(j.record.leverage)}x</strong>
      <span class="${j.record.pnl >= 0 ? "pos" : "neg"}">${j.record.pnl >= 0 ? "+" : ""}${escapeHtml(fmt(j.record.pnl))}</span></div>
      <div class="row muted"><span>${escapeHtml(priceFmt(j.record.entry))} → ${escapeHtml(priceFmt(j.record.exit))} · ${escapeHtml(j.record.closeReason)}</span>
      <span>${escapeHtml(j.record.priceSource)}</span></div>
      <code>SHA-256 ${escapeHtml(j.hash)}</code>
      <button type="button" data-verify="${i}">Verify receipt</button>
      <span class="muted" id="verify-${i}">${escapeHtml(state.verifyResults[i] || "")}</span>
    </div>`).join("");
  document.querySelectorAll("[data-verify]").forEach((b) =>
    b.addEventListener("click", () => verifyReceipt(Number(b.dataset.verify))));
}
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyReceipt(i) {
  const j = state.journal[i];
  if (!j) return;
  try {
    const recomputed = await sha256(RiskEngine.receiptPayload(j.record));
    state.verifyResults[i] = recomputed === j.hash
      ? " ✓ matches stored hash (local check, not a signature)" : " ✗ MISMATCH";
  } catch { state.verifyResults[i] = " ✗ cannot verify in this browser context"; }
  renderJournal();
}

function openPosition() {
  const inp = inputs();
  const r = RiskEngine.evaluateTrade(inp);
  if (!r.approved || state.position || state.closing) return;
  state.position = {
    market: state.market, side: inp.side, entry: inp.entry,
    collateral: inp.collateral, leverage: inp.leverage,
    notional: r.notional, qty: r.qty, tpPrice: r.tpPrice, slPrice: r.slPrice,
    liquidationPrice: r.liquidationPrice, maxLoss: r.maxLoss,
    priceSource: state.demoMode ? "DEMO PRICE" : (current()?.source || "live"),
    openedAt: new Date().toISOString()
  };
  save(); render();
}

async function closePosition(reason) {
  const pos = state.position;
  if (!pos || state.closing) return;
  state.closing = true;
  render();
  try {
    const p = state.prices[pos.market];
    const exit = p ? p.price : pos.entry;
    const { pnl } = RiskEngine.positionPnl(pos, exit);
    const staleExit = !state.demoMode && p && (Date.now() - p.at) / 1000 > RiskEngine.STALE_AFTER_SEC;
    const record = {
      app: "No Receipt, No Perp", mode: "paper",
      market: pos.market, side: pos.side, leverage: pos.leverage,
      collateral: pos.collateral, notional: Math.round(pos.notional * 100) / 100,
      entry: pos.entry, exit: exit, pnl: Math.round(pnl * 100) / 100,
      maxLoss: Math.round(pos.maxLoss * 100) / 100,
      liquidationEstimate: Math.round(pos.liquidationPrice * 10000) / 10000,
      closeReason: reason,
      priceSource: pos.priceSource + (staleExit ? " (stale exit)" : ""),
      openedAt: pos.openedAt, closedAt: new Date().toISOString()
    };
    const hash = await sha256(RiskEngine.receiptPayload(record));
    // Mutate only after hashing succeeds; closing flag prevents double-count.
    state.balance = Math.round((state.balance + pnl) * 100) / 100;
    state.journal.unshift({ record, hash });
    state.verifyResults = {};
    state.position = null;
    save();
  } catch {
    $("feedBanner").className = "banner bad";
    $("feedBanner").textContent = "Could not mint receipt in this browser context. Position left open; use HTTPS or localhost.";
  } finally {
    state.closing = false;
    render();
  }
}
function maybeAutoClose() {
  const pos = state.position;
  if (!pos) return;
  const p = state.prices[pos.market];
  if (!p) return;
  if (!state.demoMode && (Date.now() - p.at) / 1000 > RiskEngine.STALE_AFTER_SEC) return;
  const hitTp = pos.side === "long" ? p.price >= pos.tpPrice : p.price <= pos.tpPrice;
  const hitSl = pos.side === "long" ? p.price <= pos.slPrice : p.price >= pos.slPrice;
  if (hitTp) closePosition("take-profit hit");
  else if (hitSl) closePosition("stop-loss hit");
}

// Wiring
$("btnLong").addEventListener("click", () => { state.side = "long"; $("btnLong").classList.add("active"); $("btnShort").classList.remove("active"); $("btnLong").setAttribute("aria-pressed", "true"); $("btnShort").setAttribute("aria-pressed", "false"); render(); });
$("btnShort").addEventListener("click", () => { state.side = "short"; $("btnShort").classList.add("active"); $("btnLong").classList.remove("active"); $("btnShort").setAttribute("aria-pressed", "true"); $("btnLong").setAttribute("aria-pressed", "false"); render(); });
["collateral", "leverage", "tp", "sl"].forEach((id) => $(id).addEventListener("input", render));
document.querySelectorAll("#collChips button").forEach((b) =>
  b.addEventListener("click", () => { $("collateral").value = b.dataset.v; render(); }));
$("presetSafe").addEventListener("click", () => {
  $("collateral").value = 100; $("leverage").value = 3; $("tp").value = 6; $("sl").value = 3; render();
});
$("presetBlocked").addEventListener("click", () => {
  $("collateral").value = 1000; $("leverage").value = 20; $("tp").value = 4; $("sl").value = 8; render();
});
$("openBtn").addEventListener("click", openPosition);
$("closeBtn").addEventListener("click", () => closePosition("manual close"));

render();
pollPrices();
setInterval(pollPrices, POLL_MS);
setInterval(render, 1000); // keep stale-age + PnL fresh between polls
