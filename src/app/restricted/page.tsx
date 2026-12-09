import type { Metadata } from "next";
import Link from "next/link";
import { SIGNIN_PATH } from "@/lib/access";

export const metadata: Metadata = { title: "Still restricted", robots: { index: false } };

export default function Restricted() {
  return (
    <div className="wrap page ph-restricted">
      <div className="kicker">Coming next</div>
      <h1>This area is still restricted.</h1>
      <p className="lede">The full public record of the Karma ledger is being prepared. Each part opens here as it is ready.</p>
      <div className="btns">
        <Link className="btn primary" href="/">See the network live</Link>
        <a className="btn" href={SIGNIN_PATH}>Team sign-in</a>
      </div>
    </div>
  );
}
