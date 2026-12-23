import {gpuMicros,holdMicros} from "./pilot";
import { allowance, bundle, takeUnit, returnUnit, type Resource, type Bundle, type Offer } from "./offers";
import { CrewLimit, reserveCrew, watermarkEnabled } from "./crew";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  STARTER_CREDITS,
  decideSettlement,
  entitlementsFromPacks,
  packById,
  type Entitlements,
  type JobQuote,
  type PackId,
} from "./billing";

export interface LedgerEntry {
  id: string;
  at: string;
  watermark?: boolean;
  computeStarted?: boolean;
  sample?: Sample;
  ownerUnits?: number;
  bucket?: string;
  resource?: Resource;
  freeCost?: number;
  kind: "launch" | "refill" | "grant" | "spend" | "starter" | "refund" | "owner" | "allowance" | "generation";
  credits: number;
  packId?: PackId;
  sessionId?: string;
  jobId?: string;
  note: string;
}

interface WorkspaceAccount {
  uploads?: { bytes: number; count: number };
  invited?: boolean;
  workspaceId: string;
  credits: number;
  starterCredits: number;
  purchasedPacks: PackId[];
  bundles?: Bundle[];
  ledger: LedgerEntry[];
}

interface BillingFile {
  invites?: Record<string,string>;
  workspaces: Record<string, WorkspaceAccount>;
  sessions: Record<string, { workspaceId: string; packId: PackId; entryId: string }>;
  pending: Record<string, { workspaceId: string; packId: PackId }>;
}

export interface PublicAccount {
  workspaceId: string;
  credits: number;
  starterCredits: number;
  entitlements: Entitlements;
  allowance: ReturnType<typeof allowance>;
  ledger: LedgerEntry[];
}

const EMPTY: BillingFile = { workspaces: {}, sessions: {}, pending: {} };
let chain: Promise<void> = Promise.resolve();

function filePath(): string {
  return process.env.HEARTHCUT_BILLING_FILE || path.join(process.cwd(), "data", "billing.json");
}

function readFile(): BillingFile {
  try {
    const parsed = JSON.parse(readFileSync(filePath(), "utf8")) as Partial<BillingFile>;
    return {
      invites: parsed.invites ?? {},
      workspaces: parsed.workspaces ?? {},
      sessions: parsed.sessions ?? {},
      pending: parsed.pending ?? {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(EMPTY);
    throw error;
  }
}

function writeFile(data: BillingFile) {
  const target = filePath();
  mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data));
  renameSync(tmp, target);
}

function withLock<T>(fn: () => T): Promise<T> {
  const run = chain.then(fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function blank(workspaceId: string): WorkspaceAccount {
  return {
    workspaceId,
    credits: 0,
    starterCredits: 0,
    purchasedPacks: [],
    ledger: [],
  };
}

// Called inside the wallet transaction. A visit can replenish one standard shot, never bank a streak.
export function refillAmount(account: Pick<WorkspaceAccount, "starterCredits" | "ledger">, today: string) {
  if (account.starterCredits >= 2 || !account.ledger.some((e) => e.kind === "starter")) return 0;
  if (account.ledger.some((e) => ["starter", "launch", "refill"].includes(e.kind) && e.at.slice(0, 10) >= today))
    return 0;
  return 2 - account.starterCredits;
}
function enroll(account: WorkspaceAccount) {
  // Existing customers retain all prior balances. New verified accounts
  // receive separate, nonrenewing units instead of a fungible daily grant.
  if (account.workspaceId.startsWith("firebase:")) {
    if (!account.bundles) {
      const at = Date.now();
      account.bundles = [bundle("free","welcome",at,null)];
      account.ledger.push({id:randomBytes(8).toString("hex"),at:new Date(at).toISOString(),
        kind:"allowance",credits:0,note:"Welcome · 10 images and 2 videos"});
    }
    return;
  }
  if (process.env.ENABLE_CREW_REFILL === "true") {
    const at = new Date().toISOString();
    const credits = refillAmount(account, at.slice(0, 10));
    if (credits) {
      account.starterCredits += credits;
      account.ledger.push({
        id: randomBytes(8).toString("hex"),
        at,
        kind: "refill",
        credits,
        note: "Launch Crew daily refill",
      });
    }
  }
  if (account.ledger.some((e) => e.kind === "launch")) return;
  account.starterCredits = STARTER_CREDITS;
  account.ledger.push({
    id: randomBytes(8).toString("hex"),
    at: new Date().toISOString(),
    kind: "launch",
    credits: STARTER_CREDITS,
    note: "Free Launch Crew",
  });
}
function accountOf(data: BillingFile, workspaceId: string): WorkspaceAccount {
  const existing = data.workspaces[workspaceId];
  if (existing) return existing;
  const created = blank(workspaceId);
  data.workspaces[workspaceId] = created;
  return created;
}

export function toPublic(account: WorkspaceAccount): PublicAccount {
  const balance = allowance(account.bundles ?? []);
  const entitlements = entitlementsFromPacks(account.purchasedPacks);
  if (balance.plan==="creator" || balance.plan==="pro") {
    entitlements.fourK=entitlements.batchQueue=entitlements.watermarkFree=true;
    if(balance.plan==="pro")entitlements.priority=true;
  }
  return {
    workspaceId: account.workspaceId,
    credits: account.credits,
    starterCredits: account.starterCredits,
    entitlements,
    allowance:balance,
    ledger: account.ledger.slice(-24).reverse(),
  };
}

let db: ReturnType<typeof postgres> | undefined;
async function transact<T>(
  workspace: string,
  fn: (data: BillingFile) => T,
  session?: string,
  crewIp?: string,
): Promise<T> {
  if (!(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL)) {
    if (process.env.NODE_ENV === "production") throw new Error("Postgres is required.");
    return withLock(() => {
      const data = readFile();
      enroll(accountOf(data, workspace));
      const result = fn(data);
      writeFile(data);
      return result;
    });
  }
  db ??= postgres((process.env.NEON_DATABASE_URL || process.env.DATABASE_URL)!, { prepare: false, max: 4, idle_timeout: 3 });
  return (await db.begin(async (sql) => {
    await sql`INSERT INTO studio_accounts VALUES (${workspace},${JSON.stringify(blank(workspace))}::text::jsonb) ON CONFLICT DO NOTHING`;
    const [row] = await sql`SELECT state FROM studio_accounts WHERE workspace=${workspace} FOR UPDATE`;
    const account: WorkspaceAccount = row.state;
    const before = account.ledger.length;
    const uploads = account.uploads;
    enroll(account);
    const data: BillingFile = { workspaces: { [workspace]: account }, sessions: {}, pending: {} };
    if (session) {
      const [prior] = await sql`SELECT workspace,id,entry FROM studio_entries WHERE session_id=${session}`;
      if (prior) {
        if (prior.workspace !== workspace) throw new Error("Checkout owner mismatch");
        data.sessions[session] = { workspaceId: workspace, entryId: prior.id, packId: prior.entry.packId };
      }
    }
    const result = fn(data);
    for (const entry of account.ledger.slice(before)) {
      if (entry.freeCost || entry.kind === "starter") {
        if (!crewIp || !entry.jobId) throw new CrewLimit("Free launch budget verification required.");
        if (entry.freeCost)
          await reserveCrew(sql, workspace, crewIp, entry.jobId, entry.freeCost, !entry.sample || entry.sample === "music");
        else await reserveCrew(sql, workspace, crewIp, entry.jobId, -entry.credits);
      }
      if (entry.kind === "refund" && entry.jobId && !entry.computeStarted)
        await sql`UPDATE studio_free_claims SET refunded=true WHERE job=${entry.jobId} AND workspace=${workspace}`;
      await sql`INSERT INTO studio_entries(id,workspace,session_id,entry) VALUES(${entry.id},${workspace},${entry.sessionId ?? null},${JSON.stringify(entry)}::text::jsonb)`;
    }
    if (account.ledger.length !== before || uploads !== account.uploads)
      await sql`UPDATE studio_accounts SET state=${JSON.stringify(account)}::text::jsonb WHERE workspace=${workspace}`;
    return result;
  })) as T;
}
// Signed PUTs can be used after issuance. Keep the reservation until deletion
// can be verified, even if the client never confirms the upload.
export function reserveUpload(workspace: string, size: number) {
  return transact(workspace, (data) => {
    const account = accountOf(data, workspace);
    const { bytes, count } = account.uploads ?? { bytes: 0, count: 0 };
    if (!Number.isSafeInteger(size) || size < 1 || bytes + size > 5 * 1024 ** 3 || count >= 1000) return false;
    account.uploads = { bytes: bytes + size, count: count + 1 };
    return true;
  });
}

export function readAccount(workspaceId: string): Promise<PublicAccount> {
  return transact(workspaceId, (data) => toPublic(accountOf(data, workspaceId)));
}

export function grantPack(
  workspaceId: string,
  packId: PackId,
  sessionId: string,
): Promise<{ account: PublicAccount; replay: boolean }> {
  return transact(
    workspaceId,
    (data) => {
      const prior = data.sessions[sessionId];
      if (prior) return { account: toPublic(accountOf(data, prior.workspaceId)), replay: true };
      const pack = packById(packId);
      if (!pack) throw new Error("Unknown credit pack.");
      const account = accountOf(data, workspaceId);
      const entry: LedgerEntry = {
        id: randomBytes(8).toString("hex"),
        at: new Date().toISOString(),
        kind: "grant",
        credits: pack.credits,
        packId,
        sessionId,
        note: `${pack.name} · $${pack.priceUsd}`,
      };
      account.credits += pack.credits;
      if (!account.purchasedPacks.includes(packId)) account.purchasedPacks.push(packId);
      account.ledger.push(entry);
      data.sessions[sessionId] = { workspaceId, packId, entryId: entry.id };
      delete data.pending[sessionId];

      return { account: toPublic(account), replay: false };
    },
    sessionId,
  );
}

export function openTestCheckout(
  workspaceId: string,
  packId: PackId,
): Promise<{ sessionId: string; packId: PackId }> {
  return withLock(() => {
    const pack = packById(packId);
    if (!pack) throw new Error("Unknown credit pack.");
    const data = readFile();
    const sessionId = `cs_test_${randomBytes(8).toString("hex")}`;
    data.pending[sessionId] = { workspaceId, packId };
    accountOf(data, workspaceId);
    writeFile(data);
    return { sessionId, packId };
  });
}

export function confirmTestCheckout(
  workspaceId: string,
  sessionId: string,
): Promise<{ account: PublicAccount; replay: boolean }> {
  return withLock(() => {
    const data = readFile();
    const pending = data.pending[sessionId];
    const granted = data.sessions[sessionId];
    if (!pending && granted) {
      if (granted.workspaceId !== workspaceId) throw new Error("Checkout session belongs to another bay.");
      return { account: toPublic(accountOf(data, workspaceId)), replay: true };
    }
    if (!pending || pending.workspaceId !== workspaceId) throw new Error("Test checkout session was not found.");
    const pack = packById(pending.packId);
    if (!pack) throw new Error("Unknown credit pack.");
    const account = accountOf(data, workspaceId);
    const entry: LedgerEntry = {
      id: randomBytes(8).toString("hex"),
      at: new Date().toISOString(),
      kind: "grant",
      credits: pack.credits,
      packId: pack.id,
      sessionId,
      note: `${pack.name} · test checkout`,
    };
    account.credits += pack.credits;
    if (!account.purchasedPacks.includes(pack.id)) account.purchasedPacks.push(pack.id);
    account.ledger.push(entry);
    data.sessions[sessionId] = { workspaceId, packId: pack.id, entryId: entry.id };
    delete data.pending[sessionId];
    writeFile(data);
    return { account: toPublic(account), replay: false };
  });
}

// The same locked wallet transaction serializes internal runs. Never mutate either customer balance.
export function reserveOwnerRun(
  workspace: { id: string; owner?: boolean; person: boolean },
  jobId: string,
  label: string,
  units: number,
  expected: number,
) {
  if (
    !workspace.owner ||
    !workspace.person ||
    !workspace.id.startsWith("firebase:") ||
    expected !== 0 ||
    !Number.isSafeInteger(units) ||
    units < 1
  )
    throw Error("Owner quote mismatch");
  return transact(workspace.id, (data) => {
    const account = accountOf(data, workspace.id);
    const at = new Date().toISOString();
    const cap = Number(process.env.STUDIO_OWNER_DAILY_UNITS ?? "100");
    const used = account.ledger.reduce(
      (total, e) =>
        total + (e.kind === "owner" && e.at.slice(0, 10) === at.slice(0, 10) ? (e.ownerUnits ?? 0) : 0),
      0,
    );
    if (account.ledger.some((e) => e.jobId === jobId) || !Number.isSafeInteger(cap) || used + units > cap)
      return {
        ok: false as const,
        limited: true,
        error: "Owner limit reached or duplicate job. Check credit history.",
      };
    account.ledger.push({
      id: randomBytes(8).toString("hex"),
      at,
      jobId,
      kind: "owner",
      credits: 0,
      ownerUnits: units,
      note: "Owner access · " + label,
    });
    return { ok: true as const, watermark: false, credits: 0 };
  });
}

export function commitLiveJob(
  workspaceId: string,
  quote: JobQuote,
  jobId: string,
  expected?: number,
  crewIp?: string,
): Promise<
  | { ok: true; mode: "free" | "paid"; credits: number; watermark: boolean; replay: boolean }
  | { ok: false; error: string; limited?: boolean }
> {
  if (crewIp && !(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL))
    return Promise.resolve({ ok: false, error: "Free claims require Postgres." });
  return transact(
    workspaceId,
    (data) => {
      const account = accountOf(data, workspaceId);
      const existing = account.ledger.find(
        (entry) => entry.jobId === jobId && (entry.kind === "spend" || entry.kind === "starter"),
      );
      if (existing && !account.ledger.some((entry) => entry.jobId === jobId && entry.kind === "refund")) {
        return {
          ok: true as const,
          mode: existing.kind === "starter" ? ("free" as const) : ("paid" as const),
          credits: existing.kind === "starter" ? 0 : Math.abs(existing.credits),
          watermark: existing.watermark ?? false,
          replay: true,
        };
      }
      const decision = decideSettlement(quote, {
        credits: account.credits,
        starterCredits: crewIp ? account.starterCredits : 0,
        entitlements: entitlementsFromPacks(account.purchasedPacks),
      });
      if (!decision.ok) return decision;
      if (crewIp && decision.mode !== "free")
        return { ok: false as const, error: "Insufficient Launch Crew credits. Select paid credits to continue." };
      if (expected !== undefined && decision.credits !== expected)
        return { ok: false as const, error: "Balance changed. Review the updated quote." };
      if (decision.mode === "free") {
        account.starterCredits -= quote.credits;
        account.ledger.push({
          id: randomBytes(8).toString("hex"),
          at: new Date().toISOString(),
          kind: "starter",
          watermark: decision.watermark,
          credits: -quote.credits,
          jobId,
          note: `Launch Crew · ${quote.label}`,
        });
      } else {
        account.credits -= decision.credits;
        account.ledger.push({
          id: randomBytes(8).toString("hex"),
          at: new Date().toISOString(),
          kind: "spend",
          credits: -decision.credits,
          jobId,
          note: `${quote.label} · ${decision.credits} credits`,
        });
      }

      return {
        ok: true as const,
        mode: decision.mode,
        credits: decision.credits,
        watermark: decision.watermark,
        replay: false,
      };
    },
    undefined,
    crewIp,
  ).catch((error) => {
    if (error instanceof CrewLimit) return { ok: false as const, limited: true, error: error.message };
    throw error;
  });
}

export function refundLiveJob(workspaceId: string, jobId: string, computeStarted = false): Promise<void> {
  return transact(workspaceId, (data) => {
    const account = data.workspaces[workspaceId];
    if (!account) return;
    if (account.ledger.some((entry) => entry.jobId === jobId && entry.kind === "refund")) return;
    const generation = account.ledger.find(e=>e.jobId===jobId && e.kind==="generation");
    if (generation?.sample) {
      account.ledger.push({ id: randomBytes(8).toString("hex"), at: new Date().toISOString(),
        kind: "refund", credits: 0, jobId, computeStarted, note: "Sample failed. Check remaining access." });
      return;
    }
    if(generation?.bucket && generation.resource){
      returnUnit(account.bundles??[],generation.bucket,generation.resource);
      account.ledger.push({id:randomBytes(8).toString("hex"),at:new Date().toISOString(),kind:"refund",
        credits:0,jobId,computeStarted,note:"Returned one "+(generation.resource==="images"?"image":"video")+" to its original allowance"});
      return;
    }
    const spent = account.ledger.find(
      (entry) => entry.jobId === jobId && (entry.kind === "spend" || entry.kind === "starter"),
    );
    if (!spent) return;
    if (spent.kind === "starter") account.starterCredits += Math.abs(spent.credits);
    else account.credits += Math.abs(spent.credits);
    account.ledger.push({
      id: randomBytes(8).toString("hex"),
      at: new Date().toISOString(),
      kind: "refund",
      credits: Math.abs(spent.credits),
      jobId,
      computeStarted,
      note: computeStarted
        ? "No completed clip. Credits returned."
        : "Spot launch did not start. Credits returned.",
    });
  });
}

export function grantAllowance(workspace:string,offer:Exclude<Offer,"free">,payment:string,starts:number,ends:number|null){
  if(!workspace.startsWith("firebase:") || !payment)throw Error("Missing account or payment");
  return transact(workspace,data=>{
    const a=accountOf(data,workspace);
    if(data.sessions[payment] || a.bundles?.some(b=>b.id===payment))return false;
    const entryId=randomBytes(8).toString("hex");
    const grant=bundle(offer,payment,starts,ends);
    a.bundles!.push(grant);
    a.ledger.push({id:entryId,at:new Date().toISOString(),kind:"allowance",credits:0,sessionId:payment,
      note:offer+" · "+grant.images+" images and "+grant.videos+" videos"});
    return true;
  },payment);
}

export async function commitGeneration(workspace:string,resource:Resource,jobId:string,ip?:string|null){
  if(!workspace.startsWith("firebase:"))throw Error("Verified account required");
  try {
    return await transact(workspace,data=>{
      const a=accountOf(data,workspace);
      if(a.ledger.some(e=>e.jobId===jobId))throw new CrewLimit("Duplicate render.");
      const source=takeUnit(a.bundles!,resource);
      if(!source)return {ok:false as const,limited:false,error:"No "+resource+" left. No paid credits were used."};
      const free=source.offer==="free";
      if(free && (!ip || !(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL)))
        throw new CrewLimit("Free rendering requires a verified network and database.");
      const watermark=free && watermarkEnabled();
      a.ledger.push({id:randomBytes(8).toString("hex"),at:new Date().toISOString(),kind:"generation",credits:0,
        jobId,resource,bucket:source.id,watermark,freeCost:free?(resource==="images"?1:2):undefined,
        note:"Used one "+(resource==="images"?"image":"video")+" · "+source.offer});
      return {ok:true as const,watermark,credits:0};
    },undefined,ip??undefined);
  }catch(error){
    if(error instanceof CrewLimit)return {ok:false as const,limited:true,error:error.message};
    throw error;
  }
}

// Only confirmed clean shutdown or handoff releases the unused reservation.
// A crash, timeout or uncertain cleanup leaves the entire hold in place.
export async function settlePilot(workspace:string,job:string,action:string,elapsedMs:number) {
  if(!db || !Number.isSafeInteger(elapsedMs) || elapsedMs<0)return;
  const micros = Math.min(holdMicros,gpuMicros(Math.ceil(elapsedMs/1000)));
  await db`UPDATE studio_entries SET entry=${JSON.stringify({micros,pending:false,action,elapsedMs})}::text::jsonb
    WHERE id=${"pilot:"+job} AND workspace=${workspace} AND entry->>'pending'='true'`;
}

export type Sample = "image" | "video" | "music";

export function claimInvite(workspace: string, session: string) {
  if (!workspace.startsWith("firebase:") || !/^crew:[a-f0-9]{64}$/.test(session)) return false;
  return transact(workspace, data => {
    const a = accountOf(data, workspace);
    if (a.invited || data.invites?.[session] || data.sessions[session]) return false;
    const id = randomBytes(8).toString("hex");
    a.invited = true;
    a.starterCredits += 10;
    a.ledger.push({ id, at: new Date().toISOString(), kind: "allowance", credits: 10,
      sessionId: session, note: "X Launch Crew · 10 GPU edit credits and three samples" });
    // Postgres enforces session_id uniqueness. The local ledger uses this separate index.
    (data.invites ??= {})[session] = workspace;
    return true;
  }, session);
}

function remainingSamples(a: WorkspaceAccount) {
  return a.invited ? sampleBalance(a.ledger) : null;
}
export function sampleBalance(ledger: Pick<LedgerEntry,"sample" | "jobId" | "kind">[]) {
  const remaining = (key: Sample) => {
    const used = ledger.filter(e => e.sample === key);
    // One successful use, with at most one replacement following a failed job.
    return used.length < 2 && used.every(e => ledger.some(r => r.kind === "refund" && r.jobId === e.jobId));
  };
  return { image: remaining("image"), video: remaining("video"), music: remaining("music") };
}
export function crewStatus(workspace: string) {
  return transact(workspace, data => remainingSamples(accountOf(data, workspace)));
}
export async function reserveSample(workspace: string, key: Sample, job: string, ip: string | null) {
  if (process.env.ENABLE_X_CREW !== "true" || !workspace.startsWith("firebase:") || !ip ||
      !(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL))
    return { ok: false as const, error: "Verified Launch Crew access required." };
  try {
    return await transact(workspace, data => {
      const a = accountOf(data, workspace);
      if (!remainingSamples(a)?.[key] || a.ledger.some(e => e.jobId === job))
        return { ok: false as const, error: "Sample unavailable. No paid credits were used." };
      a.ledger.push({ id: randomBytes(8).toString("hex"), at: new Date().toISOString(), kind: "generation",
        sample: key, jobId: job, credits: 0, freeCost: key === "video" ? 5 : key === "image" ? 1 : 2,
        note: "X Launch Crew · " + key + " sample" });
      return { ok: true as const };
    }, undefined, ip);
  } catch (e) {
    if (e instanceof CrewLimit) return { ok: false as const, error: e.message, limited: true };
    throw e;
  }
}
