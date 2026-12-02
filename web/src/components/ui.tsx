import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

type Tone = 'ok' | 'info' | 'warn' | 'bad' | 'soft'

const toneClass: Record<Tone, string> = {
  ok: 'bg-okbg text-ok',
  info: 'bg-infobg text-info',
  warn: 'bg-warnbg text-warn',
  bad: 'bg-badbg text-bad',
  soft: 'bg-soft text-ink2',
}

export function Pill({ tone = 'soft', dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12.5px] font-medium ${toneClass[tone]}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'dark'; size?: 'md' | 'sm' }

export function buttonClass(variant: 'default' | 'dark' = 'default', size: 'md' | 'sm' = 'md') {
  const base =
    'inline-flex items-center gap-2 whitespace-nowrap rounded-full border font-medium transition disabled:cursor-not-allowed disabled:opacity-40'
  const s = size === 'sm' ? 'px-3 py-1.5 text-[13px]' : 'px-[18px] py-2.5 text-sm'
  const v =
    variant === 'dark'
      ? 'border-ink bg-ink text-bg hover:opacity-90'
      : 'border-line bg-panel text-ink hover:bg-soft'
  return `${base} ${s} ${v}`
}

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant, size, className = '', ...rest }, ref) {
  return <button ref={ref} className={`${buttonClass(variant, size)} ${className}`} {...rest} />
})

export function Card({ className = '', children, id }: { className?: string; children: ReactNode; id?: string }) {
  return <div id={id} className={`rounded-3xl border border-line bg-panel ${className}`}>{children}</div>
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3.5 flex items-center justify-between">
      <span className="text-[11.5px] uppercase tracking-[0.22em] text-ink2">{children}</span>
      {right}
    </div>
  )
}

export function Avatar({ text, size = 36 }: { text: string; size?: number }) {
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-full bg-soft text-[12px] font-semibold text-ink"
      style={{ width: size, height: size, fontSize: size < 28 ? 10 : 12 }}
    >
      {text}
    </span>
  )
}

export function Spinner() {
  return <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-soft2 border-t-ink" />
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-2xl bg-badbg px-5 py-4 text-sm text-bad">{message}</div>
}
