import { Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export const SURFACE = 'bg-white border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(15,23,42,0.12)]'

const HEADER_TONES = {
  indigo:  { tile: 'from-indigo-500 to-sky-500 shadow-indigo-500/30',   glow: 'from-indigo-200/60 to-sky-200/40',     eyebrow: 'text-indigo-600' },
  emerald: { tile: 'from-emerald-500 to-teal-500 shadow-emerald-500/30', glow: 'from-emerald-200/60 to-teal-200/40',  eyebrow: 'text-emerald-600' },
  amber:   { tile: 'from-amber-500 to-orange-500 shadow-amber-500/30',   glow: 'from-amber-200/60 to-orange-200/40',  eyebrow: 'text-amber-600' },
  violet:  { tile: 'from-violet-500 to-fuchsia-500 shadow-violet-500/30', glow: 'from-violet-200/60 to-fuchsia-200/40', eyebrow: 'text-violet-600' },
  slate:   { tile: 'from-slate-700 to-slate-900 shadow-slate-900/25',     glow: 'from-slate-200/70 to-indigo-100/50',  eyebrow: 'text-slate-500' },
} as const

export function PageHeader({ title, subtitle, eyebrow, icon: Icon, tone = 'indigo', children }: {
  title: string
  subtitle?: React.ReactNode
  eyebrow?: string
  icon?: React.ElementType
  tone?: keyof typeof HEADER_TONES
  children?: React.ReactNode
}) {
  const t = HEADER_TONES[tone]
  return (
    <header className="relative animate-slide-up">
      <div className={cn('pointer-events-none absolute -top-10 -left-10 w-56 h-40 rounded-full bg-gradient-to-br blur-3xl opacity-70', t.glow)} aria-hidden />
      <div className="relative flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6 justify-between">
        <div className="flex items-center gap-3.5 md:gap-4 min-w-0">
          {Icon && (
            <span className={cn('relative w-12 h-12 md:w-14 md:h-14 rounded-2xl bg-gradient-to-br flex items-center justify-center flex-shrink-0 shadow-lg ring-1 ring-white/40', t.tile)}>
              <span className="absolute inset-0 rounded-2xl bg-gradient-to-b from-white/25 to-transparent" aria-hidden />
              <Icon size={24} className="relative text-white" strokeWidth={2.2} />
            </span>
          )}
          <div className="min-w-0">
            {eyebrow && <p className={cn('text-[11px] font-bold uppercase tracking-[0.16em] mb-0.5', t.eyebrow)}>{eyebrow}</p>}
            <h1 className="text-[26px] md:text-[32px] leading-[1.1] font-extrabold tracking-[-0.02em] text-slate-900">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-slate-500 leading-snug">{subtitle}</p>}
          </div>
        </div>
        {children && <div className="flex flex-wrap items-center gap-2 [&>*]:max-lg:flex-1 [&>*]:max-lg:justify-center">{children}</div>}
      </div>
    </header>
  )
}

type Tone = 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet' | 'slate'

const TONES: Record<Tone, { text: string; bar: string; chip: string }> = {
  indigo:  { text: 'text-indigo-700',  bar: 'from-indigo-400 to-sky-400',      chip: 'bg-indigo-50 text-indigo-600 ring-indigo-100' },
  emerald: { text: 'text-emerald-700', bar: 'from-emerald-400 to-teal-400',    chip: 'bg-emerald-50 text-emerald-600 ring-emerald-100' },
  amber:   { text: 'text-amber-700',   bar: 'from-amber-400 to-orange-400',    chip: 'bg-amber-50 text-amber-600 ring-amber-100' },
  rose:    { text: 'text-rose-700',    bar: 'from-rose-400 to-pink-400',       chip: 'bg-rose-50 text-rose-600 ring-rose-100' },
  violet:  { text: 'text-violet-700',  bar: 'from-violet-400 to-fuchsia-400',  chip: 'bg-violet-50 text-violet-600 ring-violet-100' },
  slate:   { text: 'text-slate-900',   bar: 'from-slate-300 to-slate-400',     chip: 'bg-slate-100 text-slate-600 ring-slate-200' },
}

export function StatTile({ label, value, hint, tone = 'slate', icon: Icon, onClick, active }: {
  label: string; value: string; hint?: string; tone?: Tone; icon?: React.ElementType; onClick?: () => void; active?: boolean
}) {
  const t = TONES[tone]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'relative w-full overflow-hidden text-left rounded-2xl p-4 md:p-5 transition-all duration-200 disabled:cursor-default',
        SURFACE,
        onClick && 'hover:-translate-y-0.5',
        active && 'ring-2 ring-indigo-500/60'
      )}
    >
      <span className={cn('absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r', t.bar)} />
      <div className="flex items-center gap-2 mb-2">
        {Icon && (
          <span className={cn('w-6 h-6 rounded-md flex items-center justify-center ring-1', t.chip)}>
            <Icon size={13} />
          </span>
        )}
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 truncate">{label}</p>
      </div>
      <p className={cn('text-xl md:text-2xl font-extrabold tracking-tight tabular-nums whitespace-nowrap', t.text)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500 truncate">{hint}</p>}
    </button>
  )
}

export function StatusTabs<K extends string>({ tabs, value, onChange }: {
  tabs: { key: K; label: string; count: number; dot?: string }[]
  value: K
  onChange: (k: K) => void
}) {
  return (
    <div className="flex gap-1 p-1 rounded-xl bg-slate-100/80 ring-1 ring-slate-200/60 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map(tab => {
        const active = tab.key === value
        return (
          <button
            key={tab.key}
            onClick={() => onChange(tab.key)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all',
              active ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80' : 'text-slate-500 hover:text-slate-800'
            )}
          >
            {tab.dot && <span className={cn('w-1.5 h-1.5 rounded-full', tab.dot)} />}
            {tab.label}
            <span className={cn(
              'min-w-[18px] px-1 py-px rounded-md text-[10px] font-bold tabular-nums text-center',
              active ? 'bg-indigo-50 text-indigo-700' : 'bg-white/70 text-slate-400'
            )}>{tab.count}</span>
          </button>
        )
      })}
    </div>
  )
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative flex-1 min-w-0 xl:max-w-sm xl:ml-auto">
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="input pl-10 pr-9 bg-white" />
      {value && (
        <button onClick={() => onChange('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Effacer">
          <X size={14} />
        </button>
      )}
    </div>
  )
}

const AVATAR_GRADIENTS = [
  'from-indigo-100 to-sky-100 text-indigo-700 ring-indigo-100',
  'from-emerald-100 to-teal-100 text-emerald-700 ring-emerald-100',
  'from-amber-100 to-orange-100 text-amber-700 ring-amber-100',
  'from-rose-100 to-pink-100 text-rose-700 ring-rose-100',
  'from-violet-100 to-fuchsia-100 text-violet-700 ring-violet-100',
]

export function ClientAvatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const idx = [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_GRADIENTS.length
  const initials = name.split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?'
  return (
    <span className={cn(
      'rounded-full bg-gradient-to-br ring-1 flex items-center justify-center font-bold flex-shrink-0',
      size === 'sm' ? 'w-8 h-8 text-[11px]' : size === 'lg' ? 'w-14 h-14 md:w-16 md:h-16 text-lg rounded-2xl' : 'w-10 h-10 text-xs',
      AVATAR_GRADIENTS[idx]
    )}>
      {initials}
    </span>
  )
}

export function IconAction({ title, onClick, disabled, children, tone = 'slate' }: {
  title: string; onClick: () => void; disabled?: boolean; children: React.ReactNode; tone?: 'slate' | 'indigo' | 'emerald'
}) {
  const hover = { slate: 'hover:text-slate-900 hover:bg-slate-100', indigo: 'hover:text-indigo-700 hover:bg-indigo-50', emerald: 'hover:text-emerald-700 hover:bg-emerald-50' }[tone]
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={e => { e.stopPropagation(); onClick() }}
      disabled={disabled}
      className={cn('w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 transition-colors disabled:opacity-30 disabled:pointer-events-none', hover)}
    >
      {children}
    </button>
  )
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: React.ElementType; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className={cn('rounded-2xl py-16 px-6 text-center', SURFACE)}>
      <div className="mx-auto mb-4 w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 ring-1 ring-indigo-100 flex items-center justify-center">
        <Icon size={24} className="text-indigo-400" />
      </div>
      <p className="font-bold text-slate-800">{title}</p>
      <p className="text-sm text-slate-500 mt-1">{text}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

export function ListSkeleton() {
  return (
    <div className={cn('rounded-2xl divide-y divide-slate-100 overflow-hidden', SURFACE)}>
      {[...Array(6)].map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-5 py-4 animate-pulse">
          <div className="w-10 h-10 rounded-full bg-slate-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-40 rounded bg-slate-100" />
            <div className="h-2.5 w-24 rounded bg-slate-100" />
          </div>
          <div className="h-4 w-20 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  )
}

export function normalizeText(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}
