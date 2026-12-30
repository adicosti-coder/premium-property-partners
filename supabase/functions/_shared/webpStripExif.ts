// Strip EXIF/XMP metadata chunks from a WebP file without re-encoding.
//
// Listing platforms (Publi24) serve WebP photos whose pixels are already
// upright but which still carry the phone's EXIF Orientation tag. Browsers
// and the Supabase render transform honour that stale tag and display the
// photo rotated 90°. Removing the metadata chunk keeps the pixels exactly
// as they are and makes every viewer show them upright.

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

function writeUint32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
  bytes[offset + 3] = (value >> 24) & 0xff;
}

function chunkType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

/**
 * Return the WebP bytes with EXIF and XMP chunks removed.
 * Non-WebP input, or WebP without metadata chunks, is returned unchanged.
 */
export function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength < 20) return bytes;
  if (chunkType(bytes, 0) !== "RIFF" || chunkType(bytes, 8) !== "WEBP") return bytes;

  const kept: Uint8Array[] = [];
  let removed = false;
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const type = chunkType(bytes, offset);
    const size = readUint32LE(bytes, offset + 4);
    const chunkEnd = offset + 8 + size + (size % 2);
    if (chunkEnd > bytes.byteLength) return bytes; // malformed: keep original
    if (type === "EXIF" || type === "XMP ") {
      removed = true;
    } else {
      kept.push(bytes.slice(offset, chunkEnd));
    }
    offset = chunkEnd;
  }
  if (!removed) return bytes;

  const bodyLength = kept.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(12 + bodyLength);
  out.set(bytes.slice(0, 12), 0);
  let pos = 12;
  for (const chunk of kept) {
    // VP8X feature flags: clear EXIF (0x08) and XMP (0x04) bits.
    if (chunkType(chunk, 0) === "VP8X" && chunk.byteLength > 8) {
      chunk[8] &= ~(0x08 | 0x04);
    }
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  writeUint32LE(out, 4, out.byteLength - 8);
  return out;
}
