import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { formatEuros, formatDate } from '@/lib/utils'
import type { DashboardStats, Devis, Facture, Client } from '@/types/database'
import {
  TrendingUp, Hourglass, ScrollText, BadgeEuro,
  AlertCircle, ArrowRight, BookUser, BarChart3,
  X, ArrowUpRight, Zap, ChevronRight,
  ClipboardCheck, Loader2, CheckCircle, Receipt, FileText
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from 'recharts'
import { cn } from '@/lib/utils'
import { DEMO_STATS, DEMO_DEVIS, DEMO_FACTURES, DEMO_CHART } from '@/lib/mockData'
import toast from 'react-hot-toast'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

function useCountUp(target: number, duration = 1100) {
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setValue(target); return }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min((now - start) / duration, 1)
      setValue(target * (1 - Math.pow(2, -10 * t)))
      if (t < 1) raf = requestAnimationFrame(tick)
      else setValue(target)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}

type Tone = 'blue' | 'green' | 'amber' | 'violet'

const TONE: Record<Tone, { icon: string; glow: string; line: string }> = {
  blue:   { icon: 'text-sky-600 bg-sky-50 ring-sky-100',             glow: 'bg-sky-200',     line: 'from-sky-400/0 via-sky-400 to-sky-400/0' },
  green:  { icon: 'text-emerald-600 bg-emerald-50 ring-emerald-100', glow: 'bg-emerald-200', line: 'from-emerald-400/0 via-emerald-400 to-emerald-400/0' },
  amber:  { icon: 'text-amber-600 bg-amber-50 ring-amber-100',       glow: 'bg-amber-200',   line: 'from-amber-400/0 via-amber-400 to-amber-400/0' },
  violet: { icon: 'text-violet-600 bg-violet-50 ring-violet-100',    glow: 'bg-violet-200',  line: 'from-violet-400/0 via-violet-400 to-violet-400/0' },
}

const CARD = 'bg-white border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(15,23,42,0.12)]'

function KpiCard({
  label, value, sub, tone, icon: Icon, onClick, pulse, delay = 0, shortLabel, shortValue
}: {
  label: string; value: string; sub?: string; shortLabel?: string; shortValue?: string
  tone: Tone; icon: React.ElementType
  onClick?: () => void; pulse?: boolean; delay?: number
}) {
  const t = TONE[tone]
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ animationDelay: `${delay}ms`, animationFillMode: 'both' }}
      className={cn(
        'group relative overflow-hidden text-left rounded-xl md:rounded-2xl p-2.5 md:p-4 xl:p-5 min-w-0 hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(15,23,42,0.04),0_20px_40px_-16px_rgba(15,23,42,0.18)] transition-all duration-300 animate-slide-up',
        CARD
      )}
    >
      <div className={cn('pointer-events-none absolute -top-16 -right-16 w-40 h-40 rounded-full blur-3xl opacity-0 group-hover:opacity-60 transition-opacity duration-500', t.glow)} />
      <div className={cn('absolute inset-x-6 top-0 h-[2px] bg-gradient-to-r opacity-70', t.line)} />

      <div className="relative flex items-start justify-between mb-2 md:mb-4 xl:mb-6">
        <div className={cn('w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl flex items-center justify-center ring-1', t.icon)}>
          <Icon className="w-3.5 h-3.5 md:w-[18px] md:h-[18px]" strokeWidth={2} />
        </div>
        {pulse ? (
          <span className="relative flex h-2 w-2 mt-1">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
          </span>
        ) : (
          <ArrowUpRight size={16} className="hidden md:block text-slate-300 group-hover:text-slate-600 transition-colors" />
        )}
      </div>

      <p className="relative text-[10px] md:text-[11px] font-bold md:uppercase md:tracking-[0.12em] text-slate-400 truncate">
        <span className="md:hidden">{shortLabel ?? label}</span>
        <span className="hidden md:inline">{label}</span>
      </p>
      <p className="relative mt-1 md:mt-1.5 text-[15px] md:text-[22px] xl:text-[28px] leading-none font-bold text-slate-900 tracking-tight tabular-nums whitespace-nowrap">
        <span className="md:hidden">{shortValue ?? value}</span>
        <span className="hidden md:inline">{value}</span>
      </p>
      {sub && <p className="relative mt-2 text-xs font-medium text-slate-500 hidden md:block">{sub}</p>}
    </button>
  )
}

const STATUS_CFG: Record<string, { label: string; cls: string }> = {
  en_attente: { label: 'En attente', cls: 'text-amber-700 bg-amber-50 ring-amber-200' },
  accepte:    { label: 'Signé',      cls: 'text-emerald-700 bg-emerald-50 ring-emerald-200' },
  payee:      { label: 'Payée',      cls: 'text-emerald-700 bg-emerald-50 ring-emerald-200' },
  refuse:     { label: 'Refusé',     cls: 'text-rose-700 bg-rose-50 ring-rose-200' },
  retard:     { label: 'En retard',  cls: 'text-rose-700 bg-rose-50 ring-rose-200' },
  expire:     { label: 'Expiré',     cls: 'text-slate-500 bg-slate-100 ring-slate-200' },
  annulee:    { label: 'Annulée',    cls: 'text-slate-500 bg-slate-100 ring-slate-200' },
}

function StatusBadge({ statut }: { statut: string }) {
  const cfg = STATUS_CFG[statut] ?? { label: statut, cls: 'text-slate-500 bg-slate-100 ring-slate-200' }
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ring-1', cfg.cls)}>
      {cfg.label}
    </span>
  )
}

/* ── Badges ─────────────────────────────────────────────────── */
const STATUT_DEVIS_CFG = {
  en_attente: { label: 'En attente', badge: 'badge-amber',   dot: 'bg-amber-400' },
  accepte:    { label: 'Signé',      badge: 'badge-green',   dot: 'bg-emerald-400' },
  refuse:     { label: 'Refusé',     badge: 'badge-red',     dot: 'bg-red-400' },
  expire:     { label: 'Expiré',     badge: 'badge-gray',    dot: 'bg-slate-300' },
} as const

const STATUT_FACTURE_CFG = {
  en_attente: { label: 'En attente', badge: 'badge-amber',   dot: 'bg-amber-400' },
  payee:      { label: 'Payée ✓',   badge: 'badge-green',   dot: 'bg-emerald-400' },
  retard:     { label: 'En retard', badge: 'badge-red',      dot: 'bg-red-500' },
  annulee:    { label: 'Annulée',   badge: 'badge-gray',     dot: 'bg-slate-300' },
} as const

function BadgeDevis({ statut }: { statut: string }) {
  const cfg = STATUT_DEVIS_CFG[statut as keyof typeof STATUT_DEVIS_CFG]
  return <span className={cn('badge', cfg?.badge ?? 'badge-gray')}>{cfg?.label ?? statut}</span>
}

function BadgeFacture({ statut }: { statut: string }) {
  const cfg = STATUT_FACTURE_CFG[statut as keyof typeof STATUT_FACTURE_CFG]
  return <span className={cn('badge', cfg?.badge ?? 'badge-gray')}>{cfg?.label ?? statut}</span>
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl px-4 py-3 text-sm bg-white/95 backdrop-blur border border-slate-200 shadow-xl shadow-slate-900/10">
      <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mb-1">{label}</p>
      <p className="text-slate-900 font-bold text-base tabular-nums">{formatEuros(payload[0].value)}</p>
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   DRAWER FACTURES
   mode: 'mois' | 'annuel' | 'en_attente'
══════════════════════════════════════════════════════════════ */
type FactureDrawerMode = 'mois' | 'annuel' | 'en_attente'
type FactureFilter = 'tous' | 'en_attente' | 'payee' | 'retard' | 'annulee'

const FACTURE_FILTERS: { key: FactureFilter; label: string; dotCls?: string }[] = [
  { key: 'tous',       label: 'Toutes' },
  { key: 'en_attente', label: 'En attente',  dotCls: 'bg-amber-400' },
  { key: 'retard',     label: 'En retard',   dotCls: 'bg-red-500' },
  { key: 'payee',      label: 'Payées',      dotCls: 'bg-emerald-400' },
  { key: 'annulee',    label: 'Annulées',    dotCls: 'bg-slate-300' },
]

const MOYEN_PAIEMENT_OPTIONS = [
  { value: 'virement', label: 'Virement' },
  { value: 'cheque',   label: 'Chèque' },
  { value: 'especes',  label: 'Espèces' },
  { value: 'carte',    label: 'Carte' },
  { value: 'autre',    label: 'Autre' },
]

function FacturesDrawer({ mode, onClose }: { mode: FactureDrawerMode; onClose: () => void }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const now = new Date()
  const defaultFilter: FactureFilter = mode === 'en_attente' ? 'en_attente' : 'tous'
  const [filter, setFilter] = useState<FactureFilter>(defaultFilter)
  const [payingId, setPayingId] = useState<string | null>(null)
  const [payDate, setPayDate] = useState(now.toISOString().slice(0, 10))
  const [payMoyen, setPayMoyen] = useState<string>('virement')

  const TITLE = {
    mois:       'CA ce mois',
    annuel:     'CA annuel',
    en_attente: 'Paiements en attente',
  }[mode]

  const { data: allFactures = [], isLoading } = useQuery<Facture[]>({
    queryKey: ['factures-drawer', user?.id, mode],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_FACTURES

      let query = supabase
        .from('factures').select('*, clients(nom, email)')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false })

      if (mode === 'mois') {
        const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
        const end   = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString()
        query = query.gte('date_creation', start).lte('date_creation', end)
      } else if (mode === 'annuel') {
        const start = new Date(now.getFullYear(), 0, 1).toISOString()
        const end   = new Date(now.getFullYear(), 11, 31).toISOString()
        query = query.gte('date_creation', start).lte('date_creation', end)
      } else {
        query = query.in('statut', ['en_attente', 'retard'])
      }

      const { data, error } = await query
      if (error) throw error
      return (data ?? []) as unknown as Facture[]
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_FACTURES : undefined,
  })

  const marquerPayee = useMutation({
    mutationFn: async ({ id, date, moyen }: { id: string; date: string; moyen: string }) => {
      const { error } = await supabase.from('factures').update({
        statut: 'payee',
        date_paiement: date,
        moyen_paiement: moyen as never,
      }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['factures-drawer'] })
      qc.invalidateQueries({ queryKey: ['factures-recent'] })
      qc.invalidateQueries({ queryKey: ['factures'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      setPayingId(null)
      toast.success('Facture marquée payée !')
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  const marquerRetard = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('factures').update({ statut: 'retard' }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['factures-drawer'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
  })

  const filtered = filter === 'tous' ? allFactures : allFactures.filter(f => f.statut === filter)

  const counts: Record<FactureFilter, number> = {
    tous:       allFactures.length,
    en_attente: allFactures.filter(f => f.statut === 'en_attente').length,
    payee:      allFactures.filter(f => f.statut === 'payee').length,
    retard:     allFactures.filter(f => f.statut === 'retard').length,
    annulee:    allFactures.filter(f => f.statut === 'annulee').length,
  }

  const totalFiltered = filtered.reduce((s, f) => s + f.montant_total, 0)
  const totalPayee    = allFactures.filter(f => f.statut === 'payee').reduce((s, f) => s + f.montant_total, 0)
  const totalEnAttente = allFactures.filter(f => ['en_attente', 'retard'].includes(f.statut)).reduce((s, f) => s + f.montant_total, 0)

  return (
    <>
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={onClose} />
      <div className="fixed right-0 top-0 bottom-0 w-full max-w-lg bg-white shadow-2xl z-50 flex flex-col animate-slide-in-right">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="font-bold text-slate-800 text-base">{TITLE}</h2>
            <p className="text-xs text-slate-400">{allFactures.length} facture(s)</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { onClose(); navigate('/factures') }}
              className="btn-sm btn-secondary gap-1.5 text-xs"
            >
              Gérer <ArrowUpRight size={11} />
            </button>
            <button onClick={onClose} className="btn-icon btn-ghost"><X size={16} /></button>
          </div>
        </div>

        {/* Résumé financier */}
        <div className="grid grid-cols-2 gap-3 px-5 py-3 bg-slate-50 border-b border-slate-100">
          <div className="bg-white rounded-xl px-3 py-2.5 border border-slate-100">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Encaissé</p>
            <p className="text-base font-extrabold text-emerald-700">{formatEuros(totalPayee)}</p>
          </div>
          <div className="bg-white rounded-xl px-3 py-2.5 border border-slate-100">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">À encaisser</p>
            <p className="text-base font-extrabold text-amber-700">{formatEuros(totalEnAttente)}</p>
          </div>
        </div>

        {/* Filtres */}
        <div className="flex gap-1.5 px-4 py-3 border-b border-slate-100 overflow-x-auto">
          {FACTURE_FILTERS.map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all',
                filter === f.key
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              )}
            >
              {f.dotCls && <span className={cn('w-1.5 h-1.5 rounded-full', f.dotCls)} />}
              {f.label}
              <span className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-extrabold',
                filter === f.key ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-500'
              )}>
                {counts[f.key]}
              </span>
            </button>
          ))}
        </div>

        {/* Total du filtre actif */}
        {filter !== 'tous' && totalFiltered > 0 && (
          <div className="px-5 py-2 bg-brand-50 border-b border-brand-100">
            <p className="text-xs font-bold text-brand-700">
              Total {FACTURE_FILTERS.find(f => f.key === filter)?.label?.toLowerCase()} : {formatEuros(totalFiltered)}
            </p>
          </div>
        )}

        {/* Liste */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-8 text-center text-slate-300">
              <Loader2 size={28} className="mx-auto mb-3 animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center">
              <Receipt size={32} className="mx-auto mb-3 text-slate-200" />
              <p className="text-sm font-semibold text-slate-400">Aucune facture</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {filtered.map(f => {
                const client = f.clients as Client | undefined
                const cfg = STATUT_FACTURE_CFG[f.statut as keyof typeof STATUT_FACTURE_CFG]
                const isPaying = payingId === f.id
                const isRetard = f.date_echeance && f.statut === 'en_attente'
                  && new Date(f.date_echeance) < now

                return (
                  <div key={f.id} className="px-5 py-4 hover:bg-slate-50/60 transition-colors">

                    <div className="flex items-start gap-3">
                      <div className={cn('w-2 h-2 rounded-full mt-1.5 flex-shrink-0', cfg?.dot ?? 'bg-slate-300')} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-sm font-bold text-slate-800">{f.numero}</span>
                          <BadgeFacture statut={f.statut} />
                          {isRetard && (
                            <span className="badge badge-red text-[10px]">⚠ Retard</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {client?.nom ?? '—'}
                          <span className="text-slate-300 mx-1">·</span>
                          {formatDate(f.date_creation)}
                          {f.date_echeance && (
                            <span className={cn(
                              'ml-1',
                              isRetard ? 'text-red-500 font-bold' : 'text-slate-400'
                            )}>
                              · échéance {formatDate(f.date_echeance)}
                            </span>
                          )}
                          {f.date_paiement && (
                            <span className="ml-1 text-emerald-600 font-semibold">
                              · payée {formatDate(f.date_paiement)}
                            </span>
                          )}
                        </p>
                        {f.moyen_paiement && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            via {MOYEN_PAIEMENT_OPTIONS.find(m => m.value === f.moyen_paiement)?.label}
                          </p>
                        )}
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-extrabold text-slate-800">{formatEuros(f.montant_total)}</p>
                        {f.montant_ht !== f.montant_total && (
                          <p className="text-[10px] text-slate-400">HT {formatEuros(f.montant_ht)}</p>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    {(f.statut === 'en_attente' || f.statut === 'retard') && !isPaying && (
                      <div className="flex items-center gap-2 mt-2.5 ml-5">
                        <button
                          onClick={() => setPayingId(f.id)}
                          className="btn-sm btn text-[11px] bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-0 gap-1"
                        >
                          <BadgeEuro size={10} /> Marquer payée
                        </button>
                        {f.statut === 'en_attente' && isRetard && (
                          <button
                            onClick={() => marquerRetard.mutate(f.id)}
                            className="btn-sm btn text-[11px] bg-red-50 text-red-600 hover:bg-red-100 border-0"
                          >
                            Retard
                          </button>
                        )}
                        <button
                          onClick={() => { onClose(); navigate('/factures') }}
                          className="btn-sm btn text-[11px] bg-slate-50 text-slate-500 hover:bg-slate-100 border-0 gap-1"
                        >
                          <ArrowUpRight size={10} /> Voir
                        </button>
                      </div>
                    )}

                    {/* Formulaire paiement inline */}
                    {isPaying && (
                      <div className="ml-5 mt-3 p-3 bg-emerald-50 rounded-xl border border-emerald-200 space-y-2.5">
                        <p className="text-xs font-bold text-emerald-800">Enregistrer le paiement</p>
                        <div className="flex gap-2">
                          <div className="flex-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Date</label>
                            <input
                              type="date" value={payDate}
                              onChange={e => setPayDate(e.target.value)}
                              className="input text-xs py-1.5 mt-0.5"
                            />
                          </div>
                          <div className="flex-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Moyen</label>
                            <select
                              value={payMoyen} onChange={e => setPayMoyen(e.target.value)}
                              className="input text-xs py-1.5 mt-0.5 appearance-none"
                            >
                              {MOYEN_PAIEMENT_OPTIONS.map(m => (
                                <option key={m.value} value={m.value}>{m.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => marquerPayee.mutate({ id: f.id, date: payDate, moyen: payMoyen })}
                            disabled={marquerPayee.isPending}
                            className="btn-primary btn-sm flex-1 gap-1.5 text-xs"
                          >
                            {marquerPayee.isPending
                              ? <Loader2 size={11} className="animate-spin" />
                              : <CheckCircle size={11} />
                            }
                            Confirmer
                          </button>
                          <button
                            onClick={() => setPayingId(null)}
                            className="btn-secondary btn-sm text-xs"
                          >
                            Annuler
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/* ══════════════════════════════════════════════════════════════
   DRAWER DEVIS
══════════════════════════════════════════════════════════════ */
type DevisFilter = 'tous' | 'en_attente' | 'accepte' | 'refuse' | 'expire'

const DEVIS_FILTERS: { key: DevisFilter; label: string; dotCls?: string }[] = [
  { key: 'tous',       label: 'Tous' },
  { key: 'en_attente', label: 'En attente',  dotCls: 'bg-amber-400' },
  { key: 'accepte',    label: 'Signés',      dotCls: 'bg-emerald-400' },
  { key: 'refuse',     label: 'Refusés',     dotCls: 'bg-red-400' },
  { key: 'expire',     label: 'Expirés',     dotCls: 'bg-slate-300' },
]

function DevisDrawer({ onClose }: { onClose: () => void }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [filter, setFilter] = useState<DevisFilter>('en_attente')

  const { data: allDevis = [], isLoading } = useQuery<Devis[]>({
    queryKey: ['devis-all', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_DEVIS
      const { data, error } = await supabase
        .from('devis').select('*, clients(nom, email)')
        .eq('user_id', user!.id).order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as Devis[]
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_DEVIS : undefined,
  })

  const convertirEnFacture = useMutation({
    mutationFn: async (devisId: string) => {
      const { data, error } = await supabase.rpc('convertir_devis_en_facture', {
        p_devis_id: devisId, p_user_id: user!.id
      })
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['devis-all'] })
      qc.invalidateQueries({ queryKey: ['devis-recent'] })
      qc.invalidateQueries({ queryKey: ['factures'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success('Converti en facture !')
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  const updateStatut = useMutation({
    mutationFn: async ({ id, statut }: { id: string; statut: string }) => {
      const { error } = await supabase.from('devis').update({ statut }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['devis-all'] })
      qc.invalidateQueries({ queryKey: ['devis-recent'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
  })

  const filtered = filter === 'tous' ? allDevis : allDevis.filter(d => d.statut === filter)
  const counts: Record<DevisFilter, number> = {
    tous:       allDevis.length,
    en_attente: allDevis.filter(d => d.statut === 'en_attente').length,
    accepte:    allDevis.filter(d => d.statut === 'accepte').length,
    refuse:     allDevis.filter(d => d.statut === 'refuse').length,
    expire:     allDevis.filter(d => d.statut === 'expire').length,
  }
  const totalFiltered = filtered.reduce((s, d) => s + d.montant_total, 0)

  return (
    <>
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={onClose} />
      <div className="fixed right-0 top-0 bottom-0 w-full max-w-lg bg-white shadow-2xl z-50 flex flex-col animate-slide-in-right">

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="font-bold text-slate-800 text-base">Suivi des devis</h2>
            <p className="text-xs text-slate-400">{allDevis.length} devis au total</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { onClose(); navigate('/devis') }} className="btn-sm btn-secondary gap-1.5 text-xs">
              Gérer <ArrowUpRight size={11} />
            </button>
            <button onClick={onClose} className="btn-icon btn-ghost"><X size={16} /></button>
          </div>
        </div>

        {/* Résumé */}
        <div className="grid grid-cols-2 gap-3 px-5 py-3 bg-slate-50 border-b border-slate-100">
          <div className="bg-white rounded-xl px-3 py-2.5 border border-slate-100">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">En attente</p>
            <p className="text-base font-extrabold text-amber-700">{counts.en_attente} devis</p>
          </div>
          <div className="bg-white rounded-xl px-3 py-2.5 border border-slate-100">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Signés</p>
            <p className="text-base font-extrabold text-emerald-700">{counts.accepte} devis</p>
          </div>
        </div>

        <div className="flex gap-1.5 px-4 py-3 border-b border-slate-100 overflow-x-auto">
          {DEVIS_FILTERS.map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all',
                filter === f.key ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              )}
            >
              {f.dotCls && <span className={cn('w-1.5 h-1.5 rounded-full', f.dotCls)} />}
              {f.label}
              <span className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-extrabold',
                filter === f.key ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-500'
              )}>
                {counts[f.key]}
              </span>
            </button>
          ))}
        </div>

        {totalFiltered > 0 && (
          <div className="px-5 py-2 bg-brand-50 border-b border-brand-100">
            <p className="text-xs font-bold text-brand-700">Total : {formatEuros(totalFiltered)}</p>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-8 text-center"><Loader2 size={28} className="mx-auto text-slate-300 animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center">
              <FileText size={32} className="mx-auto mb-3 text-slate-200" />
              <p className="text-sm font-semibold text-slate-400">Aucun devis</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {filtered.map(d => {
                const client = d.clients as Client | undefined
                const cfg = STATUT_DEVIS_CFG[d.statut as keyof typeof STATUT_DEVIS_CFG]
                return (
                  <div key={d.id} className="px-5 py-4 hover:bg-slate-50/60 transition-colors">
                    <div className="flex items-start gap-3">
                      <div className={cn('w-2 h-2 rounded-full mt-1.5 flex-shrink-0', cfg?.dot ?? 'bg-slate-300')} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-sm font-bold text-slate-800">{d.numero}</span>
                          {d.genere_par_ia && <Zap size={10} className="text-amber-400" />}
                          <BadgeDevis statut={d.statut} />
                        </div>
                        <p className="text-xs text-slate-500">
                          {client?.nom ?? '—'}
                          <span className="text-slate-300 mx-1">·</span>
                          {formatDate(d.date_creation)}
                          {d.date_validite && (
                            <span className="text-slate-400"> · expire {formatDate(d.date_validite)}</span>
                          )}
                        </p>
                      </div>
                      <p className="text-sm font-extrabold text-slate-800 flex-shrink-0">{formatEuros(d.montant_total)}</p>
                    </div>
                    <div className="flex items-center gap-2 mt-2.5 ml-5">
                      {d.statut === 'en_attente' && (
                        <>
                          <button
                            onClick={() => updateStatut.mutate({ id: d.id, statut: 'accepte' })}
                            className="btn-sm btn text-[11px] bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-0"
                          >
                            ✓ Signé
                          </button>
                          <button
                            onClick={() => updateStatut.mutate({ id: d.id, statut: 'refuse' })}
                            className="btn-sm btn text-[11px] bg-red-50 text-red-600 hover:bg-red-100 border-0"
                          >
                            ✗ Refusé
                          </button>
                        </>
                      )}
                      {d.statut === 'accepte' && (
                        <button
                          onClick={() => confirm(`Convertir ${d.numero} en facture ?`) && convertirEnFacture.mutate(d.id)}
                          disabled={convertirEnFacture.isPending}
                          className="btn-sm btn text-[11px] bg-brand-50 text-brand-700 hover:bg-brand-100 border-0 gap-1"
                        >
                          <ArrowRight size={10} /> Facturer
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/* ══════════════════════════════════════════════════════════════
   PAGE PRINCIPALE
══════════════════════════════════════════════════════════════ */
type DrawerType = null | 'mois' | 'annuel' | 'en_attente' | 'devis'

export default function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [drawer, setDrawer] = useState<DrawerType>(null)

  const { data: stats } = useQuery<DashboardStats>({
    queryKey: ['dashboard-stats', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_STATS
      const { data, error } = await supabase.rpc('get_dashboard_stats', { p_user_id: user!.id })
      if (error) throw error
      return data as DashboardStats
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_STATS : undefined,
  })

  const { data: dernierDevis = [] } = useQuery<Devis[]>({
    queryKey: ['devis-recent', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_DEVIS.slice(0, 5)
      const { data, error } = await supabase
        .from('devis').select('*, clients(nom)')
        .eq('user_id', user!.id).order('created_at', { ascending: false }).limit(5)
      if (error) throw error
      return (data ?? []) as unknown as Devis[]
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_DEVIS.slice(0, 5) : undefined,
  })

  const { data: derniereFactures = [] } = useQuery<Facture[]>({
    queryKey: ['factures-recent', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_FACTURES.slice(0, 5)
      const { data, error } = await supabase
        .from('factures').select('*, clients(nom)')
        .eq('user_id', user!.id).order('created_at', { ascending: false }).limit(5)
      if (error) throw error
      return (data ?? []) as unknown as Facture[]
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_FACTURES.slice(0, 5) : undefined,
  })

  const { data: chartFactures = [] } = useQuery<Facture[]>({
    queryKey: ['factures-chart', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_FACTURES
      const d = new Date()
      d.setFullYear(d.getFullYear() - 1)
      const { data, error } = await supabase
        .from('factures')
        .select('statut, montant_total, date_creation')
        .eq('user_id', user!.id)
        .gte('date_creation', d.toISOString())
      if (error) throw error
      return (data ?? []) as unknown as Facture[]
    },
    enabled: !!user,
  })

  const chartData = IS_DEMO ? DEMO_CHART : (() => {
    const data = []
    const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
    const now = new Date()
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const month = d.getMonth()
      const year = d.getFullYear()
      const ca = chartFactures.filter(f => {
        const fDate = new Date(f.date_creation)
        return f.statut === 'payee' && fDate.getMonth() === month && fDate.getFullYear() === year
      }).reduce((sum, f) => sum + f.montant_total, 0)
      data.push({ mois: monthNames[month], ca })
    }
    return data
  })()

  const nbEnAttente = stats?.devis_en_attente ?? 0

  const caMois = stats?.ca_mois_courant ?? 0
  const caMoisAnim = useCountUp(caMois)
  const prevMonth = chartData.length >= 2 ? chartData[chartData.length - 2].ca : 0
  const lastMonth = chartData.length >= 1 ? chartData[chartData.length - 1].ca : 0
  const delta = prevMonth > 0 ? Math.round(((lastMonth - prevMonth) / prevMonth) * 100) : null
  const totalChart = chartData.reduce((s, d) => s + d.ca, 0)
  const bestMonth = chartData.reduce((best, d) => (d.ca > best.ca ? d : best), chartData[0] ?? { mois: '—', ca: 0 })

  const heure = new Date().getHours()
  const salutation = heure < 18 ? 'Bonjour' : 'Bonsoir'
  const dateLongue = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

  const kEuros = (v: number) => v >= 1000
    ? `${(v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k€`
    : `${Math.round(v)} €`

  const KPI_CARDS: { label: string; shortLabel?: string; shortValue?: string; value: string; sub: string; icon: React.ElementType; tone: Tone; onClick: () => void; pulse?: boolean }[] = [
    {
      label:   'CA annuel',
      shortValue: kEuros(stats?.ca_annee_courante ?? 0),
      value:   formatEuros(stats?.ca_annee_courante ?? 0),
      sub:     `Encaissé en ${new Date().getFullYear()}`,
      icon:    BarChart3,
      tone:    'green',
      onClick: () => setDrawer('annuel'),
    },
    {
      label:   'À encaisser',
      shortLabel: 'À encaisser',
      shortValue: kEuros(stats?.ca_a_venir ?? 0),
      value:   formatEuros(stats?.ca_a_venir ?? 0),
      sub:     'Factures en attente',
      icon:    Hourglass,
      tone:    'amber',
      onClick: () => setDrawer('en_attente'),
      pulse:   (stats?.ca_a_venir ?? 0) > 0,
    },
    {
      label:   'Devis en attente',
      shortLabel: 'Devis',
      value:   `${nbEnAttente}`,
      sub:     nbEnAttente > 0 ? 'À faire signer' : 'Aucun en attente',
      icon:    ClipboardCheck,
      tone:    'violet',
      onClick: () => setDrawer('devis'),
      pulse:   nbEnAttente > 0,
    },
    {
      label:   'Acceptation',
      shortLabel: 'Signés',
      value:   `${(stats?.taux_acceptation_devis ?? 0).toLocaleString("fr-FR")} %`,
      sub:     `${stats?.total_clients ?? 0} clients au total`,
      icon:    TrendingUp,
      tone:    'blue',
      onClick: () => navigate('/clients'),
    },
  ]

  const QUICK_ACTIONS = [
    { label: 'Nouveau devis', icon: ScrollText,     to: '/devis?nouveau=1',    tint: 'text-sky-300 group-hover:bg-sky-400/15' },
    { label: 'Devis',         icon: ClipboardCheck, to: '/devis',    tint: 'text-violet-300 group-hover:bg-violet-400/15' },
    { label: 'Factures',      icon: BadgeEuro,      to: '/factures', tint: 'text-emerald-300 group-hover:bg-emerald-400/15' },
    { label: 'Clients',       icon: BookUser,       to: '/clients',  tint: 'text-amber-300 group-hover:bg-amber-400/15' },
  ]

  return (
    <div className="relative -m-4 md:-m-6 lg:-m-8 min-h-full bg-[#f6f7fb] text-slate-900 overflow-hidden">
      {/* Ambiance */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-48 left-1/4 w-[680px] h-[680px] rounded-full bg-indigo-200/50 blur-[140px]" />
        <div className="absolute top-1/4 -right-48 w-[560px] h-[560px] rounded-full bg-sky-200/40 blur-[140px]" />
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{ backgroundImage: 'linear-gradient(#0f172a 1px, transparent 1px), linear-gradient(90deg, #0f172a 1px, transparent 1px)', backgroundSize: '48px 48px', maskImage: 'radial-gradient(ellipse at top, black 20%, transparent 70%)', WebkitMaskImage: 'radial-gradient(ellipse at top, black 20%, transparent 70%)' }}
        />
      </div>

      <div className="relative max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-6">

        {/* ── Hero ─────────────────────────────────────── */}
        <section className={cn('relative overflow-hidden rounded-3xl p-6 md:p-8 animate-slide-up', CARD)}>
          <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-gradient-to-br from-indigo-200 to-sky-100 blur-3xl opacity-70" />
          <div className="absolute inset-x-10 top-0 h-[2px] bg-gradient-to-r from-transparent via-indigo-400 to-transparent" />
          <div className="relative flex flex-col lg:flex-row lg:items-end gap-8 justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-500 first-letter:uppercase">{salutation} · {dateLongue}</p>
              <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">Chiffre d'affaires du mois</p>
              <div className="mt-2 flex flex-wrap items-end gap-4">
                <button
                  onClick={() => setDrawer('mois')}
                  className="text-5xl md:text-6xl font-extrabold tracking-tight tabular-nums bg-gradient-to-br from-slate-900 via-indigo-800 to-indigo-500 bg-clip-text text-transparent hover:opacity-80 transition-opacity"
                >
                  {formatEuros(caMoisAnim)}
                </button>
                {delta !== null && (
                  <span className={cn(
                    'mb-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ring-1',
                    delta >= 0 ? 'text-emerald-700 bg-emerald-50 ring-emerald-200' : 'text-rose-700 bg-rose-50 ring-rose-200'
                  )}>
                    <ArrowUpRight size={12} className={delta < 0 ? 'rotate-90' : ''} />
                    {delta >= 0 ? '+' : ''}{delta} % vs mois dernier
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex gap-3">
              <button
                onClick={() => navigate('/devis?nouveau=1')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-bold whitespace-nowrap text-white bg-slate-900 hover:bg-indigo-700 shadow-lg shadow-indigo-500/20 transition-all active:scale-[0.98]"
              >
                <Zap size={15} /> Nouveau devis
              </button>
              <button
                onClick={() => navigate('/factures')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-bold whitespace-nowrap text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all"
              >
                <Receipt size={15} /> Factures
              </button>
            </div>
          </div>
        </section>

        {/* ── Alertes ──────────────────────────────────── */}
        {((stats?.factures_en_retard ?? 0) > 0 || nbEnAttente > 0) && (
          <div className="grid sm:grid-cols-2 gap-3">
            {(stats?.factures_en_retard ?? 0) > 0 && (
              <button
                onClick={() => setDrawer('en_attente')}
                className="group flex items-center gap-3 px-4 py-3 rounded-2xl text-left bg-rose-50/80 border border-rose-200/80 hover:bg-rose-50 hover:border-rose-300 transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-white ring-1 ring-rose-200 flex items-center justify-center flex-shrink-0">
                  <AlertCircle size={16} className="text-rose-600" />
                </span>
                <p className="text-sm font-semibold text-rose-900 flex-1">
                  {stats?.factures_en_retard} facture{(stats?.factures_en_retard ?? 0) > 1 ? 's' : ''} en retard de paiement
                </p>
                <ChevronRight size={16} className="text-rose-400 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}
            {nbEnAttente > 0 && (
              <button
                onClick={() => setDrawer('devis')}
                className="group flex items-center gap-3 px-4 py-3 rounded-2xl text-left bg-amber-50/80 border border-amber-200/80 hover:bg-amber-50 hover:border-amber-300 transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-white ring-1 ring-amber-200 flex items-center justify-center flex-shrink-0">
                  <FileText size={16} className="text-amber-600" />
                </span>
                <p className="text-sm font-semibold text-amber-900 flex-1">
                  {nbEnAttente} devis en attente de signature
                </p>
                <ChevronRight size={16} className="text-amber-400 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}
          </div>
        )}

        {/* ── KPI ──────────────────────────────────────── */}
        <div className="grid grid-cols-4 gap-2 md:gap-4">
          {KPI_CARDS.map((card, i) => <KpiCard key={card.label} {...card} delay={80 + i * 60} />)}
        </div>

        {/* ── Graphique + actions ──────────────────────── */}
        <div className="grid lg:grid-cols-3 gap-6">
          <div className={cn('lg:col-span-2 rounded-2xl p-6', CARD)}>
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
              <div>
                <h2 className="font-bold text-slate-900">Évolution du chiffre d'affaires</h2>
                <p className="text-xs text-slate-500 mt-1">12 derniers mois · factures payées</p>
              </div>
              <div className="flex gap-6">
                <div className="text-right">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Total</p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums">{formatEuros(totalChart)}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Meilleur mois</p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums">{bestMonth.mois} · {formatEuros(bestMonth.ca)}</p>
                </div>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={chartData} margin={{ top: 8, right: 4, bottom: 0, left: -16 }}>
                <defs>
                  <linearGradient id="gradCAFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%"   stopColor="#6366f1" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradCAStroke" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%"   stopColor="#6366f1" />
                    <stop offset="100%" stopColor="#0ea5e9" />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#eef1f6" vertical={false} />
                <XAxis dataKey="mois" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} dy={8} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={v => `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}k`} />
                <Tooltip content={<CustomTooltip />} cursor={{ stroke: '#cbd5e1', strokeDasharray: '4 4' }} />
                <Area type="monotone" dataKey="ca" stroke="url(#gradCAStroke)" strokeWidth={3} fill="url(#gradCAFill)" dot={false}
                  activeDot={{ r: 6, fill: '#6366f1', strokeWidth: 3, stroke: '#fff' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className={cn('rounded-2xl p-6 flex flex-col', CARD)}>
            <h2 className="font-bold text-slate-900 mb-4">Actions rapides</h2>
            <div className="grid grid-cols-4 lg:grid-cols-2 gap-2 md:gap-2.5">
              {QUICK_ACTIONS.map(({ label, icon: Icon, to, tint }) => (
                <button key={label} onClick={() => navigate(to)}
                  className="group flex flex-col items-center lg:items-start gap-2.5 md:gap-3 px-1.5 py-4 md:p-4 rounded-2xl md:rounded-xl bg-slate-50/80 border border-slate-200/60 hover:bg-white hover:border-slate-300 hover:shadow-md transition-all active:scale-[0.98]"
                >
                  <span className={cn('w-12 h-12 md:w-9 md:h-9 rounded-xl md:rounded-lg bg-white shadow-sm md:shadow-none ring-1 ring-slate-200/80 flex items-center justify-center transition-colors', tint)}>
                    <Icon className="w-[22px] h-[22px] md:w-[17px] md:h-[17px]" />
                  </span>
                  <span className="text-[11px] md:text-xs font-semibold text-slate-700 text-center lg:text-left leading-tight">{label}</span>
                </button>
              ))}
            </div>

            <div className="mt-5 pt-5 border-t border-slate-100 space-y-1 flex-1">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">En un coup d'œil</p>
              {[
                { label: 'Paiements en attente', value: formatEuros(stats?.ca_a_venir ?? 0), dot: 'bg-amber-400', onClick: () => setDrawer('en_attente') },
                { label: 'Devis à signer',       value: `${nbEnAttente}`,                    dot: 'bg-violet-400', onClick: () => setDrawer('devis') },
                { label: 'Factures en retard',   value: `${stats?.factures_en_retard ?? 0}`, dot: 'bg-rose-400',   onClick: () => setDrawer('en_attente') },
              ].map(row => (
                <button key={row.label} onClick={row.onClick}
                  className="flex items-center justify-between w-full px-2 py-2 -mx-2 rounded-lg hover:bg-slate-50 transition-colors">
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <span className={cn('w-1.5 h-1.5 rounded-full', row.dot)} /> {row.label}
                  </span>
                  <span className="text-xs font-bold text-slate-900 tabular-nums">{row.value}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Récents ──────────────────────────────────── */}
        <div className="grid md:grid-cols-2 gap-6 pb-4">
          {[
            { title: 'Devis récents',     items: dernierDevis,     empty: "Aucun devis pour l'instant",     Icon: FileText, onAll: () => setDrawer('devis') },
            { title: 'Factures récentes', items: derniereFactures, empty: "Aucune facture pour l'instant", Icon: Receipt,  onAll: () => setDrawer('mois') },
          ].map(({ title, items, empty, Icon, onAll }) => (
            <div key={title} className={cn('rounded-2xl p-6', CARD)}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold text-slate-900">{title}</h2>
                <button onClick={onAll}
                  className="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition-colors">
                  Voir tout <ArrowRight size={12} />
                </button>
              </div>
              {items.length === 0 ? (
                <div className="py-10 text-center">
                  <Icon size={28} className="text-slate-200 mx-auto mb-2" />
                  <p className="text-sm text-slate-400">{empty}</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {items.map((doc: Devis | Facture) => {
                    const nom = (doc.clients as { nom: string } | undefined)?.nom ?? '—'
                    return (
                      <div key={doc.id} className="flex items-center gap-3 px-3 py-2.5 -mx-3 rounded-xl hover:bg-slate-50 transition-colors">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-100 to-sky-100 ring-1 ring-indigo-100 flex items-center justify-center flex-shrink-0 text-xs font-bold text-indigo-700">
                          {nom.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 truncate">{nom}</p>
                          <p className="text-xs text-slate-500 truncate">{doc.numero} · {formatDate(doc.date_creation)}</p>
                        </div>
                        <div className="text-right flex-shrink-0 space-y-1">
                          <p className="text-sm font-bold text-slate-900 tabular-nums">{formatEuros(doc.montant_total)}</p>
                          <StatusBadge statut={doc.statut} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Drawers */}
      {drawer === 'devis'      && <DevisDrawer onClose={() => setDrawer(null)} />}
      {(drawer === 'mois' || drawer === 'annuel' || drawer === 'en_attente') && (
        <FacturesDrawer mode={drawer} onClose={() => setDrawer(null)} />
      )}
    </div>
  )
}
