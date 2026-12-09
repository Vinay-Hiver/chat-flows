// Shared "Add a step" flyout menu (Figma 42:2904), used by both Tree and Free flow builders.
import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/Icon'
import type { IconName } from '../../icons/iconData'
import { Popover } from '../../components/Popover'
import { isEnding, stepMeta, stepTitle } from './model'
import type { Step, StepType } from './model'

type PickerItem = {
  type: Exclude<StepType, 'start'>
  label: string
  /** One short line under the name. */
  desc: string
  icon: IconName
}

const groups: { label: string; items: PickerItem[] }[] = [
  {
    label: 'INTERACT',
    items: [
      { type: 'message', label: 'Send a message', desc: 'Show a message to the user', icon: 'messagebubble' },
      { type: 'buttons', label: 'Ask with buttons', desc: 'Let users pick from options', icon: 'bullet' },
      { type: 'question', label: 'Ask a question', desc: 'Collect a typed answer', icon: 'helpcircle' },
    ],
  },
  {
    label: 'LOGIC',
    items: [{ type: 'condition', label: 'Check a condition', desc: 'Branch based on user details', icon: 'arrowssplit' }],
  },
  {
    label: 'HAND OFF',
    items: [
      { type: 'aiAgent', label: 'Assign to an AI Agent', desc: 'Let AI handle the conversation', icon: 'aiagent' },
      { type: 'assign', label: 'Assign to an Agent', desc: 'Route the chat to your team', icon: 'assigned' },
      { type: 'end', label: 'End chat', desc: 'Close the conversation', icon: 'tick' },
    ],
  },
]

const iconByType: Record<Exclude<StepType, 'start'>, IconName> = {
  message: 'messagebubble',
  buttons: 'bullet',
  question: 'helpcircle',
  condition: 'arrowssplit',
  aiAgent: 'aiagent',
  assign: 'assigned',
  end: 'tick',
}

const PICKER_W = 308
const PICKER_GAP = 8

export type PickerAnchor = { x: number; y: number; left?: number }

export function BlockPicker({
  insert,
  onPick,
  copied,
  onHeight,
}: {
  insert: boolean
  onPick: (t: StepType | 'paste') => void
  copied?: Step | null
  onHeight?: (h: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  // A duplicated step can go anywhere a new one can (an ending only at the end of a branch).
  const canPaste = copied && copied.type !== 'start' && !(insert && isEnding(copied.type))

  useLayoutEffect(() => {
    if (ref.current && onHeight) onHeight(ref.current.offsetHeight)
  })

  return (
    <div ref={ref} className="fb-picker" role="menu" aria-label="Add a step">
      {canPaste && (
        <div className="fb-picker__group">
          <div className="fb-picker__label">COPIED</div>
          <div className="fb-picker__items">
            <button type="button" role="menuitem" className="fb-picker__item" onClick={() => onPick('paste')}>
              <span className="fb-picker__icon"><Icon name={iconByType[copied.type as Exclude<StepType, 'start'>]} size={14} /></span>
              <span className="fb-picker__name">{`Paste ${stepMeta[copied.type].label}`}</span>
              <span className="fb-picker__sub">{stepTitle(copied)}</span>
            </button>
          </div>
        </div>
      )}
      {groups.map((g) => {
        const list = g.items.filter((item) => !(insert && isEnding(item.type)))
        // A section with nothing to add here (endings in the middle of a branch) isn't shown at all.
        if (list.length === 0) return null
        return (
          <div key={g.label} className="fb-picker__group">
            <div className="fb-picker__label">{g.label}</div>
            <div className="fb-picker__items">
                {list.map((item) => (
                  <button key={item.type} type="button" role="menuitem" className="fb-picker__item" onClick={() => onPick(item.type)}>
                    <span className="fb-picker__icon"><Icon name={item.icon} size={14} /></span>
                    <span className="fb-picker__text">
                      <span className="fb-picker__name">{item.label}</span>
                      <span className="fb-picker__desc">{item.desc}</span>
                    </span>
                  </button>
                ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Opens the block picker vertically centered beside the `+` trigger (flipping left if near the viewport right edge). */
export function BlockPickerPopover<T extends { insert: boolean }>({
  picker,
  copied,
  onClose,
  onPick,
}: {
  picker: { target: T; at: PickerAnchor } | null
  copied?: Step | null
  onClose: () => void
  onPick: (t: StepType | 'paste', target: T) => void
}) {
  const anchor = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(376)

  const left = picker
    ? picker.at.x + PICKER_GAP + PICKER_W > window.innerWidth - 8
      ? Math.max(8, (picker.at.left ?? picker.at.x - 22) - PICKER_W - PICKER_GAP * 2)
      : picker.at.x
    : 0
  const top = picker ? picker.at.y - height / 2 : 0

  return (
    <>
      <div ref={anchor} className="fb-picker-anchor" style={{ left, top }} />
      <Popover open={!!picker} onClose={onClose} anchorRef={anchor} placement="right-start" gap={PICKER_GAP}>
        {picker && (
          <BlockPicker
            insert={picker.target.insert}
            copied={copied}
            onHeight={(h) => setHeight((prev) => (prev === h ? prev : h))}
            onPick={(t) => onPick(t, picker.target)}
          />
        )}
      </Popover>
    </>
  )
}
