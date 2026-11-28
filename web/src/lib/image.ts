/**
 * Siapkan foto sebelum diunggah: kecilkan sisi terpanjang ke 2000px dan kodekan ulang.
 * Kodekan ulang lewat canvas juga membuang metadata EXIF (termasuk lokasi GPS dari HP)
 * dan mengubah WebP/HEIC/GIF jadi JPEG yang diterima server.
 * PNG kecil (screenshot) dibiarkan PNG supaya teks tetap tajam.
 */
const MAX_SIDE = 2000
const MAX_BYTES = 2 * 1024 * 1024

export async function prepareImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name}: bukan file gambar`)

  let bitmap: ImageBitmap
  try {
    // imageOrientation: foto HP yang diputar via EXIF tetap tegak
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error(`${file.name}: format gambar tidak didukung browser ini`)
  }

  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Browser tidak bisa memproses gambar')
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()

  const base = file.name.replace(/\.[^.]+$/, '') || 'foto'
  const keepPng = file.type === 'image/png' && file.size <= 1024 * 1024

  if (keepPng) {
    const blob = await toBlob(canvas, 'image/png')
    if (blob.size <= MAX_BYTES) return new File([blob], `${base}.png`, { type: 'image/png' })
  }
  // JPEG: turunkan kualitas bertahap sampai di bawah 2MB.
  for (const q of [0.86, 0.78, 0.68, 0.58]) {
    const blob = await toBlob(canvas, 'image/jpeg', q)
    if (blob.size <= MAX_BYTES) return new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
  }
  throw new Error(`${file.name}: masih lebih dari 2MB setelah dikompres`)
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal memproses gambar'))), type, quality))
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
