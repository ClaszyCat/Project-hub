import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useAttachments, useDeleteAttachment, useUploadAttachment } from '../api/hooks'
import type { Attachment } from '../api/types'
import { formatBytes, prepareImage } from '../lib/image'
import { timeAgo } from '../lib/format'
import { IconCamera, IconExt, IconTrash, IconX } from './icons'
import { Button, Spinner } from './ui'

const MAX_PHOTOS = 20

/**
 * Foto pendukung MoM: unggah (klik, seret-lepas, atau tempel dari clipboard), grid thumbnail,
 * lightbox. Foto langsung tersimpan saat diunggah, tidak ikut tombol simpan MoM.
 * Butuh MoM yang sudah dibuat (punya id).
 */
export default function PhotoAttachments({
  momId, canUpload, readOnly,
}: {
  momId?: string
  canUpload: boolean
  readOnly?: boolean
}) {
  const { data: photos, isLoading } = useAttachments(momId)
  const upload = useUploadAttachment(momId ?? '')
  const del = useDeleteAttachment(momId ?? '')
  const inputRef = useRef<HTMLInputElement>(null)
  const dropRef = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState(0)
  const [errors, setErrors] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [viewIdx, setViewIdx] = useState<number | null>(null)

  const count = photos?.length ?? 0
  const allowUpload = !!momId && canUpload && !readOnly

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!list.length) return
    setErrors([])
    const room = MAX_PHOTOS - count
    const take = list.slice(0, Math.max(0, room))
    const errs: string[] = []
    if (list.length > take.length) errs.push(`Maksimal ${MAX_PHOTOS} foto per MoM; ${list.length - take.length} foto tidak diunggah.`)
    setPending(take.length)
    // Satu per satu supaya urutan sama dengan yang dipilih dan server tidak dibanjiri.
    for (const f of take) {
      try {
        const ready = await prepareImage(f)
        await upload.mutateAsync({ file: ready })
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
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
      if (files.length) {
        e.preventDefault()
        handleFiles(files)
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
        Buat draf dulu, lalu foto bisa diunggah.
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
      aria-label="Foto pendukung"
    >
      {isLoading ? (
        <div className="grid place-items-center py-6"><Spinner /></div>
      ) : (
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
                <button type="button" onClick={() => confirm(`Hapus foto "${p.filename}"?`) && del.mutate(p.id)}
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
              Tambah foto
            </button>
          )}
        </div>
      )}

      {!isLoading && count === 0 && pending === 0 && !allowUpload && (
        <p className="text-[13px] text-ink3">Belum ada foto.</p>
      )}

      {allowUpload && (
        <p className="mt-2 text-[12px] text-ink3">
          PNG/JPG, maks {MAX_PHOTOS} foto. Bisa seret-lepas atau tempel screenshot (Ctrl+V) di sini. Foto besar otomatis
          dikecilkan dan lokasi GPS-nya dihapus.
        </p>
      )}
      {errors.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[12.5px] text-bad">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
      )}
      {del.error && <p className="mt-2 text-[12.5px] text-bad">{del.error.message}</p>}

      <input ref={inputRef} type="file" accept="image/*" multiple hidden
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
