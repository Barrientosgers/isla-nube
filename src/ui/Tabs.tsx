import { useId, type KeyboardEvent, type ReactNode } from 'react'

export interface TabDef<T extends string> {
  id: T
  label: string
}

interface Props<T extends string> {
  tabs: readonly TabDef<T>[]
  active: T
  onChange: (id: T) => void
  label: string
  children: ReactNode
}

/**
 * An accessible tab bar: arrow keys move between tabs, Home and End jump to the
 * first and last. Only the active panel is rendered, so hidden dashboards cost nothing.
 */
export function Tabs<T extends string>({ tabs, active, onChange, label, children }: Props<T>) {
  const base = useId()
  const tabId = (id: T) => `${base}-tab-${id}`
  const panelId = `${base}-panel`

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((t) => t.id === active)
    const last = tabs.length - 1
    const next =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (next === null) return
    event.preventDefault()
    const target = tabs[next]!
    onChange(target.id)
    document.getElementById(tabId(target.id))?.focus()
  }

  return (
    <div className="tabs">
      <div className="tablist" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={tabId(tab.id)}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            aria-controls={panelId}
            tabIndex={active === tab.id ? 0 : -1}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div id={panelId} role="tabpanel" aria-labelledby={tabId(active)}>
        {children}
      </div>
    </div>
  )
}
