"use client";

import Link from "next/link";
import type { Pulse } from "@/lib/pulse";
import { fmt } from "@/lib/format";
import { isLate, useNow, usePulse } from "./usePulse";

/** The header the public sees: the brand, the way to the app, and the network's heartbeat. */
export function PublicHeader({ initial }: { initial: Pulse | null }) {
  const pulse = usePulse(initial);
  const now = useNow();
  const late = pulse ? isLate(pulse, now) : false;
  return (
    <header className="nav">
      <div className="wrap ph-nav">
        <Link className="brand" href="/">
          <span className="glyph" aria-hidden="true">к</span>Karma Network
        </Link>
        <span className="ph-sp" />
        <a className="ph-navlink" href="https://karmaterminal.com">karmaterminal.com ↗</a>
        <span className="blockpill mono" role="status">
          <i className={`ph-beat${late ? " warn" : ""}`} aria-hidden="true" />
          <span className="ph-hide-s">{late ? "Delayed" : "Healthy"} · </span>
          <span className="num">Block {pulse ? fmt(pulse.height) : "-"}</span>
        </span>
      </div>
    </header>
  );
}
