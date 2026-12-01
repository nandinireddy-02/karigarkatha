import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'

import { cn } from '../lib/cn'
import { authInput, FieldShell } from './fields'

export type SearchableSelectProps = {
  label: string
  value: string
  options: readonly string[]
  onChange: (value: string) => void
  placeholder: string
  searchPlaceholder?: string
  disabled?: boolean
  loading?: boolean
  loadingText?: string
  emptyText?: string
  error?: string | null
  hint?: string
  id?: string
}

/**
 * Searchable dropdown styled to match KarigarKhata auth inputs (`authInput` + Ledger green & gold tokens).
 * Supports mouse, touch, and keyboard navigation (`ArrowDown`, `ArrowUp`, `Enter`, `Escape`).
 */
export function SearchableSelect({
  label,
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder = 'Search…',
  disabled = false,
  loading = false,
  loadingText = 'Loading…',
  emptyText = 'No matches found',
  error,
  hint,
  id,
}: SearchableSelectProps) {
  const autoId = useId()
  const triggerId = id ?? autoId
  const listboxId = `${triggerId}-listbox`

  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const isOpen = open && !disabled

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    const starts: string[] = []
    const contains: string[] = []
    for (const item of options) {
      const lower = item.toLowerCase()
      if (lower.startsWith(q)) starts.push(item)
      else if (lower.includes(q)) contains.push(item)
    }
    return [...starts, ...contains]
  }, [options, query])

  const openDropdown = () => {
    if (disabled) return
    const idx = value ? options.indexOf(value) : 0
    setQuery('')
    setActiveIndex(idx >= 0 ? idx : 0)
    setOpen(true)
  }

  const closeDropdown = (restoreFocus = false) => {
    setOpen(false)
    setQuery('')
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus())
    }
  }

  useEffect(() => {
    if (!isOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || !listRef.current) return
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, isOpen])

  const selectOption = (opt: string) => {
    onChange(opt)
    closeDropdown(true)
  }

  return (
    <FieldShell label={label} htmlFor={triggerId} error={error} hint={hint}>
      <div ref={containerRef} className="relative">
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          disabled={disabled}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-haspopup="listbox"
          aria-invalid={!!error || undefined}
          onClick={() => {
            if (isOpen) closeDropdown()
            else openDropdown()
          }}
          onKeyDown={(e) => {
            if (disabled) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              openDropdown()
            }
          }}
          className={cn(
            authInput,
            'flex min-h-[52px] items-center justify-between gap-2 text-left',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
            error ? 'border-danger' : isOpen ? 'border-primary ring-2 ring-primary/15' : 'border-input-border',
            !value && 'text-muted/70',
          )}
        >
          <span className="min-w-0 flex-1 truncate">{value || placeholder}</span>
          <span className="flex shrink-0 items-center text-muted">
            {loading ? (
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <ChevronDown className={cn('size-4 transition-transform duration-150', isOpen && 'rotate-180 text-primary')} aria-hidden="true" />
            )}
          </span>
        </button>

        {isOpen && (
          <div
            className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-button border border-line bg-surface shadow-device"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                closeDropdown(true)
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                if (filtered.length > 0) setActiveIndex((i) => (i + 1) % filtered.length)
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                if (filtered.length > 0) setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length)
              } else if (e.key === 'Enter') {
                if (filtered[activeIndex]) {
                  e.preventDefault()
                  selectOption(filtered[activeIndex])
                }
              }
            }}
          >
            <div className="flex items-center gap-2 border-b border-line bg-canvas px-3 py-2.5">
              <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActiveIndex(0)
                }}
                placeholder={searchPlaceholder}
                aria-label={`Search ${label.toLowerCase()}`}
                className="w-full min-w-0 bg-transparent font-body text-[15px] text-ink placeholder:text-muted/70 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('')
                    setActiveIndex(0)
                    searchInputRef.current?.focus()
                  }}
                  className="rounded p-1 text-muted hover:bg-neutral-tint hover:text-ink"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={label}
              className="max-h-64 overflow-y-auto overscroll-contain p-1.5"
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2 px-3 py-6 text-[14px] text-muted">
                  <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                  <span>{loadingText}</span>
                </div>
              ) : filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-[14px] text-muted">{emptyText}</p>
              ) : (
                filtered.map((item, idx) => {
                  const isSelected = item === value
                  const isHighlighted = idx === activeIndex
                  return (
                    <button
                      key={item}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-option-index={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectOption(item)}
                      className={cn(
                        'flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[8px] px-3 py-2 text-left font-body text-[15px] transition-colors',
                        isSelected
                          ? 'bg-primary-tint font-semibold text-primary'
                          : isHighlighted
                            ? 'bg-canvas text-ink'
                            : 'text-ink hover:bg-canvas',
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{item}</span>
                      {isSelected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                    </button>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>
    </FieldShell>
  )
}
