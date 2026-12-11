import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Search, BarChart2, BookUser, ScrollText, BadgeEuro, SlidersHorizontal,
  CreditCard, Plus, CornerDownLeft, UserRound
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { DEMO_CLIENTS } from '@/lib/mockData'
import { cn } from '@/lib/utils'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'
const OPEN_EVENT = 'dv:open-command-palette'

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

type Item = { id: string; group: string; label: string; hint?: string; icon: React.ElementType; to: string }

const STATIC_ITEMS: Item[] = [
  { id: 'a-devis',    group: 'Actions', label: 'Créer un devis',      icon: Plus,              to: '/devis?nouveau=1' },
  { id: 'a-facture',  group: 'Actions', label: 'Créer une facture',   icon: Plus,              to: '/factures?nouveau=1' },
  { id: 'a-client',   group: 'Actions', label: 'Ajouter un client',   icon: Plus,              to: '/clients?nouveau=1' },
  { id: 'p-dash',     group: 'Pages',   label: 'Tableau de bord',     icon: BarChart2,         to: '/dashboard' },
  { id: 'p-clients',  group: 'Pages',   label: 'Clients',             icon: BookUser,          to: '/clients' },
  { id: 'p-devis',    group: 'Pages',   label: 'Devis',               icon: ScrollText,        to: '/devis' },
  { id: 'p-factures', group: 'Pages',   label: 'Factures',            icon: BadgeEuro,         to: '/factures' },
  { id: 'p-params',   group: 'Pages',   label: 'Paramètres',          icon: SlidersHorizontal, to: '/parametres' },
  { id: 'p-abo',      group: 'Pages',   label: 'Abonnement',          icon: CreditCard,        to: '/abonnement' },
]

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export default function CommandPalette() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(o => !o)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_EVENT, onOpen)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const { data: clients = [] } = useQuery<{ id: string; nom: string; nom_entreprise: string | null; ville: string | null }[]>({
    queryKey: ['palette-clients', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_CLIENTS
      const { data, error } = await supabase
        .from('clients').select('id, nom, nom_entreprise, ville')
        .eq('user_id', user!.id).order('nom').limit(500)
      if (error) throw error
      return data ?? []
    },
    enabled: open && !!user,
    staleTime: 60_000,
  })

  const items = useMemo<Item[]>(() => {
    const q = normalize(query.trim())
    const statics = q ? STATIC_ITEMS.filter(i => normalize(i.label).includes(q)) : STATIC_ITEMS
    const clientItems: Item[] = q
      ? clients
          .filter(c => normalize(`${c.nom} ${c.nom_entreprise ?? ''} ${c.ville ?? ''}`).includes(q))
          .slice(0, 6)
          .map(c => ({
            id: `c-${c.id}`, group: 'Clients', label: c.nom_entreprise || c.nom,
            hint: [c.nom_entreprise ? c.nom : null, c.ville].filter(Boolean).join(' · '),
            icon: UserRound, to: `/clients/${c.id}`,
          }))
      : []
    return [...clientItems, ...statics]
  }, [query, clients])

  useEffect(() => { setActive(0) }, [query])

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null

  const go = (item: Item) => {
    setOpen(false)
    navigate(item.to)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, items.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter' && items[active]) { e.preventDefault(); go(items[active]) }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
  }

  let lastGroup = ''

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-md animate-fade-in" onClick={() => setOpen(false)} />

      <div className="relative w-full max-w-xl rounded-2xl bg-white/95 backdrop-blur-xl ring-1 ring-slate-200 shadow-2xl shadow-slate-900/25 overflow-hidden animate-scale-in">
        <div className="flex items-center gap-3 px-4 border-b border-slate-100">
          <Search size={18} className="text-slate-400 flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Rechercher un client, une page, une action…"
            className="flex-1 h-14 bg-transparent text-[15px] font-medium text-slate-900 placeholder:text-slate-400"
          />
          <kbd className="hidden sm:block text-[10px] font-semibold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-md">Échap</kbd>
        </div>

        <div ref={listRef} className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">Aucun résultat pour « {query} »</p>
          ) : items.map((item, idx) => {
            const showGroup = item.group !== lastGroup
            lastGroup = item.group
            const Icon = item.icon
            return (
              <div key={item.id}>
                {showGroup && (
                  <p className="px-3 pt-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">{item.group}</p>
                )}
                <button
                  data-idx={idx}
                  onMouseMove={() => setActive(idx)}
                  onClick={() => go(item)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors',
                    idx === active ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700'
                  )}
                >
                  <span className={cn(
                    'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ring-1',
                    idx === active ? 'bg-white ring-indigo-200 text-indigo-600' : 'bg-slate-50 ring-slate-200/70 text-slate-500'
                  )}>
                    <Icon size={15} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold truncate">{item.label}</span>
                    {item.hint && <span className="block text-xs text-slate-400 truncate">{item.hint}</span>}
                  </span>
                  {idx === active && <CornerDownLeft size={14} className="text-indigo-400 flex-shrink-0" />}
                </button>
              </div>
            )
          })}
        </div>

        <div className="hidden sm:flex items-center gap-4 px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 text-[11px] text-slate-400 font-medium">
          <span><kbd className="font-sans font-semibold">↑↓</kbd> naviguer</span>
          <span><kbd className="font-sans font-semibold">↵</kbd> ouvrir</span>
          <span className="ml-auto">Ctrl K / ⌘K</span>
        </div>
      </div>
    </div>
  )
}
