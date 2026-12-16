function drawScaled(bitmap, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

// Shrinks a photo to a data URL (the admin panel's sample data, which is stored in this browser).
export async function compressImage(file, maxSide = 960, quality = 0.75) {
  return drawScaled(await createImageBitmap(file), maxSide).toDataURL('image/jpeg', quality)
}

// Formats some browsers can't open (HEIC from phones, TIFF...). The server can, so these are sent as they are.
const SERVER_ONLY = /^image\/(heic|heif|tiff|avif)$|\.(heic|heif|tiff?|avif)$/i

// Is this file a photo? Some browsers give HEIC photos no type, so the name is checked too.
export const isPhoto = (file) => file.type.startsWith('image/') || SERVER_ONLY.test(file.name)

// WebP where the browser can write it, otherwise JPEG (browsers that can't write WebP return a PNG).
async function encode(canvas, quality) {
  const make = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))
  const webp = await make('image/webp')
  if (webp?.type === 'image/webp') return webp
  const jpeg = await make('image/jpeg')
  if (!jpeg) throw new Error('Could not read the photo')
  return jpeg
}

// Shrinks a photo before upload, so it uploads fast on a phone connection.
// Returns { blob } to upload and { url } to preview it (null when this browser can't show the format).
// The server opens every photo again, saves it as WebP and keeps only that file.
export async function compressPhoto(file, maxSide = 1280, quality = 0.8) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch (problem) {
    if (SERVER_ONLY.test(file.type) || SERVER_ONLY.test(file.name)) return { blob: file, url: null }
    throw problem
  }
  const canvas = drawScaled(bitmap, maxSide)
  return { blob: await encode(canvas, quality), url: canvas.toDataURL('image/jpeg', 0.6) }
}

// The file name sent with an upload; the server ignores it and names the WebP itself.
export function uploadName(blob, base) {
  if (blob.name) return blob.name
  return `${base}.${{ 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' }[blob.type] ?? 'img'}`
}
