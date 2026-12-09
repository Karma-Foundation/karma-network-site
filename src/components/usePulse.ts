"use client";

import { useEffect, useState } from "react";
import type { Pulse } from "@/lib/pulse";

export const POLL_MS = 10_000;

/*
 * One poller for the whole page, however many components read the pulse.
 */
let latest: Pulse | null = null;
const listeners = new Set<(p: Pulse) => void>();
let timer: ReturnType<typeof setInterval> | null = null;

async function tick() {
  try {
    const res = await fetch("/api/pulse", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { data?: Pulse };
    if (!json.data || typeof json.data.height !== "number") return;
    latest = json.data;
    for (const l of listeners) l(json.data);
  } catch {}
}

export function usePulse(initial: Pulse | null): Pulse | null {
  const [pulse, setPulse] = useState<Pulse | null>(latest ?? initial);
  useEffect(() => {
    listeners.add(setPulse);
    if (!timer) {
      tick();
      timer = setInterval(tick, POLL_MS);
    }
    return () => {
      listeners.delete(setPulse);
      if (!listeners.size && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  return pulse;
}

/** Re-renders every second, for countdowns and "x min ago". */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Late when no block arrived within one interval plus the grace period. */
export const isLate = (p: Pulse, now: number) => (now - Date.parse(p.sealedAt)) / 1000 > p.intervalSeconds + p.graceSeconds;
