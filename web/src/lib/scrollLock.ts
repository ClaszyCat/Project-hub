/**
 * Kunci scroll halaman dengan hitungan. Menu laci, side peek, dan dialog bisa terbuka
 * bersamaan; dengan menyimpan/mengembalikan nilai overflow masing-masing, urutan tutup yang
 * berbeda bisa meninggalkan halaman terkunci (tidak bisa digulir). Dengan hitungan, halaman
 * baru dibuka lagi saat semua penguncinya sudah dilepas.
 */
let locks = 0

export function lockScroll(): () => void {
  locks++
  document.documentElement.style.overflow = 'hidden'
  let released = false
  return () => {
    if (released) return
    released = true
    locks = Math.max(0, locks - 1)
    if (locks === 0) document.documentElement.style.overflow = ''
  }
}
