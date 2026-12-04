import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react'

/** Textarea yang tingginya mengikuti isi (tanpa scroll di dalam kotak), cocok untuk teks task. */
export default function AutoTextarea({ value, className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px` // +2: border atas & bawah
  }, [value])
  return <textarea ref={ref} rows={1} value={value} className={`resize-none overflow-hidden ${className}`} {...rest} />
}
