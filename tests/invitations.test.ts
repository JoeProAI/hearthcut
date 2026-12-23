import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validInvite, inviteDigest, allowedSample } from "../lib/invites";
import { claimInvite, crewStatus, readAccount, reserveSample, sampleBalance } from "../lib/billing-store";
import { hostedReady } from "../lib/studio-access";
import { museBody } from "../lib/openrouter";

const token = "a".repeat(48);
const digest = inviteDigest(token)!;
test("only exact private invitations from a batch of at most 25 qualify", () => {
  assert.equal(validInvite(token, digest), "crew:" + digest);
  assert.equal(validInvite(token, token), null);
  assert.equal(validInvite(token, Array(26).fill(digest).join(",")), null);
  assert.equal(validInvite("a".repeat(47), digest), null);
  assert.equal(validInvite("b".repeat(48), digest), null);
});
test("invitations are single use, do not stack and never add paid credits", async () => {
  delete process.env.NEON_DATABASE_URL;
  delete process.env.DATABASE_URL;
  process.env.HEARTHCUT_BILLING_FILE = join(mkdtempSync(join(tmpdir(), "crew-")), "state.json");
  const a = "firebase:a", b = "firebase:b", key = validInvite(token,digest)!;
  assert.equal(await claimInvite("visitor",key),false);
  assert.deepEqual(await Promise.all([claimInvite(a,key),claimInvite(b,key)]),[true,false]);
  assert.equal(await claimInvite(a, "crew:" + "b".repeat(64)),false);
  const balance = await readAccount(a);
  assert.equal(balance.credits,0);
  assert.equal(balance.starterCredits,10);
  assert.equal(balance.allowance.images,10);
  assert.equal(balance.allowance.videos,2);
  assert.equal(await crewStatus(b), null);
  assert.deepEqual(await crewStatus(a), {image:true,video:true,music:true});
  assert.equal((await reserveSample(a,"video","job",null)).ok,false);
});
test("samples use separate counters with one retry after failure", () => {
  const first = {sample:"video" as const, jobId:"first",kind:"generation" as const};
  const refund = {kind:"refund" as const, jobId:"first"};
  assert.deepEqual(sampleBalance([first]), {image:true,video:false,music:true});
  assert.equal(sampleBalance([first,refund]).video,true);
  assert.equal(sampleBalance([first,refund,{...first,jobId:"second"},{...refund,jobId:"second"}]).video,false);
});
test("text samples are bounded and both OpenRouter models are version 2", () => {
  for(const [kind,count] of [["image",1],["video",5]] as const) {
    assert.equal(allowedSample(kind,count,0),true);
    assert.equal(allowedSample(kind,count,1),false);
    assert.equal(allowedSample(kind,count+1,0),false);
    assert.equal(museBody({kind,count,prompt:"surf",size:"1024x1024",ratio:"16:9",images:[],videos:[],audios:[]}).model, "meta/muse-"+kind+"-2");
  }
  assert.equal(allowedSample("video",4,0),true);
  assert.equal(allowedSample("video",0,0),false);
});
test("invited access does not open hosted Muse to others",()=>{
  const env={ENABLE_X_CREW:"true",OPENROUTER_API_KEY:"test",DATABASE_URL:"test",STUDIO_BUCKET:"test",AWS_ACCESS_KEY_ID:"test",AWS_SECRET_ACCESS_KEY:"test"};
  assert.equal(hostedReady(false,env,true),true);
  assert.equal(hostedReady(false,env,false),false);
  assert.equal(hostedReady(false,{...env,ENABLE_X_CREW:"false"},true),false);
});
