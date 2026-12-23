// Run privately. Only hashes go to the server. Never publish the invitation links.
import { randomBytes, createHash } from "node:crypto";
const origin = new URL(process.argv[2]);
const count = Number(process.argv[3] ?? 25);
if (origin.protocol !== "https:" || origin.username || origin.password ||
    !Number.isInteger(count) || count < 1 || count > 25) throw Error("Use HTTPS and 1 to 25 links");
const codes = Array.from({length:count}, () => randomBytes(24).toString("hex"));
console.log("STUDIO_CREW_HASHES=" + codes.map(t => createHash("sha256").update(t).digest("hex")).join(","));
for (const code of codes) console.log(origin.origin + "/#crew=" + code);
