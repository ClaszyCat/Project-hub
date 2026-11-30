import { useEffect, useState } from 'react'
import Modal, { fieldClass } from './Modal'
import { Button, buttonClass } from './ui'
import { IconCheck, IconSend } from './icons'
import { telegramShareUrl } from '../lib/momShare'

/** Preview pesan MoM (bisa diedit) lalu Salin atau buka Telegram dengan pesan terisi. */
export default function ShareMomModal({ open, onClose, text }: { open: boolean; onClose: () => void; text: string }) {
  const [msg, setMsg] = useState(text)
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)

  // Setiap kali dibuka: mulai dari template terbaru. Selama terbuka, editan user tidak ditimpa.
  useEffect(() => {
    if (open) {
      setMsg(text)
      setCopied(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg)
      setCopied('ok')
    } catch {
      setCopied('fail')
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Bagikan MoM" width={620}>
      <p className="-mt-3 mb-4 text-sm text-ink2">Review dan ubah pesan sebelum dikirim. Perubahan di sini tidak mengubah MoM.</p>
      <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-[0.14em] text-ink2" htmlFor="share-msg">
        Preview pesan
      </label>
      <textarea id="share-msg" className={`${fieldClass} h-[min(52vh,420px)] resize-y leading-relaxed`} value={msg}
        onChange={(e) => setMsg(e.target.value)} spellCheck={false} />
      <p className="mt-2 text-[12px] text-ink3">
        Link foto/PDF hanya bisa dibuka anggota yang sudah login di Project Hub.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
        <span className="mr-auto text-[13px]" aria-live="polite">
          {copied === 'ok' && <span className="flex items-center gap-1 text-ok"><IconCheck size={15} />Tersalin</span>}
          {copied === 'fail' && <span className="text-bad">Gagal menyalin, salin manual dari kotak di atas.</span>}
        </span>
        <Button type="button" onClick={onClose}>Batal</Button>
        <Button type="button" onClick={copy} disabled={!msg.trim()}>Salin</Button>
        <a href={telegramShareUrl(msg)} target="_blank" rel="noreferrer"
          className={`${buttonClass('dark')} ${msg.trim() ? '' : 'pointer-events-none opacity-50'}`}
          aria-disabled={!msg.trim()}>
          <IconSend size={15} />Kirim ke Telegram
        </a>
      </div>
    </Modal>
  )
}
