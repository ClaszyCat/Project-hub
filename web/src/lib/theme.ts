import { flushSync } from 'react-dom'

/**
 * Ganti tema dengan animasi lingkaran yang melebar dari titik klik (View Transitions API).
 * Browser memotret tampilan lama, kita terapkan tema baru, lalu tampilan baru
 * dibuka dengan clip-path circle dari (x, y) sampai menutupi seluruh layar.
 *
 * Fallback tanpa animasi: browser tanpa startViewTransition, atau user memilih reduce motion.
 */
export function switchTheme(apply: () => void, origin?: { x: number; y: number }) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || reduce || !origin) {
    apply()
    return
  }

  const { x, y } = origin
  // Jari-jari = jarak ke sudut layar terjauh, supaya lingkaran menutupi semuanya.
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))

  const t = document.startViewTransition(() => {
    // flushSync: DOM harus sudah bertema baru saat callback selesai, sebelum browser memotret.
    flushSync(apply)
  })
  t.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 550, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' },
    )
  })
}

/** Titik tengah elemen yang diklik (juga benar untuk klik lewat keyboard, yang koordinatnya 0,0). */
export function originOf(el: Element) {
  const b = el.getBoundingClientRect()
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
}
