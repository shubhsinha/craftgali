import { AwsClient } from "aws4fetch";
import { env } from "./env";

/**
 * Where picture bytes live.
 *
 * Cloudflare R2 when it is configured, which is production. Postgres `bytea`
 * otherwise, which is a laptop with nothing but a database. Every row records
 * which: `storage_key` set means the bytes are in the bucket, `bytes` set
 * means they are in the row. The media route serves either, so a database
 * half-way through `npm run media:move` still renders every picture.
 *
 * R2 speaks the S3 API. aws4fetch signs a plain fetch, which is all this needs
 * and a fraction of the AWS SDK.
 */

const r2 = env.r2
  ? {
      client: new AwsClient({
        accessKeyId: env.r2.accessKeyId,
        secretAccessKey: env.r2.secretAccessKey,
        service: "s3",
        region: "auto",
      }),
      base: `${env.r2.endpoint}/${env.r2.bucket}`,
    }
  : null;

export const objectStorage = Boolean(r2);

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

/** `photos/<id>.jpg` — the id is the row's, so a key never needs a lookup to explain it. */
export function keyFor(prefix: "photos" | "media", id: string, contentType: string) {
  return `${prefix}/${id}.${EXTENSIONS[contentType] ?? "bin"}`;
}

export async function putObject(key: string, bytes: Uint8Array, contentType: string) {
  if (!r2) throw new Error("putObject called without R2 configured.");
  const response = await r2.client.fetch(`${r2.base}/${key}`, {
    method: "PUT",
    body: bytes,
    headers: {
      "content-type": contentType,
      /* Immutable per key: a new picture is a new row, a new id, a new key. */
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
  if (!response.ok) throw new Error(`R2 PUT ${key}: ${response.status} ${await response.text()}`);
}

/** Best effort. An orphaned object costs a fraction of a paisa; a failed request costs a user. */
export async function deleteObject(key: string) {
  if (!r2) return;
  try {
    const response = await r2.client.fetch(`${r2.base}/${key}`, { method: "DELETE" });
    if (!response.ok && response.status !== 404) console.error(`R2 DELETE ${key}: ${response.status}`);
  } catch (error) {
    console.error(`R2 DELETE ${key}:`, (error as Error).message);
  }
}

/** The object's body as a stream, for when there is no public bucket URL to redirect to. */
export async function getObject(key: string) {
  if (!r2) return null;
  const response = await r2.client.fetch(`${r2.base}/${key}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`R2 GET ${key}: ${response.status}`);
  return response;
}

/** Where the browser can fetch a key without coming through the API, if anywhere. */
export function publicUrl(key: string) {
  return env.mediaPublicUrl ? `${env.mediaPublicUrl}/${key}` : null;
}
