import { NavLink, useNavigate } from 'react-router-dom'
import {
  BarChart2, BookUser, ScrollText, BadgeEuro,
  SlidersHorizontal, LogOut, Sparkles, X, CreditCard, Search
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/utils'
import toast from 'react-hot-toast'
import { Logo } from '@/components/Logo'
import { openCommandPalette } from '@/components/layout/CommandPalette'

interface SidebarProps { onClose: () => void }

const NAV_MAIN = [
  { to: '/dashboard', icon: BarChart2,  label: 'Tableau de bord' },
  { to: '/clients',   icon: BookUser,   label: 'Clients' },
  { to: '/devis',     icon: ScrollText, label: 'Devis' },
  { to: '/factures',  icon: BadgeEuro,  label: 'Factures' },
]

const NAV_ACCOUNT = [
  { to: '/parametres', icon: SlidersHorizontal, label: 'Paramètres' },
  { to: '/abonnement', icon: CreditCard,        label: 'Abonnement' },
]

function NavItem({ to, icon: Icon, label, onClick }: { to: string; icon: React.ElementType; label: string; onClick: () => void }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive }) => cn(
        'group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200',
        isActive
          ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_4px_12px_-4px_rgba(15,23,42,0.1)] ring-1 ring-slate-200/70'
          : 'text-slate-500 hover:text-slate-900 hover:bg-white/60'
      )}
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute -left-4 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full bg-gradient-to-b from-indigo-500 to-sky-500" />}
          <span className={cn(
            'flex items-center justify-center w-7 h-7 rounded-lg transition-colors',
            isActive ? 'bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-md shadow-indigo-500/30' : 'text-slate-400 group-hover:text-slate-600'
          )}>
            <Icon size={15} strokeWidth={isActive ? 2.5 : 2} />
          </span>
          <span className="flex-1">{label}</span>
        </>
      )}
    </NavLink>
  )
}

export default function Sidebar({ onClose }: SidebarProps) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  const handleSignOut = async () => {
    await signOut()
    toast.success('Déconnecté')
    navigate('/login')
  }

  const initials = user?.email?.[0]?.toUpperCase() ?? 'A'

  return (
    <div className="h-full flex flex-col bg-[#f1f3f9]/95 backdrop-blur-xl border-r border-slate-200/70">

      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <Logo size={38} subtitle="Devis & factures" />
        <button
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white transition-colors"
          aria-label="Fermer le menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 mb-4">
        <button
          onClick={() => { onClose(); openCommandPalette() }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-white/80 ring-1 ring-slate-200/80 text-slate-400 hover:text-slate-600 hover:ring-slate-300 transition-all text-left"
        >
          <Search size={14} />
          <span className="text-xs font-medium flex-1">Rechercher…</span>
          <kbd className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-md">⌘K</kbd>
        </button>
      </div>

      <nav className="flex-1 px-4 flex flex-col gap-1 overflow-y-auto">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] px-3 mb-1.5">Activité</p>
        {NAV_MAIN.map(item => <NavItem key={item.to} {...item} onClick={onClose} />)}

        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] px-3 mt-6 mb-1.5">Compte</p>
        {NAV_ACCOUNT.map(item => <NavItem key={item.to} {...item} onClick={onClose} />)}

        <button
          onClick={() => { onClose(); navigate('/devis') }}
          className="group relative overflow-hidden mt-6 mb-4 p-4 rounded-2xl text-left bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-800 shadow-xl shadow-indigo-900/20"
        >
          <div className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full bg-sky-400/30 blur-2xl group-hover:bg-sky-400/50 transition-colors" />
          <span className="relative inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 ring-1 ring-white/20 mb-3">
            <Sparkles size={15} className="text-sky-300" />
          </span>
          <p className="relative text-sm font-bold text-white">Devis par IA</p>
          <p className="relative text-[11px] text-indigo-200/80 mt-0.5 leading-snug">Décrivez la prestation, le devis se rédige tout seul.</p>
        </button>
      </nav>

      <div className="p-3 border-t border-slate-200/70">
        <div className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/70 transition-colors">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-slate-800 to-slate-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0 ring-2 ring-white">
            {initials}
          </div>
          <p className="flex-1 min-w-0 text-xs font-semibold text-slate-700 truncate">{user?.email}</p>
          <button
            onClick={handleSignOut}
            title="Déconnexion"
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
