"use client";

import dynamic from "next/dynamic";
import type { HeroBar } from "./BudgetParticles";

// WebGL only exists in the browser — load the Three.js scene client-side so it
// never runs during SSR and stays out of the initial JS chunk.
const BudgetParticles = dynamic(() => import("./BudgetParticles"), { ssr: false });

export default function HeroParticles({ bars, year }: { bars: HeroBar[]; year: string }) {
  return <BudgetParticles bars={bars} year={year} />;
}
