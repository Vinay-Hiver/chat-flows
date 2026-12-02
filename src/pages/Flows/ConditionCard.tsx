// The Condition block's body on the canvas (Figma 37:1253): one outlined box per branch — "If any of", each "Else if",
// then "Else" — with its checks listed under a light tree bracket and each value in a small chip. In the Free canvas each
// box is an output, with its connector on the card edge beside it.
import type { ReactNode } from 'react'
import { branchesOf, fieldById, operatorLabel, needsValue } from './model'
import type { Rule, Step } from './model'

function valueText(r: Rule) {
  const f = fieldById(r.field)
  const v = (r.value ?? '').trim()
  if (!f || !v) return v
  if (f.type === 'number') { const n = Number(v); return Number.isFinite(n) ? n.toLocaleString() : v }
  if (f.type === 'date') { const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) }
  return v
}

function RuleLine({ rule: r }: { rule: Rule }) {
  const f = fieldById(r.field)
  if (!f) return null // nothing to show until a field is picked
  const v = valueText(r)
  return (
    <div className="fb-cc__rule">
      <span className="fb-cc__field">{f.label}</span>
      {/* Comparison and value stay together: when the line is too long, they move under the field as one */}
      <span className="fb-cc__tail">
        <span className="fb-cc__op">{operatorLabel[r.op ?? 'is']}</span>
        {needsValue(r.op) && v && <span className="fb-cc__value" title={v}>{v}</span>}
      </span>
    </div>
  )
}

/** `out(i)` gives what marks branch i as an output (data-out, class, its connector), or nothing in Tree view. */
export function ConditionCard({ step: s, out }: { step: Step; out?: (i: number) => { attrs: Record<string, string | undefined>; className: string; dot: ReactNode } }) {
  const branches = branchesOf(s.data)
  const elseIndex = s.outs.length - 1
  return (
    <div className="fb-cc">
      {branches.map((b, bi) => {
        const o = out?.(bi)
        return (
          <div key={b.id} className={`fb-cc__box${o ? ` ${o.className}` : ''}`} {...(o?.attrs ?? {})}>
            {(() => {
              const shown = b.rules.filter((r) => fieldById(r.field))
              const word = <b>{bi === 0 ? 'If' : 'Else if'}</b>
              // One check reads as a sentence: "If Plan is Elite". "all of" / "any of" and the bracket only appear with two or more.
              if (shown.length <= 1) return <div className="fb-cc__inline">{word}{shown[0] && <RuleLine rule={shown[0]} />}</div>
              return (
                <>
                  <div className="fb-cc__title">{word} <span>{b.match === 'any' ? 'any of' : 'all of'}</span></div>
                  <div className="fb-cc__rules">{shown.map((r, n) => <RuleLine key={r.id ?? n} rule={r} />)}</div>
                </>
              )
            })()}
            {o?.dot}
          </div>
        )
      })}
      {(() => {
        const o = out?.(elseIndex)
        return (
          <div className={`fb-cc__box fb-cc__box--else${o ? ` ${o.className}` : ''}`} {...(o?.attrs ?? {})}>
            <b className="fb-cc__else">Else</b>
            {o?.dot}
          </div>
        )
      })()}
    </div>
  )
}
