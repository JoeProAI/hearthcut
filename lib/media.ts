import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHash } from "node:crypto";
export const hash = (id: string) => createHash("sha256").update(id).digest("hex");
export function storage(id: string) {
  const Bucket = process.env.STUDIO_BUCKET;
  if (!Bucket) throw Error("Storage unavailable");
  const client = new S3Client({
    endpoint: process.env.STUDIO_ENDPOINT,
    region: process.env.AWS_REGION || "auto",
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  function object(name: string) {
    if (!/^[a-f0-9-]{36}\.(mp4|webm|mov|jpg|png|webp|mp3|wav|m4a)$/.test(name)) throw Error("Invalid media");
    return { Bucket, Key: hash(id) + "/" + name };
  }
  return {
    get: (name: string) => getSignedUrl(client, new GetObjectCommand(object(name)), { expiresIn: 3600 }),
    put: (name: string, size?: number) =>
      getSignedUrl(client, new PutObjectCommand({ ...object(name), ContentLength: size, IfNoneMatch: "*" }), {
        expiresIn: 1800,
        unhoistableHeaders: new Set(["if-none-match"]),
      }),
    completed: async (name: string) => {
      try { return !!(await client.send(new HeadObjectCommand(object(name)))).ContentLength; }
      catch (e) { if ((e as { $metadata?: {httpStatusCode?:number} }).$metadata?.httpStatusCode===404) return false; throw e; }
    },
    exists: async (name: string, maxBytes = Infinity) => {
      try {
        const size = (await client.send(new HeadObjectCommand(object(name)))).ContentLength;
        return !!size && size <= maxBytes;
      } catch {
        return false;
      }
    },
    async save(bytes: Buffer, type: "mp4" | "png") {
      const name = crypto.randomUUID() + "." + type;
      await client.send(
        new PutObjectCommand({ ...object(name), Body: bytes, ContentType: type === "mp4" ? "video/mp4" : "image/png" }),
      );
      return this.get(name);
    },
    async saveNamed(name: string, bytes: Buffer, contentType: string) {
      await client.send(new PutObjectCommand({ ...object(name), Body: bytes, ContentType: contentType }));
      return name;
    },
    async read(name: string) {
      const response = await client.send(new GetObjectCommand(object(name)));
      const bytes = await response.Body?.transformToByteArray();
      if (!bytes?.byteLength) throw Error("Empty media object");
      return Buffer.from(bytes);
    },
    async delete(name: string) {
      await client.send(new DeleteObjectCommand(object(name)));
    },
  };
}
