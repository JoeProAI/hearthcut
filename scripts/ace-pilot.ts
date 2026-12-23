import { renderMusic } from "../lib/ace";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
async function main() {
  if (process.env.VERCEL_ENV !== "preview" || process.argv[2] !== "--once") throw Error("pilot disabled");
  const token = process.argv[3];
  if (!/^[a-z0-9]{8,20}$/.test(token ?? "")) throw Error("invalid pilot id");
  const client = new S3Client({
    endpoint: process.env.STUDIO_ENDPOINT,
    region: process.env.AWS_REGION || "auto",
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.STUDIO_BUCKET,
      Key: "music-pilot/" + token,
      IfNoneMatch: "*",
      Body: "reserved",
    }),
  );
  console.log("ACE_PILOT reserved");
  const result = await renderMusic("music-pilot", {
    prompt:
      "Moody downtempo electronic beat, dusty electric piano chords, rounded sub bass, syncopated snare, dramatic break into a bright finish",
    lyrics: "",
    bpm: 96,
    seconds: 12,
  });
  console.log("ACE_PILOT verified", result.name, result.renderSec, result.elapsedMs);
}
main().catch((e) => {
  const message = String(e?.message);
  const diagnostic=message.match(/ACE_STAGE ([\s\S]{1,1250})ACE_FAILED/);
  if(diagnostic)console.log("ACE_STAGE",diagnostic[1].replace(/\s+/g," "));
  const safe = message.match(
    /(?:ACE_FAILED \w+|(?:HTTP|status code) \d+|[a-zA-Z]+Error|[a-zA-Z]+Exception|(?:No |Missing )score|CUDA out of memory|not found|Unauthorized|[Pp]reempted|Forbidden|[Tt]imeout|[Tt]imed out|[a-zA-Z]+ is not configured|exceeds the|pip failed|ModuleNotFoundError)/g,
  );
  console.error(
    "ACE_PILOT failed",
    e?.name,
    e?.status ?? e?.$metadata?.httpStatusCode,
    safe?.slice(-5).join(" "),
  );
  process.exitCode = 1;
});
