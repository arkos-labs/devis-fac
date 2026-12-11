import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/lib/useSubscription'
import { formatDate, formatEuros, cn } from '@/lib/utils'
import { StatTile, StatusTabs, ClientAvatar, EmptyState, SURFACE } from '@/components/ui/DocList'
import { DEMO_CLIENTS, DEMO_DEVIS, DEMO_FACTURES } from '@/lib/mockData'
import type { Client, Devis, Facture } from '@/types/database'
import {
  ArrowLeft, Phone, Mail, MapPin, CalendarPlus, Euro,
  FileText, Receipt, TrendingUp, Clock, CheckCircle2,
  AlertCircle, XCircle, ExternalLink, Calendar, User,
  ChevronRight, Building2, Navigation, StickyNote, Plus
} from 'lucide-react'
import toast from 'react-hot-toast'
import DevisModal, { type LigneForm as DevisLigneForm, type DevisFormData } from '@/components/devis/DevisModal'
import FactureModal, { type LigneForm as FactureLigneForm, type FactureFormData } from '@/components/factures/FactureModal'
import { useDocumentDownload } from '@/lib/useDocumentDownload'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

// ── Modal planification Google Calendar ───────────────────────
interface PlanModalProps { client: Client; onClose: () => void }
function PlanModal({ client, onClose }: PlanModalProps) {
  const today = new Date().toISOString().slice(0, 10)
  const [date, setDate]       = useState(today)
  const [heure, setHeure]     = useState('09:00')
  const [duree, setDuree]     = useState('2')
  const [desc, setDesc]       = useState('Rendez-vous')
  const [tarif, setTarif]     = useState('')
  const [adresse, setAdresse] = useState(
    [client.adresse, client.ville, client.code_postal].filter(Boolean).join(', ')
  )

  const openCalendar = () => {
    const start = new Date(`${date}T${heure}`)
    const end   = new Date(start.getTime() + Number(duree) * 60 * 60 * 1000)

    const fmt = (d: Date) =>
      d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'

    const details = [
      `Client : ${client.nom}`,
      client.telephone ? `Tél : ${client.telephone}` : '',
      client.email ? `Email : ${client.email}` : '',
      tarif ? `Tarif : ${tarif} €` : '',
      client.notes ? `Notes : ${client.notes}` : '',
    ].filter(Boolean).join('\n')

    const params = new URLSearchParams({
      text:     `${desc} — ${client.nom}`,
      dates:    `${fmt(start)}/${fmt(end)}`,
      details,
      location: adresse,
    })

    window.open(`https://calendar.google.com/calendar/r/eventnew?${params}`, '_blank')
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
         onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-slide-up">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center">
              <CalendarPlus size={18} className="text-blue-600" />
            </div>
            <h2 className="text-base font-bold text-slate-800">Planifier une prestation</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors text-slate-400">
            <XCircle size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <User size={14} className="text-slate-400 flex-shrink-0" />
            <span className="text-sm font-semibold text-slate-700">{client.nom}</span>
          </div>

          <div className="form-group">
            <label className="label">Description de la prestation</label>
            <input className="input" value={desc} onChange={e => setDesc(e.target.value)}
              placeholder="Consultation, livraison…" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="form-group">
              <label className="label">Date</label>
              <input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="label">Heure de début</label>
              <input type="time" className="input" value={heure} onChange={e => setHeure(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="form-group">
              <label className="label">Durée (heures)</label>
              <select className="input" value={duree} onChange={e => setDuree(e.target.value)}>
                {['1','1.5','2','2.5','3','4','5','6'].map(v => (
                  <option key={v} value={v}>{v}h</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="label">Tarif estimé (€)</label>
              <input type="number" className="input" placeholder="150" value={tarif}
                onChange={e => setTarif(e.target.value)} />
            </div>
          </div>

          <div className="form-group">
            <label className="label">Adresse d'intervention</label>
            <input className="input" value={adresse} onChange={e => setAdresse(e.target.value)}
              placeholder="12 rue de la Paix, Paris" />
          </div>

          <div className="flex gap-3 pt-2">
            <button onClick={onClose} className="btn-secondary flex-1">Annuler</button>
            <button onClick={openCalendar} className="btn-primary flex-1 gap-2">
              <ExternalLink size={15} />
              Ouvrir Google Calendar
            </button>
          </div>

          <p className="text-[11px] text-slate-400 text-center">
            L'événement s'ouvrira dans Google Calendar — vous n'aurez qu'à cliquer sur Enregistrer.
          </p>
        </div>
      </div>
    </div>
  )
}

// ── Page principale ───────────────────────────────────────────
export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { isActive: isSubscribed } = useSubscription()
  const qc = useQueryClient()
  const { sendByEmail } = useDocumentDownload()
  const [showPlan, setShowPlan] = useState(false)
  const [showDevisModal, setShowDevisModal] = useState(false)
  const [showFactureModal, setShowFactureModal] = useState(false)
  const [tab, setTab] = useState<'tout' | 'devis' | 'factures'>('tout')

  const { data: client, isLoading: loadingClient } = useQuery<Client>({
    queryKey: ['client', id],
    queryFn: async () => {
      if (IS_DEMO) return (DEMO_CLIENTS as unknown as Client[]).find(c => c.id === id) ?? null as unknown as Client
      const { data, error } = await supabase
        .from('clients').select('*').eq('id', id!).eq('user_id', user!.id).single()
      if (error) throw error
      return data as Client
    },
    enabled: !!user && !!id,
  })

  const { data: devisList = [] } = useQuery<Devis[]>({
    queryKey: ['client-devis', id],
    queryFn: async () => {
      if (IS_DEMO) return (DEMO_DEVIS as unknown as Devis[]).filter(d => d.client_id === id)
      const { data, error } = await supabase
        .from('devis').select('*').eq('client_id', id!).eq('user_id', user!.id)
        .order('date_creation', { ascending: false })
      if (error) throw error
      return (data ?? []) as Devis[]
    },
    enabled: !!user && !!id,
  })

  const { data: facturesList = [] } = useQuery<Facture[]>({
    queryKey: ['client-factures', id],
    queryFn: async () => {
      if (IS_DEMO) return (DEMO_FACTURES as unknown as Facture[]).filter(f => f.client_id === id)
      const { data, error } = await supabase
        .from('factures').select('*').eq('client_id', id!).eq('user_id', user!.id)
        .order('date_creation', { ascending: false })
      if (error) throw error
      return (data ?? []) as Facture[]
    },
    enabled: !!user && !!id,
  })

  const saveDevis = useMutation({
    mutationFn: async ({ form, lignes }: { form: DevisFormData; lignes: DevisLigneForm[]; send?: boolean }) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour créer un devis')
      const { data: numero, error: numError } = await supabase.rpc('get_next_numero', {
        p_user_id: user!.id, p_type: 'devis'
      })
      if (numError) throw numError

      const { data: params } = await supabase
        .from('parametres_compte').select('note_google, nombre_avis_google').eq('user_id', user!.id).single()

      const { data: newDevis, error } = await supabase.from('devis').insert({
        user_id: user!.id,
        client_id: form.client_id,
        numero: numero as string,
        date_validite: form.date_validite || null,
        notes_client: form.notes_client || null,
        notes_internes: form.notes_internes || null,
        titre: form.titre || null,
        genere_par_ia: form.genere_par_ia,
        prompt_ia: form.prompt_ia || null,
        statut: 'en_attente',
        note_google_snapshot: params?.note_google ?? null,
        nombre_avis_google_snapshot: params?.nombre_avis_google ?? null,
        signature_activee: form.signature_activee,
        signature_token: form.signature_token,
      }).select().single()
      if (error) throw error

      const { error: lignesError } = await supabase.from('lignes_prestation').insert(
        lignes.map((l, i) => ({
          user_id: user!.id,
          document_type: 'devis' as const,
          document_id: newDevis.id,
          ordre: i,
          description: l.description,
          detail: l.detail || null,
          quantite: l.quantite,
          unite: l.unite,
          prix_unitaire: l.prix_unitaire,
        }))
      )
      if (lignesError) throw lignesError

      const { data: fullDevis } = await supabase.from('devis').select('*').eq('id', newDevis.id).single()
      return fullDevis as unknown as Devis
    },
    onSuccess: async (fullDevis, variables) => {
      qc.invalidateQueries({ queryKey: ['client-devis', id] })
      qc.invalidateQueries({ queryKey: ['devis'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success('Devis créé !')
      setShowDevisModal(false)
      if (variables.send && fullDevis && client) {
        await sendByEmail(fullDevis, 'devis', client.email || '')
      }
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  const saveFacture = useMutation({
    mutationFn: async ({ form, lignes }: { form: FactureFormData; lignes: FactureLigneForm[]; send?: boolean }) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour créer une facture')
      const { data: numero, error: numError } = await supabase.rpc('get_next_numero', {
        p_user_id: user!.id, p_type: 'facture'
      })
      if (numError) throw numError

      const { data: params } = await supabase
        .from('parametres_compte').select('note_google, nombre_avis_google').eq('user_id', user!.id).single()

      const montantTotal = lignes.reduce((s, l) => s + l.quantite * l.prix_unitaire, 0)

      const { data: newFacture, error } = await supabase.from('factures').insert({
        user_id: user!.id,
        client_id: form.client_id,
        devis_id: null,
        numero: numero as string,
        date_creation: new Date().toISOString(),
        date_echeance: form.date_echeance || null,
        notes_client: form.notes_client || null,
        notes_internes: form.notes_internes || null,
        titre: form.titre || null,
        statut: 'en_attente',
        montant_ht: montantTotal,
        montant_total: montantTotal,
        note_google_snapshot: params?.note_google ?? null,
        nombre_avis_google_snapshot: params?.nombre_avis_google ?? null,
      }).select().single()
      if (error) throw error

      const { error: lignesError } = await supabase.from('lignes_prestation').insert(
        lignes.map((l, i) => ({
          user_id: user!.id,
          document_type: 'facture' as const,
          document_id: newFacture.id,
          ordre: i,
          description: l.description,
          detail: l.detail || null,
          quantite: l.quantite,
          unite: l.unite,
          prix_unitaire: l.prix_unitaire,
        }))
      )
      if (lignesError) throw lignesError
      return newFacture as unknown as Facture
    },
    onSuccess: async (newFacture, variables) => {
      qc.invalidateQueries({ queryKey: ['client-factures', id] })
      qc.invalidateQueries({ queryKey: ['factures'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success('Facture créée !')
      setShowFactureModal(false)
      if (variables.send && newFacture && client) {
        await sendByEmail(newFacture, 'facture', client.email || '')
      }
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Statistiques ─────────────────────────────────────────────
  const totalDepense = facturesList
    .filter(f => ['payee', 'partielle'].includes(f.statut) && f.montant_total > 0)
    .reduce((s, f) => s + (f.montant_total ?? 0), 0)
  const resteDu = facturesList
    .filter(f => ['en_attente', 'retard'].includes(f.statut) && f.montant_total > 0)
    .reduce((s, f) => s + (f.montant_total ?? 0), 0)
  const devisAcceptes = devisList.filter(d => ['accepte', 'signe', 'facture'].includes(d.statut))
  const devisConclus = devisList.filter(d => ['accepte', 'signe', 'facture', 'refuse'].includes(d.statut)).length
  const tauxSignature = devisConclus ? Math.round((devisAcceptes.length / devisConclus) * 100) : null
  const now = new Date()
  const facturesEnRetard = facturesList.filter(f =>
    f.statut === 'retard' || (f.statut === 'en_attente' && !!f.date_echeance && new Date(f.date_echeance) < now))

  type Item = { kind: 'devis' | 'facture'; id: string; numero: string; titre?: string | null; date: string; montant: number; statut: string; sub?: string; late?: boolean }
  const timeline: Item[] = [
    ...devisList.map(d => ({ kind: 'devis' as const, id: d.id, numero: d.numero, titre: d.titre, date: d.date_creation, montant: d.montant_total, statut: d.statut,
      sub: d.date_validite ? `Valide jusqu'au ${formatDate(d.date_validite)}` : undefined })),
    ...facturesList.map(f => {
      const late = facturesEnRetard.some(x => x.id === f.id)
      return { kind: 'facture' as const, id: f.id, numero: f.numero, titre: f.titre, date: f.date_creation, montant: f.montant_total, statut: f.statut, late,
        sub: f.date_paiement ? `Payée le ${formatDate(f.date_paiement)}` : f.date_echeance ? `${late ? 'Échue le' : 'Échéance'} ${formatDate(f.date_echeance)}` : undefined }
    }),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  const shown = timeline.filter(i => tab === 'tout' || (tab === 'devis' ? i.kind === 'devis' : i.kind === 'facture'))

  if (loadingClient) {
    return (
      <div className="max-w-6xl mx-auto space-y-6 animate-pulse">
        <div className="h-4 w-40 rounded bg-slate-200" />
        <div className={cn('rounded-3xl h-48', SURFACE)} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => <div key={i} className={cn('rounded-2xl h-28', SURFACE)} />)}
        </div>
      </div>
    )
  }

  if (!client) {
    return (
      <div className="max-w-md mx-auto pt-10">
        <EmptyState icon={AlertCircle} title="Client introuvable" text="Ce client n'existe pas ou a été supprimé."
          action={<button onClick={() => navigate('/clients')} className="btn-secondary"><ArrowLeft size={15} /> Retour aux clients</button>} />
      </div>
    )
  }

  const displayName = client.nom_entreprise || client.nom
  const adresse = [client.adresse, [client.code_postal, client.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const mapsUrl = adresse ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}` : null
  const isPro = client.type_client === 'professionnel'

  const contactActions = [
    client.telephone && { label: 'Appeler', icon: Phone, href: `tel:${client.telephone}`, tint: 'text-emerald-600 bg-emerald-50 ring-emerald-100' },
    client.email && { label: 'Email', icon: Mail, href: `mailto:${client.email}`, tint: 'text-indigo-600 bg-indigo-50 ring-indigo-100' },
    mapsUrl && { label: 'Itinéraire', icon: Navigation, href: mapsUrl, tint: 'text-sky-600 bg-sky-50 ring-sky-100', external: true },
  ].filter(Boolean) as { label: string; icon: React.ElementType; href: string; tint: string; external?: boolean }[]

  const DEVIS_STATUT: Record<string, { label: string; pill: string }> = {
    en_attente: { label: 'En attente', pill: 'text-amber-700 bg-amber-50 ring-amber-200' },
    accepte:    { label: 'Accepté',    pill: 'text-emerald-700 bg-emerald-50 ring-emerald-200' },
    refuse:     { label: 'Refusé',     pill: 'text-rose-700 bg-rose-50 ring-rose-200' },
    expire:     { label: 'Expiré',     pill: 'text-slate-500 bg-slate-100 ring-slate-200' },
    brouillon:  { label: 'Brouillon',  pill: 'text-slate-500 bg-slate-100 ring-slate-200' },
    envoye:     { label: 'Envoyé',     pill: 'text-sky-700 bg-sky-50 ring-sky-200' },
    signe:      { label: 'Signé',      pill: 'text-emerald-700 bg-emerald-50 ring-emerald-200' },
    facture:    { label: 'Facturé',    pill: 'text-sky-700 bg-sky-50 ring-sky-200' },
  }
  const FACTURE_STATUT: Record<string, { label: string; pill: string }> = {
    en_attente: { label: 'En attente', pill: 'text-amber-700 bg-amber-50 ring-amber-200' },
    payee:      { label: 'Payée',      pill: 'text-emerald-700 bg-emerald-50 ring-emerald-200' },
    partielle:  { label: 'Partielle',  pill: 'text-amber-700 bg-amber-50 ring-amber-200' },
    retard:     { label: 'En retard',  pill: 'text-rose-700 bg-rose-50 ring-rose-200' },
    annulee:    { label: 'Annulée',    pill: 'text-slate-500 bg-slate-100 ring-slate-200' },
    brouillon:  { label: 'Brouillon',  pill: 'text-slate-500 bg-slate-100 ring-slate-200' },
    envoyee:    { label: 'Envoyée',    pill: 'text-sky-700 bg-sky-50 ring-sky-200' },
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">

      {/* ── Fil d'Ariane ──────────────────────────────────── */}
      <nav className="flex items-center gap-1.5 text-sm text-slate-400 min-w-0">
        <Link to="/clients" className="inline-flex items-center gap-1.5 font-semibold hover:text-indigo-600 transition-colors">
          <ArrowLeft size={15} /> Clients
        </Link>
        <ChevronRight size={14} className="flex-shrink-0" />
        <span className="text-slate-700 font-semibold truncate">{displayName}</span>
      </nav>

      {/* ── Carte d'identité ──────────────────────────────── */}
      <div className={cn('relative overflow-hidden rounded-3xl p-5 md:p-7 animate-slide-up', SURFACE)}>
        <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-gradient-to-br from-indigo-200/50 to-sky-200/40 blur-3xl" />
        <div className="relative flex flex-col lg:flex-row lg:items-center gap-5">
          <div className="flex items-start gap-4 flex-1 min-w-0">
            <ClientAvatar name={displayName} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight leading-tight text-slate-900 break-words">{displayName}</h1>
                <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ring-1',
                  isPro ? 'text-violet-700 bg-violet-50 ring-violet-100' : 'text-sky-700 bg-sky-50 ring-sky-100')}>
                  {isPro ? <><Building2 size={11} /> Professionnel</> : <><User size={11} /> Particulier</>}
                </span>
              </div>
              {client.nom_entreprise && <p className="text-sm text-slate-500 mt-0.5">Contact : <span className="font-semibold text-slate-700">{client.nom}</span></p>}
              <p className="text-xs text-slate-400 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1"><Calendar size={12} /> Client depuis le {formatDate(client.date_creation)}</span>
                {client.dernier_contact && <span className="inline-flex items-center gap-1"><Clock size={12} /> Dernier contact le {formatDate(client.dernier_contact)}</span>}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex gap-2 lg:flex-shrink-0">
            <button onClick={() => setShowDevisModal(true)} disabled={!isSubscribed}
              title={isSubscribed ? undefined : 'Abonnement requis'}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-slate-900 hover:bg-indigo-700 shadow-lg shadow-indigo-500/20 transition-colors whitespace-nowrap disabled:opacity-40">
              <FileText size={16} /> Nouveau devis
            </button>
            <button onClick={() => setShowFactureModal(true)} disabled={!isSubscribed}
              title={isSubscribed ? undefined : 'Abonnement requis'}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-slate-700 bg-white ring-1 ring-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-40">
              <Receipt size={16} /> Facturer
            </button>
          </div>
        </div>

        <div className="relative mt-5 pt-5 border-t border-slate-100 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
            {contactActions.map(a => (
              <a key={a.label} href={a.href} {...(a.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                className="flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-2.5 sm:py-2 rounded-xl bg-white ring-1 ring-slate-200/80 hover:ring-slate-300 hover:-translate-y-0.5 transition-all">
                <span className={cn('w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center ring-1', a.tint)}><a.icon size={16} /></span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-700">{a.label}</span>
              </a>
            ))}
            <button onClick={() => setShowPlan(true)}
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-2.5 sm:py-2 rounded-xl bg-white ring-1 ring-slate-200/80 hover:ring-slate-300 hover:-translate-y-0.5 transition-all">
              <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center ring-1 text-amber-600 bg-amber-50 ring-amber-100"><CalendarPlus size={16} /></span>
              <span className="text-[11px] sm:text-xs font-bold text-slate-700">Planifier</span>
            </button>
          </div>
      </div>

      {/* ── Chiffres ──────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="CA encaissé" value={formatEuros(totalDepense)} hint={`${facturesList.filter(f => f.statut === 'payee').length} facture(s) payée(s)`} tone="emerald" icon={TrendingUp} />
        <StatTile label="Reste dû" value={formatEuros(resteDu)} hint={facturesEnRetard.length ? `${facturesEnRetard.length} en retard` : resteDu ? 'Dans les délais' : 'Tout est réglé'}
          tone={facturesEnRetard.length ? 'rose' : 'amber'} icon={facturesEnRetard.length ? AlertCircle : Clock}
          onClick={() => setTab('factures')} />
        <StatTile label="Devis signés" value={formatEuros(devisAcceptes.reduce((s, d) => s + d.montant_total, 0))} hint={`${devisAcceptes.length} sur ${devisList.length} devis`} tone="indigo" icon={CheckCircle2}
          onClick={() => setTab('devis')} />
        <StatTile label="Taux de signature" value={tauxSignature === null ? '—' : `${tauxSignature} %`} hint={devisConclus ? `${devisConclus} devis conclus` : 'Pas encore de réponse'} tone="violet" icon={Euro} />
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">

        {/* ── Historique ──────────────────────────────────── */}
        <section className={cn('rounded-2xl overflow-hidden', SURFACE)}>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900">Historique</h2>
            <StatusTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { key: 'tout',     label: 'Tout',     count: timeline.length },
                { key: 'devis',    label: 'Devis',    count: devisList.length,    dot: 'bg-indigo-400' },
                { key: 'factures', label: 'Factures', count: facturesList.length, dot: 'bg-emerald-500' },
              ]}
            />
          </div>

          {shown.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <div className="mx-auto mb-3 w-12 h-12 rounded-2xl bg-slate-50 ring-1 ring-slate-100 flex items-center justify-center">
                <FileText size={20} className="text-slate-300" />
              </div>
              <p className="font-semibold text-slate-700">Rien pour l'instant</p>
              <p className="text-sm text-slate-400 mt-1">Créez un devis pour ce client en un clic.</p>
              {isSubscribed && (
                <button onClick={() => setShowDevisModal(true)} className="btn-primary mt-4"><Plus size={16} /> Nouveau devis</button>
              )}
            </div>
          ) : (
            <ol className="relative px-5 py-2">
              <span className="absolute left-[39px] top-6 bottom-6 w-px bg-slate-100" aria-hidden />
              {shown.map(i => {
                const cfg = (i.kind === 'devis' ? DEVIS_STATUT : FACTURE_STATUT)[i.statut] ?? { label: i.statut, pill: 'text-slate-500 bg-slate-100 ring-slate-200' }
                const Icon = i.kind === 'devis' ? FileText : Receipt
                return (
                  <li key={`${i.kind}-${i.id}`}>
                    <Link to={i.kind === 'devis' ? '/devis' : '/factures'}
                      className="relative flex items-center gap-3 py-3 -mx-2 px-2 rounded-xl hover:bg-slate-50 transition-colors">
                      <span className={cn('relative z-10 w-9 h-9 rounded-xl flex items-center justify-center ring-4 ring-white flex-shrink-0',
                        i.kind === 'devis' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600')}>
                        <Icon size={16} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {i.kind === 'devis' ? 'Devis' : 'Facture'} {i.numero}
                          {i.titre && <span className="font-medium text-slate-500"> · {i.titre}</span>}
                        </p>
                        <p className={cn('text-xs truncate', i.late ? 'text-rose-600 font-semibold' : 'text-slate-400')}>
                          {formatDate(i.date)}{i.sub && ` · ${i.sub}`}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className={cn('text-sm font-extrabold tabular-nums', i.montant < 0 ? 'text-violet-700' : 'text-slate-900')}>{formatEuros(i.montant)}</p>
                        <span className={cn('inline-block mt-0.5 px-1.5 py-px rounded-full ring-1 text-[10px] font-bold', i.late && i.statut === 'en_attente' ? FACTURE_STATUT.retard.pill : cfg.pill)}>
                          {i.late && i.statut === 'en_attente' ? 'En retard' : cfg.label}
                        </span>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ol>
          )}
        </section>

        {/* ── Coordonnées ─────────────────────────────────── */}
        <aside className="space-y-4">
          <div className={cn('rounded-2xl p-5', SURFACE)}>
            <h2 className="font-bold text-slate-900 mb-3">Coordonnées</h2>
            <dl className="space-y-3 text-sm">
              {[
                { icon: Mail, label: 'Email', value: client.email, href: client.email ? `mailto:${client.email}` : undefined },
                { icon: Phone, label: 'Téléphone', value: client.telephone, href: client.telephone ? `tel:${client.telephone}` : undefined },
                { icon: MapPin, label: 'Adresse', value: adresse || null, href: mapsUrl ?? undefined, external: true },
              ].map(row => (
                <div key={row.label} className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-lg bg-slate-50 ring-1 ring-slate-100 flex items-center justify-center flex-shrink-0">
                    <row.icon size={14} className="text-slate-400" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">{row.label}</dt>
                    <dd className="text-slate-700 font-medium break-words">
                      {row.value
                        ? (row.href ? <a href={row.href} {...(row.external ? { target: '_blank', rel: 'noreferrer' } : {})} className="hover:text-indigo-600 transition-colors">{row.value}</a> : row.value)
                        : <span className="text-slate-300">Non renseigné</span>}
                    </dd>
                  </div>
                </div>
              ))}
            </dl>

            {isPro && (client.siret || client.tva_intracommunautaire) && (
              <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                {client.siret && <div><p className="font-bold uppercase tracking-[0.1em] text-slate-400 text-[10px]">SIRET</p><p className="font-mono text-slate-700 mt-0.5 break-all">{client.siret}</p></div>}
                {client.tva_intracommunautaire && <div><p className="font-bold uppercase tracking-[0.1em] text-slate-400 text-[10px]">TVA intra.</p><p className="font-mono text-slate-700 mt-0.5 break-all">{client.tva_intracommunautaire}</p></div>}
              </div>
            )}
          </div>

          {client.notes && (
            <div className="rounded-2xl p-5 bg-amber-50/60 ring-1 ring-amber-100">
              <h2 className="font-bold text-amber-900 mb-2 flex items-center gap-2"><StickyNote size={15} /> Notes internes</h2>
              <p className="text-sm text-amber-900/80 whitespace-pre-line leading-relaxed">{client.notes}</p>
            </div>
          )}
        </aside>
      </div>

      {/* ── Modal planification ────────────────────────────── */}
      {showPlan && <PlanModal client={client} onClose={() => setShowPlan(false)} />}

      {/* ── Modal nouveau devis (pré-rempli pour ce client) ──── */}
      {showDevisModal && (
        <DevisModal
          initialClientId={client.id}
          onSave={(form, lignes, send) => saveDevis.mutate({ form, lignes, send })}
          onClose={() => setShowDevisModal(false)}
          isSaving={saveDevis.isPending}
        />
      )}

      {/* ── Modal nouvelle facture (pré-remplie pour ce client) ── */}
      {showFactureModal && (
        <FactureModal
          initialClientId={client.id}
          onSave={(form, lignes, send) => saveFacture.mutate({ form, lignes, send })}
          onClose={() => setShowFactureModal(false)}
          isSaving={saveFacture.isPending}
        />
      )}
    </div>
  )
}
