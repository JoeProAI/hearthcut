import {GetObjectCommand, S3Client} from "@aws-sdk/client-s3";
import {createHash} from "node:crypto";
import {mkdir, writeFile, readFile} from "node:fs/promises";
const path = "public/reel/pacific-drift-muse-2.mp4";
const expected = "39ac8f0cdfd7b6313755f4e91ef2ad97876dd5e7100b6f51ebae958d45bad230";
const verified = b => createHash("sha256").update(b).digest("hex") === expected;
const local = await readFile(path).catch(()=>null);
if (!local || !verified(local)) {
  const Key = process.env.STUDIO_PUBLIC_MUSE_OBJECT;
  if (!Key) throw Error("Provide the approved Pacific Drift MP4 locally or configure STUDIO_PUBLIC_MUSE_OBJECT");
  const client = new S3Client({endpoint:process.env.STUDIO_ENDPOINT,region:process.env.AWS_REGION||"auto"});
  const result = await client.send(new GetObjectCommand({Bucket:process.env.STUDIO_BUCKET, Key}));
  const bytes = await result.Body.transformToByteArray();
  if(!verified(bytes)) throw Error("Unexpected reel content. Refusing to publish.");
  await mkdir("public/reel",{recursive:true});
  await writeFile(path,bytes);
}
