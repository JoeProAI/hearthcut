import {createHash} from "node:crypto";
import {mkdir, mkdtemp, rm, readFile, writeFile, chmod} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";

// Only these four approved Muse outputs may be published.
const shots = [
  ['cape','5ff757359789256b642aef5afbd5f2fb445343f475f0336d88431ab9317efc79'],
  ['steps','b87a5f245558aeaec4aca61140d2f1ab8ef01328a703ce8104dc4de922cfd13a'],
  ['wave','39ac8f0cdfd7b6313755f4e91ef2ad97876dd5e7100b6f51ebae958d45bad230'],
  ['after','f8f876c3b900d3a2bacd0ba5167c6468e637c3880f13a861fbd9dfd7fd4d111f'],
];
const temp = await mkdtemp(join(tmpdir(),"pacific-"));
const local = process.env.STUDIO_REEL_SOURCE_DIR;
const out = "public/reel/pacific-drift";
try {
  let get;
  if (local) get = name => readFile(join(local,name+".mp4"));
  else {
    const {S3Client,GetObjectCommand} = await import("@aws-sdk/client-s3");
    const keys = JSON.parse(process.env.STUDIO_REEL_SOURCES_V2 || "[]");
    if(keys.length!==3 || !process.env.STUDIO_PUBLIC_MUSE_OBJECT) throw Error("Provide STUDIO_REEL_SOURCE_DIR or configure both Muse reel variables");
    keys.splice(2,0,process.env.STUDIO_PUBLIC_MUSE_OBJECT);
    const client = new S3Client({endpoint:process.env.STUDIO_ENDPOINT,region:process.env.AWS_REGION||"auto"});
    get = async (_,i) => (await client.send(new GetObjectCommand({Bucket:process.env.STUDIO_BUCKET,Key:keys[i]}))).Body.transformToByteArray();
  }
  const inputs = await Promise.all(shots.map(async ([name,hash],i)=>{
    const bytes = await get(name,i);
    if(createHash("sha256").update(bytes).digest("hex")!==hash) throw Error("Unexpected source for "+name);
    const file = join(temp,name+".mp4");
    await writeFile(file,bytes);
    return file;
  }));
  let ff = "ffmpeg";
  try {execFileSync(ff,["-version"])} catch {
    if(process.platform!=="linux" || process.arch!=="x64") throw Error("Install FFmpeg with x264");
    execFileSync("npm",["install","--prefix",temp,"--no-audit","--no-fund","--ignore-scripts","--no-save","@ffmpeg-installer/linux-x64@4.1.0"]);
    ff = join(temp,"node_modules/@ffmpeg-installer/linux-x64/ffmpeg");
    await chmod(ff,0o755);
  }
  const run = (...args) => execFileSync(ff,["-loglevel","error","-y",...args],{stdio:"inherit"});
  await mkdir("public/reel",{recursive:true});
  const graph = shots.flatMap((_,i)=>[
    '['+i+':v]trim=end_frame=72,setpts=PTS-STARTPTS[v'+i+']',
    '['+i+':a]atrim=end='+[3.15,3.3,3.3,3.15][i]+',asetpts=PTS-STARTPTS,volume='+[-3,3,-4,2][i]+'dB[a'+i+']'
  ]).concat([
    "[v0][v1][v2][v3]concat=n=4:v=1:a=0[v]",
    "[a0][a1]acrossfade=d=0.3[ab]",
    "[ab][a2]acrossfade=d=0.3[abc]",
    "[abc][a3]acrossfade=d=0.3,afade=in:d=0.08,afade=out:st=11.65:d=0.35[a]"
  ]).join(";");
  const encode=["-threads","4","-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-g","72","-movflags","+faststart"];
  run(...inputs.flatMap(file=>["-i",file]),"-filter_complex",graph,"-map","[v]","-map","[a]",...encode,"-crf","20","-c:a","aac","-b:a","160k",out+"-12.mp4");
  run("-i",out+"-12.mp4","-vf","scale=864:486",...encode,"-crf","25","-c:a","copy",out+"-preview.mp4");
  run("-i",out+"-12.mp4","-frames:v","1","-vf","scale=960:540","-q:v","4",out+"-poster.jpg");
} finally {await rm(temp,{recursive:true,force:true})}
