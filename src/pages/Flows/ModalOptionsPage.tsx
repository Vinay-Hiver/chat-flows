// Individual block-card layout explorations (/modal.html):
// Different ways to arrange the icon, title, and subtext inside one picker card/row.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/Icon'
import { Button } from '../../components/Button'
import { Tabs } from '../../components/Tabs'
import { stepMeta } from './model'
import type { StepType } from './model'
import './FlowBuilder.css'
import './ModalOptionsPage.css'

type BlockType = Exclude<StepType, 'start'>
type ViewScope = 'pair' | 'all'

const ALL_BLOCKS: BlockType[] = ['message', 'buttons', 'question', 'condition', 'aiAgent', 'assign', 'end']
const PAIR_BLOCKS: BlockType[] = ['buttons', 'aiAgent']

type VariantDef = {
  id: string
  name: string
  tag: string
  about: string
  wide?: boolean
  stackClass?: string
  renderItem: (t: BlockType, picked: boolean, onPick: () => void) => ReactNode
}

export function ModalOptionsPage() {
  const [scope, setScope] = useState<ViewScope>('pair')
  const [picked, setPicked] = useState<Record<string, BlockType>>({})

  const items = scope === 'pair' ? PAIR_BLOCKS : ALL_BLOCKS

  const variants: VariantDef[] = [
    {
      id: 'centered-chip',
      name: '1 · Centered Icon Chip + Stacked Text',
      tag: 'Balanced row',
      about: '32px tinted square centered vertically beside Title + wrapped Subtext (no ellipsis).',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-1 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-chip mc-chip--32"><Icon name={m.icon} size={16} /></span>
            <span className="mc-opt-1__text">
              <span className="mc-title">{m.label}</span>
              <span className="mc-sub">{m.description}</span>
            </span>
          </button>
        )
      },
    },
    {
      id: 'inline-head',
      name: '2 · Inline Icon + Title, Full-Width Subtext',
      tag: 'Max text room',
      about: 'Small icon sits beside the title so the subtext spans the entire card width underneath.',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-2 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-opt-2__head">
              <span className="mc-chip mc-chip--22"><Icon name={m.icon} size={14} /></span>
              <span className="mc-title">{m.label}</span>
            </span>
            <span className="mc-sub">{m.description}</span>
          </button>
        )
      },
    },
    {
      id: 'framed-card',
      name: '3 · Framed Card + Top-Aligned Icon Tile',
      tag: 'Tactile cards',
      about: 'Crisp bordered card with a 36px tinted tile, top-aligned text, and hover chevron.',
      stackClass: 'mc-stack--spaced',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-3 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-chip mc-chip--36"><Icon name={m.icon} size={16} /></span>
            <span className="mc-opt-3__text">
              <span className="mc-title">{m.label}</span>
              <span className="mc-sub">{m.description}</span>
            </span>
            <span className="mc-opt-3__arrow"><Icon name="chevronright" size={16} /></span>
          </button>
        )
      },
    },
    {
      id: 'vertical-tile',
      name: '4 · Stacked Vertical Tile (2-Column Grid)',
      tag: 'Compact height',
      about: 'Icon above Title and Subtext—works cleanly in a 2-up grid without crowding.',
      wide: true,
      stackClass: 'mc-stack--grid2',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-4 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-chip mc-chip--28"><Icon name={m.icon} size={16} /></span>
            <span className="mc-opt-4__text">
              <span className="mc-title">{m.label}</span>
              <span className="mc-sub">{m.description}</span>
            </span>
          </button>
        )
      },
    },
    {
      id: 'bare-icon',
      name: '5 · Bare Tinted Icon (No Chip Box)',
      tag: 'Light & minimal',
      about: 'Removes the square background behind the icon for a lighter, uncluttered list.',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-5 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-opt-5__icon"><Icon name={m.icon} size={16} /></span>
            <span className="mc-opt-5__text">
              <span className="mc-title">{m.label}</span>
              <span className="mc-sub">{m.description}</span>
            </span>
          </button>
        )
      },
    },
    {
      id: 'split-rail',
      name: '6 · Left Color Gutter Card',
      tag: 'High scanability',
      about: 'Full-height pastel icon strip on the left makes step categories easy to spot.',
      stackClass: 'mc-stack--spaced',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-6 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-opt-6__rail"><Icon name={m.icon} size={16} /></span>
            <span className="mc-opt-6__body">
              <span className="mc-title">{m.label}</span>
              <span className="mc-sub">{m.description}</span>
            </span>
          </button>
        )
      },
    },
    {
      id: 'trailing-icon',
      name: '7 · Title-First with Trailing Icon',
      tag: 'Fast word scan',
      about: 'Flush-left text lets eyes scan block names straight down; icon anchors the right.',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-7 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-opt-7__text">
              <span className="mc-title">{m.label}</span>
              <span className="mc-sub">{m.description}</span>
            </span>
            <span className="mc-chip mc-chip--28"><Icon name={m.icon} size={14} /></span>
          </button>
        )
      },
    },
    {
      id: 'hover-subtext',
      name: '8 · Compact Row + Subtext on Hover',
      tag: 'Ultra compact',
      about: 'Shows just icon + title at rest, then expands the subtext smoothly on hover or click.',
      renderItem: (t, isPicked, onPick) => {
        const m = stepMeta[t]
        return (
          <button key={t} type="button" className={`mc-opt-8 tone-${m.tone}${isPicked ? ' is-picked' : ''}`} onClick={onPick}>
            <span className="mc-chip mc-chip--22"><Icon name={m.icon} size={14} /></span>
            <span className="mc-opt-8__text">
              <span className="mc-opt-8__row">
                <span className="mc-title">{m.label}</span>
              </span>
              <span className="mc-opt-8__sub">{m.description}</span>
            </span>
          </button>
        )
      },
    },
  ]

  return (
    <div className="mc-page">
      <header className="mc-header">
        <div className="mc-header__left">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { window.location.pathname = '/' }}
            iconLeft={<Icon name="arrowback" size={16} />}
          >
            Back to flow
          </Button>
          <div className="mc-header__titles">
            <h1 className="mc-header__title">Individual Card — Icon, Title &amp; Subtext Options</h1>
            <p className="mc-header__sub">Compare 8 ways to arrange icon, title, and description inside each block option.</p>
          </div>
        </div>
        <div className="mc-header__right">
          <Tabs
            tabs={[
              { value: 'pair', label: 'Short + long sample (2)' },
              { value: 'all', label: 'Full block list (7)' },
            ]}
            value={scope}
            onChange={(v) => setScope(v as ViewScope)}
            variant="filled"
            aria-label="Preview count"
          />
        </div>
      </header>

      <main className="mc-stage">
        <div className="mc-grid">
          {variants.map((v) => (
            <section key={v.id} className="mc-specimen">
              <div className="mc-specimen__head">
                <div className="mc-specimen__top">
                  <h2 className="mc-specimen__name">{v.name}</h2>
                  <span className="mc-specimen__tag">{v.tag}</span>
                </div>
                <p className="mc-specimen__about">{v.about}</p>
              </div>

              <div className={`mc-popover${v.wide ? ' mc-popover--wide' : ''}`}>
                <div className="mc-popover__label">
                  {scope === 'pair' ? 'Sample items (short + long)' : 'All blocks'}
                </div>
                <div className={`mc-stack${v.stackClass ? ` ${v.stackClass}` : ''}`}>
                  {items.map((t) =>
                    v.renderItem(
                      t,
                      picked[v.id] === t,
                      () => setPicked((p) => ({ ...p, [v.id]: t })),
                    ),
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  )
}
