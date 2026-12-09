"use client";

import { useEffect, useRef, useState } from "react";
import { SIGNIN_PATH } from "@/lib/access";
import { fmt } from "@/lib/format";
import type { Pulse, PulseEvent } from "@/lib/pulse";
import { isLate, useNow, usePulse } from "./usePulse";

const WALLET_URL = "https://t.me/karma_network_bot";
const ABOUT_URL = "https://karmaterminal.com";
const MAX_SUPPLY = 800_000_000;

function ago(iso: string, now: number | null): string {
  if (now === null) return "";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago`;
}
const clock = (iso: string) => iso.slice(11, 19);

/** A number that rolls from its previous value to the new one. */
function Rolling({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const t0 = Date.now();
    const id = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / 1200);
      setShown(start + (value - start) * (1 - Math.pow(1 - k, 3)));
      if (k >= 1) clearInterval(id);
    }, 30);
    from.current = value;
    return () => clearInterval(id);
  }, [value]);
  return <>{fmt(shown)}</>;
}

/** Lights each runner's box at the moment its signature arrived, replayed for each new block. */
function useSignatureReplay(height: number | null, delays: (number | null)[]): boolean[] {
  const [lit, setLit] = useState<boolean[]>(delays.map((d) => d !== null));
  // Keyed on the block and its delays, not the array: every refresh brings a new array with
  // the same content, and that must not cancel a replay halfway.
  const key = `${height}:${delays.join(",")}`;
  useEffect(() => {
    const ds = (key.split(":")[1] ?? "").split(",").map((d) => (d === "" ? null : Number(d)));
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ids = [setTimeout(() => setLit(ds.map((d) => calm && d !== null)), 0)];
    if (!calm) ds.forEach((d, i) => {
      if (d !== null) ids.push(setTimeout(() => setLit((l) => l.map((v, k) => v || k === i)), 300 + Math.min(d, 6) * 450));
    });
    return () => ids.forEach(clearTimeout);
  }, [key]);
  return lit;
}

function FeedLine({ e }: { e: PulseEvent }) {
  const k = e.amount === null ? null : <b className="mono">{fmt(e.amount)} к</b>;
  switch (e.kind) {
    case "block":
      return <span>Block <b className="mono">{e.height === null ? "-" : fmt(e.height)}</b> sealed{e.tx ? ` · ${e.tx} tx` : ""}</span>;
    case "stake":
      return <span>{k} staked on a Kreator</span>;
    case "unstake":
      return <span>{k} unstaked</span>;
    case "transfer":
      return <span>{k} sent</span>;
    case "reward":
      return <span>{k} paid out in rewards</span>;
    default:
      return null;
  }
}

function Slots({ names, role, lit, delays }: { names: string[]; role: string; lit: boolean[]; delays?: (number | null)[] }) {
  return (
    <div className="ph-slots">
      {names.map((n, i) => (
        <div key={`${role}${i}`} className={`ph-slot${lit[i] ? " on" : ""}`}>
          <i className="ph-dot" aria-hidden="true" />
          <span className="ph-name">{n}</span>
          <span className="ph-t mono">{role} {i + 1}</span>
          {delays && <span className="ph-t mono">{lit[i] && typeof delays[i] === "number" ? `+${delays[i]!.toFixed(1)}s` : "\u00a0"}</span>}
        </div>
      ))}
    </div>
  );
}

const RESTRICTED: [string, string][] = [
  ["The ledger", "Every block, transaction and address, searchable."],
  ["Protocol rules", "The full parameter set, the issuance schedule and how each block is split."],
  ["Wallets and custody", "The wallets the protocol controls and who can sign for them."],
  ["Governance", "How the rules change, and the log of every decision."],
  ["Runners", "Who runs the machines that seal and sign each block."],
  ["Documents", "The whitepaper, notices and the record of upgrades."],
];

export function PublicHome({ initial }: { initial: Pulse | null }) {
  const p = usePulse(initial);
  const now = useNow();
  const lit = useSignatureReplay(p?.height ?? null, (p?.signers ?? []).map((x) => x.delay));

  // Flash the newest block when it arrives.
  const lastHeight = useRef(p?.height ?? null);
  const [bumped, setBumped] = useState<number | null>(null);
  useEffect(() => {
    if (!p) return;
    if (lastHeight.current !== null && p.height !== lastHeight.current) setBumped(p.height);
    lastHeight.current = p.height;
  }, [p]);

  const late = p ? isLate(p, now) : false;
  const next = p ? Date.parse(p.intendedAt) + p.intervalSeconds * 1000 : 0;
  const left = p && now !== null ? Math.max(0, Math.round((next - now) / 1000)) : null;
  const progress = p && left !== null ? Math.min(100, 100 * (1 - left / p.intervalSeconds)) : 0;
  const signers = p?.signers.length ?? 4;

  return (
    <div className="wrap page ph">
      <section className="ph-hero">
        <div className="kicker">The Karma ledger</div>
        <h1>A rule-based ledger that issues and distributes Karma.</h1>
        <p className="lede">Karma (к) is created by a fixed protocol. A new block is sealed every ten minutes and signed before it counts. Everything below is read live from the ledger.</p>
        <div className="btns">
          <a className="btn primary" href={WALLET_URL}>Open the wallet ↗</a>
          <a className="btn" href={ABOUT_URL}>What is Karma ↗</a>
        </div>
      </section>

      <section className="section">
        <div className="kicker">Live</div>
        <h2 className="ph-h2">The network right now</h2>
        {!p ? (
          <div className="panel panel-b muted">The ledger is not answering right now. This page retries on its own.</div>
        ) : (
          <>
            <div className="panel ph-console">
              <div>
                <div className="ph-lab">Latest block</div>
                <div key={bumped ?? "first"} className={`ph-height mono${bumped === p.height ? " bump" : ""}`}>{fmt(p.height)}</div>
                <div className="muted mono ph-small">sealed {clock(p.sealedAt)} UTC{now === null ? "" : ` · ${ago(p.sealedAt, now)}`}</div>
                <div className="ph-next">
                  <span>Next block in <b className="mono">{left === null ? "-:--" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</b></span>
                  <span className="mono">{left === 0 ? "sealing…" : ""}</span>
                </div>
                <div className="ph-bar"><i style={{ width: `${progress.toFixed(2)}%` }} /></div>
                <div className="ph-health">
                  <i className={`ph-beat${late ? " warn" : ""}`} aria-hidden="true" />
                  <span>
                    <b>{late ? "Delayed" : "Healthy"}</b> · {p.runners.active} of {p.runners.total} runners online · {p.validators.active} of {p.validators.total} validators
                    {p.runners.uptimePct !== null ? ` · ${p.runners.uptimePct}% uptime, 3 days` : ""}
                  </span>
                </div>
              </div>
              <div>
                <div className="ph-cons">
                  <h3>
                    <span>Consensus on block <span className="mono">{fmt(p.height)}</span></span>
                    <span className={`ph-final${p.finalized && lit.filter(Boolean).length >= Math.min(2, p.signers.filter((x) => x.delay !== null).length) ? " on" : ""}`}>✓ Finalized</span>
                  </h3>
                  <Slots names={p.signers.map((x) => x.name)} role="Runner" lit={lit} delays={p.signers.map((x) => x.delay)} />
                  <div className="muted ph-cap">Each runner lights up when its signature arrives.</div>
                </div>
                <div className="ph-cons">
                  <h3>
                    <span>Validators</span>
                    <span className="muted mono ph-small">{fmt(p.validators.blocksKept)} blocks kept</span>
                  </h3>
                  <Slots names={p.validators.list.map((v) => v.name)} role="Validator" lit={p.validators.list.map((v) => v.active)} />
                  <div className="muted ph-cap">Independent re-checks: each validator recomputes every block and keeps a copy.</div>
                </div>
              </div>
            </div>

            <div className="panel ph-stats">
              <div><div className="ph-lab">Wallets</div><div className="ph-v mono"><Rolling value={p.wallets} /></div><div className="ph-s">people and Kreators</div></div>
              <div><div className="ph-lab">Kreators</div><div className="ph-v mono"><Rolling value={p.kreators} /></div><div className="ph-s">voted in by the community</div></div>
              <div><div className="ph-lab">Transactions</div><div className="ph-v mono"><Rolling value={p.transactions} /></div><div className="ph-s">all time</div></div>
              <div><div className="ph-lab">Issued by blocks</div><div className="ph-v mono">{p.emitted === null ? "-" : <><Rolling value={p.emitted} /> к</>}</div><div className="ph-s">of {fmt(MAX_SUPPLY)} к, fixed</div></div>
            </div>
          </>
        )}
      </section>

      {p && (
        <section className="section ph-duo">
          <div>
            <div className="kicker">Activity</div>
            <h2 className="ph-h2">Just now</h2>
            <div className="panel">
              <ul className="ph-feed">
                {p.events.length ? (
                  p.events.map((e) => (
                    <li key={`${e.kind}${e.at}${e.height ?? ""}${e.amount ?? ""}`} className={now !== null && now - Date.parse(e.at) < 15_000 ? "ph-new" : undefined}>
                      <i className={`ph-ic${e.kind === "block" ? " blk" : ""}`} aria-hidden="true" />
                      <FeedLine e={e} />
                      <span className="ph-when">{ago(e.at, now)}</span>
                    </li>
                  ))
                ) : (
                  <li className="muted">Quiet right now.</li>
                )}
              </ul>
            </div>
          </div>
          <div>
            <div className="kicker">The chain</div>
            <h2 className="ph-h2">Latest blocks</h2>
            <div className="panel ph-tw">
              <table className="ph-table">
                <thead>
                  <tr>
                    <th>Block</th>
                    <th>Sealed</th>
                    <th className="num"><span className="ph-hide-s">Transactions</span><span className="ph-show-s">Tx</span></th>
                    <th>Signed</th>
                    <th className="ph-hide-s">Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {p.blocks.map((b, i) => (
                    <tr key={b.height} className={i === 0 && bumped === b.height ? "ph-new" : undefined}>
                      <td className="mono"><b>{fmt(b.height)}</b></td>
                      <td><span className="mono">{clock(b.sealedAt)}</span> <span className="muted ph-hide-s">UTC{now === null ? "" : " · "}</span><span className="muted">{ago(b.sealedAt, now)}</span></td>
                      <td className="mono num">{b.tx ?? "-"}</td>
                      <td>
                        <span className="ph-sig" aria-label={`${b.signatures} of ${signers} signatures`}>
                          {Array.from({ length: Math.max(signers, b.signatures) }, (_, k) => <i key={k} className={k < b.signatures ? undefined : "off"} />)}
                        </span>
                      </td>
                      <td className="mono muted ph-hide-s">{b.hash}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <section className="section ph-two">
        <div>
          <div className="kicker">How it works</div>
          <h2 className="ph-h2">Three rules, in plain words</h2>
          <p className="body">The protocol has one job: issue Karma on a fixed schedule and hand it to the people who keep culture alive. Nobody can print more.</p>
        </div>
        <div className="panel ph-rows">
          <div><b>A block every ten minutes</b><span className="body">Each block issues new Karma and records every transfer and stake since the last one.</span></div>
          <div><b>Most of it goes to Kreators</b><span className="body">The largest share of every block rewards Kreators and the people who stake on them.</span></div>
          <div><b>The total is capped</b><span className="body">There will never be more than {fmt(MAX_SUPPLY)} к, and the issuance slows down over time.</span></div>
        </div>
      </section>

      <section className="section">
        <div className="kicker">Coming next</div>
        <h2 className="ph-h2">Still restricted</h2>
        <p className="body ph-intro">The full public record is being prepared. These areas open as each part is ready.</p>
        <div className="ph-locked">
          {RESTRICTED.map(([t, d]) => (
            <div key={t} className="ph-lk">
              <div className="ph-tag">🔒 Restricted</div>
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
        <p className="muted ph-small ph-team"><a href={SIGNIN_PATH}>Team sign-in</a></p>
      </section>
    </div>
  );
}
