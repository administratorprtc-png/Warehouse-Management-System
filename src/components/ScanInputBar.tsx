import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'

interface ScanInputBarProps {
  onScan: (value: string) => void | Promise<void>
  placeholder?: string
  disabled?: boolean
  className?: string
}

const SUBMIT_DELAY_MS = 500

/**
 * Single typeable bar for hardware (wedge) hand scanners.
 *
 * Typed/scanned text stays visible for ~0.5s after the last keystroke, then it
 * is submitted through `onScan` and cleared. Pressing Enter also submits with
 * the same delay so the value is always visible briefly before processing.
 */
export function ScanInputBar({
  onScan,
  placeholder = 'Scan here…',
  disabled = false,
  className = '',
}: ScanInputBarProps) {
  const [display, setDisplay] = useState('')
  const valueRef = useRef('')
  const inputRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const busyRef = useRef(false)
  const submitRef = useRef<() => void>(() => {})

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const submit = useCallback(async () => {
    clearTimer()
    const trimmed = valueRef.current.trim()
    if (!trimmed) return
    // If a previous scan is still saving, retry shortly instead of dropping it.
    if (busyRef.current) {
      timerRef.current = setTimeout(() => submitRef.current(), 200)
      return
    }
    busyRef.current = true
    valueRef.current = ''
    setDisplay('')
    try {
      await onScan(trimmed)
    } finally {
      busyRef.current = false
      if (!disabled) inputRef.current?.focus()
    }
  }, [clearTimer, disabled, onScan])

  useEffect(() => {
    submitRef.current = () => {
      void submit()
    }
  }, [submit])

  const scheduleSubmit = useCallback(() => {
    clearTimer()
    timerRef.current = setTimeout(() => {
      void submit()
    }, SUBMIT_DELAY_MS)
  }, [clearTimer, submit])

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value
    valueRef.current = next
    setDisplay(next)
    scheduleSubmit()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      scheduleSubmit()
    }
  }

  // Keep the bar focused so a hardware scanner can type continuously.
  useEffect(() => {
    if (!disabled) inputRef.current?.focus()
  }, [disabled])

  useEffect(() => {
    if (disabled) return
    const handleGlobalClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('button, a, input, select, textarea, [role="button"]')) return
      inputRef.current?.focus()
    }
    window.addEventListener('click', handleGlobalClick)
    return () => window.removeEventListener('click', handleGlobalClick)
  }, [disabled])

  useEffect(() => clearTimer, [clearTimer])

  return (
    <div
      className={`flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-3 shadow-sm transition-colors focus-within:border-[#1E3A8A] focus-within:ring-2 focus-within:ring-[#DBEAFE] ${
        disabled ? 'opacity-60' : ''
      } ${className}`}
    >
      <span className="material-symbols-rounded text-xl text-[#1E3A8A]">
        barcode_scanner
      </span>
      <input
        ref={inputRef}
        type="text"
        inputMode="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={display}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder={placeholder}
        className="min-h-[48px] flex-1 bg-transparent font-mono text-sm font-semibold text-[#0F172A] outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[#94A3B8] disabled:cursor-not-allowed"
      />
      {display ? (
        <span className="shrink-0 rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1E3A8A]">
          Scan…
        </span>
      ) : (
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">
          Ready
        </span>
      )}
    </div>
  )
}
