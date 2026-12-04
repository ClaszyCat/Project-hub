/** Teks MoM untuk dibagikan ke chat (Telegram/WA): Judul, Scope of Work, Fathom, file tambahan. */

export interface ShareInput {
  projectName: string
  title: string
  meetingDate: string // YYYY-MM-DD
  scopeOfWork: { pic: string; task: string; dueDate: string | null }[]
  fathomUrl: string
  links: { label: string; url: string }[]
  files: { filename: string; url: string }[] // url absolut
  note: string // teks polos, opsional
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

function greeting(now: Date) {
  const h = now.getHours()
  if (h < 11) return 'Selamat pagi'
  if (h < 15) return 'Selamat siang'
  if (h < 18) return 'Selamat sore'
  return 'Selamat malam'
}

/** "2026-11-30" -> "Senin, 30 November 2026" */
function fullDate(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function shortDue(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

/** "Rafi" -> "Kak Rafi" (sapaan sopan); nama yang sudah diawali "Kak" tidak diubah. */
function polite(name: string) {
  const n = name.trim()
  return /^ka?k(ak)?\s/i.test(n) ? n : `Kak ${n}`
}

/**
 * Format pesan:
 *   Judul (tanpa nomor), lalu 1. Scope of Work (dikelompokkan per PIC, nama ditulis sekali) /
 *   2. Rekaman Fathom / 3. File tambahan / 4. Catatan tambahan. Isi tiap bagian di baris sendiri supaya mudah dibaca di chat.
 */
export function buildShareText(m: ShareInput, now = new Date()): string {
  const out: string[] = []
  const section = (n: number, label: string, lines: string[]) => {
    out.push(`${n}. ${label}`)
    out.push(...(lines.length ? lines : ['-']))
    out.push('')
  }
  out.push(`${greeting(now)} teams, izin share MoM dari meeting ${m.projectName} (${fullDate(m.meetingDate)}):`)
  out.push('')
  // Judul langsung di bawah salam, tanpa nomor dan label
  if (m.title.trim()) out.push(m.title.trim(), '')

  // Task dengan PIC yang sama dikelompokkan, urutan PIC mengikuti kemunculan pertama.
  const groups = new Map<string, { pic: string; tasks: string[] }>()
  for (const r of m.scopeOfWork) {
    const task = r.task.trim()
    if (!task) continue
    const pic = r.pic.trim()
    const key = pic.toLowerCase()
    if (!groups.has(key)) groups.set(key, { pic, tasks: [] })
    groups.get(key)!.tasks.push(`${task}${r.dueDate ? ` (tenggat ${shortDue(r.dueDate)})` : ''}`)
  }
  const sow: string[] = []
  ;[...groups.values()].forEach((g, gi) => {
    if (gi > 0) sow.push('')
    sow.push(g.pic ? `${polite(g.pic)}:` : 'Belum ada PIC:')
    g.tasks.forEach((t, i) => sow.push(`${LETTERS[i] ?? i + 1}. ${t}`))
  })
  section(1, 'Scope of Work', sow)

  section(2, 'Rekaman Fathom', [m.fathomUrl.trim()].filter(Boolean))
  section(3, 'File tambahan', [
    ...m.links.filter((l) => l.url.trim()).map((l) => (l.label.trim() && l.label.trim() !== l.url.trim() ? `- ${l.label.trim()}: ${l.url.trim()}` : `- ${l.url.trim()}`)),
    ...m.files.map((f) => `- ${f.filename}: ${f.url}`),
  ])
  section(4, 'Catatan tambahan', m.note.split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => (l.startsWith('- ') ? l : `- ${l}`)))

  out.push('Terima kasih.')
  return out.join('\n')
}

/**
 * Link "share" Telegram: membuka Telegram (app/web) dengan pesan terisi, user memilih chat tujuan.
 * Seluruh pesan dikirim lewat parameter url supaya urutan teks tidak diubah Telegram.
 */
export function telegramShareUrl(text: string) {
  return `https://t.me/share/url?url=${encodeURIComponent(text)}`
}

type DocNode = { type: string; text?: string; content?: DocNode[]; attrs?: Record<string, unknown> }

/** Teks polos dari dokumen Tiptap: satu blok per baris, item list diberi "- ". */
export function docToText(doc: DocNode | null | undefined): string {
  const lines: string[] = []
  const inline = (n: DocNode): string =>
    n.type === 'text' ? n.text ?? '' : n.type === 'hardBreak' ? ' ' : (n.content ?? []).map(inline).join('')
  const walk = (n: DocNode, bullet = '') => {
    switch (n.type) {
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        n.content?.forEach((li) => walk(li, '- '))
        return
      case 'listItem':
      case 'taskItem':
        n.content?.forEach((c, i) => walk(c, i === 0 ? bullet : '  '))
        return
      case 'paragraph':
      case 'heading':
      case 'codeBlock': {
        const t = inline(n).trim()
        if (t) lines.push(bullet + t)
        return
      }
      default:
        n.content?.forEach((c) => walk(c, bullet))
    }
  }
  if (doc) walk(doc)
  return lines.join('\n')
}

/** Dokumen Tiptap berisi bullet list dari poin-poin teks. */
export function bulletsToDoc(points: string[]) {
  return {
    type: 'doc',
    content: points.length
      ? [{
          type: 'bulletList',
          content: points.map((p) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: p }] }] })),
        }]
      : [],
  }
}

/** Tambahkan bullet list di akhir dokumen Tiptap (dokumen lama tidak diubah). */
export function appendBullets<T extends { type: string; content?: unknown[] }>(doc: T, points: string[]): T {
  if (!points.length) return doc
  const list = (bulletsToDoc(points).content ?? [])[0]
  return { ...doc, content: [...(doc.content ?? []), list] }
}
