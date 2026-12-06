export const MAX_REMOTE_IMAGE_BYTES = 15 * 1024 * 1024;

/** Read incrementally: even chunked responses cannot exceed the storage limit. */
export async function readBoundedImage(response: Response): Promise<Uint8Array> {
  if (!response.ok || !response.body) throw new Error("Image unavailable");
  const declared = Number(response.headers.get("content-length"));
  if (declared > MAX_REMOTE_IMAGE_BYTES) {
    await response.body.cancel();
    throw new Error("Image too large");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_REMOTE_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error("Image too large");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

/** Never trust remote Content-Type, which could make stored HTML executable. */
export function validatedImageType(bytes: Uint8Array): { ext: string; contentType: string } {
  const at = (offset: number, expected: number[]) => expected.every((byte, index) => bytes[offset + index] === byte);
  if (bytes.length >= 12 && at(0, [0xff, 0xd8, 0xff])) return { ext: "jpg", contentType: "image/jpeg" };
  if (bytes.length >= 24 && at(0, [137, 80, 78, 71, 13, 10, 26, 10]) && at(12, [73, 72, 68, 82])) return { ext: "png", contentType: "image/png" };
  if (bytes.length >= 16 && at(0, [82, 73, 70, 70]) && at(8, [87, 69, 66, 80]) && at(12, [86, 80, 56])) return { ext: "webp", contentType: "image/webp" };
  if (bytes.length >= 13 && (at(0, [71, 73, 70, 56, 55, 97]) || at(0, [71, 73, 70, 56, 57, 97]))) return { ext: "gif", contentType: "image/gif" };
  if (bytes.length >= 16 && at(4, [102, 116, 121, 112]) && (at(8, [97, 118, 105, 102]) || at(8, [97, 118, 105, 115]))) return { ext: "avif", contentType: "image/avif" };
  throw new Error("Unsupported image content");
}