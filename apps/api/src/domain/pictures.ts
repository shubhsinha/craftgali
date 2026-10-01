import { randomUUID } from "node:crypto";
import { deleteObject, keyFor, objectStorage, putObject } from "../storage";

/**
 * An uploaded picture, ready to be written as a row.
 *
 * The id is minted here rather than by Postgres because the bucket key is
 * built from it, and the object has to be in the bucket before the row that
 * points at it is committed — a row pointing at nothing is a broken image,
 * an object nobody points at is merely litter.
 */
export interface PreparedPicture {
  id: string;
  contentType: string;
  /** Set when the bytes went to the bucket. */
  storageKey: string | null;
  /** Set when there is no bucket and the bytes ride in the row. */
  bytes: Buffer | null;
}

export async function preparePicture(prefix: "photos" | "media", file: File): Promise<PreparedPicture> {
  const id = randomUUID();
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (!objectStorage) return { id, contentType: file.type, storageKey: null, bytes: Buffer.from(bytes) };

  const storageKey = keyFor(prefix, id, file.type);
  await putObject(storageKey, bytes, file.type);
  return { id, contentType: file.type, storageKey, bytes: null };
}

/** Undo `preparePicture` after the row that would have used it failed to commit. */
export async function discardPictures(pictures: PreparedPicture[]) {
  await Promise.all(pictures.map((p) => (p.storageKey ? deleteObject(p.storageKey) : undefined)));
}
