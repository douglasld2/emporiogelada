const MAX_SIDE = 1600;
const QUALITY = 0.85;

/**
 * Makes a lighter WebP copy of a photo before it is uploaded, so that phones
 * do not have to download files of several megabytes. Gives back the original
 * when there is nothing to gain or the browser cannot convert it.
 */
export async function shrinkImage(file: File): Promise<File> {
  // GIFs may be animated, and a canvas keeps only the first frame
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", QUALITY),
    );
    // Browsers without WebP support answer with a PNG
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size)
      return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".webp";
    return new File([blob], name, { type: "image/webp" });
  } catch {
    return file;
  }
}
