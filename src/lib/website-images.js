import { UPLOAD_LIMITS } from "../design/customization.js"

export const WEBSITE_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp"

export async function prepareWebsiteImage(file, slot) {
  if (!file || !WEBSITE_IMAGE_ACCEPT.split(",").includes(file.type)) {
    throw new Error("Choose a PNG, JPEG or WebP image.")
  }
  if (file.size > 12 * 1024 * 1024) throw new Error("Choose an image under 12 MB.")

  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error("This image could not be read. Try another file.")
  }
  try {
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")
    const longest = Math.max(bitmap.width, bitmap.height)
    // Re-encode to strip source metadata, preserve transparency and keep each
    // saved design bounded even with a detailed photograph or PNG fallback.
    let size = Math.min(longest, slot === "logo" ? 256 : 1280)
    do {
      canvas.width = Math.max(1, Math.round(bitmap.width * size / longest))
      canvas.height = Math.max(1, Math.round(bitmap.height * size / longest))
      context.imageSmoothingQuality = "high"
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL("image/webp", 0.86)
      if (data.startsWith("data:image/") && data.length <= UPLOAD_LIMITS[slot]) return data
      size = Math.floor(size * 0.8)
    } while (size >= 32)
    throw new Error("This image could not be resized. Try a smaller file.")
  } finally {
    bitmap.close()
  }
}
