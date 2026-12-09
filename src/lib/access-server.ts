import { headers } from "next/headers";
import { ACCESS_HEADER } from "./access";

/** True when the proxy let this request in as the team (see src/lib/access.ts). */
export async function isTeam(): Promise<boolean> {
  return (await headers()).get(ACCESS_HEADER) === "team";
}
