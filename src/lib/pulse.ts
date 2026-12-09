/*
 * The public homepage's live pulse: a SMALL, whitelisted view of the chain.
 *
 * The homepage is open to everyone while the rest of the site is still restricted, so this
 * module copies only the fields the homepage shows. Signer names, pool splits, balances and
 * addresses never leave it: runners and validators are counted, not named.
 *
 * It reads the chain directly (not through the per-block snapshot in live/api.ts) because
 * the page has to notice a new block within seconds, and it keeps its own short cache so
 * any number of open homepages cost the chain one read per PULSE_TTL_MS.
 */
import { ledgerBase } from "./ledger/live/api";

export const PULSE_TTL_MS = 8_000;

export type PulseBlock = { height: number; sealedAt: string; tx: number | null; signatures: number; hash: string };
export type PulseEvent = { kind: "block" | "stake" | "unstake" | "transfer" | "reward" | "other"; amount: number | null; height: number | null; tx: number | null; at: string };
export type Pulse = {
  height: number;
  sealedAt: string;
  intendedAt: string;
  intervalSeconds: number;
  graceSeconds: number;
  /** The runners, in fixed order, each with the seconds after the block's scheduled time at which its signature arrived (null: not signed). */
  signers: { name: string; delay: number | null }[];
  finalized: boolean;
  runners: { total: number; active: number; uptimePct: number | null };
  /** The validators, in fixed order; active when that machine signed one of the last few blocks. */
  validators: { total: number; active: number; blocksKept: number; list: { name: string; active: boolean }[] };
  wallets: number;
  kreators: number;
  transactions: number;
  emitted: number | null;
  blocks: PulseBlock[];
  events: PulseEvent[];
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" ? (x as Obj) : {});
const num = (x: unknown): number | null => {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const str = (x: unknown): string => (typeof x === "string" ? x : "");
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const ms = (iso: string) => Date.parse(iso);

/*
 * The runners' public names. The chain signs as "<kind>-<n>"; only the number is used here, so
 * runner n is always shown under the same name. The block's own protocol seal is not a runner.
 */
export const RUNNER_NAMES = ["Samsara", "Merkle Moon", "Quorum Queen", "Default World"];
export const VALIDATOR_NAMES = ["Ripple", "Artisimo", "Mecenas", "Thank You Node"];
/** A validator counts as active when it signed one of this many latest blocks (quorum lets one runner sit a block out). */
export const VALIDATOR_RECENT_BLOCKS = 3;
const runnerIndex = (signerId: string): number | null => {
  const m = /^[a-z]+-(\d+)$/.exec(signerId);
  return m ? Number(m[1]) - 1 : null;
};
const runnerSignatures = (sigs: unknown[]) => sigs.map((x) => runnerIndex(str(obj(x).signer_id))).filter((i): i is number => i !== null);

const KINDS: Record<string, PulseEvent["kind"]> = { block_sealed: "block", stake: "stake", unstake: "unstake", transfer: "transfer", reward: "reward" };

/** Raw chain answers in, the whitelisted pulse out. Pure, so it is tested without a network. */
export function shapePulse(raw: { overview: unknown; blocks: unknown; transactions: unknown; latest: unknown; supply: unknown; validators?: unknown }): Pulse {
  const o = obj(obj(raw.overview).data);
  const chain = obj(o.chain);
  const lb = obj(chain.latest_block);
  const ops = obj(o.operators);
  const run = obj(ops.runners);
  const val = obj(ops.validators);
  const blocksIn = arr(obj(raw.blocks).data).map(obj);

  // The overview is cached upstream for up to a minute; the block list is fresher.
  const top = blocksIn[0];
  const listHeight = num(top?.block_number) ?? -1;
  const ovHeight = num(lb.height) ?? -1;
  const height = Math.max(listHeight, ovHeight);
  const sealedAt = listHeight >= ovHeight && top ? str(top.created_at) : str(lb.sealed_at);
  const intendedAt = listHeight >= ovHeight && top ? str(top.intended_time) || sealedAt : sealedAt;

  // Transactions per block, for blocks the latest-transactions page fully covers.
  const txs = arr(obj(raw.transactions).data).map(obj).map((t) => num(t.block_number)).filter((n): n is number => n !== null);
  const low = txs.length ? Math.min(...txs) : Infinity;
  const perBlock = new Map<number, number>();
  for (const n of txs) perBlock.set(n, (perBlock.get(n) ?? 0) + 1);
  const txOf = (n: number) => (n > low ? perBlock.get(n) ?? 0 : null);

  const blocks: PulseBlock[] = blocksIn.slice(0, 8).map((b) => {
    const n = num(b.block_number) ?? 0;
    const hash = str(b.block_hash);
    return { height: n, sealedAt: str(b.created_at), tx: txOf(n), signatures: runnerSignatures(arr(b.signatures)).length, hash: hash ? `${hash.slice(0, 8)}…${hash.slice(-4)}` : "" };
  });

  const latest = obj(obj(raw.latest).data);
  const latestBlock = obj(latest.block);
  const base = ms(str(latestBlock.intended_time) || str(latestBlock.created_at));
  const delays = new Map<number, number>();
  for (const x of arr(latest.signatures)) {
    const i = runnerIndex(str(obj(x).signer_id));
    const d = (ms(str(obj(x).created_at)) - base) / 1000;
    if (i !== null && i >= 0 && Number.isFinite(d)) delays.set(i, Math.max(0, Math.round(d * 10) / 10));
  }
  const count = Math.max(RUNNER_NAMES.length, num(run.total) ?? 0, ...[...delays.keys()].map((i) => i + 1));
  const signers = Array.from({ length: count }, (_, i) => ({ name: RUNNER_NAMES[i] ?? `Runner ${i + 1}`, delay: delays.get(i) ?? null }));

  const events: PulseEvent[] = arr(obj(o.recent_events).items)
    .map(obj)
    .map((e) => ({ kind: KINDS[str(e.type)] ?? "other", amount: num(e.amount), height: num(e.height), tx: num(e.tx_count), at: str(e.at) }))
    .filter((e) => e.kind !== "other");
  if (listHeight > ovHeight && top) events.unshift({ kind: "block", amount: null, height: listHeight, tx: txOf(listHeight), at: sealedAt });

  // Validators: one record per signing key; a machine may have several keys over time.
  const lastSigned = new Map<number, number>();
  for (const v of arr(obj(raw.validators).data).map(obj)) {
    const i = runnerIndex(str(v.signer_id));
    const b = num(v.last_signed_block);
    if (i !== null && i >= 0 && b !== null) lastSigned.set(i, Math.max(lastSigned.get(i) ?? -1, b));
  }
  const vCount = Math.max(VALIDATOR_NAMES.length, num(val.total) ?? 0, ...[...lastSigned.keys()].map((i) => i + 1));
  const vList = Array.from({ length: vCount }, (_, i) => ({
    name: VALIDATOR_NAMES[i] ?? `Validator ${i + 1}`,
    active: (lastSigned.get(i) ?? -Infinity) > height - VALIDATOR_RECENT_BLOCKS,
  }));
  const vKnown = lastSigned.size > 0;

  const wallets = obj(o.wallets);
  const sup = obj(obj(raw.supply).data);
  return {
    height,
    sealedAt,
    intendedAt,
    intervalSeconds: num(chain.block_interval_seconds) ?? 600,
    graceSeconds: num(chain.status_grace_seconds) ?? 90,
    signers,
    finalized: str(latestBlock.status) === "finalized",
    runners: { total: num(run.total) ?? 0, active: num(run.active) ?? 0, uptimePct: num(run.uptime_pct_3d) },
    validators: vKnown
      ? { total: vCount, active: vList.filter((v) => v.active).length, blocksKept: num(val.blocks_archived) ?? 0, list: vList }
      : {
          total: num(val.total) ?? 0,
          active: num(val.active) ?? 0,
          blocksKept: num(val.blocks_archived) ?? 0,
          list: Array.from({ length: num(val.total) ?? 0 }, (_, i) => ({ name: VALIDATOR_NAMES[i] ?? `Validator ${i + 1}`, active: i < (num(val.active) ?? 0) })),
        },
    wallets: num(wallets.total) ?? 0,
    kreators: num(wallets.kreators) ?? 0,
    transactions: num(obj(o.transactions).all_time) ?? 0,
    emitted: num(sup.total_emitted),
    blocks,
    events: events.slice(0, 7),
  };
}

async function read(path: string): Promise<unknown> {
  const res = await fetch(ledgerBase() + path, { cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`ledger ${path} answered ${res.status}`);
  return res.json();
}

let cached: { at: number; value: Promise<Pulse> } | null = null;

async function load(): Promise<Pulse> {
  const [overview, blocks, transactions, supply, validators] = await Promise.all([read("/network/overview"), read("/blocks?limit=8"), read("/transactions?limit=200"), read("/supply").catch(() => null), read("/validators").catch(() => null)]);
  const first = obj(arr(obj(blocks).data)[0]);
  const h = num(first.block_number) ?? num(obj(obj(obj(obj(overview).data).chain).latest_block).height);
  const latest = h === null ? null : await read(`/blocks/${h}`).catch(() => null);
  return shapePulse({ overview, blocks, transactions, latest, supply, validators });
}

/** The pulse, shared by every caller for PULSE_TTL_MS. A failed read is not cached. */
export function getPulse(now: number = Date.now()): Promise<Pulse> {
  if (cached && now - cached.at < PULSE_TTL_MS) return cached.value;
  const value = load();
  cached = { at: now, value };
  value.catch(() => {
    if (cached?.value === value) cached = null;
  });
  return value;
}
