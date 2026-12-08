interface ErrorBannerProps {
  message: string | null
  onDismiss?: () => void
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  if (!message) return null
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 py-1 pl-4 pr-1 text-sm text-rose-800">
      <span className="py-2">{message}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md font-medium text-rose-600 hover:bg-rose-100 hover:text-rose-800" aria-label="關閉錯誤訊息">
          ✕
        </button>
      )}
    </div>
  )
}
