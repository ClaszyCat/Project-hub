import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useAttachments, useDeleteAttachment, useUploadAttachment } from '../api/hooks'
import type { Attachment } from '../api/types'
import { formatBytes, prepareImage } from '../lib/image'
import { timeAgo } from '../lib/format'
import { IconCamera, IconExt, IconTrash, IconX } from './icons'
import { Button, Spinner } from './ui'
import { useDialog } from './ConfirmDialog'

const MAX_PHOTOS = 20
const MAX_PDF_BYTES = 10 * 1024 * 1024
const isPdf = (a: { contentType: string }) => a.contentType === 'application/pdf'
const isPdfFile = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')

/**
 * Foto & PDF pendukung MoM: unggah (klik, seret-lepas, atau tempel dari clipboard), grid thumbnail,
 * lightbox untuk foto, PDF dibuka di tab baru. File langsung tersimpan saat diunggah, tidak ikut tombol simpan MoM.
 * Butuh MoM yang sudah dibuat (punya id).
 */
export default function PhotoAttachments({
  momId, canUpload, readOnly,
}: {
  momId?: string
  canUpload: boolean
  readOnly?: boolean
}) {
  const { data: files, isLoading } = useAttachments(momId)
  const photos = files?.filter((f) => !isPdf(f))
  const pdfs = files?.filter(isPdf) ?? []
  const upload = useUploadAttachment(momId ?? '')
  const del = useDeleteAttachment(momId ?? '')
  const dialog = useDialog()
  const inputRef = useRef<HTMLInputElement>(null)
  const dropRef = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState(0)
  const [errors, setErrors] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [viewIdx, setViewIdx] = useState<number | null>(null)

  const count = files?.length ?? 0
  const allowUpload = !!momId && canUpload && !readOnly

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/') || isPdfFile(f))
    if (!list.length) return
    setErrors([])
    const room = MAX_PHOTOS - count
    const take = list.slice(0, Math.max(0, room))
    const errs: string[] = []
    if (list.length > take.length) errs.push(`Maksimal ${MAX_PHOTOS} file per MoM; ${list.length - take.length} file tidak diunggah.`)
    setPending(take.length)
    // Satu per satu supaya urutan sama dengan yang dipilih dan server tidak dibanjiri.
    for (const f of take) {
      try {
        if (isPdfFile(f)) {
          if (f.size > MAX_PDF_BYTES) throw new Error(`${f.name}: PDF maksimal 10MB`)
          await upload.mutateAsync({ file: f })
        } else {
          await upload.mutateAsync({ file: await prepareImage(f) })
        }
      } catch (e) {
        errs.push(e instanceof Error ? e.message : `${f.name}: gagal diunggah`)
      }
      setPending((n) => n - 1)
    }
    setErrors(errs)
  }

  // Tempel (Ctrl+V) screenshot saat kursor di area foto.
  useEffect(() => {
    const el = dropRef.current
    if (!el || !allowUpload) return
    const onPaste = (e: ClipboardEvent) => {
      const pasted = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/') || isPdfFile(f))
      if (pasted.length) {
        e.preventDefault()
        handleFiles(pasted)
      }
    }
    el.addEventListener('paste', onPaste)
    return () => el.removeEventListener('paste', onPaste)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowUpload, count])

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (allowUpload) handleFiles(e.dataTransfer.files)
  }

  if (!momId) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-[13px] text-ink3">
        Buat draf dulu, lalu foto dan PDF bisa diunggah.
      </p>
    )
  }

  return (
    <div
      ref={dropRef}
      tabIndex={allowUpload ? 0 : -1}
      onDragOver={(e) => { if (allowUpload) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`rounded-2xl outline-none ${dragging ? 'ring-2 ring-ink2 ring-offset-2 ring-offset-bg' : ''}`}
      aria-label="Foto dan PDF pendukung"
    >
      {isLoading ? (
        <div className="grid place-items-center py-6"><Spinner /></div>
      ) : (
        <>
        {pdfs.length > 0 && (
          <ul className="mb-2 flex flex-col gap-1.5">
            {pdfs.map((f) => (
              <li key={f.id} className="flex items-center gap-2.5 rounded-xl border border-line bg-soft px-3 py-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-badbg text-[10px] font-semibold text-bad">PDF</span>
                <a href={f.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-[13.5px] font-medium hover:underline">
                  {f.filename}
                </a>
                <span className="hidden shrink-0 text-[12px] text-ink3 sm:inline">{formatBytes(f.sizeBytes)} · {f.uploadedBy}</span>
                {f.canDelete && !readOnly && (
                  <button type="button" onClick={async () => {
                    if (await dialog.confirm({ title: 'Hapus PDF?', message: <><b className="font-medium text-ink">{f.filename}</b> akan dihapus permanen dari MoM ini.</> })) del.mutate(f.id)
                  }}
                    aria-label={`Hapus ${f.filename}`} title="Hapus file"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink3 hover:bg-panel hover:text-bad">
                    <IconTrash size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {photos?.map((p, i) => (
            <figure key={p.id} className="group relative overflow-hidden rounded-xl border border-line bg-soft">
              <button type="button" onClick={() => setViewIdx(i)} className="block aspect-square w-full"
                aria-label={`Lihat ${p.caption || p.filename}`}>
                <img src={p.url} alt={p.caption || p.filename} loading="lazy" decoding="async"
                  width={p.width ?? undefined} height={p.height ?? undefined}
                  className="h-full w-full object-cover" />
              </button>
              {p.canDelete && !readOnly && (
                <button type="button" onClick={async () => {
                  if (await dialog.confirm({ title: 'Hapus foto?', message: <><b className="font-medium text-ink">{p.filename}</b> akan dihapus permanen dari MoM ini.</> })) del.mutate(p.id)
                }}
                  aria-label={`Hapus ${p.filename}`} title="Hapus foto"
                  className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/55 text-white opacity-100 transition-opacity hover:bg-black/75 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100">
                  <IconTrash size={14} />
                </button>
              )}
            </figure>
          ))}
          {Array.from({ length: pending }).map((_, i) => (
            <div key={`p${i}`} className="grid aspect-square place-items-center rounded-xl border border-dashed border-line bg-soft">
              <Spinner />
            </div>
          ))}
          {allowUpload && count + pending < MAX_PHOTOS && (
            <button type="button" onClick={() => inputRef.current?.click()}
              className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-[12.5px] text-ink2 hover:border-ink2 hover:text-ink">
              <IconCamera size={20} />
              Foto / PDF
            </button>
          )}
        </div>
        </>
      )}

      {!isLoading && count === 0 && pending === 0 && !allowUpload && (
        <p className="text-[13px] text-ink3">Belum ada foto atau PDF.</p>
      )}

      {allowUpload && (
        <p className="mt-2 text-[12px] text-ink3">
          Foto (PNG/JPG) atau PDF maks 10MB, total {MAX_PHOTOS} file. Bisa seret-lepas atau tempel screenshot (Ctrl+V) di
          sini. Foto besar otomatis dikecilkan dan lokasi GPS-nya dihapus.
        </p>
      )}
      {errors.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[12.5px] text-bad">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
      )}
      {del.error && <p className="mt-2 text-[12.5px] text-bad">{del.error.message}</p>}

      <input ref={inputRef} type="file" accept="image/*,application/pdf,.pdf" multiple hidden
        onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = '' }} />

      {viewIdx !== null && photos?.[viewIdx] && (
        <Lightbox photos={photos} index={viewIdx} onIndex={setViewIdx} onClose={() => setViewIdx(null)} />
      )}
    </div>
  )
}

function Lightbox({
  photos, index, onIndex, onClose,
}: {
  photos: Attachment[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
}) {
  const p = photos[index]
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
      if (e.key === 'ArrowRight') onIndex(Math.min(index + 1, photos.length - 1))
      if (e.key === 'ArrowLeft') onIndex(Math.max(index - 1, 0))
    }
    // capture: Esc ditangani di sini dulu, sebelum side peek.
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true); prev?.focus?.() }
  }, [index, photos.length, onClose, onIndex])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90 text-white" role="dialog" aria-modal="true"
      aria-label={`Foto ${index + 1} dari ${photos.length}`}>
      <div className="flex h-14 shrink-0 items-center gap-2 px-3">
        <span className="min-w-0 flex-1 truncate text-[13.5px] text-white/80">
          {index + 1}/{photos.length} · {p.filename} · {formatBytes(p.sizeBytes)} · {p.uploadedBy} · {timeAgo(p.createdAt)}
        </span>
        <a href={`${p.url}?download=1`} className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[13.5px] hover:bg-white/10">
          <IconExt size={15} /><span className="hidden sm:inline">Unduh</span>
        </a>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Tutup"
          className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10">
          <IconX size={20} />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4" onClick={onClose}>
        <img src={p.url} alt={p.caption || p.filename} onClick={(e) => e.stopPropagation()}
          className="max-h-full max-w-full rounded-lg object-contain" />
        {index > 0 && (
          <Button size="sm" className="absolute left-3 top-1/2 -translate-y-1/2 !border-white/20 !bg-black/50 !text-white"
            onClick={(e) => { e.stopPropagation(); onIndex(index - 1) }} aria-label="Foto sebelumnya">‹</Button>
        )}
        {index < photos.length - 1 && (
          <Button size="sm" className="absolute right-3 top-1/2 -translate-y-1/2 !border-white/20 !bg-black/50 !text-white"
            onClick={(e) => { e.stopPropagation(); onIndex(index + 1) }} aria-label="Foto berikutnya">›</Button>
        )}
      </div>
      {p.caption && <p className="shrink-0 px-4 pb-5 text-center text-sm text-white/85">{p.caption}</p>}
    </div>
  )
}
