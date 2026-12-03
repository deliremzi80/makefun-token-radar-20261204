// Token Launch Radar v2 valuation & farming plan engine (Node 22+ erasable TypeScript).
//
// Reads a frozen DefiLlama snapshot, retains 100% of the watchlist floor plus high-signal
// pre-token protocols outside the watchlist, separates live-token protocols into market
// benchmarks, and scores every pre-token protocol with a deterministic, sector-calibrated
// valuation model plus cost-and-time-aware farming steps.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface SectorSpec {
  sector: string;
  multiple: number;
}

export interface ModelConfig {
  version: string;
  default_multiple: number;
  growth_floor: number;
  growth_cap: number;
  growth_weight: number;
  chain_log_weight: number;
  chain_mult_cap: number;
  longevity_floor: number;
  longevity_range: number;
  longevity_days: number;
  unknown_age_days: number;
  sector_multiples: Record<string, SectorSpec>;
}

export const MODEL_VERSION = 'radar-2.0';

/** Max non-watchlist early protocols added beyond the watchlist floor. */
export const EARLY_LIMIT = 180;

/** Top live-token benchmarks kept apart from the pre-token ranking. */
export const LIVE_LIMIT = 40;

/**
 * Sector FDV/TVL calibration derived from DeFi fee velocity and empirical snapshot medians:
 * - Infra/Chain & Cross-Chain capture network-level monetary premiums.
 * - Perps/Derivatives/Prediction convert TVL into high fee turnover.
 * - DEXs/Liquidity carry ~0.36x median market cap / TVL.
 * - RWA/CDP/Stablecoins carry ~0.28x collateralized issuance value.
 * - Restaking/Staking carry ~0.22x validator/yield-layer multiples.
 * - Lending/Credit carry ~0.18x spread-based multiples.
 * - Yield/Basis carry ~0.16x; Risk Curators/Allocators carry ~0.12x fee-on-AUM multiples.
 */
export const SECTOR_MULTIPLES: Record<string, SectorSpec> = {
  'Chain': { sector: 'Infra & L1', multiple: 0.55 },
  'Cross Chain Bridge': { sector: 'Infra & Cross-Chain', multiple: 0.52 },
  'Bridge': { sector: 'Infra & Cross-Chain', multiple: 0.45 },
  'Canonical Bridge': { sector: 'Infra & Cross-Chain', multiple: 0.45 },
  'Derivatives': { sector: 'Perps & Derivatives', multiple: 0.48 },
  'Prediction Market': { sector: 'Perps & Derivatives', multiple: 0.48 },
  'Options': { sector: 'Perps & Derivatives', multiple: 0.44 },
  'Options Vault': { sector: 'Perps & Derivatives', multiple: 0.40 },
  'Interest Rate Derivatives': { sector: 'Perps & Derivatives', multiple: 0.42 },
  'Synthetics': { sector: 'Perps & Derivatives', multiple: 0.42 },
  'OTC Marketplace': { sector: 'Perps & Derivatives', multiple: 0.38 },
  'Dexs': { sector: 'DEX & Liquidity', multiple: 0.36 },
  'Liquidity Manager': { sector: 'DEX & Liquidity', multiple: 0.32 },
  'Indexes': { sector: 'DEX & Liquidity', multiple: 0.30 },
  'RWA': { sector: 'RWA & Stablecoins', multiple: 0.28 },
  'CDP': { sector: 'RWA & Stablecoins', multiple: 0.28 },
  'CDP Manager': { sector: 'RWA & Stablecoins', multiple: 0.26 },
  'Dual-Token Stablecoin': { sector: 'RWA & Stablecoins', multiple: 0.28 },
  'Stablecoin Issuer': { sector: 'RWA & Stablecoins', multiple: 0.28 },
  'Stablecoin Wrapper': { sector: 'RWA & Stablecoins', multiple: 0.24 },
  'Reserve Currency': { sector: 'RWA & Stablecoins', multiple: 0.25 },
  'Payments': { sector: 'RWA & Stablecoins', multiple: 0.30 },
  'Restaking': { sector: 'Restaking & BTC', multiple: 0.24 },
  'Liquid Restaking': { sector: 'Restaking & BTC', multiple: 0.22 },
  'Liquid Staking': { sector: 'Restaking & BTC', multiple: 0.20 },
  'Staking Pool': { sector: 'Restaking & BTC', multiple: 0.20 },
  'Anchor BTC': { sector: 'Restaking & BTC', multiple: 0.22 },
  'Decentralized BTC': { sector: 'Restaking & BTC', multiple: 0.24 },
  'Restaked BTC': { sector: 'Restaking & BTC', multiple: 0.20 },
  'Lending': { sector: 'Lending & Credit', multiple: 0.18 },
  'Uncollateralized Lending': { sector: 'Lending & Credit', multiple: 0.19 },
  'Collateral Markets': { sector: 'Lending & Credit', multiple: 0.18 },
  'Collateral Management': { sector: 'Lending & Credit', multiple: 0.18 },
  'Yield': { sector: 'Yield & Basis', multiple: 0.16 },
  'Yield Aggregator': { sector: 'Yield & Basis', multiple: 0.15 },
  'Basis Trading': { sector: 'Yield & Basis', multiple: 0.18 },
  'Leveraged Farming': { sector: 'Yield & Basis', multiple: 0.16 },
  'Farm': { sector: 'Yield & Basis', multiple: 0.14 },
  'Governance Incentives': { sector: 'Yield & Basis', multiple: 0.15 },
  'Risk Curators': { sector: 'Curators & Allocators', multiple: 0.12 },
  'Onchain Capital Allocator': { sector: 'Curators & Allocators', multiple: 0.12 },
  'CeDeFi': { sector: 'Curators & Allocators', multiple: 0.14 },
  'Insurance': { sector: 'Curators & Allocators', multiple: 0.16 },
  'Crypto Card Issuer': { sector: 'Curators & Allocators', multiple: 0.18 },
};

export const MODEL_CONFIG: ModelConfig = {
  version: MODEL_VERSION,
  default_multiple: 0.18,
  growth_floor: -50,
  growth_cap: 150,
  growth_weight: 0.45,
  chain_log_weight: 0.08,
  chain_mult_cap: 1.25,
  longevity_floor: 0.72,
  longevity_range: 0.38,
  longevity_days: 1095,
  unknown_age_days: 180,
  sector_multiples: SECTOR_MULTIPLES,
};

export interface FarmStep {
  action: string;
  cost: string;
  time: string;
}

export interface ValuationBreakdown {
  sector: string;
  sector_multiple: number;
  growth_pct: number;
  momentum_mult: number;
  chain_mult: number;
  longevity_mult: number;
  age_days: number | null;
  implied_value_usd: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  sector: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  tier: 'watchlist' | 'early';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    version: string;
    sector_multiple: number;
    growth_pct: number;
    momentum_mult: number;
    chain_mult: number;
    longevity_mult: number;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  sector: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  tier: 'watchlist' | 'early';
  implied_value_usd: number;
  sector_multiple: number;
  momentum_mult: number;
  chain_mult: number;
  longevity_mult: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  sector: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  mcap_tvl_ratio: number | null;
  change_7d: number | null;
  symbol: string | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConfig;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_pre_tvl_usd: number;
  total_implied_usd: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 1e2) / 1e2;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function sectorSpecFor(category: string | null, cfg: ModelConfig = MODEL_CONFIG): SectorSpec {
  if (category && Object.hasOwn(cfg.sector_multiples, category)) {
    return cfg.sector_multiples[category]!;
  }
  return { sector: category ?? 'Other DeFi', multiple: cfg.default_multiple };
}

/**
 * Pure deterministic valuation model using only snapshot metrics:
 * TVL, category sector multiple, 7d growth momentum, multi-chain breadth, and pre-token longevity.
 */
export function computeImpliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  cfg: ModelConfig = MODEL_CONFIG,
): ValuationBreakdown {
  const spec = sectorSpecFor(protocol.category, cfg);
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(cfg.growth_cap, Math.max(cfg.growth_floor, rawGrowth));
  const momentumMult = 1 + (growthPct / 100) * cfg.growth_weight;

  const chainCount = Math.max(1, protocol.chains.length);
  const chainMult = Math.min(cfg.chain_mult_cap, 1 + cfg.chain_log_weight * Math.log(chainCount));

  const ageForModel = age ?? cfg.unknown_age_days;
  const clampedAge = Math.min(Math.max(ageForModel, 0), cfg.longevity_days);
  const longevityMult = cfg.longevity_floor + (clampedAge / cfg.longevity_days) * cfg.longevity_range;

  const raw = protocol.tvl_usd * spec.multiple * momentumMult * chainMult * longevityMult;
  const implied = Math.max(1, Math.round(raw));

  return {
    sector: spec.sector,
    sector_multiple: spec.multiple,
    growth_pct: round2(growthPct),
    momentum_mult: round4(momentumMult),
    chain_mult: round4(chainMult),
    longevity_mult: round4(longevityMult),
    age_days: age,
    implied_value_usd: implied,
  };
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_RULE = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const NOISE_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/** True when DefiLlama records no token market cap, CoinGecko ID, or ticker symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** High-signal early candidates outside the watchlist: exclude CEXs, versioned clones, wrapped/staked assets, and exchange wrappers. */
export function isCleanEarlyCandidate(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && NOISE_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_RULE.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** Chain-aware gas cost heuristic so Ethereum L1 vs L2/alt-L1 estimates stay realistic. */
function chainGasProfile(chain: string): { setupGas: string; weeklyGas: string } {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return { setupGas: '$6-$12 ETH gas', weeklyGas: '$4-$8 ETH gas/wk' };
  if (c === 'bitcoin') return { setupGas: '$3-$8 BTC fee', weeklyGas: '$2-$5 BTC fee/wk' };
  if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'ton') {
    return { setupGas: 'under $0.05 gas', weeklyGas: 'under $0.05/wk' };
  }
  return { setupGas: '$0.15-$0.60 L2 gas', weeklyGas: '$0.10-$0.40/wk' };
}

function capitalForTvl(tvlUsd: number): number {
  if (tvlUsd >= 1_000_000_000) return 500;
  if (tvlUsd >= 250_000_000) return 250;
  if (tvlUsd >= 50_000_000) return 150;
  return 75;
}

function holdDaysFor(age: number | null, change7d: number | null): number {
  if (change7d !== null && change7d >= 15) return 60;
  if (age === null || age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function primaryActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('risk curator') || c.includes('allocator')) {
    return `Deposit $${capital} USDC into ${n}'s flagship curated vault on ${chain} and hold vault shares across epochs.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} USDC/ETH collateral to ${n} on ${chain} and borrow 35% LTV to earn two-sided activity.`;
  }
  if (c.includes('dex') || c.includes('liquidity manager') || c.includes('index')) {
    return `Provide $${capital} in a core pair pool on ${n} (${chain}) and route 2 weekly swaps through the pool.`;
  }
  if (c.includes('derivative') || c.includes('option') || c.includes('otc') || c.includes('synthetic')) {
    return `Deposit $${capital} USDC margin on ${n} (${chain}) and place delta-hedged maker limit orders weekly.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} USDC on ${n} (${chain}) and take hedged positions across 3 liquid binary markets.`;
  }
  if (c.includes('restak') || c.includes('staking') || c.includes('btc')) {
    return `Stake $${capital} of base collateral via ${n} on ${chain} and retain the liquid receipt token.`;
  }
  if (c.includes('rwa') || c.includes('stablecoin') || c.includes('reserve') || c.includes('payment')) {
    return `Mint or hold $${capital} of ${n}'s yield-bearing asset on ${chain} in a dedicated wallet.`;
  }
  if (c.includes('basis') || c.includes('yield') || c.includes('farm') || c.includes('governance')) {
    return `Allocate $${capital} into ${n}'s primary yield strategy on ${chain} and compound rewards bi-weekly.`;
  }
  if (c === 'chain' || c.includes('bridge')) {
    return `Bridge $${capital} USDC onto ${chain} via ${n}'s official route and execute 3 distinct on-chain actions.`;
  }
  return `Deposit $${capital} USDC into ${n}'s core pool on ${chain} and maintain an active on-chain balance.`;
}

function secondaryActionFor(p: SnapshotProtocol, capital: number, primaryChain: string): { action: string; cost: string; time: string } {
  const gas = chainGasProfile(primaryChain);
  if (p.chains.length >= 2) {
    const secondChain = p.chains[1]!;
    const secondGas = chainGasProfile(secondChain);
    const splitCap = Math.max(25, Math.round(capital * 0.25));
    return {
      action: `Mirror $${splitCap} on secondary deployment (${secondChain}) via ${p.name} to qualify for multi-chain multipliers.`,
      cost: `$${splitCap} split capital + ${secondGas.setupGas}`,
      time: '10 min setup',
    };
  }
  return {
    action: `Execute 1 recurring weekly interaction (rebalance, claim, or vote) on ${p.name} (${primaryChain}) to avoid single-tx sybil filters.`,
    cost: gas.weeklyGas,
    time: '5 min/week',
  };
}

export function formatFarmStep(step: FarmStep): string {
  let line = `${step.action} Cost: ${step.cost}. Time: ${step.time}.`;
  if (line.length > 395) line = `${line.slice(0, 391)}...`;
  if (line.length < 25) line = `${line} Verify eligibility directly on the protocol UI.`;
  return line;
}

/**
 * Generates 5 concrete, cost-and-time-aware farming steps tailored to category,
 * chains, TVL tier, age, and 7-day momentum.
 */
export function buildFarmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const primaryChain = p.chains.length > 0 ? p.chains[0]! : 'Ethereum';
  const gas = chainGasProfile(primaryChain);
  const capital = capitalForTvl(p.tvl_usd);
  const holdDays = holdDaysFor(age, p.change_7d);
  const tierLabel = p.tvl_usd >= 50_000_000 ? 'high-TVL' : 'early-stage';
  const secondary = secondaryActionFor(p, capital, primaryChain);

  return [
    {
      action: `Isolate a fresh non-custodial wallet on ${primaryChain} with $${capital} seed capital sized for ${tierLabel} pools.`,
      cost: gas.setupGas,
      time: '5 min',
    },
    {
      action: primaryActionFor(p, capital, primaryChain),
      cost: `$${capital} active capital + ${gas.setupGas}`,
      time: '15 min setup',
    },
    secondary,
    {
      action: `Maintain the position unbroken for >=${holdDays} days across multiple epoch snapshots to build time-weighted points.`,
      cost: `$${capital} locked opportunity cost`,
      time: `${holdDays} days hold`,
    },
    {
      action: `Audit accrued points on ${p.name}'s official dashboard before unwinding and log tx hashes for future claims.`,
      cost: '$0 read-only check (never pay claim fees)',
      time: '10 min/epoch',
    },
  ];
}

export function buildBoard(snapshot: Snapshot, cfg: ModelConfig = MODEL_CONFIG): BoardRow[] {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlistSet = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();

  // 100% watchlist coverage is mandatory floor
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  // High-signal pre-token candidates outside the watchlist, ordered by TVL desc
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isCleanEarlyCandidate(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_LIMIT);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({
    p,
    tier: (watchlistSet.has(p.slug) ? 'watchlist' : 'early') as 'watchlist' | 'early',
    val: computeImpliedValue(p, snapshot.as_of, cfg),
  }));

  scored.sort(
    (a, b) =>
      b.val.implied_value_usd - a.val.implied_value_usd ||
      b.p.tvl_usd - a.p.tvl_usd ||
      (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );

  return scored.map((entry, idx) => ({
    rank: idx + 1,
    slug: entry.p.slug,
    name: entry.p.name,
    category: entry.p.category,
    sector: entry.val.sector,
    chains: entry.p.chains,
    tvl_usd: entry.p.tvl_usd,
    change_7d: entry.p.change_7d,
    mcap_usd: entry.p.mcap_usd,
    listed_at: entry.p.listed_at,
    gecko_id: entry.p.gecko_id,
    symbol: entry.p.symbol,
    token_status: 'pre-token',
    tier: entry.tier,
    age_days: entry.val.age_days,
    implied_value_usd: entry.val.implied_value_usd,
    model: {
      version: cfg.version,
      sector_multiple: entry.val.sector_multiple,
      growth_pct: entry.val.growth_pct,
      momentum_mult: entry.val.momentum_mult,
      chain_mult: entry.val.chain_mult,
      longevity_mult: entry.val.longevity_mult,
    },
    farm_steps: buildFarmSteps(entry.p, entry.val.age_days).map(formatFarmStep),
  }));
}

export function buildLiveBenchmarks(snapshot: Snapshot, cfg: ModelConfig = MODEL_CONFIG): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_LIMIT)
    .map((p) => {
      const spec = sectorSpecFor(p.category, cfg);
      const ratio = p.tvl_usd > 0 && p.mcap_usd !== null ? round2(p.mcap_usd / p.tvl_usd) : null;
      return {
        slug: p.slug,
        name: p.name,
        category: p.category,
        sector: spec.sector,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        mcap_tvl_ratio: ratio,
        change_7d: p.change_7d,
        symbol: p.symbol,
      };
    });
}

export function buildRadar(snapshot: Snapshot, cfg: ModelConfig = MODEL_CONFIG): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, cfg);
  const live = buildLiveBenchmarks(snapshot, cfg);
  const earlyCount = board.filter((r) => r.tier === 'early').length;
  const totalPreTvl = board.reduce((acc, r) => acc + r.tvl_usd, 0);
  const totalImplied = board.reduce((acc, r) => acc + r.implied_value_usd, 0);

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: cfg,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: earlyCount,
    live_size: live.length,
    total_pre_tvl_usd: totalPreTvl,
    total_implied_usd: totalImplied,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      sector: r.sector,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      tier: r.tier,
      implied_value_usd: r.implied_value_usd,
      sector_multiple: r.model.sector_multiple,
      momentum_mult: r.model.momentum_mult,
      chain_mult: r.model.chain_mult,
      longevity_mult: r.model.longevity_mult,
    })),
    live,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot.json must be a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) {
    throw new SnapshotError('snapshot.json lacks a valid as_of date');
  }
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json lacks source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json lacks a positive integer floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json lacks protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json lacks watchlist slug array');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new SnapshotError(`snapshot.json protocol[${i}] is not an object`);
    }
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json protocol[${i}] lacks slug, name, or tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) {
    return `board length ${board.length} must be between 100 and 4000`;
  }
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'duplicate protocol slugs in board';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;

  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} outranks row ${i} on implied_value_usd`;
    }
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all rows share identical implied_value_usd';
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has invalid implied_value_usd ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `${r.slug} has ${r.farm_steps.length} farm_steps`;
    }
    for (const s of r.farm_steps) {
      const len = s.trim().length;
      if (len < 20 || len > 600) return `${r.slug} has farm step of ${len} trimmed chars`;
    }
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
