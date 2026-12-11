import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CreditCard, ChevronRight, CheckCircle2, AlertCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/lib/useSubscription'
import { formatDate, cn } from '@/lib/utils'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

export default function SubscriptionCard({ className }: { className?: string }) {
  const { user, isDemo } = useAuth()
  const { isActive, loading } = useSubscription()

  const { data } = useQuery({
    queryKey: ['subscription-details', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('subscriptions')
        .select('status, plan_interval, current_period_end, cancel_at_period_end')
        .maybeSingle()
      if (error) throw error
      return data as { status: string; plan_interval: 'month' | 'year' | null; current_period_end: string | null; cancel_at_period_end: boolean } | null
    },
    enabled: !!user && !IS_DEMO && !isDemo,
  })

  const plan = data?.plan_interval === 'year' ? 'Annuel' : data?.plan_interval === 'month' ? 'Mensuel' : null
  const essai = data?.status === 'trialing'
  const detail = !isActive
    ? 'Aucun abonnement actif : création de devis et factures désactivée'
    : data?.current_period_end
      ? `${data.cancel_at_period_end ? 'Se termine' : 'Renouvellement'} le ${formatDate(data.current_period_end)}`
      : 'Accès complet à DVFacture'

  return (
    <Link
      to="/abonnement"
      className={cn(
        'flex items-center gap-4 rounded-2xl p-4 bg-white ring-1 transition-all active:scale-[0.99]',
        isActive ? 'ring-slate-200/80' : 'ring-amber-200 bg-amber-50/60',
        className
      )}
    >
      <span className={cn(
        'w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ring-1',
        isActive ? 'bg-indigo-50 text-indigo-600 ring-indigo-100' : 'bg-amber-100 text-amber-700 ring-amber-200'
      )}>
        <CreditCard size={22} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="text-[15px] font-bold text-slate-900">Abonnement</span>
          {!loading && (isActive
            ? <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-100">
                <CheckCircle2 size={10} /> {essai ? 'Essai' : 'Actif'}{plan ? ` · ${plan}` : ''}
              </span>
            : <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-amber-800 bg-amber-100 ring-1 ring-amber-200">
                <AlertCircle size={10} /> Inactif
              </span>)}
        </span>
        <span className="block text-xs text-slate-500 mt-0.5">{loading ? 'Chargement…' : detail}</span>
      </span>
      <ChevronRight size={18} className="text-slate-300 flex-shrink-0" />
    </Link>
  )
}
