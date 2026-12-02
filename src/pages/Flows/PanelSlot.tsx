// Holds the builder's side panel. It slides in when a panel opens, and on close keeps the last panel on screen for a moment
// while it slides back out (16px and a fade, same curve as the entrance), then removes it. Switching what's inside doesn't replay either animation.
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

const EXIT_MS = 320 // same duration and curve as the entrance

export function PanelSlot({ show, children }: { show: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(show)
  const [leaving, setLeaving] = useState(false)
  const last = useRef<ReactNode>(children)
  if (show) last.current = children

  useEffect(() => {
    if (show) { setMounted(true); setLeaving(false); return }
    setLeaving(true)
    const t = window.setTimeout(() => { setMounted(false); setLeaving(false) }, EXIT_MS)
    return () => window.clearTimeout(t)
  }, [show])

  if (!show && !mounted) return null
  return <div className={`fb-panel-slot${leaving && !show ? ' is-leaving' : ''}`}>{show ? children : last.current}</div>
}
