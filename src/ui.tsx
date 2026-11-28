import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './icons'
import { statusTone } from './util'

export function Card({ children, style, pad = true }: { children: ReactNode; style?: React.CSSProperties; pad?: boolean }) {
  return <section className="card" style={{ ...(pad ? {} : { padding: 0 }), ...style }}>{children}</section>
}
export function CardHead({ title, action, to, onAction }: { title: ReactNode; action?: string; to?: string; onAction?: () => void }) {
  return <div className="card-head"><h2>{title}</h2>
    {action && to && <Link to={to} className="card-act">{action}<Icon n="chev" s={14} /></Link>}
    {action && onAction && <button type="button" className="card-act linkbtn" onClick={onAction}>{action}<Icon n="chev" s={14} /></button>}
  </div>
}
export function Pill({ children, tone }: { children: ReactNode; tone?: string }) {
  const t = tone ?? statusTone(typeof children === 'string' ? children : '')
  return <span className={'pill ' + (t || 'grey')}>{children}</span>
}
export function Sub({ children }: { children: ReactNode }) { return <span className="subline">{children}</span> }
export function Mono({ children }: { children: ReactNode }) {
  if (typeof children !== 'string') return <span className="mono">{children}</span>
  const parts = children.split('/')
  return <span className="mono">{parts.map((x, i) => <span key={i}>{x}{i < parts.length - 1 && <>/<wbr /></>}</span>)}</span>
}

export function Stat({ label, value, note, icon, to }: { label: string; value: ReactNode; note?: ReactNode; icon: string; to?: string }) {
  const inner = <section className="card stat"><div><span className="stat-l">{label}</span><span className="stat-v">{value}</span>{note && <span className="stat-n">{note}</span>}</div><div className="stat-i"><Icon n={icon} s={20} /></div></section>
  return to ? <Link to={to} className="plain">{inner}</Link> : inner
}
export function QuickAction({ label, desc, icon, to, onClick }: { label: string; desc: string; icon: string; to?: string; onClick?: () => void }) {
  const body = <><div className="qa-i"><Icon n={icon} s={20} /></div><div className="qa-t"><b>{label}</b><span>{desc}</span></div></>
  return to ? <Link to={to} className="qa">{body}</Link> : <button type="button" className="qa" onClick={onClick}>{body}</button>
}
export function Btn({ children, icon, primary, onClick, to, disabled }: { children: ReactNode; icon?: string; primary?: boolean; onClick?: () => void; to?: string; disabled?: boolean }) {
  const c = 'btn' + (primary ? ' primary' : '')
  const b = <>{icon && <Icon n={icon} s={17} />}<span>{children}</span></>
  return to ? <Link to={to} className={c}>{b}</Link> : <button type="button" className={c} onClick={onClick} disabled={disabled}>{b}</button>
}
export function Chip({ children, on, onClick }: { children: ReactNode; on?: boolean; onClick?: () => void }) {
  return <button type="button" className={'chip' + (on ? ' on' : '')} onClick={onClick}>{children}</button>
}
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
export function DateBlock({ date }: { date?: string | null }) {
  const d = date ? new Date(date + 'T00:00:00') : null
  return <div className="dblock"><div>{d ? MON[d.getMonth()] : 'TBC'}</div><b>{d ? d.getDate() : '—'}</b></div>
}
export function ListRow({ date, title, meta, status, tone, onClick }: { date?: string | null; title: ReactNode; meta?: ReactNode; status?: string; tone?: string; onClick?: () => void }) {
  return <div className={'lrow' + (onClick ? ' click' : '')} onClick={onClick}><DateBlock date={date} /><div className="lrow-t"><b>{title}</b>{meta && <span>{meta}</span>}</div>{status && <Pill tone={tone}>{status}</Pill>}</div>
}
export function Timeline({ items }: { items: { date: string; title: ReactNode; text?: ReactNode; label: string; tone?: string }[] }) {
  return <div>{items.map((t, i) => <div className="tl" key={i}><div className="tl-rail"><i /><span /></div><div className="tl-b"><div className="tl-h"><span>{t.date}</span><Pill tone={t.tone ?? 'blue'}>{t.label}</Pill></div><b>{t.title}</b>{t.text && <p>{t.text}</p>}</div></div>)}</div>
}
export function KV({ k, children }: { k: string; children: ReactNode }) {
  return <div className="kv"><span>{k}</span><div>{children}</div></div>
}
export function Note({ tone = 'navy', icon, children, onClick }: { tone?: 'navy' | 'red' | 'amber' | 'grey'; icon: string; children: ReactNode; onClick?: () => void }) {
  return <div className={'note ' + tone + (onClick ? ' click' : '')} onClick={onClick}><Icon n={icon} s={18} /><div>{children}</div></div>
}
export function Empty({ children }: { children: ReactNode }) { return <p className="empty">{children}</p> }
export function Table({ head, children, min = 720 }: { head: ReactNode[]; children: ReactNode; min?: number }) {
  return <div className="tbl-wrap"><table className="tbl" style={{ minWidth: min }}><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
