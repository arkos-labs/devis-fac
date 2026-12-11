import { Menu, Search, BarChart2, BookUser, ScrollText, BadgeEuro, SlidersHorizontal, UserRound, CreditCard, Plus } from 'lucide-react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { openCommandPalette } from '@/components/layout/CommandPalette'
import { Logo } from '@/components/Logo'

interface TopBarProps { onMenuClick: () => void }

const PAGE_META: Record<string, { title: string; icon: React.ElementType }> = {
  '/dashboard':  { title: 'Tableau de bord', icon: BarChart2 },
  '/clients':    { title: 'Clients',         icon: BookUser },
  '/devis':      { title: 'Devis',           icon: ScrollText },
  '/factures':   { title: 'Factures',        icon: BadgeEuro },
  '/parametres': { title: 'Paramètres',      icon: SlidersHorizontal },
  '/abonnement': { title: 'Abonnement',      icon: CreditCard },
}

export default function TopBar({ onMenuClick }: TopBarProps) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isClientDetail = useMatch('/clients/:id')

  const meta = isClientDetail
    ? { title: 'Fiche client', icon: UserRound }
    : PAGE_META[pathname] ?? { title: 'DVFacture', icon: BarChart2 }

  const PageIcon = meta.icon
  const initials = user?.email?.[0]?.toUpperCase() ?? 'A'

  return (
    <header className="sticky top-0 z-20 flex-shrink-0 h-16 px-4 md:px-6 flex items-center gap-3 bg-white/70 backdrop-blur-xl border-b border-slate-200/60 supports-[backdrop-filter]:bg-white/60">

      <button
        onClick={onMenuClick}
        className="hidden md:flex lg:hidden p-2 -ml-1 rounded-xl hover:bg-slate-100 transition-colors text-slate-600 flex-shrink-0"
        aria-label="Ouvrir le menu"
      >
        <Menu size={20} />
      </button>

      {/* Mobile : recherche à gauche, logo centré, avatar à droite */}
      <button
        onClick={openCommandPalette}
        className="md:hidden p-2 -ml-1 rounded-xl hover:bg-slate-100 text-slate-600 transition-colors"
        aria-label="Rechercher"
      >
        <Search size={19} />
      </button>
      <div className="md:hidden flex-1" />
      <div className="md:hidden absolute left-1/2 -translate-x-1/2 flex items-center gap-2">
        <Logo size={32} />
      </div>

      <div className="hidden md:flex items-center gap-2.5 flex-1 min-w-0">
        <span className="flex w-8 h-8 rounded-lg bg-white ring-1 ring-slate-200/80 shadow-sm items-center justify-center flex-shrink-0">
          <PageIcon size={15} className="text-indigo-600" />
        </span>
        <h1 className="text-[15px] font-bold text-slate-900 truncate">{meta.title}</h1>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          onClick={openCommandPalette}
          className="hidden md:flex items-center gap-2 w-56 px-3 py-2 rounded-xl bg-slate-100/80 hover:bg-white ring-1 ring-transparent hover:ring-slate-200 text-slate-400 transition-all"
        >
          <Search size={14} />
          <span className="text-xs font-medium flex-1 text-left">Rechercher…</span>
          <kbd className="text-[10px] font-semibold text-slate-400 bg-white px-1.5 py-0.5 rounded-md ring-1 ring-slate-200">⌘K</kbd>
        </button>
        {!['/dashboard', '/devis', '/factures'].includes(pathname) && !pathname.startsWith('/clients/') && <button
          onClick={() => navigate('/devis?nouveau=1')}
          className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-indigo-700 shadow-md shadow-indigo-500/20 transition-colors"
        >
          <Plus size={14} /> Nouveau devis
        </button>}
        <button
          onClick={() => navigate('/parametres')}
          aria-label="Mon compte et réglages"
          title="Mon compte et réglages"
          className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 flex items-center justify-center text-xs font-bold text-white ring-2 ring-white shadow-md shadow-indigo-500/20 hover:scale-105 transition-transform"
        >
          {initials}
        </button>
      </div>
    </header>
  )
}
