/**
 * Image download + upload helpers for scrape-listing edge function.
 * Now supports draft/published workflow — all original images are saved,
 * only selected ones are marked as published.
 */
import { toWebp } from '../_shared/webpEncode.ts';
import { safePublicFetch } from '../_shared/ssrfGuard.ts';
import { readBoundedImage, validatedImageType } from '../_shared/remoteImageValidation.ts';

/** Download an image from URL and upload to Supabase Storage */
export async function downloadAndUploadImage(
  imageUrl: string,
  supabase: any,
  propertyId: string,
  index: number
): Promise<{ storagePath: string | null; originalUrl: string }> {
  try {
    let response: Response;
    try {
      response = await safePublicFetch(imageUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RealTrust/1.0)' },
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      // Private/internal or unresolvable address: never fetch, never store it.
      console.warn(`Image URL refused by address guard (index ${index}).`);
      return { storagePath: null, originalUrl: imageUrl };
    }
    if (!response.ok) {
      console.warn(`Image fetch returned ${response.status} (index ${index}).`);
      return { storagePath: null, originalUrl: imageUrl };
    }

    const uint8 = await readBoundedImage(response);
    const type = validatedImageType(uint8);
    // WebP re-encoding of big photos exhausts edge CPU; store large files as-is.
    const stored = uint8.byteLength > 1_500_000 || ['gif', 'avif'].includes(type.ext)
      ? { bytes: uint8, ...type }
      : await toWebp(uint8);

    const filePath = `${propertyId}/imported-${index}.${stored.ext}`;

    const { error } = await supabase.storage
      .from('property-images')
      .upload(filePath, stored.bytes, { contentType: stored.contentType, upsert: true, cacheControl: '31536000' });

    if (error) {
      console.error(`Upload error for image ${index}:`, error.message);
      return { storagePath: null, originalUrl: imageUrl };
    }

    const { data: publicUrl } = supabase.storage
      .from('property-images')
      .getPublicUrl(filePath);

    return { storagePath: publicUrl?.publicUrl || null, originalUrl: imageUrl };
  } catch (err) {
    console.warn(`Image import refused or failed (index ${index}).`);
    return { storagePath: null, originalUrl: imageUrl };
  }
}

/**
 * Upload ALL original images and create property_images entries.
 * Images in `publishedUrls` are marked is_published=true, rest as drafts.
 */
export async function uploadImagesForProperty(
  allOriginalUrls: string[],
  publishedUrls: string[],
  supabase: any,
  propertyId: string
): Promise<{ published: string[]; drafts: number }> {
  const publishedSet = new Set(publishedUrls.map(u => u.trim()));
  const uploadedPublished: string[] = [];
  let draftCount = 0;

  for (let i = 0; i < allOriginalUrls.length; i++) {
    const originalUrl = allOriginalUrls[i].trim();
    const { storagePath } = await downloadAndUploadImage(originalUrl, supabase, propertyId, i);
    if (!storagePath) continue;

    const isPublished = publishedSet.has(originalUrl);
    if (isPublished) uploadedPublished.push(storagePath);
    else draftCount++;

    // Insert into property_images with draft/published flag
    await supabase.from('property_images').insert({
      property_id: propertyId,
      image_path: storagePath,
      original_url: originalUrl,
      display_order: isPublished ? uploadedPublished.length - 1 : 1000 + i,
      is_primary: isPublished && uploadedPublished.length === 1,
      is_published: isPublished,
    });

    if (i < allOriginalUrls.length - 1) await new Promise(r => setTimeout(r, 100));
  }

  // Update properties with only published images
  if (uploadedPublished.length > 0) {
    await supabase.from('properties').update({
      image_path: uploadedPublished[0],
      images: uploadedPublished,
    }).eq('id', propertyId);
  }

  return { published: uploadedPublished, drafts: draftCount };
}
