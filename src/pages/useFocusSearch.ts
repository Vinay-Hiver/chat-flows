import { useEffect, useRef } from 'react'

/** Puts the cursor in a dropdown's search box as soon as its menu opens. Attach the ref to a wrapper around the Dropdown. */
export function useFocusSearch(open: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() => ref.current?.querySelector<HTMLInputElement>('input[type="search"], input')?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])
  return ref
}
