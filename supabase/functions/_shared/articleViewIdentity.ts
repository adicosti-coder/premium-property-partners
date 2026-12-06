/** Only the final address appended by the gateway is used, not caller prefixes. */
export function articleViewAddress(headers: Headers): string | null {
  const address = headers.get("cf-connecting-ip")?.trim()
    || headers.get("x-real-ip")?.trim()
    || headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return address && /^[0-9a-fA-F:.]{3,64}$/.test(address) ? address : null;
}

/** Daily, non-reversible key: no raw address, account or device stored. */
export async function articleViewKey(address: string, secret: string, now = new Date()): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`article-view:${now.toISOString().slice(0, 10)}:${address}`));
  return Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
}