import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { BarChart2, BookUser, ScrollText, BadgeEuro, Plus, UserPlus, ChevronRight, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'

type Tab = { to: string; icon: React.ElementType; label: string; also?: string[] }

const TABS: (Tab | null)[] = [
  { to: '/dashboard', icon: BarChart2,  label: 'Accueil' },
  { to: '/clients',   icon: BookUser,   label: 'Clients' },
  null,
  { to: '/devis',     icon: ScrollText, label: 'Devis' },
  { to: '/factures',  icon: BadgeEuro,  label: 'Factures' },
  { to: '/parametres', icon: Settings,  label: 'Réglages', also: ['/abonnement'] },
]

const CREATE_ACTIONS = [
  { label: 'Nouveau devis',    sub: 'Proposition de prix à faire signer', icon: ScrollText, to: '/devis?nouveau=1',    tint: 'text-indigo-600 bg-indigo-50 ring-indigo-100' },
  { label: 'Nouvelle facture', sub: 'Demande de paiement',                icon: BadgeEuro,  to: '/factures?nouveau=1', tint: 'text-emerald-600 bg-emerald-50 ring-emerald-100' },
  { label: 'Nouveau client',   sub: 'Ajouter un contact',                 icon: UserPlus,   to: '/clients?nouveau=1',  tint: 'text-amber-600 bg-amber-50 ring-amber-100' },
]

export default function MobileTabBar() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [sheetOpen, setSheetOpen] = useState(false)

  useEffect(() => { setSheetOpen(false) }, [pathname])

  return (
    <>
      {sheetOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-sm animate-fade-in" onClick={() => setSheetOpen(false)} />
          <div className="absolute inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+5.5rem)] mx-auto max-w-md rounded-3xl bg-white p-2 shadow-2xl shadow-slate-900/30 ring-1 ring-slate-200 animate-slide-up">
            <p className="px-3 pt-2 pb-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-slate-400">Créer</p>
            {CREATE_ACTIONS.map(a => (
              <button
                key={a.label}
                onClick={() => { setSheetOpen(false); navigate(a.to) }}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-2xl text-left active:bg-slate-50 transition-colors"
              >
                <span className={cn('w-11 h-11 rounded-xl flex items-center justify-center ring-1 flex-shrink-0', a.tint)}>
                  <a.icon size={20} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold text-slate-900">{a.label}</span>
                  <span className="block text-xs text-slate-500">{a.sub}</span>
                </span>
                <ChevronRight size={18} className="text-slate-300" />
              </button>
            ))}
          </div>
        </div>
      )}

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pointer-events-none">
        <div className="pointer-events-auto mx-auto max-w-md flex items-center justify-between px-1 h-16 rounded-2xl bg-white/85 backdrop-blur-xl ring-1 ring-slate-200/80 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.35)]">
          {TABS.map((tab, i) => tab ? (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive: a }) => { const isActive = a || !!tab.also?.includes(pathname); return cn(
                'flex-1 flex flex-col items-center justify-center gap-1 h-full text-[10px] font-semibold transition-colors',
                isActive ? 'text-indigo-600' : 'text-slate-400'
              )}}
            >
              {({ isActive: a }) => { const isActive = a || !!tab.also?.includes(pathname); return (
                <>
                  <span className={cn('flex items-center justify-center w-10 h-7 rounded-full transition-all', isActive && 'bg-indigo-50')}>
                    <tab.icon size={19} strokeWidth={isActive ? 2.4 : 2} />
                  </span>
                  {tab.label}
                </>
              )}}
            </NavLink>
          ) : (
            <button
              key={`create-${i}`}
              onClick={() => setSheetOpen(o => !o)}
              aria-label="Créer un devis, une facture ou un client"
              aria-expanded={sheetOpen}
              className="flex-1 flex flex-col items-center justify-end gap-1 h-full pb-[9px] text-[10px] font-bold text-indigo-600"
            >
              <span className={cn(
                'w-12 h-12 -mt-6 rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white flex items-center justify-center shadow-xl shadow-indigo-500/40 ring-4 ring-[#f6f7fb] transition-transform duration-200 active:scale-95',
                sheetOpen && 'rotate-45'
              )}>
                <Plus size={22} strokeWidth={2.5} />
              </span>
              Créer
            </button>
          ))}
        </div>
      </nav>
    </>
  )
}
