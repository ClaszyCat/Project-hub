import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BubbleMenu, EditorContent, Extension, useEditor, type Editor, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import Highlight from '@tiptap/extension-highlight'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import type { RichDoc } from '../api/types'
import { useDialog } from './ConfirmDialog'

/**
 * Editor Note MoM (Tiptap). Struktur yang diizinkan sama dengan daftar putih di server
 * (api/internal/handler/richdoc.go): heading 1-3, paragraf (bisa "kecil"), daftar, checklist,
 * kutipan, blok kode, pembatas; tebal/miring/garis bawah/coret/kode/link/highlight.
 */

export const EMPTY_DOC: RichDoc = { type: 'doc', content: [] }

// Atribut size="small" di paragraf untuk pilihan "Teks kecil".
const ParagraphSize = Extension.create({
  name: 'paragraphSize',
  addGlobalAttributes() {
    return [{
      types: ['paragraph'],
      attributes: {
        size: {
          default: null,
          parseHTML: (el) => (el.getAttribute('data-size') === 'small' ? 'small' : null),
          renderHTML: (attrs) => (attrs.size === 'small' ? { 'data-size': 'small' } : {}),
        },
      },
    }]
  },
})

const HIGHLIGHTS = [
  { color: 'yellow', label: 'Kuning' },
  { color: 'green', label: 'Hijau' },
  { color: 'blue', label: 'Biru' },
  { color: 'red', label: 'Merah' },
] as const

export function richExtensions(placeholder?: string) {
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
    Underline,
    Link.configure({
      openOnClick: false,
      autolink: true,
      protocols: ['http', 'https'],
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
      validate: (href) => /^https?:\/\//i.test(href),
    }),
    Highlight.configure({ multicolor: true }).extend({
      addAttributes() {
        return {
          color: {
            default: 'yellow',
            parseHTML: (el) => el.getAttribute('data-color') ?? 'yellow',
            renderHTML: (attrs) => ({ 'data-color': attrs.color }),
          },
        }
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    ParagraphSize,
    ...(placeholder ? [Placeholder.configure({ placeholder })] : []),
  ]
}

type Level = 'h1' | 'h2' | 'h3' | 'p' | 'small'

const LEVELS: { value: Level; label: string }[] = [
  { value: 'h1', label: 'Judul besar' },
  { value: 'h2', label: 'Judul sedang' },
  { value: 'h3', label: 'Sub-judul' },
  { value: 'p', label: 'Teks biasa' },
  { value: 'small', label: 'Teks kecil' },
]

function currentLevel(e: Editor): Level {
  for (const l of [1, 2, 3] as const) if (e.isActive('heading', { level: l })) return `h${l}` as Level
  if (e.isActive('paragraph', { size: 'small' })) return 'small'
  return 'p'
}

function setLevel(e: Editor, l: Level) {
  const c = e.chain().focus()
  if (l === 'h1' || l === 'h2' || l === 'h3') c.setHeading({ level: Number(l[1]) as 1 | 2 | 3 }).run()
  else c.setParagraph().updateAttributes('paragraph', { size: l === 'small' ? 'small' : null }).run()
}

function Tool({
  label, active, onClick, children, disabled,
}: {
  label: string
  active?: boolean
  onClick: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // onMouseDown supaya seleksi di editor tidak hilang sebelum perintah dijalankan
      onMouseDown={(e) => { e.preventDefault(); onClick() }}
      className={`grid h-10 min-w-10 place-items-center rounded-lg px-1.5 text-[13px] disabled:opacity-30 sm:h-8 sm:min-w-8 ${
        active ? 'bg-ink text-bg' : 'text-ink2 hover:bg-soft hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

const Sep = () => <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />

function Toolbar({ editor }: { editor: Editor }) {
  const [, force] = useState(0)
  const dialog = useDialog()
  // Toolbar ikut update saat seleksi/format berubah.
  useEffect(() => {
    const f = () => force((n) => n + 1)
    editor.on('selectionUpdate', f)
    editor.on('transaction', f)
    return () => { editor.off('selectionUpdate', f); editor.off('transaction', f) }
  }, [editor])

  const addLink = async () => {
    const prev = editor.getAttributes('link').href as string | undefined
    const url = await dialog.prompt({
      title: prev ? 'Ubah link' : 'Tambah link',
      message: 'Kosongkan untuk menghapus link dari teks yang dipilih.',
      label: 'URL',
      type: 'url',
      defaultValue: prev ?? 'https://',
      placeholder: 'https://…',
      validate: (v) => {
        const t = v.trim()
        return t === '' || t === 'https://' || /^https?:\/\//i.test(t) ? null : 'Link harus diawali http:// atau https://'
      },
    })
    if (url === null) return
    if (url.trim() === '' || url.trim() === 'https://') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run()
  }

  return (
    <div className="sticky top-0 z-[1] flex flex-wrap items-center gap-0.5 border-b border-line bg-panel px-2 py-1.5" role="toolbar" aria-label="Format Note">
      <select
        aria-label="Ukuran teks"
        className="mr-1 h-10 rounded-lg border border-line bg-panel pl-2 text-[13px] text-ink sm:h-8"
        value={currentLevel(editor)}
        onChange={(e) => setLevel(editor, e.target.value as Level)}
      >
        {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
      </select>
      <Sep />
      <Tool label="Tebal (Ctrl+B)" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><b>B</b></Tool>
      <Tool label="Miring (Ctrl+I)" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><i className="font-serif">I</i></Tool>
      <Tool label="Garis bawah (Ctrl+U)" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><span className="underline">U</span></Tool>
      <Tool label="Coret" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><span className="line-through">S</span></Tool>
      <Tool label="Kode" active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()}><span className="font-mono text-[12px]">{'</>'}</span></Tool>
      <Tool label="Link" active={editor.isActive('link')} onClick={addLink}><span className="text-[12px]">Link</span></Tool>
      <Sep />
      {HIGHLIGHTS.map((h) => (
        <Tool key={h.color} label={`Highlight ${h.label.toLowerCase()}`}
          active={editor.isActive('highlight', { color: h.color })}
          onClick={() => editor.chain().focus().toggleHighlight({ color: h.color }).run()}>
          <span className={`hl-swatch hl-${h.color}`} aria-hidden />
        </Tool>
      ))}
      <Sep />
      <Tool label="Daftar berpoin" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>•≡</Tool>
      <Tool label="Daftar bernomor" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>1≡</Tool>
      <Tool label="Checklist" active={editor.isActive('taskList')} onClick={() => editor.chain().focus().toggleTaskList().run()}>☑</Tool>
      <Tool label="Kutipan" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>❝</Tool>
      <Tool label="Blok kode" active={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}><span className="font-mono text-[11px]">{'{ }'}</span></Tool>
      <Tool label="Pembatas" onClick={() => editor.chain().focus().setHorizontalRule().run()}>―</Tool>
      <Sep />
      <Tool label="Urungkan (Ctrl+Z)" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>↶</Tool>
      <Tool label="Ulangi (Ctrl+Shift+Z)" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>↷</Tool>
    </div>
  )
}

export default function RichEditor({
  value, onChange, placeholder, minHeight = 180, ariaLabel = 'Note',
}: {
  value: RichDoc
  onChange: (doc: RichDoc) => void
  placeholder?: string
  minHeight?: number
  ariaLabel?: string
}) {
  // onChange terbaru tanpa membuat ulang editor
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const editor = useEditor({
    extensions: richExtensions(placeholder),
    content: value as JSONContent,
    editorProps: {
      attributes: { class: 'rich-doc focus:outline-none', 'aria-label': ariaLabel, role: 'textbox', 'aria-multiline': 'true' },
    },
    onUpdate: ({ editor }) => onChangeRef.current(editor.getJSON() as RichDoc),
  })

  if (!editor) return null

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-panel focus-within:border-ink2">
      <Toolbar editor={editor} />
      <BubbleMenu editor={editor} tippyOptions={{ duration: 100 }}
        shouldShow={({ editor, from, to }) => from !== to && !editor.isActive('codeBlock')}>
        <div className="flex items-center gap-0.5 rounded-xl border border-line bg-panel p-1 shadow-lg">
          <Tool label="Tebal" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><b>B</b></Tool>
          <Tool label="Miring" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><i className="font-serif">I</i></Tool>
          <Tool label="Garis bawah" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><span className="underline">U</span></Tool>
          <Tool label="Highlight kuning" active={editor.isActive('highlight', { color: 'yellow' })}
            onClick={() => editor.chain().focus().toggleHighlight({ color: 'yellow' }).run()}>
            <span className="hl-swatch hl-yellow" aria-hidden />
          </Tool>
        </div>
      </BubbleMenu>
      <div className="cursor-text px-4 py-3" style={{ minHeight }} onClick={() => editor.chain().focus().run()}>
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

/** Tampilan baca (tanpa toolbar). Dirender lewat Tiptap, bukan innerHTML. */
export function RichView({ doc, empty = '—' }: { doc: RichDoc | null | undefined; empty?: string }) {
  const isEmpty = !doc?.content?.length
  const editor = useEditor({
    extensions: richExtensions(),
    content: (doc ?? EMPTY_DOC) as JSONContent,
    editable: false,
    editorProps: { attributes: { class: 'rich-doc' } },
  }, [JSON.stringify(doc)])
  if (isEmpty) return <p className="text-ink3">{empty}</p>
  return <EditorContent editor={editor} />
}
