import { guard, ok } from "@/lib/api";
import { getPulse } from "@/lib/pulse";

export const dynamic = "force-dynamic";

/** The public homepage's live figures. Open to everyone; see src/lib/pulse.ts for what it may carry. */
export const GET = () => guard(async () => ok(await getPulse()));
