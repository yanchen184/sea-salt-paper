import { useState } from 'react'
import { applyTheme, loadTheme, saveTheme, THEME_NAMES, THEMES, type Theme } from '../lib/theme'

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(loadTheme)

  function choose(next: Theme) {
    setTheme(next)
    saveTheme(next)
    applyTheme(next)
  }

  return (
    <fieldset className="flex gap-1 rounded-full bg-surface/90 p-0.5 text-xs shadow-md ring-1 ring-line desk:gap-1.5 desk:rounded-2xl desk:p-1.5 desk:text-lg">
      <legend className="sr-only">美術風格</legend>
      {THEMES.map((t) => (
        <label
          key={t}
          data-testid={`theme-${t}`}
          className="flex min-h-11 cursor-pointer items-center rounded-full px-3 py-1 font-semibold desk:rounded-xl desk:px-[39px] desk:font-bold text-ink-muted transition hover:text-ink has-[:checked]:bg-accent has-[:checked]:text-on-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent"
        >
          <input type="radio" name="theme" value={t} checked={theme === t} onChange={() => choose(t)} className="sr-only" />
          {THEME_NAMES[t]}
        </label>
      ))}
    </fieldset>
  )
}
