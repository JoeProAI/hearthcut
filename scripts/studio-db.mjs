// Explicit, preview only migration. Do not run automatically for arbitrary builds.
import postgres from "postgres";
import {readFile} from "node:fs/promises";
if(process.env.VERCEL_ENV!=="preview" || !process.env.NEON_DATABASE_URL) throw Error("Expected the Studio preview connection.");
const sql=postgres(process.env.NEON_DATABASE_URL,{max:1,prepare:false,connect_timeout:10});
try{
 const ddl=await readFile(new URL("../ledger.sql",import.meta.url),"utf8");
 await sql.begin(async tx=>{
   await tx.unsafe(ddl).simple();
   const rows=await tx`select relname from pg_class where relnamespace='public'::regnamespace and relrowsecurity and relname in ('studio_accounts','studio_free_claims','studio_entries','studio_renders')`;
   if(rows.length!==4)throw Error("Missing tables");
   console.log("Studio schema verified",rows.length);
 });
 // A transactional smoke test leaves no synthetic users or purchases in the wallet.
 await sql.begin(async tx=>{
  const id="check:"+crypto.randomUUID();
  await tx`insert into studio_accounts(workspace,state) values(${id},'{}')`;
  const rows=await tx`select state from studio_accounts where workspace=${id} for update`;
  if(rows.length!==1)throw Error("Wallet unavailable");
  await tx`delete from studio_accounts where workspace=${id}`;
 });
 console.log("Studio wallet transaction verified");
}catch(error){
 console.error("Studio database setup failed",String(error.code||"check").slice(0,10));
 process.exitCode=1;
}finally{await sql.end()}
