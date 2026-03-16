import { useState, useCallback, useEffect, useRef } from "react";

// Storage keys removed — using Supabase cloud storage

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 1 — DATA LAYER
// ══════════════════════════════════════════════════════════════════════════════
function createHand(result, shoeId, tableId = "Table_1") {
  return { handId: `${Date.now()}-${Math.random().toString(36).slice(2)}`, shoeId, tableId, result, timestamp: new Date().toISOString() };
}
function createShoe(id, label) {
  return { id, label, createdAt: new Date().toISOString(), hands: [], completed: false };
}

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 2 — ROADMAP ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function buildBigRoad(hands) {
  const cols = []; let col = [], last = null;
  for (const h of hands) {
    const r = h.result;
    if (r === "T") { if (col.length) col[col.length - 1].ties = (col[col.length - 1].ties || 0) + 1; continue; }
    if (r !== last && last !== null) { cols.push(col); col = []; }
    col.push({ result: r, ties: 0 }); last = r;
  }
  if (col.length) cols.push(col);
  return cols;
}
function buildBeadPlate(hands) {
  const plate = []; let col = [], row = 0;
  for (const h of hands) {
    col.push(h.result); row++;
    if (row === 6) { plate.push(col); col = []; row = 0; }
  }
  if (col.length) plate.push(col);
  return plate;
}
function buildDerivedRoad(cols, skip, offset) {
  const road = [];
  for (let i = skip; i < cols.length; i++) {
    const curr = cols[i], ref = cols[i - offset];
    if (!ref) continue;
    road.push(curr.length === ref.length ? "R" : "B");
    for (let r = 1; r < curr.length; r++) road.push(ref[r] ? "R" : "B");
  }
  return road;
}

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 3 — PATTERN DETECTION ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function detectPattern(cols) {
  if (cols.length < 2) return { pattern: "Insufficient", type: "unknown", streak_length: 0, label: "Insufficient Data", strength: "weak", dominant: null, isRecent: false };
  const lengths = cols.map(c => c.length);
  const last6 = cols.slice(-6);
  const l6 = last6.map(c => c.length);
  const l6t = last6.map(c => c[0]?.result);
  const maxLen = Math.max(...lengths);
  const avgLen = lengths.reduce((a, b) => a + b, 0) / lengths.length;

  if (maxLen >= 5) {
    const dc = cols.slice().reverse().find(c => c.length === maxLen);
    const isRecent = cols.slice(-2).some(c => c.length >= 5);
    return { pattern: "Dragon", type: "streak", streak_length: maxLen, label: `Dragon (${dc[0].result === "B" ? "Banker" : "Player"})`, strength: maxLen >= 8 ? "strong" : maxLen >= 6 ? "medium" : "weak", dominant: dc[0].result, isRecent };
  }
  const longCols = cols.filter(c => c.length >= 4);
  if (longCols.length >= 2) {
    const last = longCols[longCols.length - 1];
    return { pattern: "DoubleDragon", type: "streak", streak_length: last.length, label: "Double Dragon", strength: "strong", dominant: last[0].result, isRecent: true };
  }
  if (last6.length >= 4 && l6.every(l => l === 1))
    return { pattern: "Chop", type: "chop", streak_length: last6.length, label: "Ping-Pong / Chop", strength: last6.length >= 6 ? "strong" : "medium", dominant: null, isRecent: true };
  if (last6.length >= 4 && l6.every(l => l === 2))
    return { pattern: "TwoTwo", type: "streak", streak_length: 2, label: "Two-Two Pattern", strength: "medium", dominant: null, isRecent: true };
  if (last6.length >= 4 && l6.every(l => l === 3))
    return { pattern: "ThreeThree", type: "streak", streak_length: 3, label: "Three-Three Pattern", strength: "strong", dominant: null, isRecent: true };
  if (last6.length >= 4) {
    let ok = true;
    for (let i = 1; i < l6.length; i++) if (l6[i] <= l6[i - 1]) { ok = false; break; }
    if (ok) return { pattern: "Staircase", type: "mixed", streak_length: l6[l6.length - 1], label: "Staircase / Ladder", strength: "medium", dominant: null, isRecent: true };
  }
  if (last6.length >= 4) {
    let ok = true;
    for (let i = 1; i < l6.length; i++) {
      if (i % 2 === 1 && l6[i] <= l6[i - 1]) { ok = false; break; }
      if (i % 2 === 0 && l6[i] >= l6[i - 1]) { ok = false; break; }
    }
    if (ok) return { pattern: "Snake", type: "mixed", streak_length: l6[l6.length - 1], label: "Snake / Zigzag", strength: "medium", dominant: null, isRecent: true };
  }
  if (l6t.length >= 4) {
    const bc = l6t.filter(t => t === "B").length, pc = l6t.filter(t => t === "P").length;
    if (bc >= 5) return { pattern: "Cluster", type: "streak", streak_length: bc, label: "Banker Cluster", strength: "medium", dominant: "B", isRecent: true };
    if (pc >= 5) return { pattern: "Cluster", type: "streak", streak_length: pc, label: "Player Cluster", strength: "medium", dominant: "P", isRecent: true };
  }
  if (last6.length >= 4) {
    const cy = l6.slice(-4);
    if ((cy[0] === 2 && cy[1] === 1 && cy[2] === 2 && cy[3] === 1) || (cy[0] === 1 && cy[1] === 2 && cy[2] === 1 && cy[3] === 2))
      return { pattern: "MicroStreak", type: "mixed", streak_length: 2, label: "Micro-Streak Cycles", strength: "weak", dominant: null, isRecent: true };
  }
  const variance = l6.reduce((a, v) => a + Math.pow(v - avgLen, 2), 0) / (l6.length || 1);
  if (variance > 2.5) return { pattern: "Chaotic", type: "chaotic", streak_length: 0, label: "Chaotic / No Clear Trend", strength: "weak", dominant: null, isRecent: false };
  return { pattern: "Mixed", type: "mixed", streak_length: 0, label: "Mixed / Transitioning", strength: "weak", dominant: null, isRecent: false };
}

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 4 — STATISTICAL ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function computeMarkov(hands) {
  const nt = hands.filter(h => h.result !== "T").map(h => h.result);
  let BB = 0, BP = 0, PB = 0, PP = 0;
  for (let i = 1; i < nt.length; i++) {
    const p = nt[i - 1], c = nt[i];
    if (p === "B" && c === "B") BB++; else if (p === "B" && c === "P") BP++;
    else if (p === "P" && c === "B") PB++; else if (p === "P" && c === "P") PP++;
  }
  const bT = BB + BP || 1, pT = PB + PP || 1;
  return { "P(B|B)": +(BB / bT).toFixed(3), "P(P|B)": +(BP / bT).toFixed(3), "P(B|P)": +(PB / pT).toFixed(3), "P(P|P)": +(PP / pT).toFixed(3), sampleSize: nt.length };
}

function computePatternContinuation(cols, patternType) {
  if (cols.length < 6) return { rate: 0.5, trials: 0, successes: 0, reliable: false };
  let successes = 0, trials = 0;
  if (patternType === "Chop") {
    for (let i = 1; i < cols.length; i++) { if (cols[i - 1].length === 1) { trials++; if (cols[i].length === 1) successes++; } }
  } else if (patternType === "Dragon") {
    for (let i = 1; i < cols.length; i++) { if (cols[i - 1].length >= 4) { trials++; if (cols[i].length > 1) successes++; } }
  } else if (patternType === "TwoTwo") {
    for (let i = 1; i < cols.length; i++) { if (cols[i - 1].length === 2) { trials++; if (cols[i].length === 2) successes++; } }
  } else {
    for (let i = 2; i < cols.length; i++) { trials++; if (cols[i].length === cols[i - 1].length) successes++; }
  }
  return { rate: trials > 0 ? +(successes / trials).toFixed(3) : 0.5, trials, successes, reliable: trials >= 10 };
}

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 5 — DERIVED ROAD STABILITY ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function computeDerivedStability(beb, sr, cr) {
  const calc = road => { const l = road.slice(-16); return l.length ? l.filter(v => v === "R").length / l.length : 0.5; };
  const bebR = calc(beb), srR = calc(sr), crR = calc(cr);
  const combined = +(bebR * 0.5 + srR * 0.3 + crR * 0.2).toFixed(3);
  const label = combined >= 0.68 ? "Strong Trend" : combined >= 0.55 ? "Moderate" : combined >= 0.40 ? "Weak" : "Unstable";
  return { bebRatio: +bebR.toFixed(3), srRatio: +srR.toFixed(3), crRatio: +crR.toFixed(3), combined, label, score: +(combined * 5).toFixed(1) };
}

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 6 — DANGER DETECTION ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function detectDanger(cols, beb, consecutiveLosses) {
  const signals = [];
  if (cols.length >= 2) {
    const prev = cols[cols.length - 2], curr = cols[cols.length - 1];
    if (prev?.length >= 4 && curr?.length === 1) signals.push({ code: "STREAK_BREAK", msg: "Streak break after long run", weight: 2 });
  }
  const last4 = cols.slice(-4);
  if (new Set(last4.map(c => c[0]?.result)).size === last4.length && last4.length >= 4)
    signals.push({ code: "CHAOTIC_BOARD", msg: "Chaotic board — no detectable pattern", weight: 2 });
  const beb8 = beb.slice(-8);
  const rCount = beb8.filter(v => v === "R").length;
  if (beb8.length >= 6 && Math.abs(rCount - (beb8.length - rCount)) < 2)
    signals.push({ code: "DERIVED_MIXED", msg: "Derived roads showing mixed signals", weight: 2 });
  const cyc = last4.map(c => c.length);
  if (cyc.length >= 4 && ((cyc[0] === 2 && cyc[1] === 1 && cyc[2] === 2) || (cyc[0] === 1 && cyc[1] === 2 && cyc[2] === 1)))
    signals.push({ code: "MICRO_OSCILLATION", msg: "Micro-streak oscillation detected", weight: 1 });
  if (consecutiveLosses >= 3)
    signals.push({ code: "LOSS_STREAK", msg: `${consecutiveLosses} consecutive losses`, weight: consecutiveLosses >= 5 ? 3 : 2 });
  const totalWeight = signals.reduce((a, s) => a + s.weight, 0);
  const riskLevel = totalWeight >= 5 ? "CRITICAL" : totalWeight >= 3 ? "HIGH" : totalWeight >= 1 ? "MEDIUM" : "LOW";
  const recommendation = riskLevel === "LOW" ? "PROCEED" : riskLevel === "MEDIUM" ? "CAUTION" : "WAIT";
  return { signals, riskLevel, recommendation, totalWeight };
}

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 7 — SCORING ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function computeScore(pattern, stability, danger, continuation) {
  const trendMap = { strong: 5, medium: 3, weak: 1 };
  const trendScore = trendMap[pattern.strength] || 1;
  const stabilityScore = stability.score;
  const patternScore = +(continuation.rate * 5).toFixed(1);
  const riskPenalty = danger.totalWeight;
  const finalScore = Math.max(0, +(trendScore + stabilityScore + patternScore - riskPenalty).toFixed(1));
  const tier = finalScore >= 10 ? "STRONG_FOLLOW" : finalScore >= 7 ? "SMALL_BET" : finalScore >= 4 ? "CAUTION" : "WAIT";
  return { trendScore, stabilityScore, patternScore, riskPenalty, finalScore, tier };
}

// ══════════════════════════════════════════════════════════════════════════════
// LAYER 8 — DECISION ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function makeDecision(pattern, score, markov, danger, lastResult, cols, dataConfidence) {
  // Honest confidence gate
  if (dataConfidence.level === "INSUFFICIENT")
    return { direction: "WAIT", confidence: "NONE", strategy: "INSUFFICIENT_DATA", reason: dataConfidence.message, blocked: true };
  if (danger.riskLevel === "CRITICAL" || score.tier === "WAIT")
    return { direction: "WAIT", confidence: "LOW", strategy: "WAIT_FOR_CLARITY", reason: "High risk — no bet advised", blocked: false };

  let direction = "WAIT", confidence = "LOW", strategy = "NONE";
  if (pattern.pattern === "Dragon" && pattern.isRecent && pattern.dominant) {
    direction = pattern.dominant === "B" ? "BANKER" : "PLAYER";
    confidence = score.tier === "STRONG_FOLLOW" ? "HIGH" : "MEDIUM";
    strategy = "FOLLOW_STREAK";
  } else if (pattern.pattern === "DoubleDragon" && pattern.dominant) {
    direction = pattern.dominant === "B" ? "BANKER" : "PLAYER";
    confidence = "MEDIUM"; strategy = "FOLLOW_DRAGON";
  } else if (pattern.pattern === "Chop") {
    direction = lastResult === "B" ? "PLAYER" : "BANKER";
    confidence = score.tier === "STRONG_FOLLOW" ? "HIGH" : "MEDIUM";
    strategy = "BET_OPPOSITE";
  } else if (pattern.pattern === "TwoTwo" || pattern.pattern === "ThreeThree") {
    const lastCol = cols[cols.length - 1];
    const n = pattern.pattern === "TwoTwo" ? 2 : 3;
    if (lastCol) {
      direction = lastCol.length < n ? (lastCol[0].result === "B" ? "BANKER" : "PLAYER") : (lastCol[0].result === "B" ? "PLAYER" : "BANKER");
      confidence = "MEDIUM"; strategy = "FOLLOW_PATTERN";
    }
  } else if (pattern.pattern === "Cluster" && pattern.dominant) {
    direction = pattern.dominant === "B" ? "BANKER" : "PLAYER";
    confidence = "MEDIUM"; strategy = "FOLLOW_CLUSTER";
  } else if (score.tier === "SMALL_BET" && lastResult) {
    direction = lastResult === "B" ? (markov["P(B|B)"] > 0.5 ? "BANKER" : "PLAYER") : (markov["P(P|P)"] > 0.5 ? "PLAYER" : "BANKER");
    confidence = "LOW"; strategy = "MARKOV_GUIDE";
  }
  if (danger.riskLevel === "HIGH") confidence = "LOW";
  const reason = danger.riskLevel !== "LOW" ? `Risk level ${danger.riskLevel} — reduce exposure`
    : score.tier === "STRONG_FOLLOW" ? `Score ${score.finalScore}/15 — strong signal`
    : score.tier === "SMALL_BET" ? `Score ${score.finalScore}/15 — moderate signal`
    : `Score ${score.finalScore}/15 — weak signal, wait`;
  return { direction, confidence, strategy, reason, blocked: false };
}

// ══════════════════════════════════════════════════════════════════════════════
// HONEST CONFIDENCE ENGINE (NEW)
// ══════════════════════════════════════════════════════════════════════════════
function assessDataConfidence(currentHands, allShoeHands, betHistory) {
  const nonTie = currentHands.filter(h => h.result !== "T").length;
  const allNonTie = allShoeHands.filter(h => h.result !== "T").length;
  const bigRoadCols = buildBigRoad(currentHands).length;

  if (nonTie < 15)
    return { level: "INSUFFICIENT", color: "#c53030", message: `Only ${nonTie} non-tie hands — need at least 15 to generate signals`, showPrediction: false };
  if (nonTie < 30)
    return { level: "LOW", color: "#d97706", message: `${nonTie} hands — very early data, treat all signals with high skepticism`, showPrediction: true };
  if (nonTie < 80)
    return { level: "BUILDING", color: "#c6a84b", message: `${nonTie} hands — building confidence. Patterns may not be stable yet`, showPrediction: true };
  if (nonTie < 200)
    return { level: "MODERATE", color: "#8da87a", message: `${nonTie} hands — moderate dataset. Signals are becoming more reliable`, showPrediction: true };
  return { level: "GOOD", color: "#4a9e5c", message: `${nonTie} hands — solid dataset for this shoe`, showPrediction: true };
}

// ══════════════════════════════════════════════════════════════════════════════
// MULTI-SHOE LEARNING ENGINE (NEW)
// ══════════════════════════════════════════════════════════════════════════════
function computeMultiShoeMarkov(allShoes) {
  const allHands = allShoes.flatMap(s => s.hands);
  return computeMarkov(allHands);
}

function computeMultiShoePatternRates(allShoes) {
  // Aggregate pattern continuation across all shoes
  const aggregate = {};
  for (const shoe of allShoes) {
    if (shoe.hands.length < 20) continue;
    const cols = buildBigRoad(shoe.hands);
    const patterns = ["Chop", "Dragon", "TwoTwo", "ThreeThree"];
    for (const p of patterns) {
      const result = computePatternContinuation(cols, p);
      if (result.trials > 0) {
        if (!aggregate[p]) aggregate[p] = { successes: 0, trials: 0 };
        aggregate[p].successes += result.successes;
        aggregate[p].trials += result.trials;
      }
    }
  }
  const rates = {};
  for (const [p, d] of Object.entries(aggregate)) {
    rates[p] = { rate: +(d.successes / d.trials).toFixed(3), trials: d.trials, successes: d.successes };
  }
  return rates;
}

function computeLearning(betHistory) {
  if (!betHistory.length) return { rates: {}, weights: {}, timeAnalysis: {}, shoeAnalysis: {}, dangerAnalysis: {}, scoreAnalysis: {}, sideAnalysis: {}, bestScoreThreshold: null };

  // ── Pattern win rates ──
  const byPattern = {};
  for (const h of betHistory) {
    if (!h.pattern) continue;
    if (!byPattern[h.pattern]) byPattern[h.pattern] = { wins: 0, total: 0 };
    byPattern[h.pattern].total++;
    if (h.win) byPattern[h.pattern].wins++;
  }
  const rates = {};
  for (const [p, d] of Object.entries(byPattern)) {
    rates[p] = { winRate: d.total > 0 ? +(d.wins / d.total).toFixed(3) : null, wins: d.wins, total: d.total };
  }
  const weights = {};
  for (const [p, r] of Object.entries(rates)) {
    weights[p] = r.winRate !== null ? (r.winRate >= 0.55 ? 1.2 : r.winRate >= 0.45 ? 1.0 : 0.8) : 1.0;
  }

  // ── Time analysis: morning(6-12), afternoon(12-18), evening(18-24), midnight(0-6) ──
  const timeSlots = { morning: { wins:0,total:0,label:"সকাল (6-12)" }, afternoon: { wins:0,total:0,label:"দুপুর (12-18)" }, evening: { wins:0,total:0,label:"রাত (18-24)" }, midnight: { wins:0,total:0,label:"মাঝরাত (0-6)" } };
  for (const h of betHistory) {
    const hr = new Date(h.timestamp).getHours();
    const slot = hr >= 6 && hr < 12 ? "morning" : hr >= 12 && hr < 18 ? "afternoon" : hr >= 18 ? "evening" : "midnight";
    timeSlots[slot].total++;
    if (h.win) timeSlots[slot].wins++;
  }
  const timeAnalysis = {};
  for (const [k, v] of Object.entries(timeSlots)) {
    if (v.total > 0) timeAnalysis[k] = { ...v, winRate: +(v.wins / v.total).toFixed(3) };
  }

  // ── Shoe number analysis ──
  const byShoe = {};
  for (const h of betHistory) {
    const shoeNum = h.shoeId || "Unknown";
    if (!byShoe[shoeNum]) byShoe[shoeNum] = { wins:0, total:0 };
    byShoe[shoeNum].total++;
    if (h.win) byShoe[shoeNum].wins++;
  }
  const shoeAnalysis = {};
  for (const [k, v] of Object.entries(byShoe)) {
    shoeAnalysis[k] = { ...v, winRate: +(v.wins / v.total).toFixed(3) };
  }

  // ── Danger signal analysis ──
  const danger = { withDanger: { wins:0,total:0 }, withoutDanger: { wins:0,total:0 } };
  for (const h of betHistory) {
    const key = h.hadDanger ? "withDanger" : "withoutDanger";
    danger[key].total++;
    if (h.win) danger[key].wins++;
  }
  const dangerAnalysis = {
    withDanger: { ...danger.withDanger, winRate: danger.withDanger.total > 0 ? +(danger.withDanger.wins / danger.withDanger.total).toFixed(3) : null },
    withoutDanger: { ...danger.withoutDanger, winRate: danger.withoutDanger.total > 0 ? +(danger.withoutDanger.wins / danger.withoutDanger.total).toFixed(3) : null },
  };

  // ── Score threshold analysis: <4, 4-6, 7-9, 10+ ──
  const scoreBuckets = { "≥10": { wins:0,total:0 }, "7-9": { wins:0,total:0 }, "4-6": { wins:0,total:0 }, "<4": { wins:0,total:0 } };
  for (const h of betHistory) {
    const s = h.score || 0;
    const bucket = s >= 10 ? "≥10" : s >= 7 ? "7-9" : s >= 4 ? "4-6" : "<4";
    scoreBuckets[bucket].total++;
    if (h.win) scoreBuckets[bucket].wins++;
  }
  const scoreAnalysis = {};
  for (const [k, v] of Object.entries(scoreBuckets)) {
    if (v.total > 0) scoreAnalysis[k] = { ...v, winRate: +(v.wins / v.total).toFixed(3) };
  }
  // Best score threshold = bucket with highest win rate (min 5 bets)
  let bestScoreThreshold = null, bestRate = 0;
  for (const [k, v] of Object.entries(scoreAnalysis)) {
    if (v.total >= 5 && v.winRate > bestRate) { bestRate = v.winRate; bestScoreThreshold = k; }
  }

  // ── Banker vs Player side analysis ──
  const sides = { BANKER: { wins:0,total:0 }, PLAYER: { wins:0,total:0 } };
  for (const h of betHistory) {
    if (h.bet === "BANKER" || h.bet === "PLAYER") {
      sides[h.bet].total++;
      if (h.win) sides[h.bet].wins++;
    }
  }
  const sideAnalysis = {
    BANKER: { ...sides.BANKER, winRate: sides.BANKER.total > 0 ? +(sides.BANKER.wins / sides.BANKER.total).toFixed(3) : null },
    PLAYER: { ...sides.PLAYER, winRate: sides.PLAYER.total > 0 ? +(sides.PLAYER.wins / sides.PLAYER.total).toFixed(3) : null },
  };

  return { rates, weights, timeAnalysis, shoeAnalysis, dangerAnalysis, scoreAnalysis, sideAnalysis, bestScoreThreshold };
}

// ── Streak analysis ──
function computeStreaks(betHistory) {
  if (!betHistory.length) return { currentWin: 0, currentLoss: 0, maxWin: 0, maxLoss: 0 };
  let curW = 0, curL = 0, maxW = 0, maxL = 0;
  for (const h of betHistory) {
    if (h.win) { curW++; curL = 0; maxW = Math.max(maxW, curW); }
    else { curL++; curW = 0; maxL = Math.max(maxL, curL); }
  }
  return { currentWin: curW, currentLoss: curL, maxWin: maxW, maxLoss: maxL };
}

// ══════════════════════════════════════════════════════════════════════════════
// BET SIZING ENGINE
// ══════════════════════════════════════════════════════════════════════════════
const BET_STRATEGIES = {
  FLAT: { name: "Flat Bet", description: "1 unit every hand — safest approach" },
  PROGRESSION_1326: { name: "1-3-2-6 Progression", description: "Low-risk positive progression" },
  KELLY: { name: "Half-Kelly", description: "Size by bankroll × edge × 0.5" },
};
function computeBetSize(strategy, bankroll, unit, stepIndex) {
  if (strategy === "FLAT") return unit;
  if (strategy === "PROGRESSION_1326") return unit * [1, 3, 2, 6][stepIndex % 4];
  if (strategy === "KELLY") return Math.min(bankroll * 0.013 * 0.5, bankroll * 0.05);
  return unit;
}

// ══════════════════════════════════════════════════════════════════════════════
// SUPABASE CONFIG
// ══════════════════════════════════════════════════════════════════════════════
const SUPABASE_URL = "https://pcaoeanfbjtvxpnvdetx.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBjYW9lYW5mYmp0dnhwbnZkZXR4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM2NDI2MzAsImV4cCI6MjA4OTIxODYzMH0.GEO_hpB06-VQySo7-NIEKZ4zWof6JnsMYS_evPWLPnQ";

// Unique user_id per browser — so multiple users don't overwrite each other
function getUserId() {
  let uid = localStorage.getItem("bac:uid");
  if (!uid) { uid = "u_" + Date.now() + "_" + Math.random().toString(36).slice(2); localStorage.setItem("bac:uid", uid); }
  return uid;
}
const USER_ID = getUserId();

async function dbSave(dataKey, value) {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/baccarat_data`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`,
        "Prefer": "resolution=merge-duplicates",
      },
      body: JSON.stringify({ user_id: USER_ID, data_key: dataKey, data_value: value, updated_at: new Date().toISOString() }),
    });
  } catch (e) { console.warn("Supabase save failed, falling back to localStorage", e); localStorage.setItem("bac:" + dataKey, JSON.stringify(value)); }
}

async function dbLoad(dataKey, fallback = null) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/baccarat_data?user_id=eq.${USER_ID}&data_key=eq.${dataKey}&select=data_value`, {
      headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}` },
    });
    const rows = await res.json();
    if (rows && rows.length > 0) return rows[0].data_value;
    // fallback to localStorage if nothing in DB
    const local = localStorage.getItem("bac:" + dataKey);
    return local ? JSON.parse(local) : fallback;
  } catch (e) {
    const local = localStorage.getItem("bac:" + dataKey);
    return local ? JSON.parse(local) : fallback;
  }
}

async function dbDelete(dataKey) {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/baccarat_data?user_id=eq.${USER_ID}&data_key=eq.${dataKey}`, {
      method: "DELETE",
      headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}` },
    });
  } catch {}
  localStorage.removeItem("bac:" + dataKey);
}

// ══════════════════════════════════════════════════════════════════════════════
// UI HELPERS
// ══════════════════════════════════════════════════════════════════════════════
const C = {
  gold: "#c6a84b", goldDim: "#8a6e32", red: "#c53030", redDim: "#7f1d1d",
  blue: "#2b6cb0", blueDim: "#1e3a5f", green: "#38a169",
  bg: "#080601", bgCard: "rgba(13,9,4,0.9)", border: "rgba(198,168,75,0.16)",
  text: "#d4b896", textDim: "#7a6040", textMuted: "#4a3820",
};

const TABS = [
  { id: "dashboard", label: "DASHBOARD" },
  { id: "roads",     label: "ROADMAPS"  },
  { id: "stats",     label: "STATISTICS"},
  { id: "shoes",     label: "SHOE HISTORY"},
  { id: "sizing",    label: "BET SIZING"},
  { id: "learning",  label: "LEARNING"  },
  { id: "data",      label: "DATA"      },
];

function Bead({ result, size = 24, ties = 0 }) {
  const bg = result === "B" ? C.red : result === "P" ? C.blue : C.green;
  return (
    <div style={{ position: "relative", flexShrink: 0 }}>
      <div style={{ width: size, height: size, borderRadius: "50%", background: `radial-gradient(circle at 32% 32%,${bg}ee,${bg}66)`, border: `1.5px solid ${bg}77`, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: size * 0.36, fontWeight: 700, fontFamily: "'Cinzel',serif", boxShadow: `0 2px 6px ${bg}33` }}>
        {result}
      </div>
      {ties > 0 && <div style={{ position: "absolute", top: -3, right: -3, width: 11, height: 11, borderRadius: "50%", background: C.green, border: "1px solid #080601", fontSize: 7, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{ties}</div>}
    </div>
  );
}
function Dot({ value, size = 12 }) {
  const bg = value === "R" ? C.red : C.blue;
  return <div style={{ width: size, height: size, borderRadius: "50%", background: `radial-gradient(circle at 32% 32%,${bg}ee,${bg}55)`, border: `1px solid ${bg}66`, flexShrink: 0 }} />;
}
function Card({ children, style = {}, glow }) {
  return <div style={{ background: C.bgCard, border: `1px solid ${glow || C.border}`, borderRadius: 7, padding: "13px 14px", ...style }}>{children}</div>;
}
function SectionTitle({ children, sub }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 9, letterSpacing: "0.28em", color: C.goldDim, fontFamily: "'Cinzel',serif", textTransform: "uppercase" }}>{children}</div>
      {sub && <div style={{ fontSize: 10, color: C.textMuted, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
function Bar({ value, max = 1, color }) {
  return (
    <div style={{ height: 4, background: "rgba(180,140,60,0.1)", borderRadius: 2, overflow: "hidden" }}>
      <div style={{ height: "100%", width: `${Math.min(100, (value / max) * 100)}%`, background: color || C.gold, borderRadius: 2, transition: "width 0.5s" }} />
    </div>
  );
}
function RiskBadge({ level }) {
  const map = { LOW: ["#38a169","#0d2b1a"], MEDIUM: [C.gold,"#2d1f02"], HIGH: ["#d97706","#2d1500"], CRITICAL: [C.red,"#2d0000"] };
  const [clr, bg] = map[level] || map.LOW;
  return <span style={{ padding: "2px 8px", borderRadius: 3, background: bg, border: `1px solid ${clr}44`, color: clr, fontSize: 10, fontFamily: "'Cinzel',serif", letterSpacing: "0.1em" }}>{level}</span>;
}
function ConfidenceBanner({ dc }) {
  if (!dc) return null;
  const icons = { INSUFFICIENT: "🚫", LOW: "⚠️", BUILDING: "📊", MODERATE: "📈", GOOD: "✅" };
  return (
    <div style={{ padding: "8px 12px", borderRadius: 5, background: `rgba(${dc.level === "INSUFFICIENT" ? "80,10,10" : dc.level === "LOW" ? "80,50,5" : dc.level === "BUILDING" ? "60,50,5" : "10,40,20"},0.35)`, border: `1px solid ${dc.color}44`, display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 10 }}>
      <span style={{ fontSize: 14 }}>{icons[dc.level]}</span>
      <div>
        <span style={{ fontSize: 9, letterSpacing: "0.2em", color: dc.color, fontFamily: "'Cinzel',serif" }}>DATA CONFIDENCE: {dc.level}</span>
        <div style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>{dc.message}</div>
      </div>
    </div>
  );
}

function BigRoadDisplay({ cols }) {
  const display = cols.slice(-22);
  return (
    <div style={{ display: "flex", gap: 3, overflowX: "auto", alignItems: "flex-start", paddingBottom: 4 }}>
      {display.map((col, ci) => (
        <div key={ci} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          {col.slice(0, 6).map((cell, ri) => <Bead key={ri} result={cell.result} size={22} ties={cell.ties} />)}
        </div>
      ))}
      {!display.length && <div style={{ color: C.textMuted, fontSize: 12 }}>No results yet</div>}
    </div>
  );
}
function DerivedDisplay({ road }) {
  const cols = [];
  const d = road.slice(-54);
  for (let i = 0; i < d.length; i += 6) cols.push(d.slice(i, i + 6));
  if (!cols.length) return <div style={{ color: C.textMuted, fontSize: 11 }}>Insufficient data</div>;
  return (
    <div style={{ display: "flex", gap: 3, overflowX: "auto" }}>
      {cols.map((col, ci) => (
        <div key={ci} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          {col.map((v, ri) => <Dot key={ri} value={v} />)}
        </div>
      ))}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN APP
// ══════════════════════════════════════════════════════════════════════════════
export default function BaccaratProV3() {
  // ── State ──
  const [shoes, setShoes] = useState([]);           // all saved shoes
  const [currentShoe, setCurrentShoe] = useState(null); // active shoe object
  const [betHistory, setBetHistory] = useState([]);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [consecutiveLosses, setConsecutiveLosses] = useState(0);
  const [lastBet, setLastBet] = useState(null);
  const [betStrategy, setBetStrategy] = useState("FLAT");
  const [bankroll, setBankroll] = useState(1000);
  const [unit, setUnit] = useState(10);
  const [progressionStep, setProgressionStep] = useState(0);
  const [importText, setImportText] = useState("");
  const [flashResult, setFlashResult] = useState(null);
  const [storageReady, setStorageReady] = useState(false);
  const [viewingShoeId, setViewingShoeId] = useState(null);

  // ── Load from Supabase on mount ──
  useEffect(() => {
    (async () => {
      const savedShoes    = await dbLoad("shoes", []);
      const savedCurrent  = await dbLoad("current", null);
      const savedBets     = await dbLoad("bethistory", []);
      const savedSettings = await dbLoad("settings", null);
      setShoes(savedShoes);
      setBetHistory(savedBets);
      if (savedSettings) {
        setBankroll(savedSettings.bankroll || 1000);
        setUnit(savedSettings.unit || 10);
        setBetStrategy(savedSettings.betStrategy || "FLAT");
      }
      if (savedCurrent) {
        setCurrentShoe(savedCurrent);
      } else {
        const first = createShoe("Shoe_1", "Shoe 1");
        setCurrentShoe(first);
      }
      setStorageReady(true);
    })();
  }, []);

  // ── Persist to Supabase whenever state changes ──
  useEffect(() => {
    if (!storageReady || !currentShoe) return;
    dbSave("current", currentShoe);
  }, [currentShoe, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    dbSave("shoes", shoes);
  }, [shoes, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    dbSave("bethistory", betHistory.slice(-500));
  }, [betHistory, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    dbSave("settings", { bankroll, unit, betStrategy });
  }, [bankroll, unit, betStrategy, storageReady]);

  // ── Derived: current shoe hands ──
  const hands = currentShoe?.hands || [];
  const allShoeHands = [...shoes.flatMap(s => s.hands), ...hands];

  // ── Roadmaps ──
  const bigRoad    = buildBigRoad(hands);
  const beadPlate  = buildBeadPlate(hands);
  const bigEyeBoy  = buildDerivedRoad(bigRoad, 2, 1);
  const smallRoad  = buildDerivedRoad(bigRoad, 3, 2);
  const cockroach  = buildDerivedRoad(bigRoad, 4, 3);

  // ── Engines ──
  const pattern    = detectPattern(bigRoad);

  // Multi-shoe Markov: use all hands if enough, else current shoe only
  const allHands   = [...shoes.flatMap(s => s.hands), ...hands];
  const useMultiShoe = allHands.filter(h => h.result !== "T").length >= 100;
  const markov     = useMultiShoe ? computeMultiShoeMarkov([...shoes, { hands }]) : computeMarkov(hands);
  const multiShoePatternRates = computeMultiShoePatternRates([...shoes, { hands }]);

  // For continuation: prefer multi-shoe rate if available
  const multiRate  = multiShoePatternRates[pattern.pattern];
  const continuation = multiRate && multiRate.trials >= 10 ? { ...multiRate, reliable: true }
    : computePatternContinuation(bigRoad, pattern.pattern);

  const stability  = computeDerivedStability(bigEyeBoy, smallRoad, cockroach);
  const danger     = detectDanger(bigRoad, bigEyeBoy, consecutiveLosses);
  const score      = computeScore(pattern, stability, danger, continuation);
  const lastNonTie = hands.filter(h => h.result !== "T").slice(-1)[0]?.result || null;
  const dataConf   = assessDataConfidence(hands, allShoeHands, betHistory);
  const decision   = makeDecision(pattern, score, markov, danger, lastNonTie, bigRoad, dataConf);
  const learning   = computeLearning(betHistory);
  const streaks    = computeStreaks(betHistory);
  const betSize    = computeBetSize(betStrategy, bankroll, unit, progressionStep);

  // ── Stats ──
  const bankerCount = hands.filter(h => h.result === "B").length;
  const playerCount = hands.filter(h => h.result === "P").length;
  const tieCount    = hands.filter(h => h.result === "T").length;
  const totalBets   = betHistory.length;
  const totalWins   = betHistory.filter(h => h.win).length;
  const winRate     = totalBets > 0 ? (totalWins / totalBets * 100).toFixed(1) : "—";
  const pnl         = betHistory.reduce((a, h) => a + (h.win ? (h.bet === "BANKER" ? (h.betSize || 0) * 0.95 : (h.betSize || 0)) : -(h.betSize || 0)), 0);

  const stabilityColor = stability.combined >= 0.65 ? "#4a9e5c" : stability.combined >= 0.50 ? C.gold : stability.combined >= 0.35 ? "#d97706" : C.red;
  const scoreColor     = score.finalScore >= 10 ? "#4a9e5c" : score.finalScore >= 7 ? C.gold : score.finalScore >= 4 ? "#d97706" : C.red;

  // ── Actions ──
  const addHand = useCallback((result) => {
    if (!currentShoe) return;
    const hand = createHand(result, currentShoe.id);
    setCurrentShoe(prev => ({ ...prev, hands: [...prev.hands, hand] }));
    setFlashResult(result); setTimeout(() => setFlashResult(null), 500);
    if (lastBet && result !== "T") {
      const win = (lastBet === "BANKER" && result === "B") || (lastBet === "PLAYER" && result === "P");
      setConsecutiveLosses(prev => win ? 0 : prev + 1);
      if (win) setProgressionStep(s => s + 1); else setProgressionStep(0);
      setBetHistory(prev => [...prev, { handId: hand.handId, shoeId: currentShoe.id, bet: lastBet, result, win, pattern: pattern.pattern, betSize, score: score.finalScore, hadDanger: danger.signals.length > 0, riskLevel: danger.riskLevel, timestamp: hand.timestamp }]);
    }
  }, [currentShoe, lastBet, betSize, pattern.pattern]);

  const undoHand = () => {
    if (!currentShoe || !currentShoe.hands.length) return;
    setCurrentShoe(prev => ({ ...prev, hands: prev.hands.slice(0, -1) }));
  };

  const startNewShoe = () => {
    if (!currentShoe) return;
    // Save completed current shoe
    const completed = { ...currentShoe, completed: true, completedAt: new Date().toISOString() };
    setShoes(prev => {
      const filtered = prev.filter(s => s.id !== currentShoe.id);
      return [...filtered, completed];
    });
    const nextNum = shoes.length + 2;
    const newShoe = createShoe(`Shoe_${nextNum}`, `Shoe ${nextNum}`);
    setCurrentShoe(newShoe);
    setConsecutiveLosses(0);
    setProgressionStep(0);
    setLastBet(null);
  };

  const deleteShoe = (shoeId) => {
    setShoes(prev => prev.filter(s => s.id !== shoeId));
  };

  const loadShoeView = (shoeId) => {
    setViewingShoeId(viewingShoeId === shoeId ? null : shoeId);
  };

  const importHands = () => {
    const chars = importText.toUpperCase().replace(/[^BPT]/g, "");
    if (!chars || !currentShoe) return;
    const newHands = chars.split("").map(r => createHand(r, currentShoe.id));
    setCurrentShoe(prev => ({ ...prev, hands: [...prev.hands, ...newHands] }));
    setImportText("");
  };

  const exportCSV = () => {
    const allRows = [["Hand_ID","Shoe_ID","Result","Timestamp","Table_ID"]];
    let idx = 1;
    for (const s of [...shoes, currentShoe].filter(Boolean)) {
      for (const h of s.hands) allRows.push([idx++, h.shoeId, h.result, h.timestamp, h.tableId || "Table_1"]);
    }
    const csv = allRows.map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "baccarat_all_shoes.csv"; a.click();
  };

  const resetEverything = async () => {
    setShoes([]); setBetHistory([]); setConsecutiveLosses(0); setProgressionStep(0); setLastBet(null);
    const first = createShoe("Shoe_1", "Shoe 1");
    setCurrentShoe(first);
    await dbDelete("shoes");
    await dbDelete("current");
    await dbDelete("bethistory");
    await dbDelete("settings");
  };

  // ── Viewed shoe data (for SHOE HISTORY tab) ──
  const viewedShoe = viewingShoeId ? shoes.find(s => s.id === viewingShoeId) : null;
  const viewedBigRoad = viewedShoe ? buildBigRoad(viewedShoe.hands) : [];

  if (!storageReady) return (
    <div style={{ minHeight: "100vh", background: "#080601", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "'Cinzel',serif", gap: 16 }}>
      <div style={{ fontSize: 28, color: "#c6a84b", letterSpacing: "0.1em" }}>百家樂</div>
      <div style={{ fontSize: 12, color: "#7a6040", letterSpacing: "0.3em" }}>LOADING FROM CLOUD...</div>
      <div style={{ width: 120, height: 3, background: "rgba(198,168,75,0.15)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: "60%", background: "#c6a84b", borderRadius: 2, animation: "pulse 1.2s ease-in-out infinite" }} />
      </div>
      <style>{`@keyframes pulse { 0%,100%{opacity:0.4;transform:translateX(-30px)} 50%{opacity:1;transform:translateX(60px)} }`}</style>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: `linear-gradient(150deg,#070500 0%,#0e0903 50%,#070500 100%)`, fontFamily: "'Crimson Text',Georgia,serif", color: C.text }}>
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", background: "repeating-linear-gradient(45deg,transparent,transparent 60px,rgba(180,140,60,0.01) 60px,rgba(180,140,60,0.01) 120px)", zIndex: 0 }} />

      <div style={{ position: "relative", zIndex: 1, maxWidth: 960, margin: "0 auto", padding: "0 12px 60px" }}>

        {/* ── HEADER ── */}
        <div style={{ textAlign: "center", padding: "22px 0 12px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 9, letterSpacing: "0.45em", color: "#5a4020", marginBottom: 4 }}>MACAU PROFESSIONAL · V3</div>
          <h1 style={{ margin: 0, fontSize: "clamp(18px,4vw,30px)", fontFamily: "'Cinzel Decorative','Cinzel',serif", color: C.gold, textShadow: `0 0 40px rgba(198,168,75,0.3)`, letterSpacing: "0.07em" }}>
            百家樂 PRO SYSTEM
          </h1>
          <div style={{ fontSize: 9, color: "#4a3010", letterSpacing: "0.2em", marginTop: 3 }}>PERSISTENT · MULTI-SHOE LEARNING · HONEST CONFIDENCE</div>

          <div style={{ display: "flex", gap: 14, justifyContent: "center", marginTop: 10, flexWrap: "wrap" }}>
            {[
              [currentShoe?.label || "—", "CURRENT SHOE"],
              [shoes.length, "SAVED SHOES"],
              [allHands.filter(h=>h.result!=="T").length, "ALL-TIME HANDS"],
              [winRate === "—" ? "—" : `${winRate}%`, "WIN RATE"],
              [`${pnl >= 0 ? "+" : ""}${pnl.toFixed(0)}`, "P&L"],
            ].map(([v, l]) => (
              <div key={l} style={{ textAlign: "center" }}>
                <div style={{ fontSize: 15, fontFamily: "'Cinzel',serif", color: l === "P&L" ? (pnl >= 0 ? "#4a9e5c" : C.red) : C.gold, fontWeight: 700 }}>{v}</div>
                <div style={{ fontSize: 8, color: C.textMuted, letterSpacing: "0.18em" }}>{l}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ── INPUT ── */}
        <div style={{ padding: "12px 0", borderBottom: `1px solid rgba(180,140,60,0.08)` }}>
          <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap", alignItems: "center" }}>
            {[{r:"B",label:"BANKER",clr:C.red,bg:C.redDim},{r:"P",label:"PLAYER",clr:C.blue,bg:C.blueDim},{r:"T",label:"TIE",clr:C.green,bg:"#1a3d2b"}].map(({r,label,clr,bg})=>(
              <button key={r} onClick={()=>addHand(r)} style={{ padding:"9px 20px",borderRadius:4,cursor:"pointer",background:flashResult===r?`${bg}dd`:`${bg}77`,border:`1px solid ${clr}${flashResult===r?"cc":"44"}`,color:clr,fontFamily:"'Cinzel',serif",fontSize:11,letterSpacing:"0.15em",fontWeight:600,boxShadow:flashResult===r?`0 0 18px ${clr}44`:`0 1px 6px ${clr}18`,transform:flashResult===r?"scale(1.04)":"scale(1)",transition:"all 0.12s" }}>{label}</button>
            ))}
            <div style={{width:1,height:26,background:C.border}}/>
            <button onClick={undoHand} style={{padding:"9px 13px",borderRadius:4,cursor:"pointer",background:"rgba(40,30,15,0.5)",border:`1px solid ${C.border}`,color:C.textDim,fontSize:10,fontFamily:"'Cinzel',serif"}}>UNDO</button>
            <button onClick={startNewShoe} style={{padding:"9px 13px",borderRadius:4,cursor:"pointer",background:"rgba(198,168,75,0.08)",border:`1px solid rgba(198,168,75,0.25)`,color:C.gold,fontSize:10,fontFamily:"'Cinzel',serif"}}>NEW SHOE</button>
            <button onClick={resetEverything} style={{padding:"9px 13px",borderRadius:4,cursor:"pointer",background:"rgba(40,30,15,0.3)",border:`1px solid rgba(180,140,60,0.08)`,color:"#3a2810",fontSize:10,fontFamily:"'Cinzel',serif"}}>RESET ALL</button>
          </div>
          <div style={{textAlign:"center",marginTop:6,fontSize:11,color:C.textMuted}}>
            {currentShoe?.label} · {hands.length} hands
            {useMultiShoe && <span style={{color:C.goldDim,marginLeft:8}}>· Multi-shoe Markov active ({allHands.filter(h=>h.result!=="T").length} hands)</span>}
          </div>
        </div>

        {/* ── TABS ── */}
        <div style={{display:"flex",gap:0,borderBottom:`1px solid ${C.border}`,overflowX:"auto",marginTop:4}}>
          {TABS.map(({id,label})=>(
            <button key={id} onClick={()=>setActiveTab(id)} style={{padding:"8px 11px",background:"none",border:"none",cursor:"pointer",borderBottom:activeTab===id?`2px solid ${C.gold}`:"2px solid transparent",color:activeTab===id?C.gold:C.textMuted,fontSize:9,letterSpacing:"0.16em",fontFamily:"'Cinzel',serif",whiteSpace:"nowrap",transition:"color 0.2s"}}>{label}</button>
          ))}
        </div>

        <div style={{paddingTop:14}}>

          {/* ════════ DASHBOARD ════════ */}
          {activeTab==="dashboard" && (
            <div style={{display:"flex",flexDirection:"column",gap:12}}>

              <ConfidenceBanner dc={dataConf} />

              {/* Main output */}
              <Card glow={decision.direction!=="WAIT"?(decision.direction==="BANKER"?`rgba(197,48,48,0.3)`:`rgba(43,108,176,0.3)`):undefined}>
                <SectionTitle>FINAL PREDICTION — 12-ENGINE PIPELINE</SectionTitle>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10,marginBottom:14}}>
                  {[
                    ["Board Type", pattern.type==="streak"?"Streak Dominant":pattern.type==="chop"?"Chop Dominant":pattern.type==="chaotic"?"Chaotic":"Mixed"],
                    ["Pattern", pattern.label],
                    ["Streak Length", pattern.streak_length],
                    ["Derived Stability", `${(stability.combined*100).toFixed(0)}%  ${stability.label}`],
                    ["Risk Level", null, <RiskBadge level={danger.riskLevel}/>],
                    ["Final Score", null, <span style={{fontSize:22,fontFamily:"'Cinzel',serif",color:scoreColor,fontWeight:700}}>{score.finalScore}<span style={{fontSize:11,color:C.textMuted}}>/15</span></span>],
                  ].map(([lbl, val, node])=>(
                    <div key={lbl} style={{padding:"8px 10px",background:"rgba(10,7,3,0.7)",borderRadius:5,border:`1px solid ${C.border}`}}>
                      <div style={{fontSize:9,color:C.textMuted,marginBottom:4}}>{lbl}</div>
                      {node || <div style={{fontSize:12,color:C.gold,fontFamily:"'Cinzel',serif"}}>{val}</div>}
                    </div>
                  ))}
                </div>

                {dataConf.showPrediction ? (
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <div>
                      <div style={{fontSize:9,color:C.textMuted,marginBottom:5}}>PREDICTION</div>
                      <div style={{padding:"10px 16px",borderRadius:5,background:decision.direction==="BANKER"?C.redDim:decision.direction==="PLAYER"?C.blueDim:"rgba(30,22,12,0.6)",border:`1px solid ${decision.direction==="BANKER"?C.red:decision.direction==="PLAYER"?C.blue:C.goldDim}44`,textAlign:"center"}}>
                        <div style={{fontSize:22,fontFamily:"'Cinzel',serif",color:decision.direction==="BANKER"?C.red:decision.direction==="PLAYER"?C.blue:C.goldDim,fontWeight:700}}>{decision.direction}</div>
                        <div style={{fontSize:9,color:C.textMuted,marginTop:2}}>{decision.confidence} confidence</div>
                      </div>
                    </div>
                    <div>
                      <div style={{fontSize:9,color:C.textMuted,marginBottom:5}}>STRATEGY</div>
                      <div style={{padding:"10px 12px",background:"rgba(15,10,4,0.7)",borderRadius:5,border:`1px solid ${C.border}`,height:"calc(100% - 19px)"}}>
                        <div style={{fontSize:11,color:C.gold,fontFamily:"'Cinzel',serif",marginBottom:3}}>{decision.strategy}</div>
                        <div style={{fontSize:10,color:C.textDim,lineHeight:1.5}}>{decision.reason}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{padding:"14px",background:"rgba(80,10,10,0.25)",borderRadius:5,border:`1px solid ${C.red}33`,textAlign:"center"}}>
                    <div style={{fontSize:14,color:C.red,fontFamily:"'Cinzel',serif",marginBottom:4}}>🚫 PREDICTION UNAVAILABLE</div>
                    <div style={{fontSize:11,color:"#e08080"}}>{dataConf.message}</div>
                  </div>
                )}
              </Card>

              {/* Score breakdown */}
              <Card>
                <SectionTitle sub="Trend + Stability + Confidence − Risk = Final Score">LAYER 7 — SCORING ENGINE</SectionTitle>
                <div style={{display:"flex",flexDirection:"column",gap:9}}>
                  {[
                    ["Trend Strength",      score.trendScore,    5, C.gold],
                    ["Derived Stability",   score.stabilityScore,5, stabilityColor],
                    ["Pattern Confidence",  score.patternScore,  5, "#7ab8e8"],
                    ["Risk Penalty",       -score.riskPenalty,   5, C.red],
                  ].map(([lbl,val,mx,clr])=>(
                    <div key={lbl}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                        <span style={{fontSize:11,color:C.textDim}}>{lbl}</span>
                        <span style={{fontSize:12,color:clr,fontFamily:"'Cinzel',serif",fontWeight:600}}>{val>0?"+":""}{val.toFixed(1)}</span>
                      </div>
                      <Bar value={Math.abs(val)} max={mx} color={clr}/>
                    </div>
                  ))}
                  <div style={{borderTop:`1px solid ${C.border}`,paddingTop:8,display:"flex",justifyContent:"space-between"}}>
                    <span style={{fontSize:12,color:C.textDim,fontFamily:"'Cinzel',serif"}}>FINAL SCORE</span>
                    <span style={{fontSize:18,color:scoreColor,fontFamily:"'Cinzel',serif",fontWeight:700}}>{score.finalScore} / 15</span>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:5}}>
                    {[["≥10","STRONG",C.green],["7–9","SMALL BET",C.gold],["4–6","CAUTION","#d97706"],["<4","WAIT",C.red]].map(([r,l,c])=>(
                      <div key={r} style={{textAlign:"center",padding:"5px 3px",borderRadius:3,background:`rgba(10,7,3,0.5)`,border:`1px solid ${c}22`}}>
                        <div style={{fontSize:11,color:c,fontFamily:"'Cinzel',serif",fontWeight:700}}>{r}</div>
                        <div style={{fontSize:8,color:C.textMuted}}>{l}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>

              {/* Danger signals */}
              {danger.signals.length>0&&(
                <Card style={{border:`1px solid rgba(200,60,60,0.25)`,background:"rgba(60,8,8,0.25)"}}>
                  <SectionTitle>⚠ DANGER SIGNALS</SectionTitle>
                  {danger.signals.map((s,i)=>(
                    <div key={i} style={{display:"flex",gap:8,alignItems:"center",marginBottom:5,fontSize:12,color:"#e08080"}}>
                      <span style={{fontSize:9,padding:"2px 5px",background:"rgba(200,60,60,0.15)",borderRadius:2,color:C.red,fontFamily:"'Cinzel',serif"}}>W{s.weight}</span>
                      {s.msg}
                    </div>
                  ))}
                  <div style={{marginTop:6,fontSize:10,color:C.textMuted}}>Recommendation: <span style={{color:danger.riskLevel==="LOW"?"#4a9e5c":danger.riskLevel==="MEDIUM"?C.gold:C.red,fontFamily:"'Cinzel',serif"}}>{danger.recommendation}</span></div>
                </Card>
              )}

              {/* ── Streak Tracker ── */}
              <Card>
                <SectionTitle>WIN / LOSS STREAK TRACKER</SectionTitle>
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8}}>
                  {[
                    ["Current Win", streaks.currentWin, "#4a9e5c", "🔥"],
                    ["Current Loss", streaks.currentLoss, C.red, "💔"],
                    ["Max Win", streaks.maxWin, "#4a9e5c", "🏆"],
                    ["Max Loss", streaks.maxLoss, C.red, "⚠"],
                  ].map(([lbl,val,clr,icon])=>(
                    <div key={lbl} style={{textAlign:"center",padding:"10px 6px",background:"rgba(10,7,3,0.7)",borderRadius:5,border:`1px solid ${clr}22`}}>
                      <div style={{fontSize:18,marginBottom:2}}>{icon}</div>
                      <div style={{fontSize:26,fontFamily:"'Cinzel',serif",color:val>0?clr:C.textMuted,fontWeight:700,lineHeight:1}}>{val}</div>
                      <div style={{fontSize:9,color:C.textMuted,marginTop:4,letterSpacing:"0.1em"}}>{lbl.toUpperCase()}</div>
                    </div>
                  ))}
                </div>
                {streaks.currentLoss >= 3 && (
                  <div style={{marginTop:10,padding:"7px 10px",background:"rgba(80,10,10,0.3)",borderRadius:4,border:`1px solid ${C.red}33`,fontSize:11,color:"#e08080"}}>
                    ⚠ {streaks.currentLoss} consecutive losses — consider stopping or reducing bet size
                  </div>
                )}
                {streaks.currentWin >= 4 && (
                  <div style={{marginTop:10,padding:"7px 10px",background:"rgba(10,60,20,0.3)",borderRadius:4,border:`1px solid #4a9e5c33`,fontSize:11,color:"#80c890"}}>
                    🔥 {streaks.currentWin} consecutive wins — stay disciplined, protect your gains
                  </div>
                )}
              </Card>

              {/* Markov + Continuation */}
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <Card>
                  <SectionTitle sub={useMultiShoe?`Cross-shoe · ${allHands.filter(h=>h.result!=="T").length} hands`:`Current shoe only · ${hands.filter(h=>h.result!=="T").length} hands`}>
                    MARKOV MATRIX
                  </SectionTitle>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
                    {Object.entries(markov).filter(([k])=>k!=="sampleSize").map(([k,v])=>(
                      <div key={k} style={{padding:"7px 8px",background:"rgba(10,7,3,0.6)",borderRadius:4,border:`1px solid ${C.border}`}}>
                        <div style={{fontSize:9,color:C.textMuted,marginBottom:2}}>{k}</div>
                        <div style={{fontSize:17,color:v>0.52?"#4a9e5c":v<0.48?C.red:C.gold,fontFamily:"'Cinzel',serif",fontWeight:700}}>{(v*100).toFixed(1)}%</div>
                      </div>
                    ))}
                  </div>
                  {useMultiShoe&&<div style={{marginTop:6,fontSize:9,color:"#4a9e5c"}}>✓ Multi-shoe aggregation active</div>}
                </Card>
                <Card>
                  <SectionTitle sub={continuation.reliable?"Multi-shoe data":"Current shoe only — low sample"}>
                    PATTERN CONTINUATION
                  </SectionTitle>
                  <div style={{textAlign:"center",padding:"6px 0"}}>
                    <div style={{fontSize:30,fontFamily:"'Cinzel',serif",color:continuation.rate>=0.6?"#4a9e5c":continuation.rate>=0.5?C.gold:C.red,fontWeight:700}}>
                      {(continuation.rate*100).toFixed(1)}%
                    </div>
                    <div style={{fontSize:10,color:C.textDim,marginTop:3}}>{pattern.label}</div>
                    <div style={{fontSize:9,color:C.textMuted}}>{continuation.trials||0} instances · {continuation.reliable?"reliable":"not yet reliable"}</div>
                  </div>
                  {!continuation.reliable&&<div style={{marginTop:6,fontSize:9,color:"#d97706"}}>⚠ Need 10+ pattern instances for reliable rate</div>}
                </Card>
              </div>
            </div>
          )}

          {/* ════════ ROADMAPS ════════ */}
          {activeTab==="roads"&&(
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              {[
                [beadPlate,"珠盤路 BEAD PLATE","flat"],
                [bigRoad,"大路 BIG ROAD","bigroad"],
              ].map(([data,title,type])=>(
                <Card key={title}>
                  <SectionTitle>{title}</SectionTitle>
                  {type==="flat"?(
                    <div style={{display:"flex",gap:3,overflowX:"auto"}}>
                      {data.map((col,ci)=><div key={ci} style={{display:"flex",flexDirection:"column",gap:3}}>{col.map((r,ri)=><Bead key={ri} result={r} size={20}/>)}</div>)}
                      {!data.length&&<div style={{color:C.textMuted,fontSize:12}}>No results yet</div>}
                    </div>
                  ):(
                    <>
                      <BigRoadDisplay cols={data}/>
                      {data.length>0&&<div style={{marginTop:7,display:"flex",gap:14,fontSize:11,color:C.textDim,flexWrap:"wrap"}}>
                        <span>Columns: {data.length}</span>
                        <span>Max streak: {Math.max(...data.map(c=>c.length))}</span>
                        <span>Avg col: {(data.map(c=>c.length).reduce((a,b)=>a+b,0)/data.length).toFixed(1)}</span>
                      </div>}
                    </>
                  )}
                </Card>
              ))}
              {[[bigEyeBoy,"大眼路 BIG EYE BOY","col−1"],[smallRoad,"小路 SMALL ROAD","col−2"],[cockroach,"曱甴路 COCKROACH ROAD","col−3"]].map(([road,title,ref])=>(
                <Card key={title}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                    <SectionTitle>{title}</SectionTitle>
                    <span style={{fontSize:9,color:C.textMuted}}>compare {ref}</span>
                  </div>
                  <DerivedDisplay road={road}/>
                  {road.length>0&&<div style={{marginTop:7,display:"flex",gap:12,fontSize:11,flexWrap:"wrap"}}>
                    <span style={{color:C.red}}>🔴 Consistent: {road.filter(v=>v==="R").length}</span>
                    <span style={{color:C.blue}}>🔵 Change: {road.filter(v=>v==="B").length}</span>
                    <span style={{color:stabilityColor}}>Last 8: {road.slice(-8).filter(v=>v==="R").length>=5?"Stable":"Changing"}</span>
                  </div>}
                </Card>
              ))}
            </div>
          )}

          {/* ════════ STATISTICS ════════ */}
          {activeTab==="stats"&&(
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <ConfidenceBanner dc={dataConf}/>
              <Card>
                <SectionTitle sub="Current shoe only">CURRENT SHOE STATS</SectionTitle>
                <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:12}}>
                  {[["Banker",bankerCount,C.red],["Player",playerCount,C.blue],["Tie",tieCount,C.green]].map(([l,v,c])=>(
                    <div key={l} style={{textAlign:"center",padding:"10px 6px",background:"rgba(10,7,3,0.6)",borderRadius:4,border:`1px solid ${c}18`}}>
                      <div style={{fontSize:24,fontFamily:"'Cinzel',serif",color:c,fontWeight:700}}>{v}</div>
                      <div style={{fontSize:9,color:C.textMuted,marginTop:2}}>{l}</div>
                      <div style={{fontSize:10,color:C.textDim}}>{hands.length>0?(v/hands.length*100).toFixed(1):0}%</div>
                    </div>
                  ))}
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:7}}>
                  {[["Total Hands",hands.length],["Non-Tie",hands.filter(h=>h.result!=="T").length],["All-Time Hands",allHands.length],["All-Time Non-Tie",allHands.filter(h=>h.result!=="T").length],["Shoes Completed",shoes.length],["Total Bets",totalBets],["Total Wins",totalWins],["All-Time P&L",`${pnl>=0?"+":""}${pnl.toFixed(1)}`]].map(([l,v])=>(
                    <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"6px 9px",background:"rgba(10,7,3,0.5)",borderRadius:3,border:`1px solid ${C.border}`}}>
                      <span style={{fontSize:11,color:C.textDim}}>{l}</span>
                      <span style={{fontSize:12,color:C.gold,fontFamily:"'Cinzel',serif"}}>{v}</span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <SectionTitle sub={useMultiShoe?`Aggregated from all shoes · ${allHands.filter(h=>h.result!=="T").length} hands`:`Current shoe · low sample`}>
                  MARKOV TRANSITION MATRIX
                </SectionTitle>
                <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
                  <thead><tr>{["From \\ To","BANKER","PLAYER"].map(h=><th key={h} style={{padding:"5px 10px",fontSize:9,color:C.goldDim,fontFamily:"'Cinzel',serif",textAlign:"center",borderBottom:`1px solid ${C.border}`}}>{h}</th>)}</tr></thead>
                  <tbody>
                    {[["BANKER",markov["P(B|B)"],markov["P(P|B)"]],["PLAYER",markov["P(B|P)"],markov["P(P|P)"]]].map(([row,v1,v2])=>(
                      <tr key={row}>
                        <td style={{padding:"7px 10px",fontSize:10,color:C.textDim,fontFamily:"'Cinzel',serif"}}>{row}</td>
                        {[v1,v2].map((v,i)=>(
                          <td key={i} style={{padding:"7px 10px",textAlign:"center",color:v>0.52?"#4a9e5c":v<0.48?C.red:C.gold,fontFamily:"'Cinzel',serif",fontWeight:600,fontSize:14}}>{(v*100).toFixed(1)}%</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{marginTop:8,fontSize:10,color:C.textMuted}}>Theoretical baseline: B→B ≈45.87%, P→P ≈44.62%</div>
              </Card>

              <Card>
                <SectionTitle>DERIVED ROAD STABILITY</SectionTitle>
                {[["Big Eye Boy",stability.bebRatio],["Small Road",stability.srRatio],["Cockroach Road",stability.crRatio],["Combined Score",stability.combined]].map(([name,val])=>(
                  <div key={name} style={{marginBottom:9}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                      <span style={{fontSize:11,color:name==="Combined Score"?C.text:C.textDim,fontWeight:name==="Combined Score"?600:400}}>{name}</span>
                      <span style={{fontSize:12,color:val>=0.65?"#4a9e5c":val>=0.45?C.gold:C.red,fontFamily:"'Cinzel',serif"}}>{(val*100).toFixed(0)}%</span>
                    </div>
                    <Bar value={val} max={1} color={val>=0.65?"#4a9e5c":val>=0.45?C.gold:C.red}/>
                  </div>
                ))}
              </Card>

              {Object.keys(multiShoePatternRates).length > 0 && (
                <Card>
                  <SectionTitle sub="Aggregated across all saved shoes">MULTI-SHOE PATTERN RATES</SectionTitle>
                  {Object.entries(multiShoePatternRates).map(([p,d])=>(
                    <div key={p} style={{marginBottom:9}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                        <span style={{fontSize:11,color:C.textDim}}>{p}</span>
                        <span style={{fontSize:11,color:C.textMuted}}>{d.successes}/{d.trials} instances</span>
                        <span style={{fontSize:12,color:d.rate>=0.60?"#4a9e5c":d.rate>=0.50?C.gold:C.red,fontFamily:"'Cinzel',serif"}}>{(d.rate*100).toFixed(1)}%</span>
                      </div>
                      <Bar value={d.rate} max={1} color={d.rate>=0.60?"#4a9e5c":d.rate>=0.50?C.gold:C.red}/>
                    </div>
                  ))}
                </Card>
              )}
            </div>
          )}

          {/* ════════ SHOE HISTORY ════════ */}
          {activeTab==="shoes"&&(
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              <Card>
                <SectionTitle sub="All completed shoes are saved and contribute to multi-shoe learning">SHOE HISTORY</SectionTitle>
                {shoes.length===0&&<div style={{fontSize:12,color:C.textMuted,textAlign:"center",padding:"20px 0"}}>No completed shoes yet. Click NEW SHOE to save the current shoe and start a new one.</div>}
                {shoes.map(shoe=>{
                  const br = buildBigRoad(shoe.hands);
                  const bCount = shoe.hands.filter(h=>h.result==="B").length;
                  const pCount = shoe.hands.filter(h=>h.result==="P").length;
                  const tCount = shoe.hands.filter(h=>h.result==="T").length;
                  const pat = detectPattern(br);
                  const isViewing = viewingShoeId===shoe.id;
                  return (
                    <div key={shoe.id} style={{marginBottom:10,border:`1px solid ${isViewing?C.gold+"44":C.border}`,borderRadius:6,overflow:"hidden"}}>
                      <div style={{display:"flex",gap:10,alignItems:"center",padding:"10px 12px",background:"rgba(10,7,3,0.7)",cursor:"pointer"}} onClick={()=>loadShoeView(shoe.id)}>
                        <div style={{flex:1}}>
                          <div style={{display:"flex",gap:8,alignItems:"center"}}>
                            <span style={{fontSize:13,color:C.gold,fontFamily:"'Cinzel',serif"}}>{shoe.label}</span>
                            <span style={{fontSize:9,padding:"1px 6px",borderRadius:2,background:"rgba(198,168,75,0.1)",color:C.goldDim}}>COMPLETED</span>
                          </div>
                          <div style={{fontSize:10,color:C.textMuted,marginTop:2}}>
                            {shoe.hands.length} hands · {new Date(shoe.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <div style={{display:"flex",gap:12,fontSize:11}}>
                          <span style={{color:C.red}}>B:{bCount}</span>
                          <span style={{color:C.blue}}>P:{pCount}</span>
                          <span style={{color:C.green}}>T:{tCount}</span>
                        </div>
                        <div style={{fontSize:10,color:C.textDim}}>{pat.label}</div>
                        <button onClick={e=>{e.stopPropagation();deleteShoe(shoe.id);}} style={{padding:"4px 8px",background:"rgba(100,10,10,0.3)",border:`1px solid ${C.red}33`,borderRadius:3,color:C.red,fontSize:9,cursor:"pointer",fontFamily:"'Cinzel',serif"}}>DELETE</button>
                        <span style={{color:C.textMuted,fontSize:12}}>{isViewing?"▲":"▼"}</span>
                      </div>
                      {isViewing&&(
                        <div style={{padding:"12px",background:"rgba(5,3,1,0.8)"}}>
                          <div style={{fontSize:9,color:C.goldDim,letterSpacing:"0.2em",marginBottom:8}}>BIG ROAD</div>
                          <BigRoadDisplay cols={viewedBigRoad}/>
                          <div style={{marginTop:10,display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:6}}>
                            {(()=>{const m=computeMarkov(shoe.hands);return Object.entries(m).filter(([k])=>k!=="sampleSize").map(([k,v])=>(
                              <div key={k} style={{padding:"6px 8px",background:"rgba(10,7,3,0.6)",borderRadius:3,border:`1px solid ${C.border}`}}>
                                <div style={{fontSize:8,color:C.textMuted}}>{k}</div>
                                <div style={{fontSize:14,color:v>0.52?"#4a9e5c":v<0.48?C.red:C.gold,fontFamily:"'Cinzel',serif",fontWeight:700}}>{(v*100).toFixed(1)}%</div>
                              </div>
                            ))})()}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </Card>

              <Card style={{background:"rgba(5,3,1,0.5)"}}>
                <SectionTitle>HOW OLD SHOES HELP</SectionTitle>
                <div style={{fontSize:11,color:C.textDim,lineHeight:1.9}}>
                  <div>✅ <strong style={{color:C.text}}>Markov Matrix</strong> — aggregates all non-tie hands for more reliable transition probabilities</div>
                  <div>✅ <strong style={{color:C.text}}>Pattern Continuation Rates</strong> — uses all shoes to calculate how often each pattern continues</div>
                  <div>✅ <strong style={{color:C.text}}>Learning Engine</strong> — tracks your personal win/loss rate per pattern across all sessions</div>
                  <div>❌ <strong style={{color:C.text}}>Future hand prediction</strong> — not possible; each shoe is a new independent shuffle</div>
                  <div style={{marginTop:8,fontSize:10,color:C.textMuted}}>Multi-shoe learning activates automatically when total non-tie hands across all shoes reaches 100+</div>
                </div>
              </Card>
            </div>
          )}

          {/* ════════ BET SIZING ════════ */}
          {activeTab==="sizing"&&(
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <Card>
                <SectionTitle>BET SIZING ENGINE</SectionTitle>
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
                  {Object.entries(BET_STRATEGIES).map(([key,val])=>(
                    <button key={key} onClick={()=>setBetStrategy(key)} style={{padding:"7px 13px",borderRadius:4,cursor:"pointer",fontSize:10,fontFamily:"'Cinzel',serif",background:betStrategy===key?"rgba(198,168,75,0.12)":"rgba(15,10,4,0.6)",border:`1px solid ${betStrategy===key?C.gold+"66":C.border}`,color:betStrategy===key?C.gold:C.textDim}}>{val.name}</button>
                  ))}
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:12}}>
                  {[["BANKROLL",bankroll,setBankroll],["BASE UNIT",unit,setUnit]].map(([l,v,set])=>(
                    <div key={l}>
                      <div style={{fontSize:10,color:C.textMuted,marginBottom:4}}>{l}</div>
                      <input type="number" value={v} onChange={e=>set(+e.target.value)} style={{width:"100%",padding:"8px",background:"rgba(10,7,3,0.7)",border:`1px solid ${C.border}`,borderRadius:4,color:C.text,fontSize:14,fontFamily:"'Cinzel',serif"}}/>
                    </div>
                  ))}
                </div>
                <div style={{padding:"14px",background:"rgba(10,7,3,0.6)",borderRadius:5,border:`1px solid ${C.gold}33`,textAlign:"center"}}>
                  <div style={{fontSize:9,color:C.textMuted,marginBottom:4}}>RECOMMENDED BET THIS HAND</div>
                  <div style={{fontSize:36,fontFamily:"'Cinzel',serif",color:C.gold,fontWeight:700}}>{betSize.toFixed(0)}</div>
                  <div style={{fontSize:11,color:C.textDim}}>units · {((betSize/bankroll)*100).toFixed(1)}% of bankroll</div>
                </div>
                {betStrategy==="PROGRESSION_1326"&&(
                  <div style={{marginTop:10}}>
                    <div style={{fontSize:9,color:C.textMuted,marginBottom:6}}>PROGRESSION TRACKER</div>
                    <div style={{display:"flex",gap:6}}>
                      {[1,3,2,6].map((s,i)=>(
                        <div key={i} style={{flex:1,textAlign:"center",padding:"8px",borderRadius:4,background:progressionStep%4===i?"rgba(198,168,75,0.12)":"rgba(10,7,3,0.5)",border:`1px solid ${progressionStep%4===i?C.gold+"55":C.border}`}}>
                          <div style={{fontSize:16,fontFamily:"'Cinzel',serif",color:progressionStep%4===i?C.gold:C.textDim,fontWeight:700}}>{s}</div>
                          <div style={{fontSize:8,color:C.textMuted}}>Step {i+1}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
              <Card>
                <SectionTitle>TRACK YOUR BET</SectionTitle>
                <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
                  {["BANKER","PLAYER","SKIP"].map(b=>(
                    <button key={b} onClick={()=>setLastBet(b==="SKIP"?null:b)} style={{padding:"8px 16px",borderRadius:4,cursor:"pointer",fontSize:11,fontFamily:"'Cinzel',serif",background:lastBet===b||(b==="SKIP"&&!lastBet)?"rgba(198,168,75,0.12)":"rgba(15,10,4,0.6)",border:`1px solid ${lastBet===b||(b==="SKIP"&&!lastBet)?C.gold+"55":C.border}`,color:lastBet===b||(b==="SKIP"&&!lastBet)?C.gold:C.textDim}}>{b}</button>
                  ))}
                </div>
                {consecutiveLosses>0&&<div style={{marginTop:8,fontSize:12,color:"#e07070"}}>⚠ Loss streak: {consecutiveLosses} consecutive</div>}
              </Card>
            </div>
          )}

          {/* ════════ LEARNING ════════ */}
          {activeTab==="learning"&&(
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <Card>
                <SectionTitle sub="Win rates per pattern · adjusts confidence weights automatically">LEARNING ENGINE</SectionTitle>
                {Object.keys(learning.rates).length===0?(
                  <div style={{fontSize:12,color:C.textMuted,textAlign:"center",padding:"24px 0"}}>No bet history yet.<br/>Set your bet in the Bet Sizing tab, then record results to enable learning.</div>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {Object.entries(learning.rates).map(([pat,data])=>(
                      <div key={pat} style={{padding:"10px 12px",background:"rgba(10,7,3,0.6)",borderRadius:5,border:`1px solid ${C.border}`}}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5}}>
                          <span style={{fontSize:12,color:C.text,fontFamily:"'Cinzel',serif"}}>{pat}</span>
                          <div style={{display:"flex",gap:8,alignItems:"center"}}>
                            <span style={{fontSize:9,color:C.textMuted}}>{data.wins}W/{data.total}T</span>
                            <span style={{fontSize:14,color:data.winRate>=0.55?"#4a9e5c":data.winRate>=0.45?C.gold:C.red,fontFamily:"'Cinzel',serif",fontWeight:700}}>{data.winRate!==null?`${(data.winRate*100).toFixed(1)}%`:"—"}</span>
                            <span style={{fontSize:9,padding:"2px 6px",borderRadius:2,background:(learning.weights[pat]||1)>1?"rgba(74,158,92,0.15)":(learning.weights[pat]||1)<1?"rgba(197,48,48,0.15)":"rgba(198,168,75,0.08)",color:(learning.weights[pat]||1)>1?"#4a9e5c":(learning.weights[pat]||1)<1?C.red:C.gold,fontFamily:"'Cinzel',serif"}}>×{(learning.weights[pat]||1).toFixed(1)}</span>
                          </div>
                        </div>
                        <Bar value={data.winRate||0} max={1} color={data.winRate>=0.55?"#4a9e5c":data.winRate>=0.45?C.gold:C.red}/>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              {/* ── Best Score Threshold ── */}
              {learning.bestScoreThreshold && (
                <Card glow="rgba(198,168,75,0.3)">
                  <SectionTitle sub="কোন score এ bet করলে আপনি বেশি জেতেন">🏆 সবচেয়ে ভালো মডেল — BEST SCORE THRESHOLD</SectionTitle>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(100px,1fr))",gap:8}}>
                    {Object.entries(learning.scoreAnalysis).map(([bucket,data])=>(
                      <div key={bucket} style={{textAlign:"center",padding:"10px 6px",background:learning.bestScoreThreshold===bucket?"rgba(198,168,75,0.12)":"rgba(10,7,3,0.5)",borderRadius:5,border:`1px solid ${learning.bestScoreThreshold===bucket?C.gold+"66":C.border}`}}>
                        <div style={{fontSize:9,color:C.textMuted,marginBottom:3}}>Score {bucket}</div>
                        <div style={{fontSize:20,fontFamily:"'Cinzel',serif",color:data.winRate>=0.55?"#4a9e5c":data.winRate>=0.45?C.gold:C.red,fontWeight:700}}>{(data.winRate*100).toFixed(0)}%</div>
                        <div style={{fontSize:9,color:C.textMuted,marginTop:2}}>{data.wins}W/{data.total}T</div>
                        {learning.bestScoreThreshold===bucket&&<div style={{fontSize:8,color:C.gold,marginTop:3}}>★ BEST</div>}
                      </div>
                    ))}
                  </div>
                  <div style={{marginTop:10,padding:"8px 10px",background:"rgba(198,168,75,0.06)",borderRadius:4,fontSize:11,color:C.textDim}}>
                    আপনার সবচেয়ে ভালো ফলাফল আসছে <span style={{color:C.gold,fontFamily:"'Cinzel',serif"}}>Score {learning.bestScoreThreshold}</span> এ bet করলে। এর নিচে বেট এড়িয়ে চলুন।
                  </div>
                </Card>
              )}

              {/* ── Side Analysis ── */}
              <Card>
                <SectionTitle sub="Banker নাকি Player বেটে আপনার win rate বেশি">BANKER vs PLAYER WIN RATE</SectionTitle>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                  {[["BANKER",learning.sideAnalysis?.BANKER,C.red],["PLAYER",learning.sideAnalysis?.PLAYER,C.blue]].map(([side,data,clr])=>(
                    <div key={side} style={{textAlign:"center",padding:"12px 8px",background:"rgba(10,7,3,0.6)",borderRadius:5,border:`1px solid ${clr}22`}}>
                      <div style={{fontSize:11,color:clr,fontFamily:"'Cinzel',serif",marginBottom:4}}>{side}</div>
                      <div style={{fontSize:28,fontFamily:"'Cinzel',serif",color:data?.winRate>=0.5?"#4a9e5c":C.red,fontWeight:700}}>
                        {data?.winRate!=null?`${(data.winRate*100).toFixed(1)}%`:"—"}
                      </div>
                      <div style={{fontSize:9,color:C.textMuted,marginTop:3}}>{data?.wins||0}W / {data?.total||0}T</div>
                      <div style={{marginTop:6}}><Bar value={data?.winRate||0} max={1} color={data?.winRate>=0.5?"#4a9e5c":C.red}/></div>
                    </div>
                  ))}
                </div>
                {learning.sideAnalysis?.BANKER?.winRate!=null && learning.sideAnalysis?.PLAYER?.winRate!=null && (
                  <div style={{marginTop:8,fontSize:11,color:C.textDim,textAlign:"center"}}>
                    {learning.sideAnalysis.BANKER.winRate > learning.sideAnalysis.PLAYER.winRate
                      ? <span>আপনি <span style={{color:C.red,fontFamily:"'Cinzel',serif"}}>BANKER</span> বেটে বেশি জেতেন</span>
                      : <span>আপনি <span style={{color:C.blue,fontFamily:"'Cinzel',serif"}}>PLAYER</span> বেটে বেশি জেতেন</span>}
                  </div>
                )}
              </Card>

              {/* ── Time Analysis ── */}
              <Card>
                <SectionTitle sub="কোন সময়ে bet করলে বেশি জেতেন">⏰ সময় অনুযায়ী WIN RATE</SectionTitle>
                {Object.keys(learning.timeAnalysis||{}).length === 0
                  ? <div style={{fontSize:12,color:C.textMuted}}>পর্যাপ্ত data নেই। আরও bet track করুন।</div>
                  : (
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {Object.entries(learning.timeAnalysis).sort((a,b)=>b[1].winRate-a[1].winRate).map(([slot,data])=>(
                      <div key={slot}>
                        <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                          <span style={{fontSize:11,color:C.textDim}}>{data.label}</span>
                          <div style={{display:"flex",gap:8}}>
                            <span style={{fontSize:10,color:C.textMuted}}>{data.wins}W/{data.total}T</span>
                            <span style={{fontSize:12,color:data.winRate>=0.55?"#4a9e5c":data.winRate>=0.45?C.gold:C.red,fontFamily:"'Cinzel',serif",fontWeight:700}}>{(data.winRate*100).toFixed(1)}%</span>
                          </div>
                        </div>
                        <Bar value={data.winRate} max={1} color={data.winRate>=0.55?"#4a9e5c":data.winRate>=0.45?C.gold:C.red}/>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* ── Danger Bet Analysis ── */}
              <Card>
                <SectionTitle sub="Danger signal থাকা সত্ত্বেও bet করলে কী হয়">⚠ DANGER SIGNAL BET ANALYSIS</SectionTitle>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                  {[["Danger আছে",learning.dangerAnalysis?.withDanger,"#d97706"],["Danger নেই",learning.dangerAnalysis?.withoutDanger,"#4a9e5c"]].map(([lbl,data,clr])=>(
                    <div key={lbl} style={{textAlign:"center",padding:"10px 8px",background:"rgba(10,7,3,0.6)",borderRadius:5,border:`1px solid ${clr}22`}}>
                      <div style={{fontSize:10,color:clr,marginBottom:4}}>{lbl}</div>
                      <div style={{fontSize:24,fontFamily:"'Cinzel',serif",color:data?.winRate>=0.5?"#4a9e5c":C.red,fontWeight:700}}>
                        {data?.winRate!=null?`${(data.winRate*100).toFixed(1)}%`:"—"}
                      </div>
                      <div style={{fontSize:9,color:C.textMuted,marginTop:2}}>{data?.wins||0}W / {data?.total||0}T</div>
                    </div>
                  ))}
                </div>
                {learning.dangerAnalysis?.withDanger?.winRate!=null && learning.dangerAnalysis?.withoutDanger?.winRate!=null && (
                  <div style={{marginTop:8,fontSize:11,color:C.textDim,padding:"7px 10px",background:"rgba(10,7,3,0.4)",borderRadius:4}}>
                    Danger signal থাকলে win rate {((learning.dangerAnalysis.withDanger.winRate - learning.dangerAnalysis.withoutDanger.winRate)*100).toFixed(1) > 0 ? "বেশি" : "কম"} — {Math.abs(((learning.dangerAnalysis.withDanger.winRate - learning.dangerAnalysis.withoutDanger.winRate)*100)).toFixed(1)}% পার্থক্য
                  </div>
                )}
              </Card>

              {/* ── Shoe Number Analysis ── */}
              <Card>
                <SectionTitle sub="কোন shoe নম্বরে বেশি জেতেন">🎯 SHOE NUMBER ANALYSIS</SectionTitle>
                {Object.keys(learning.shoeAnalysis||{}).length === 0
                  ? <div style={{fontSize:12,color:C.textMuted}}>পর্যাপ্ত data নেই।</div>
                  : (
                  <div style={{display:"flex",flexDirection:"column",gap:6,maxHeight:200,overflowY:"auto"}}>
                    {Object.entries(learning.shoeAnalysis).sort((a,b)=>b[1].winRate-a[1].winRate).slice(0,10).map(([shoe,data])=>(
                      <div key={shoe}>
                        <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                          <span style={{fontSize:11,color:C.textDim}}>{shoe}</span>
                          <div style={{display:"flex",gap:8}}>
                            <span style={{fontSize:9,color:C.textMuted}}>{data.wins}W/{data.total}T</span>
                            <span style={{fontSize:12,color:data.winRate>=0.55?"#4a9e5c":data.winRate>=0.45?C.gold:C.red,fontFamily:"'Cinzel',serif",fontWeight:600}}>{(data.winRate*100).toFixed(1)}%</span>
                          </div>
                        </div>
                        <Bar value={data.winRate} max={1} color={data.winRate>=0.55?"#4a9e5c":data.winRate>=0.45?C.gold:C.red}/>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <SectionTitle>RECENT BET HISTORY</SectionTitle>
                {betHistory.length===0?<div style={{fontSize:12,color:C.textMuted}}>No bets recorded.</div>:(
                  <div style={{display:"flex",flexDirection:"column",gap:4,maxHeight:260,overflowY:"auto"}}>
                    {betHistory.slice(-20).reverse().map((h,i)=>(
                      <div key={i} style={{display:"flex",gap:8,alignItems:"center",padding:"5px 8px",background:"rgba(10,7,3,0.4)",borderRadius:3,fontSize:11}}>
                        <span style={{color:h.win?"#4a9e5c":C.red,fontSize:13,width:14}}>{h.win?"✓":"✗"}</span>
                        <span style={{color:h.bet==="BANKER"?C.red:C.blue,fontFamily:"'Cinzel',serif",minWidth:48}}>{h.bet}</span>
                        <span style={{color:C.textDim}}>→</span>
                        <span style={{color:h.result==="B"?C.red:h.result==="P"?C.blue:C.green}}>{h.result==="B"?"BANKER":h.result==="P"?"PLAYER":"TIE"}</span>
                        <span style={{color:C.textMuted,fontSize:9}}>{h.pattern}</span>
                        <span style={{color:h.hadDanger?"#d97706":C.textMuted,fontSize:9}}>{h.hadDanger?"⚠":""}</span>
                        <span style={{color:C.textMuted,fontSize:9,marginLeft:"auto"}}>S:{h.score?.toFixed(0)||"—"}</span>
                        <span style={{color:h.win?"#4a9e5c":C.red,fontFamily:"'Cinzel',serif",fontSize:10}}>{h.win?"+":"-"}{h.betSize?.toFixed(0)||"—"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* ════════ DATA ════════ */}
          {activeTab==="data"&&(
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <Card>
                <SectionTitle>DATA LAYER · IMPORT / EXPORT</SectionTitle>
                <div style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:8,marginBottom:12}}>
                  {[["Total Hands",hands.length],["Current Shoe",currentShoe?.label],["All-Time Hands",allHands.length],["Data Quality",allHands.filter(h=>h.result!=="T").length>=20000?"Professional":allHands.filter(h=>h.result!=="T").length>=2000?"Useful":allHands.filter(h=>h.result!=="T").length>=100?"Building":"Insufficient"]].map(([l,v])=>(
                    <div key={l} style={{padding:"8px 10px",background:"rgba(10,7,3,0.6)",borderRadius:4,border:`1px solid ${C.border}`}}>
                      <div style={{fontSize:9,color:C.textMuted}}>{l}</div>
                      <div style={{fontSize:13,color:C.gold,fontFamily:"'Cinzel',serif"}}>{v}</div>
                    </div>
                  ))}
                </div>
                <div style={{marginBottom:10}}>
                  <div style={{fontSize:10,color:C.textMuted,marginBottom:5}}>QUICK IMPORT — paste B/P/T sequence into current shoe</div>
                  <div style={{display:"flex",gap:6}}>
                    <input value={importText} onChange={e=>setImportText(e.target.value.toUpperCase())} placeholder="e.g. BPBBTP..." style={{flex:1,padding:"8px",background:"rgba(10,7,3,0.7)",border:`1px solid ${C.border}`,borderRadius:4,color:C.text,fontSize:12,fontFamily:"monospace"}}/>
                    <button onClick={importHands} style={{padding:"8px 13px",background:"rgba(198,168,75,0.12)",border:`1px solid ${C.gold}44`,borderRadius:4,color:C.gold,fontSize:10,fontFamily:"'Cinzel',serif",cursor:"pointer"}}>IMPORT</button>
                  </div>
                  {importText&&<div style={{fontSize:10,color:C.textMuted,marginTop:3}}>{importText.replace(/[^BPT]/g,"").length} valid results</div>}
                </div>
                <button onClick={exportCSV} style={{padding:"9px 15px",background:"rgba(15,10,4,0.6)",border:`1px solid ${C.border}`,borderRadius:4,color:C.textDim,fontSize:10,fontFamily:"'Cinzel',serif",cursor:"pointer"}}>EXPORT ALL SHOES AS CSV</button>
              </Card>

              <Card>
                <SectionTitle>RECENT HAND LOG — {currentShoe?.label}</SectionTitle>
                <div style={{maxHeight:260,overflowY:"auto"}}>
                  <table style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
                    <thead><tr>{["#","Shoe","Result","Time"].map(h=><th key={h} style={{padding:"4px 7px",fontSize:9,color:C.goldDim,fontFamily:"'Cinzel',serif",textAlign:"left",borderBottom:`1px solid ${C.border}`}}>{h}</th>)}</tr></thead>
                    <tbody>
                      {hands.slice(-30).reverse().map((h,i)=>(
                        <tr key={i} style={{borderBottom:`1px solid rgba(180,140,60,0.05)`}}>
                          <td style={{padding:"4px 7px",color:C.textMuted}}>{hands.length-i}</td>
                          <td style={{padding:"4px 7px",color:C.textMuted}}>{h.shoeId}</td>
                          <td style={{padding:"4px 7px",color:h.result==="B"?C.red:h.result==="P"?C.blue:C.green,fontFamily:"'Cinzel',serif",fontWeight:700,fontSize:10}}>{h.result==="B"?"BANKER":h.result==="P"?"PLAYER":"TIE"}</td>
                          <td style={{padding:"4px 7px",color:C.textMuted,fontSize:9}}>{new Date(h.timestamp).toLocaleTimeString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!hands.length&&<div style={{textAlign:"center",padding:"20px 0",fontSize:12,color:C.textMuted}}>No hands recorded yet</div>}
                </div>
              </Card>

              <Card style={{background:"rgba(5,3,1,0.5)"}}>
                <SectionTitle>STATISTICAL DISCLAIMER</SectionTitle>
                <div style={{fontSize:11,color:C.textMuted,lineHeight:1.9}}>
                  <div>Banker: ~45.87% · Player: ~44.62% · Tie: ~9.51%</div>
                  <div>Banker house edge ~1.06% · Player house edge ~1.24%</div>
                  <div style={{marginTop:6}}>Every hand is statistically independent. No system can predict outcomes with certainty. This tool is a trend-reading aid only. Gamble responsibly.</div>
                </div>
              </Card>
            </div>
          )}

        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&family=Cinzel+Decorative:wght@400;700&family=Crimson+Text:ital,wght@0,400;0,600;1,400&display=swap');
        *{box-sizing:border-box;}
        ::-webkit-scrollbar{height:4px;width:4px;}
        ::-webkit-scrollbar-track{background:rgba(10,7,3,0.8);}
        ::-webkit-scrollbar-thumb{background:rgba(198,168,75,0.2);border-radius:2px;}
        button:focus{outline:none;}
        input:focus{outline:none;border-color:rgba(198,168,75,0.45)!important;}
      `}</style>
    </div>
  );
}
