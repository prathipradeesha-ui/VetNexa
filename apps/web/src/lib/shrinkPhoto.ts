/** The server accepts photo files up to this size. */
export const MAX_UPLOAD_MB = 5;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

/** Longest side, then JPEG quality, tried in turn until the photo fits under the limit. */
const STEPS: [number, number][] = [
  [2560, 0.85],
  [2048, 0.8],
  [1600, 0.75],
];

export const TOO_LARGE_MESSAGE =
  'This photo is too large to upload, even after making it smaller. Please choose another photo.';

/**
 * Phone cameras can take photos larger than the upload limit. Such a photo is made smaller on
 * the phone before it is sent: at most 2560 pixels on its longest side, saved as JPEG, which
 * keeps more than enough detail for the checks. Photos already under the limit are sent
 * unchanged. If the browser cannot read the photo, it is returned as it is and the caller's
 * size check explains the limit.
 */
export async function shrinkPhoto(file: File, maxBytes = MAX_UPLOAD_BYTES): Promise<File> {
  if (file.size <= maxBytes) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      for (const [side, quality] of STEPS) {
        const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const context = canvas.getContext('2d');
        if (!context) return file;
        // JPEG has no transparency, so see-through parts of a PNG become white, not black.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', quality),
        );
        if (blob && blob.size <= maxBytes) {
          const name = file.name.replace(/\.[^.]*$/, '') + '.jpg';
          return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
        }
      }
    } finally {
      bitmap.close();
    }
  } catch {
    // The browser could not read this photo; the size check tells the person.
  }
  return file;
}
