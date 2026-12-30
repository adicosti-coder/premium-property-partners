/**
 * Optimizare imagini din Supabase Storage.
 *
 * NU folosim endpoint-ul de transformare Supabase (`/storage/v1/render/image/`),
 * pentru că aplică tag-ul EXIF Orientation rămas în fișierele importate de pe
 * platforme (ex. Publi24): pixelii sunt deja drepți, dar transformarea îi
 * rotește 90° și poza apare întoarsă. Cloudinary fetch cu `a_ignore`
 * redimensionează fără să aplice orientarea EXIF, deci poza se afișează
 * exact cum sunt pixelii stocați.
 */

const OBJECT_PATH = "/storage/v1/object/public/";
const RENDER_PATH = "/storage/v1/render/image/public/";
const CLOUD_NAME = "dbuymy7tn";

interface StorageImageOptions {
  /** Lățimea afișată în CSS px (se dublează intern pentru ecrane retina). */
  width?: number;
  /** Calitate 20-100. Default 70 — indistinguibil vizual, ~5x mai mic. */
  quality?: number;
}

/**
 * Returnează un URL optimizat pentru o imagine din Supabase Storage.
 * Orice alt tip de URL (extern, data:, blob:, relativ) este returnat neschimbat.
 */
export function storageImage(
  src?: string | null,
  { width = 800, quality = 70 }: StorageImageOptions = {},
): string {
  if (!src || typeof src !== "string") return "";
  if (!src.includes(OBJECT_PATH) && !src.includes(RENDER_PATH)) return src;

  const objectUrl = src.replace(RENDER_PATH, OBJECT_PATH).split("?")[0];
  // x2 pentru DPR retina, plafonat la 1600 ca să nu depășim util dimensiunea afișată.
  const targetWidth = Math.min(Math.round(width * 2), 1600);
  const transformations = `f_auto,q_${quality},w_${targetWidth},a_ignore`;
  return `https://res.cloudinary.com/${CLOUD_NAME}/image/fetch/${transformations}/${objectUrl}`;
}

/** srcSet responsive pentru imagini din Supabase Storage. */
export function storageImageSrcSet(
  src?: string | null,
  widths: number[] = [400, 640, 800, 1200],
  quality = 70,
): string | undefined {
  if (!src || (!src.includes(OBJECT_PATH) && !src.includes(RENDER_PATH))) return undefined;
  return widths.map((w) => `${storageImage(src, { width: w / 2, quality })} ${w}w`).join(", ");
}
