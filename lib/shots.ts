import { quoteJob } from "./billing";
export const shots = ["Retake", "Extend", "Bridge", "RIFE", "SeedVR2", "FlashVSR"] as const;
export type Shot = (typeof shots)[number];
export function shotQuote(action: Shot, hd: boolean) {
  const finish = shots.indexOf(action) >= 3;
  const [credits, seconds, warm] =
    action === "RIFE"
      ? [1, 6.52, 0.0046]
      : action === "SeedVR2"
        ? [4, 436.47, 0.3092]
        : action === "FlashVSR"
          ? [6, 450, 0]
          : hd
            ? [3, 64.03, 0.0524]
            : [2, 43.15, 0.0353];
  const quote = quoteJob({
    stages: [finish ? (action === "RIFE" ? "rife" : "upscale") : "ltx-2.5"],
    picks: { upscale: action === "FlashVSR" ? "flashvsr" : "seedvr2-3b" },
  });
  return {
    quote: { ...quote, freeEligible: true, note: "Launch Crew eligible", credits, label: action },
    seconds,
    warm,
    finish,
  };
}
