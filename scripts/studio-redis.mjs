import {createRequire} from "node:module";
const {allowBurst}=createRequire(import.meta.url)("../lib/limits.ts");
if(process.env.VERCEL_ENV!=="preview"||!process.env.KV_REST_API_URL||!process.env.KV_REST_API_TOKEN)throw Error("Studio preview KV missing");
const key=crypto.randomUUID();
const results=await Promise.all([allowBurst("render",key,1),allowBurst("render",key,1)]);
if(results.filter(Boolean).length!==1)throw Error("Redis burst check failed");
console.log("Studio Redis verified");
