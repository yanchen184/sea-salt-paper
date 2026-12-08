import type { ReactNode } from 'react'
import type { Hint } from './actionHints'

interface ActionButtonProps {
  hint: Hint
  busy: boolean
  onClick: () => void
  testId: string
  tone?: 'primary' | 'secondary' | 'danger'
  /** 只保留 title，不顯示可見的原因文字 */
  hideReason?: boolean
  /** 同一列已有相同原因時，原因只給螢幕閱讀器 */
  repeatReason?: boolean
  children: ReactNode
}

const TONES = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  secondary: 'bg-surface text-heading ring-1 ring-inset ring-accent/60 hover:bg-accent/10',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
}

export function ActionButton({ hint, busy, onClick, testId, tone = 'primary', hideReason = false, repeatReason = false, children }: ActionButtonProps) {
  const reasonId = `${testId}-reason`
  const caption = hideReason ? null : hint.reason
  return (
    <div className="flex flex-col items-start gap-1 desk:flex-1 desk:items-stretch">
      <button
        type="button"
        data-testid={testId}
        disabled={!hint.enabled || busy}
        title={hint.reason ?? undefined}
        aria-describedby={caption ? reasonId : undefined}
        onClick={onClick}
        className={`min-h-11 rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm desk:min-h-[3.25rem] desk:rounded-xl desk:whitespace-nowrap desk:px-4 desk:text-lg shadow-sm transition disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted disabled:ring-0 ${TONES[tone]}`}
      >
        {children}
      </button>
      {caption && (
        <span id={reasonId} data-testid={reasonId} className={repeatReason ? 'sr-only' : 'max-w-[10rem] text-[10px] leading-tight text-ink-muted sm:max-w-[12rem] sm:text-xs sm:leading-snug desk:hidden'}>
          {caption}
        </span>
      )}
    </div>
  )
}
