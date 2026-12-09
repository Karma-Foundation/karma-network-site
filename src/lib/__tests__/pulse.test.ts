import { describe, expect, it } from "vitest";
import { shapePulse } from "../pulse";

const ADDR = "7593e79c29e99febdce60fedca9c3b7654b14c165cfc13ce7d06a83f2bd25be3";
const sig = (signer_id: string, created_at: string) => ({ signer_id, signature: "c2ln", public_key: "a2V5", created_at });
const block = (n: number, at: string) => ({
  block_number: n,
  created_at: at,
  intended_time: at.replace(/\.\d+Z$/, ".000Z"),
  block_hash: "980a8c9a582bea7cdf093e4807d194208e368a23da25e1aec6ba3b6a04d35d79",
  foundation_amount: "4.800",
  builders_amount: "3.200",
  proposer_id: "foundation-4",
  status: "finalized",
  signatures: [sig("protocol", at), sig("foundation-2", at), sig("foundation-3", at), sig("foundation-4", at)],
});

const raw = () => ({
  overview: {
    data: {
      chain: { latest_block: { height: 100, sealed_at: "2026-12-09T12:00:00.300Z", signatures: 4, signers_total: 4 }, block_interval_seconds: 600, status_grace_seconds: 90 },
      operators: { runners: { total: 4, active: 3, uptime_pct_3d: 100 }, validators: { total: 4, active: 4, blocks_archived: 100 } },
      wallets: { total: 1447, kreators: 964, kreators_claimed: 99 },
      foundation_staking: { wallets: 200, held: 388466 },
      supply: { community_held: 573527 },
      transactions: { all_time: 21756 },
      recent_events: {
        items: [
          { type: "stake", amount: 23, to_kreator: true, at: "2026-12-09T12:00:03.000Z", address: ADDR },
          { type: "block_sealed", height: 100, tx_count: 1, at: "2026-12-09T12:00:00.300Z" },
          { type: "pool_payout", amount: 9, at: "2026-12-09T11:59:00.000Z", pool: "foundation" },
        ],
      },
    },
  },
  blocks: { data: [block(101, "2026-12-09T12:10:00.500Z"), block(100, "2026-12-09T12:00:00.300Z"), block(99, "2026-12-09T11:50:00.100Z")] },
  transactions: { data: [{ block_number: 101, sender_address: ADDR }, { block_number: 101 }, { block_number: 100 }, { block_number: 98 }, { block_number: null }] },
  latest: {
    data: {
      block: { intended_time: "2026-12-09T12:10:00.000Z", created_at: "2026-12-09T12:10:00.500Z", status: "finalized" },
      signatures: [sig("foundation-3", "2026-12-09T12:10:03.700Z"), sig("protocol", "2026-12-09T12:10:00.500Z"), sig("foundation-2", "2026-12-09T12:10:01.450Z")],
    },
  },
  supply: { data: { total_emitted: "1622200.000", total_allocation: "80000000.000", unreleased_pre_mine: "71495890.690" } },
});

describe("public pulse", () => {
  it("carries no signer name, pool, address, hash in full or other withheld figure", () => {
    const out = JSON.stringify(shapePulse(raw()));
    for (const banned of ["foundation", "protocol", "builders", "signer_id", "proposer", ADDR, "980a8c9a582bea7c", "388466", "573527", "80000000", "71495890", "kreators_claimed", "pool"]) {
      expect(out).not.toContain(banned);
    }
  });

  it("takes the newer of the overview and the block list as the tip, and announces it", () => {
    const p = shapePulse(raw());
    expect(p.height).toBe(101);
    expect(p.sealedAt).toBe("2026-12-09T12:10:00.500Z");
    expect(p.intendedAt).toBe("2026-12-09T12:10:00.000Z");
    expect(p.events[0]).toMatchObject({ kind: "block", height: 101, tx: 2 });
  });

  it("counts transactions only for blocks the page fully covers", () => {
    const p = shapePulse(raw());
    expect(p.blocks.map((b) => [b.height, b.tx, b.signatures])).toEqual([[101, 2, 3], [100, 1, 3], [99, 0, 3]]);
    expect(p.blocks[0]?.hash).toBe("980a8c9a…5d79");
  });

  it("names each runner by its number and times its signature from the block's scheduled time", () => {
    expect(shapePulse(raw()).signers).toEqual([
      { name: "Samsara", delay: null },
      { name: "Merkle Moon", delay: 1.5 },
      { name: "Quorum Queen", delay: 3.7 },
      { name: "Default World", delay: null },
    ]);
  });

  it("names each validator and lights it when its machine signed one of the last blocks", () => {
    const r = raw();
    const validators = {
      data: [
        { signer_id: "foundation-1", public_key: "a2V5", last_signed_block: 101 },
        { signer_id: "foundation-2", public_key: "a2V5", last_signed_block: 99 },
        { signer_id: "foundation-3", public_key: "a2V5", last_signed_block: 90 },
        { signer_id: "foundation-3", public_key: "b2V5", last_signed_block: 100 },
        { signer_id: "foundation-4", public_key: "a2V5", last_signed_block: 98 },
      ],
    };
    const p = shapePulse({ ...r, validators });
    expect(p.validators.list).toEqual([
      { name: "Ripple", active: true },
      { name: "Artisimo", active: true },
      { name: "Mecenas", active: true },
      { name: "Thank You Node", active: false },
    ]);
    expect(p.validators.active).toBe(3);
    expect(JSON.stringify(p)).not.toContain("foundation");
  });

  it("does not count the protocol seal as a runner signature", () => {
    expect(shapePulse(raw()).blocks.every((b) => b.signatures === 3)).toBe(true);
  });

  it("drops event types it does not know", () => {
    expect(shapePulse(raw()).events.map((e) => e.kind)).toEqual(["block", "stake", "block"]);
  });

  it("survives an empty answer", () => {
    const p = shapePulse({ overview: {}, blocks: {}, transactions: {}, latest: null, supply: null });
    expect(p.blocks).toEqual([]);
    expect(p.emitted).toBeNull();
  });
});
