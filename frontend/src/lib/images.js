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

// Shrinks a photo before upload, so it uploads fast on a phone connection.
// Returns { blob } to upload and { url } to preview it. The server checks and resizes it again.
export async function compressPhoto(file, maxSide = 1280, quality = 0.8) {
  const canvas = drawScaled(await createImageBitmap(file), maxSide)
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Could not read the photo'))), 'image/jpeg', quality),
  )
  return { blob, url: canvas.toDataURL('image/jpeg', 0.6) }
}
