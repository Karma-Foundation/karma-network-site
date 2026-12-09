import type { Metadata } from "next";
import { PublicHome } from "@/components/PublicHome";
import { getPulse, type Pulse } from "@/lib/pulse";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Karma Network" },
  description: "The Karma ledger, live: every block, its signatures and the network's health, read directly from the chain.",
};

export default async function Home() {
  // The first paint carries real numbers; the page then keeps itself up to date.
  const pulse: Pulse | null = await getPulse().catch(() => null);
  return <PublicHome initial={pulse} />;
}
