/**
 * Compress an image file to reduce file size while maintaining quality
 */

interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  outputType?: 'image/jpeg' | 'image/webp';
  force?: boolean;
}

const DEFAULT_OPTIONS: CompressionOptions = {
  maxWidth: 1920,
  maxHeight: 1920,
  quality: 0.85,
  outputType: 'image/webp',
  force: false,
};


/**
 * True when the bytes carry an EXIF Orientation tag other than 1.
 * Such files must always be re-encoded through canvas (which bakes the
 * orientation into pixels for JPEG and drops the tag), never stored as-is:
 * a stale Orientation over already-upright pixels (platform WebP) makes
 * viewers and transforms rotate the photo 90°.
 */
export function hasExifOrientation(bytes: Uint8Array): boolean {
  const text = (o: number, n: number) => String.fromCharCode(...bytes.slice(o, o + n));
  let exif: Uint8Array | null = null;
  if (bytes.byteLength > 20 && text(0, 4) === "RIFF" && text(8, 4) === "WEBP") {
    let offset = 12;
    while (offset + 8 <= bytes.byteLength) {
      const size = bytes[offset + 4] | (bytes[offset + 5] << 8) | (bytes[offset + 6] << 16) | (bytes[offset + 7] << 24);
      if (text(offset, 4) === "EXIF") { exif = bytes.slice(offset + 8, offset + 8 + size); break; }
      offset += 8 + size + (size % 2);
    }
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.byteLength && bytes[offset] === 0xff) {
      const marker = bytes[offset + 1];
      const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (marker === 0xe1 && text(offset + 4, 4) === "Exif") {
        exif = bytes.slice(offset + 10, offset + 2 + size);
        break;
      }
      if (marker === 0xda) break;
      offset += 2 + size;
    }
  }
  if (!exif || exif.byteLength < 8) return false;
  const little = exif[0] === 0x49;
  const u16 = (o: number) => little ? exif[o] | (exif[o + 1] << 8) : (exif[o] << 8) | exif[o + 1];
  const u32 = (o: number) => little
    ? (exif[o] | (exif[o + 1] << 8) | (exif[o + 2] << 16) | (exif[o + 3] << 24)) >>> 0
    : ((exif[o] << 24) | (exif[o + 1] << 16) | (exif[o + 2] << 8) | exif[o + 3]) >>> 0;
  const ifd = u32(4);
  if (ifd + 2 > exif.byteLength) return false;
  const entries = u16(ifd);
  for (let i = 0; i < entries; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > exif.byteLength) break;
    if (u16(entry) === 0x0112) return u16(entry + 8) !== 1;
  }
  return false;
}

/**
 * Load an image from a File object
 */
function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(img.src);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new Error('Failed to load image'));
    };
    img.src = URL.createObjectURL(file);
  });
}

/**
 * Calculate new dimensions while maintaining aspect ratio
 */
function calculateDimensions(
  originalWidth: number,
  originalHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  let width = originalWidth;
  let height = originalHeight;

  // Only resize if the image is larger than max dimensions
  if (width > maxWidth || height > maxHeight) {
    const aspectRatio = width / height;

    if (width > height) {
      width = Math.min(width, maxWidth);
      height = Math.round(width / aspectRatio);
    } else {
      height = Math.min(height, maxHeight);
      width = Math.round(height * aspectRatio);
    }

    // Ensure we don't exceed either dimension
    if (width > maxWidth) {
      width = maxWidth;
      height = Math.round(width / aspectRatio);
    }
    if (height > maxHeight) {
      height = maxHeight;
      width = Math.round(height * aspectRatio);
    }
  }

  return { width, height };
}

/**
 * Compress an image file
 * @param file - The image file to compress
 * @param options - Compression options
 * @returns Promise<File> - The compressed image file
 */
export async function compressImage(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  // Skip compression for GIFs to preserve animation
  if (file.type === 'image/gif') {
    console.log('Skipping compression for GIF');
    return file;
  }

  // Files carrying an EXIF Orientation tag are always re-encoded, however
  // small: storing them as-is preserves the tag and viewers rotate the photo.
  const exifOrientation = hasExifOrientation(new Uint8Array(await file.arrayBuffer()));

  // Skip if file is already small (under 200KB), unless conversion is forced
  if (file.size < 200 * 1024 && !opts.force && !exifOrientation) {
    console.log('File already small, skipping compression');
    return file;
  }

  try {
    const img = await loadImage(file);
    
    const { width, height } = calculateDimensions(
      img.naturalWidth,
      img.naturalHeight,
      opts.maxWidth!,
      opts.maxHeight!
    );

    // Create canvas and draw resized image
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to get canvas context');
    }

    // Use high-quality image rendering
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    // Convert to blob
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Failed to create blob'));
          }
        },
        opts.outputType,
        opts.quality
      );
    });

    // Determine file extension based on output type
    const extension = opts.outputType === 'image/webp' ? 'webp' : 'jpg';
    const originalName = file.name.replace(/\.[^/.]+$/, '');
    const newFileName = `${originalName}.${extension}`;

    // Create new File object
    const compressedFile = new File([blob], newFileName, {
      type: opts.outputType!,
      lastModified: Date.now(),
    });

    const compressionRatio = ((1 - compressedFile.size / file.size) * 100).toFixed(1);
    console.log(
      `Compressed: ${file.name} (${formatBytes(file.size)}) → ${newFileName} (${formatBytes(compressedFile.size)}) - ${compressionRatio}% reduction`
    );

    // If compressed file is larger, keep original unless conversion was forced
    if (compressedFile.size >= file.size && !opts.force && !exifOrientation && compressedFile.type === file.type) {
      console.log('Compressed file is larger, using original');
      return file;
    }

    return compressedFile;
  } catch (error) {
    console.error('Compression failed, using original file:', error);
    return file;
  }
}

/**
 * Format bytes to human readable string
 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/**
 * Compress multiple image files
 */
export async function compressImages(
  files: File[],
  options: CompressionOptions = {}
): Promise<File[]> {
  return Promise.all(files.map((file) => compressImage(file, options)));
}
