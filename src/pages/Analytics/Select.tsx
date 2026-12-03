import { useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { Dropdown } from '../../components/Dropdown'
import { Popover } from '../../components/Popover'
import { Icon } from '../../icons/Icon'
import type { IconName } from '../../icons/iconData'

/** A button that opens a radio list under it (Analytics header and left panel). */
export function Select({ icon, value, options, onChange, label, full, text }: { icon?: IconName; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; label: string; full?: boolean; text?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const current = options.find((o) => o.value === value)
  return (
    <>
      <span ref={ref} className={full ? 'ap-select ap-select--full' : 'ap-select'}>
        <Button variant={full ? 'secondary' : 'ghost'} size="sm" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current?.label ?? ''}`}
          iconLeft={icon && <Icon name={icon} size={16} />} iconRight={<Icon name={open ? 'chevrontop' : 'chevrondown'} size={16} />} onClick={() => setOpen((o) => !o)}
        >{text ?? current?.label}</Button>
      </span>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={ref} matchAnchorWidth={full} placement={full ? 'bottom-start' : 'bottom-end'}>
        <Dropdown variant="radio" value={value} options={options} onChange={(v) => { onChange(Array.isArray(v) ? v[0] : v); setOpen(false) }} />
      </Popover>
    </>
  )
}
