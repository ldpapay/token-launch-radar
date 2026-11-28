// Token Radar's value model (radar-2): the sealed snapshot in, a ranked board out.
//
// A protocol is pre-token when its DefiLlama record carries no token at all: no market cap, no
// CoinGecko id, no symbol. The board ranks the clean pre-token set: every slug on the snapshot's
// watchlist, plus every other pre-token protocol that is not a wrapped, staked or bridged product
// of a token that already trades. The exclusions are the watchlist's own rule, applied to the
// whole snapshot: category Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked
// BTC or CEX; a name ending in a version marker (V2, 2.0 and the like); a name carrying a whole
// word wrapped, staked or staking; a name beginning with an exchange's name. Live-token
// protocols are never ranked: they are shown apart, at the market cap the market already gives.
//
// Implied value is one function of the snapshot's own figures, the same for every row:
//
//   implied = round( tvl_usd x categoryMultiple x growthMult x maturityMult x breadthMult )
//
//   categoryMultiple  the median market-cap / TVL of the live-token protocols in the same
//                     category, computed from this snapshot. A category with at least 5 live
//                     protocols uses its own median; 3-4 uses the mean of its median and the
//                     global median; fewer, or no category, uses the global median. The result
//                     is clamped to [0.05, 0.60], so one thin category cannot set the price.
//                     This is the market's own pricing of the category, not a hand-picked list.
//   growthMult        1 + clamp(change_7d, -60, 120) / 100 x 0.5. A protocol growing fast is
//                     worth more than a flat one at the same TVL; a shrinking one less.
//   maturityMult      0.7 + min(age_days, 1095) / 1095 x 0.5. Age is the days since DefiLlama
//                     first listed the protocol: the longer it has run with no token, the more
//                     overdue its launch. An unlisted age counts as 365 days.
//   breadthMult       1 + min(chains - 1, 4) x 0.03. A protocol live on more chains reaches
//                     more farmers; the bonus caps at four extra chains.
//
// No protocol name is ever special-cased. The dashboard recomputes every row with this same
// function and shows each multiplier, so the page and board.json always agree.

/** One protocol record: exactly the ten fields the sealed snapshot carries. */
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

/** The whole sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated in the dashboard and tunable in its sandbox. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
  multiple_floor: number;
  multiple_cap: number;
  multiple_min_live: number;
  multiple_blend_live: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.7,
  maturity_range: 0.5,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_per_chain: 0.03,
  breadth_max_chains: 4,
  multiple_floor: 0.05,
  multiple_cap: 0.6,
  multiple_min_live: 5,
  multiple_blend_live: 3,
};

export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the dashboard's Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    category_live_n: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row; the page regenerates the farm plan from it. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  category_live_n: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's value, not a model. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's comp: the median market-cap/TVL the model priced it at, and how many live
    protocols that median came from. The dashboard prints this table whole. */
export interface CategoryComp {
  category: string;
  live_n: number;
  median_ratio: number;
  multiple: number;
}

/** Everything the dashboard needs: the board, the live set, the comps and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  rows: RadarRow[];
  live: LiveRow[];
  comps: CategoryComp[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of numbers. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The watchlist rule's exclusions, as the snapshot's README states them. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol's record carries no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is a wrapped, staked or bridged product of a token that already trades. */
export function isWrappedProduct(p: SnapshotProtocol): boolean {
  return EXCLUDED_CATEGORIES.has(p.category ?? '') || VERSIONED.test(p.name) || WRAPPED_WORD.test(p.name) || EXCHANGE_PREFIX.test(p.name);
}

/** Whether a protocol may be ranked: pre-token and not a wrapped, staked or bridged product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isWrappedProduct(p);
}

/**
 * The category multiples, computed from the snapshot's live-token protocols: for each category,
 * the median market-cap/TVL of its live protocols. A thin category blends toward the global
 * median so a single outlier cannot set the price.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants): { byCategory: Map<string, { multiple: number; live_n: number; median_ratio: number }>; global: number } {
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX');
  const global = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, { multiple: number; live_n: number; median_ratio: number }>();
  const grouped = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Other';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(p.mcap_usd! / p.tvl_usd);
  }
  const clamp = (n: number) => Math.min(model.multiple_cap, Math.max(model.multiple_floor, n));
  for (const [category, ratios] of grouped) {
    const med = median(ratios);
    let multiple: number;
    if (ratios.length >= model.multiple_min_live) multiple = med;
    else if (ratios.length >= model.multiple_blend_live) multiple = (med + global) / 2;
    else multiple = global;
    byCategory.set(category, { multiple: clamp(multiple), live_n: ratios.length, median_ratio: med });
  }
  return { byCategory, global };
}

/** The four multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  multiple: number,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains);
  const breadthMult = 1 + extraChains * model.breadth_per_chain;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * breadthMult));
  return { implied, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; comps: CategoryComp[] } {
  const { byCategory, global } = categoryMultiples(snapshot, model);
  const fallback = { multiple: Math.min(model.multiple_cap, Math.max(model.multiple_floor, global)), live_n: 0, median_ratio: global };
  const chosen = snapshot.protocols.filter(isRankable);
  const scored = chosen.map((p) => {
    const comp = byCategory.get(p.category ?? 'Other') ?? fallback;
    const v = impliedValue(p, snapshot.as_of, model, comp.multiple);
    return { p, comp, v };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    token_status: 'pre-token',
    watchlist: snapshot.watchlist.includes(s.p.slug),
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      category_multiple: round4(s.comp.multiple),
      category_live_n: s.comp.live_n,
      growth_pct: s.v.growthPct,
      growth_multiplier: round4(s.v.growthMult),
      maturity_multiplier: round4(s.v.maturityMult),
      breadth_multiplier: round4(s.v.breadthMult),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
  const comps: CategoryComp[] = [...byCategory.entries()]
    .map(([category, c]) => ({ category, live_n: c.live_n, median_ratio: round4(c.median_ratio), multiple: round4(c.multiple) }))
    .sort((a, b) => b.multiple - a.multiple || (a.category < b.category ? -1 : 1));
  return { board, comps };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What one transaction costs on a protocol's main chain, from the chain's own fee level. */
function gasNote(chain: string): string {
  if (chain === 'Ethereum') return 'about $8 of gas';
  if (chain === 'Solana') return 'under $0.10 of gas';
  if (['Base', 'Arbitrum', 'Optimism', 'Polygon', 'zkSync Era', 'Linea', 'Scroll', 'Blast', 'Mode'].includes(chain)) return 'about $1 of gas';
  return 'about $2 of gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's main action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the supply position open.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield') || c.includes('farm') || c.includes('aggregator')) return `Deposit $${capital} of USDC into ${name}'s main strategy on ${chain} and keep the receipt.`;
  if (c.includes('rwa')) return `Mint $${capital} of the yield-bearing asset ${name} offers on ${chain} and hold it.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy open.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain} and keep the receipts.`;
  if (c.includes('chain')) return `Use ${name}'s own app on ${chain} with $${capital} and keep the position open.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, different qualifying action for the same category, so the wallet shows more than one signal. */
function secondActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $20 against the supply on ${name} and repay it a week later.`;
  if (c.includes('dex')) return `Swap $25 through ${name}'s main pool on ${chain} once.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield') || c.includes('farm') || c.includes('aggregator')) return `Deposit a second, smaller amount into the same ${name} vault a week later, from the same wallet.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return `Close the hedge and open one more small position on ${name} the following week.`;
  if (c.includes('staking') || c.includes('restak')) return `Add a second, smaller stake through ${name} a week later.`;
  if (c.includes('rwa')) return `Buy a second, smaller amount of the same ${name} asset a week later.`;
  if (c.includes('prediction')) return `Place one more small position on a different ${name} market.`;
  return `Make a second deposit of $25 into ${name} on ${chain} a week later, from the same wallet.`;
}

/** How the fresh wallet is funded, on the protocol's own chain: an L2 is bridged to, a
    main chain is sent to directly, and the seed phrase never leaves paper. */
function fundStepFor(p: SnapshotProtocol, capital: number, chain: string): string {
  if (['Base', 'Arbitrum', 'Optimism', 'Polygon', 'zkSync Era', 'Linea', 'Scroll', 'Blast', 'Mode'].includes(chain)) {
    return `Open a fresh wallet, write its seed phrase on paper kept offline, then bridge $${capital} of USDC from Ethereum to ${chain} with the chain's official bridge; keep this wallet only for farming.`;
  }
  return `Open a fresh wallet, write its seed phrase on paper kept offline, then send $${capital} of USDC to it on ${chain}; keep this wallet only for farming.`;
}

/** The weekly action, different for every category: a DEX is traded in, a lender borrows and
    repays, a curator's vault is topped up when its strategy moves, a prediction market is
    played once a week. The wallet shows steady, category-shaped use, not one burst. */
function weeklyActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('dex')) return `Swap $25 through a different ${name} pool on ${chain} each week, so the wallet shows repeated trading instead of one deposit.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $20 against the supply on ${name} and repay it the following week, then borrow again, so the wallet shows a live credit cycle.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield') || c.includes('farm') || c.includes('aggregator')) return `Check the ${name} vault's allocation each week and add $25 when the strategy changes, so the wallet tracks the vault instead of sitting idle.`;
  if (c.includes('rwa')) return `Claim the yield the ${name} asset accrued each week and add it back to the same position.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return `Open one small hedged position on ${name} each week and close last week's, keeping one live hedge at a time.`;
  if (c.includes('prediction')) return `Place one small position on a new ${name} market each week, and never double the stake on a market you lost.`;
  if (c.includes('staking') || c.includes('restak')) return `Add a small top-up stake through ${name} each week, so the stake grows in steps instead of one lump.`;
  if (c.includes('stable')) return `Mint or swap $25 of the stable asset through ${name} each week, from the same wallet.`;
  if (c.includes('insurance')) return `Review the ${name} cover each week and top it up by $25 before it lapses, so the policy never gaps.`;
  if (c.includes('payment')) return `Route $25 of payments through ${name} each week and keep the receipts, so the wallet shows steady use.`;
  if (c.includes('chain')) return `Use ${name}'s own app on ${chain} once a week with $25, so the wallet shows steady use.`;
  return `Repeat one qualifying action each week, such as a deposit, a swap or a vote, so the wallet shows steady use instead of one burst.`;
}

/** Where the points live, in the category's own words: a DEX pays for pools, a lender for
    supply and borrow, a vault for the vaults that pay. The claim rule never changes. */
function pointsCheckFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('dex')) return `Check ${name}'s points or fee-share page from its official site, and note which pools pay points; claim only from the link it publishes.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Check ${name}'s supply and borrow points from its official site, and note which markets pay points; claim only from the link it publishes.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield') || c.includes('farm') || c.includes('aggregator')) return `Check the ${name} vault's points dashboard from its official site, and note which vaults pay points; claim only from the link it publishes.`;
  if (c.includes('rwa')) return `Check the ${name} asset's rewards page from its official site, and note the yield already accrued; claim only from the link it publishes.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return `Check ${name}'s trading-points page from its official site, and note the volume counted so far; claim only from the link it publishes.`;
  if (c.includes('prediction')) return `Check ${name}'s rewards page from its official site, and note the markets already settled; claim only from the link it publishes.`;
  return `Check the protocol's own points or rewards page from its official site, and claim only from the link it publishes; never pay anyone to claim for you.`;
}

/** The risk to watch, in the category's own terms: impermanent loss for a DEX, the health
    factor for a lender, a strategy change for a vault, funding for a perp desk, the peg for a
    stable asset. Every plan names what would make its farmer stop adding. */
function riskFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('dex')) return `Check the pool's impermanent loss after every big price move: if the pair moved more than 20% against the deposit, shrink the position instead of adding to it.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Check the health factor on ${name} every week: if it falls below 1.5, top up collateral or repay part of the borrow before a liquidation can trigger.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield') || c.includes('farm') || c.includes('aggregator')) return `Check the ${name} vault's strategy and audit each week: if the strategy changes without notice or TVL falls 30% in a week, withdraw instead of topping up.`;
  if (c.includes('rwa')) return `Check the ${name} issuer's redemption window and backing report each week: if redemptions pause or backing is unclear, stop adding and plan the exit.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return `Check funding rates and the liquidation price on ${name} before every new position: close the hedge if funding stays above 0.1% a day.`;
  if (c.includes('prediction')) return `Cap every ${name} market at $25 and never chase a lost market: a lost stake is gone, and doubling it only doubles the loss.`;
  if (c.includes('staking') || c.includes('restak')) return `Check ${name}'s unstaking delay before you need the funds: if the delay is longer than the hold you planned, unstake early.`;
  if (c.includes('stable')) return `Check the stable asset's peg on ${name} each week: if it trades more than 2% off peg for a day, stop minting and hold the position.`;
  if (c.includes('insurance')) return `Check the ${name} policy's exclusions before every claim: a loss the policy does not cover is still your loss.`;
  return `Check the protocol's audit and TVL trend each week: if TVL falls 30% in a week, unwind in small steps instead of adding.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list:
 * the funding step follows the chain, the weekly action, the points check and the risk step
 * follow the category, and only the skeleton — fund, act, act again, repeat weekly, hold,
 * check points, watch the risk, log and exit — is shared.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasNote(chain);
  return [
    {
      text: fundStepFor(p, capital, chain),
      cost: `$${capital} of capital and ${gas} to move it`,
      time: '10 minutes to set up',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, chain),
      cost: `$20 to $25 of capital and ${gas}`,
      time: '10 minutes',
    },
    {
      text: weeklyActionFor(p, chain),
      cost: `$20 to $25 of capital and ${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity spans more than one snapshot window.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: pointsCheckFor(p),
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: riskFor(p),
      cost: 'no fee to check',
      time: '10 minutes a week',
    },
    {
      text: `Log the wallet, the dates and every transaction hash, then plan the exit: unwind in small steps and bridge back to ${chain}'s main asset.`,
      cost: 'nothing but the log',
      time: '5 minutes to log',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js; the page regenerates the farm plan from it.
    `category_multiple` here is the raw multiple, unrounded, so the page's recompute of the
    row matches board.json's implied value exactly; the board carries the rounded one. */
export function radarRow(row: BoardRow, rawMultiple: number): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    watchlist: row.watchlist,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: rawMultiple,
    category_live_n: row.model.category_live_n,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { board, comps } = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.watchlist).length;
  // The raw multiples again, so data.js carries them unrounded and the page's recompute of a
  // row equals board.json's implied value to the dollar.
  const { byCategory, global } = categoryMultiples(snapshot, model);
  const rawFallback = Math.min(model.multiple_cap, Math.max(model.multiple_floor, global));
  const rawMultiple = (row: BoardRow): number => byCategory.get(row.category ?? 'Other')?.multiple ?? rawFallback;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    rows: board.map((r) => radarRow(r, rawMultiple(r))),
    live,
    comps,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
