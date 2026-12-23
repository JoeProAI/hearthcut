import { economics } from "../lib/pilot";
import { offers, type Offer } from "../lib/offers";
const args = process.argv.slice(2).map(Number);
if (args.length !== 3 || !args.every((n) => Number.isFinite(n) && n > 0))
  throw Error("Supply measured USD per image, per video, and other costs per account.");
const [image, video, other] = args;
const rows = (Object.keys(offers) as Offer[]).map((id) => {
  const { cost, contribution, margin, passes } = economics(id, image, video, other);
  if (id !== "free" && !passes) process.exitCode = 1;
  return {
    plan: id,
    cost: cost.toFixed(4),
    contribution: contribution.toFixed(4),
    margin: margin === null ? "n/a" : (margin * 100).toFixed(2) + "%",
    status: id === "free" ? "pilot" : passes ? "pass" : "hold",
  };
});
console.table(rows);
