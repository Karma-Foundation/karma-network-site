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

/**
 * The current time, re-read every second for countdowns and "x min ago". It is null until the
 * page runs in the browser, so the server and the first browser render print the same text.
 */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return now;
}

/** Late when no block arrived within one interval plus the grace period. */
export const isLate = (p: Pulse, now: number | null) => now !== null && (now - Date.parse(p.sealedAt)) / 1000 > p.intervalSeconds + p.graceSeconds;
