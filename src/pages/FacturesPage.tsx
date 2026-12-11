import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/lib/useSubscription'
import { formatEuros, formatDate } from '@/lib/utils'
import { Link } from 'react-router-dom'
import type { Facture, Client } from '@/types/database'
import {
  Plus, Receipt, CheckCircle, BadgeEuro, ShieldCheck, Lock, ChevronDown,
  AlertCircle, Clock, X, Eye, RotateCcw, Info, Download, Loader2, Archive
} from 'lucide-react'
import { PageHeader, StatTile, StatusTabs, SearchField, ClientAvatar, IconAction, EmptyState, ListSkeleton, SURFACE, normalizeText } from '@/components/ui/DocList'
import toast from 'react-hot-toast'
import PrintModal from '@/components/pdf/PrintModal'
import FactureModal, { type LigneForm, type FactureFormData } from '@/components/factures/FactureModal'
import Select from '@/components/ui/Select'
import { DEMO_FACTURES } from '@/lib/mockData'
import { useOpenOnNouveau } from '@/lib/useOpenOnNouveau'
import { cn } from '@/lib/utils'
import { useDocumentDownload } from '@/lib/useDocumentDownload'
import { useMonthArchive } from '@/lib/useMonthArchive'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

const STATUT_CONFIG: Record<string, { label: string; cls: string; icon: React.ElementType }> = {
  en_attente: { label: 'En attente', cls: 'text-amber-700 bg-amber-50 ring-amber-200', icon: Clock },
  payee:      { label: 'Payée',      cls: 'text-emerald-700 bg-emerald-50 ring-emerald-200', icon: CheckCircle },
  retard:     { label: 'En retard', cls: 'text-rose-700 bg-rose-50 ring-rose-200', icon: AlertCircle },
  annulee:    { label: 'Annulée',   cls: 'text-slate-500 bg-slate-100 ring-slate-200', icon: X },
}

const MOYENS = [
  { value: 'virement', label: 'Virement bancaire' },
  { value: 'cheque',   label: 'Chèque' },
  { value: 'especes',  label: 'Espèces' },
  { value: 'carte',    label: 'Carte bancaire' },
  { value: 'autre',    label: 'Autre' },
]

export default function FacturesPage() {
  const { user } = useAuth()
  const { isActive: isSubscribed, loading: subLoading } = useSubscription()
  const qc = useQueryClient()
  const { download, downloadingId, sendByEmail } = useDocumentDownload()
  const { exportMonth, isExporting } = useMonthArchive()
  const [exportMonthValue, setExportMonthValue] = useState(() => new Date().toISOString().slice(0, 7))
  const [search, setSearch]           = useState('')
  const [filterStatut, setFilterStatut] = useState('tous')
  const [payingFacture, setPayingFacture] = useState<Facture | null>(null)
  const [payMoyen, setPayMoyen]       = useState('virement')
  const [payDate, setPayDate]         = useState(new Date().toISOString().slice(0, 10))
  const [printDoc, setPrintDoc]       = useState<Facture | null>(null)
  const [avoirTarget, setAvoirTarget] = useState<Facture | null>(null)
  const [showModal, setShowModal]     = useState(false)
  const [editingFacture, setEditingFacture] = useState<Facture | null>(null)

  // ── Query ────────────────────────────────────────────────────
  const { data: factures = [], isLoading } = useQuery<Facture[]>({
    queryKey: ['factures', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_FACTURES
      const { data, error } = await supabase
        .from('factures')
        .select('*, clients(nom, email, telephone, adresse, ville, code_postal), devis(numero)')
        .eq('user_id', user!.id).order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as Facture[]
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_FACTURES : undefined,
  })

  // ── Mutation créer/modifier facture ───────────────────────────
  const saveFacture = useMutation({
    mutationFn: async ({ form, lignes }: { form: FactureFormData; lignes: LigneForm[]; send?: boolean }) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour créer une facture')
      let factureId: string
      let newFactureFull: Facture | null = null

      if (editingFacture) {
        const { error } = await supabase.from('factures').update({
          client_id: form.client_id,
          date_echeance: form.date_echeance || null,
          notes_client: form.notes_client || null,
          notes_internes: form.notes_internes || null,
          titre: form.titre || null,
        }).eq('id', editingFacture.id)
        if (error) throw error
        factureId = editingFacture.id
        await supabase.from('lignes_prestation')
          .delete().eq('document_id', factureId).eq('document_type', 'facture')
      } else {
        const { data: numero, error: numError } = await supabase.rpc('get_next_numero', {
          p_user_id: user!.id, p_type: 'facture'
        })
        if (numError) throw numError

        const { data: params } = await supabase
          .from('parametres_compte').select('note_google, nombre_avis_google').eq('user_id', user!.id).single()

        // Le montant est calculé ici et injecté dès la création : la facture
        // étant inaltérable côté DB (trigger trg_facture_inalterable), la mise
        // à jour ultérieure du total par le trigger de synchro des lignes doit
        // être un no-op (montant déjà correct), sinon l'UPDATE est rejeté.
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
        }).select('*, clients(*)').single()
        if (error) throw error
        factureId = newFacture.id
        newFactureFull = newFacture as unknown as Facture
      }

      const { error: lignesError } = await supabase.from('lignes_prestation').insert(
        lignes.map((l, i) => ({
          user_id: user!.id,
          document_type: 'facture' as const,
          document_id: factureId,
          ordre: i,
          description: l.description,
          detail: l.detail || null,
          quantite: l.quantite,
          unite: l.unite,
          prix_unitaire: l.prix_unitaire,
        }))
      )
      if (lignesError) throw lignesError
      return newFactureFull
    },
    onSuccess: async (newFactureFull, variables) => {
      qc.invalidateQueries({ queryKey: ['factures', user?.id] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success(editingFacture ? 'Facture mise à jour !' : 'Facture créée !')
      closeModal()
      if (variables.send && newFactureFull) {
        await sendByEmail(newFactureFull, 'facture', (newFactureFull.clients as { email?: string } | null)?.email || '')
      }
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Marquer payée ────────────────────────────────────────────
  const markPaid = useMutation({
    mutationFn: async ({ id, moyen, date }: { id: string; moyen: string; date: string }) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour modifier une facture')
      const { error } = await supabase.from('factures').update({
        statut: 'payee',
        date_paiement: date,
        moyen_paiement: moyen,
      }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['factures'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['factures-drawer'] })
      toast.success('Paiement enregistré ✓')
      setPayingFacture(null)
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Marquer retard ───────────────────────────────────────────
  const markRetard = useMutation({
    mutationFn: async (id: string) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour modifier une facture')
      const { error } = await supabase.from('factures').update({ statut: 'retard' }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['factures'] }),
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Créer un Avoir ───────────────────────────────────────────
  // Un Avoir = nouvelle facture avec montant négatif, liée à la facture annulée
  const creerAvoir = useMutation({
    mutationFn: async (facture: Facture) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour modifier une facture')
      // 1. Générer numéro
      const { data: numero, error: numErr } = await supabase.rpc('get_next_numero', {
        p_user_id: user!.id, p_type: 'facture'
      })
      if (numErr) throw numErr

      // 2. Créer l'avoir
      const { data: avoir, error: avoirErr } = await supabase.from('factures').insert({
        user_id:              user!.id,
        client_id:            facture.client_id,
        devis_id:             null,
        numero:               numero as string,
        date_creation:        new Date().toISOString(),
        date_echeance:        new Date().toISOString(),
        statut:               'payee',
        montant_ht:           -facture.montant_ht,
        montant_total:        -facture.montant_total,
        notes_client:         `Avoir pour annulation de la facture ${facture.numero}`,
        avoir_de_facture_id:  facture.id,
        note_google_snapshot: (facture as any).note_google_snapshot,
        nombre_avis_google_snapshot: (facture as any).nombre_avis_google_snapshot,
      }).select().single()
      if (avoirErr) throw avoirErr

      // 3. Dupliquer les lignes en négatif
      const { data: lignes } = await supabase
        .from('lignes_prestation')
        .select('*')
        .eq('document_id', facture.id)
        .eq('document_type', 'facture')

      if (lignes && lignes.length > 0) {
        await supabase.from('lignes_prestation').insert(
          lignes.map(l => ({
            user_id:       user!.id,
            document_type: 'facture' as const,
            document_id:   avoir.id,
            ordre:         l.ordre,
            description:   l.description,
            detail:        l.detail,
            quantite:      l.quantite,
            unite:         l.unite,
            prix_unitaire: -Math.abs(l.prix_unitaire),
          }))
        )
      }

      // 4. Marquer la facture originale comme annulée
      await supabase.from('factures').update({ statut: 'annulee' }).eq('id', facture.id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['factures'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['factures-drawer'] })
      toast.success('Avoir créé — facture annulée ✓')
      setAvoirTarget(null)
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Helpers ──────────────────────────────────────────────────
  const openNew = () => { setEditingFacture(null); setShowModal(true) }
  useOpenOnNouveau(openNew, { ready: !subLoading, allowed: isSubscribed, deniedMessage: 'Abonnement requis pour créer une facture' })
  const closeModal = () => { setShowModal(false); setEditingFacture(null) }

  // ── Filtres ──────────────────────────────────────────────────
  const q = normalizeText(search.trim())
  const filtered = factures.filter(f => {
    const client = f.clients as Client | undefined
    const matchSearch = !q || normalizeText(`${f.numero} ${client?.nom ?? ''} ${client?.nom_entreprise ?? ''} ${f.titre ?? ''}`).includes(q)
    const matchStatut = filterStatut === 'tous' || f.statut === filterStatut
    return matchSearch && matchStatut
  })

  const totalEnAttente = factures
    .filter(f => ['en_attente', 'retard'].includes(f.statut) && f.montant_total > 0)
    .reduce((s, f) => s + f.montant_total, 0)
  const totalPayees = factures
    .filter(f => f.statut === 'payee' && f.montant_total > 0)
    .reduce((s, f) => s + f.montant_total, 0)
  const now = new Date()
  const isOverdueF = (f: Facture) => f.statut === 'retard' || (f.statut === 'en_attente' && !!f.date_echeance && new Date(f.date_echeance) < now)
  const enRetard = factures.filter(f => isOverdueF(f) && f.montant_total > 0)
  const totalRetard = enRetard.reduce((s, f) => s + f.montant_total, 0)
  const countStatut = (s: string) => factures.filter(f => f.statut === s).length

  const FactureStatus = ({ f }: { f: Facture }) => {
    const cfg = STATUT_CONFIG[f.statut] ?? STATUT_CONFIG.annulee
    const Icon = cfg.icon
    return (
      <span className={cn('inline-flex items-center gap-1 px-2 py-1 rounded-full ring-1 text-[11px] font-bold whitespace-nowrap', cfg.cls)}>
        <Icon size={11} /> {cfg.label}
      </span>
    )
  }

  const FactureActions = ({ f, isAvoir, isOverdue, mobile }: { f: Facture; isAvoir: boolean; isOverdue: boolean; mobile?: boolean }) => (
    <div className={cn('flex items-center gap-1.5', mobile && 'flex-wrap')}>
      <div className="flex items-center gap-0.5">
        <IconAction title="Aperçu PDF" tone="indigo" onClick={() => setPrintDoc(f)}><Eye size={15} /></IconAction>
        <IconAction title="Télécharger la facture (Factur-X)" tone="emerald" disabled={downloadingId === f.id} onClick={() => download(f, 'facture')}>
          {downloadingId === f.id ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
        </IconAction>
        {f.statut !== 'annulee' && !isAvoir && (
          <IconAction title={isSubscribed ? 'Rembourser (créer un avoir)' : 'Abonnement requis'} disabled={!isSubscribed} onClick={() => setAvoirTarget(f)}>
            <RotateCcw size={14} />
          </IconAction>
        )}
      </div>
      {f.statut === 'en_attente' && isOverdue && (
        <button
          title={isSubscribed ? undefined : 'Abonnement requis'}
          disabled={!isSubscribed}
          onClick={() => markRetard.mutate(f.id)}
          className="whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 ring-1 ring-rose-200 disabled:opacity-30"
        >
          En retard
        </button>
      )}
      {(f.statut === 'en_attente' || f.statut === 'retard') && !isAvoir && (
        <button
          title={isSubscribed ? undefined : 'Abonnement requis'}
          disabled={!isSubscribed}
          onClick={() => { setPayingFacture(f); setPayDate(new Date().toISOString().slice(0, 10)) }}
          className={cn(
            'whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-slate-900 hover:bg-emerald-600 transition-colors disabled:opacity-30',
            mobile && 'flex-1 py-2'
          )}
        >
          <CheckCircle size={13} /> Encaisser
        </button>
      )}
    </div>
  )

  return (
    <div className="max-w-6xl mx-auto space-y-6">

      <PageHeader title="Factures" eyebrow="Activité" icon={BadgeEuro} tone="emerald" subtitle={<>{factures.filter(f => f.montant_total > 0).length} facture(s) · <span className="font-semibold text-emerald-600">{formatEuros(totalPayees)}</span> encaissés</>}>
        <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200 px-2.5 py-1.5 rounded-full">
          <ShieldCheck size={13} /> Conforme anti-fraude
        </span>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white ring-1 ring-slate-200/80">
          <input
            type="month"
            value={exportMonthValue}
            onChange={e => setExportMonthValue(e.target.value)}
            className="bg-transparent text-xs font-semibold text-slate-600 px-2 py-1.5 rounded-lg"
            title="Mois à exporter"
          />
          <button
            onClick={() => exportMonth(factures, 'facture', exportMonthValue)}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            title="Télécharger toutes les factures du mois sélectionné dans un ZIP"
          >
            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
            Exporter
          </button>
        </div>
        <button
          id="add-facture-btn"
          onClick={openNew}
          disabled={!isSubscribed}
          title={isSubscribed ? undefined : 'Abonnement requis pour créer une facture'}
          className="btn-primary disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={16} /> Nouvelle facture
        </button>
      </PageHeader>

      {!isSubscribed && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900">
          <Lock size={16} className="text-amber-600 flex-shrink-0" />
          <p className="flex-1">Abonnement inactif : la création et l'envoi de factures sont désactivés.</p>
          <Link to="/abonnement" className="font-bold text-amber-900 underline underline-offset-2">S'abonner</Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatTile label="À encaisser" value={formatEuros(totalEnAttente)} hint={`${countStatut('en_attente') + countStatut('retard')} facture(s) ouvertes`} tone="amber" icon={Clock}
          onClick={() => setFilterStatut('en_attente')} active={filterStatut === 'en_attente'} />
        <StatTile label="Encaissé" value={formatEuros(totalPayees)} hint={`${countStatut('payee')} facture(s) payées`} tone="emerald" icon={CheckCircle}
          onClick={() => setFilterStatut('payee')} active={filterStatut === 'payee'} />
        <div className="col-span-2 lg:col-span-1">
          <StatTile label="En retard" value={formatEuros(totalRetard)} hint={enRetard.length ? `${enRetard.length} facture(s) échue(s)` : 'Aucun retard'} tone={enRetard.length ? 'rose' : 'slate'} icon={AlertCircle}
            onClick={() => setFilterStatut('retard')} active={filterStatut === 'retard'} />
        </div>
      </div>

      <details className="group rounded-2xl bg-indigo-50/50 ring-1 ring-indigo-100 [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex items-center gap-2.5 px-4 py-3 cursor-pointer select-none">
          <Info size={15} className="text-indigo-500 flex-shrink-0" />
          <span className="text-xs font-semibold text-indigo-900 flex-1">Pourquoi une facture ne peut pas être modifiée ni supprimée ?</span>
          <ChevronDown size={15} className="text-indigo-400 transition-transform group-open:rotate-180" />
        </summary>
        <p className="px-4 pb-3 -mt-1 text-xs text-indigo-800/80 leading-relaxed">
          <strong>Inaltérabilité :</strong> la loi anti-fraude TVA (2018) interdit de modifier ou supprimer une facture émise.
          Pour corriger une erreur, utilisez <strong>Rembourser</strong> : une facture d'annulation en négatif (avoir) est créée avec un nouveau numéro, et les deux restent dans l'historique.
        </p>
      </details>

      <div className="flex flex-col xl:flex-row gap-3 xl:items-center">
        <StatusTabs
          value={filterStatut}
          onChange={setFilterStatut}
          tabs={[
            { key: 'tous',       label: 'Toutes',     count: factures.length },
            { key: 'en_attente', label: 'En attente', count: countStatut('en_attente'), dot: 'bg-amber-400' },
            { key: 'retard',     label: 'En retard',  count: countStatut('retard'),     dot: 'bg-rose-500' },
            { key: 'payee',      label: 'Payées',     count: countStatut('payee'),      dot: 'bg-emerald-500' },
            { key: 'annulee',    label: 'Annulées',   count: countStatut('annulee'),    dot: 'bg-slate-300' },
          ]}
        />
        <SearchField value={search} onChange={setSearch} placeholder="Rechercher un numéro, un client, un titre…" />
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={search || filterStatut !== 'tous' ? 'Aucune facture ne correspond' : 'Aucune facture pour l\'instant'}
          text={search || filterStatut !== 'tous' ? 'Essayez un autre filtre ou une autre recherche.' : 'Créez une facture ou convertissez un devis accepté.'}
          action={!search && filterStatut === 'tous' && isSubscribed
            ? <button onClick={openNew} className="btn-primary"><Plus size={16} /> Nouvelle facture</button>
            : undefined}
        />
      ) : (
        <>
          {/* Mobile : cartes */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filtered.map(f => {
              const client = f.clients as Client | undefined
              const nom = client?.nom_entreprise || client?.nom || '—'
              const isAvoir = f.avoir_de_facture_id != null
              const isOverdue = f.statut === 'en_attente' && !!f.date_echeance && new Date(f.date_echeance) < now
              return (
                <div key={f.id} className={cn('rounded-2xl p-4', SURFACE, isOverdue && 'ring-1 ring-rose-200', isAvoir && 'bg-violet-50/40')}>
                  <div className="flex items-start gap-3">
                    <ClientAvatar name={nom} />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-900 truncate">{nom}</p>
                      <p className="text-xs text-slate-500 truncate">{f.numero} · {formatDate(f.date_creation)}</p>
                      {f.date_echeance && (
                        <p className={cn('text-xs mt-0.5', isOverdue ? 'text-rose-600 font-bold' : 'text-slate-400')}>
                          {isOverdue ? 'Échue le ' : 'Échéance '}{formatDate(f.date_echeance)}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className={cn('text-base font-extrabold tabular-nums whitespace-nowrap', f.montant_total < 0 ? 'text-violet-700' : 'text-slate-900')}>{formatEuros(f.montant_total)}</p>
                      <div className="mt-1">{FactureStatus({ f })}</div>
                    </div>
                  </div>
                  {isAvoir && (
                    <p className="mt-2 text-xs font-semibold text-violet-600">Avoir · annule {factures.find(x => x.id === f.avoir_de_facture_id)?.numero ?? '—'}</p>
                  )}
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    {FactureActions({ f, isAvoir, isOverdue, mobile: true })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Desktop : tableau */}
          <div className={cn('hidden lg:block rounded-2xl overflow-hidden', SURFACE)}>
            <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">
              <span>Client</span><span>Échéance</span><span className="text-right">Montant</span><span>Statut</span><span className="w-[264px] text-right">Actions</span>
            </div>
            <div className="divide-y divide-slate-100">
              {filtered.map(f => {
                const client = f.clients as Client | undefined
                const nom = client?.nom_entreprise || client?.nom || '—'
                const isAvoir = f.avoir_de_facture_id != null
                const isOverdue = f.statut === 'en_attente' && !!f.date_echeance && new Date(f.date_echeance) < now
                return (
                  <div key={f.id} className={cn(
                    'group grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 items-center px-5 py-3.5 transition-colors',
                    isOverdue ? 'bg-rose-50/40 hover:bg-rose-50/70' : isAvoir ? 'bg-violet-50/30 hover:bg-violet-50/60' : 'hover:bg-indigo-50/30'
                  )}>
                    <div className="flex items-center gap-3 min-w-0">
                      <ClientAvatar name={nom} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{nom}</p>
                        <p className="text-xs text-slate-500 truncate">
                          <span className="font-semibold text-indigo-600">{f.numero}</span>
                          <span> · émise le {formatDate(f.date_creation)}</span>
                          {f.devis_id && (f.devis as { numero?: string } | null)?.numero && <span> · via {(f.devis as { numero?: string }).numero}</span>}
                        </p>
                        {isAvoir && (
                          <p className="text-[11px] font-semibold text-violet-600">Avoir · annule {factures.find(x => x.id === f.avoir_de_facture_id)?.numero ?? '—'}</p>
                        )}
                      </div>
                    </div>
                    <div className={cn('text-sm', isOverdue ? 'text-rose-600 font-bold' : 'text-slate-500')}>
                      {f.date_echeance ? formatDate(f.date_echeance) : '—'}
                      {isOverdue && <p className="text-[11px] font-semibold">Échue</p>}
                    </div>
                    <p className={cn('text-sm font-extrabold tabular-nums text-right', f.montant_total < 0 ? 'text-violet-700' : 'text-slate-900')}>
                      {formatEuros(f.montant_total)}
                    </p>
                    <div>{FactureStatus({ f })}</div>
                    <div className="w-[264px] flex justify-end">
                      {FactureActions({ f, isAvoir, isOverdue })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      {/* ── Modal PDF ─────────────────────────────────────────── */}
      {printDoc && (
        <PrintModal document={printDoc} type="facture" onClose={() => setPrintDoc(null)} />
      )}

      {/* ── Modal création facture ────────────────────────────── */}
      {showModal && (
        <FactureModal
          editingFacture={editingFacture}
          onSave={(form, lignes, send) => saveFacture.mutate({ form, lignes, send })}
          onClose={closeModal}
          isSaving={saveFacture.isPending}
        />
      )}

      {/* ── Modal paiement ────────────────────────────────────── */}
      {payingFacture && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={e => e.target === e.currentTarget && setPayingFacture(null)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 animate-slide-up">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 ring-4 ring-emerald-50 flex items-center justify-center flex-shrink-0">
                <CheckCircle className="w-6 h-6 text-emerald-600" />
              </div>
              <div>
                <h2 className="font-bold text-slate-800">Enregistrer le paiement</h2>
                <p className="text-sm text-slate-500">
                  {payingFacture.numero} — {formatEuros(payingFacture.montant_total)}
                </p>
              </div>
            </div>

            <div className="space-y-4 mb-6">
              <div className="form-group">
                <label className="label">Date de réception *</label>
                <input type="date" className="input" value={payDate}
                  onChange={e => setPayDate(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="label">Moyen de paiement *</label>
                <Select value={payMoyen} onChange={setPayMoyen} options={MOYENS} />
              </div>
            </div>

            <div className="flex gap-3">
              <button onClick={() => setPayingFacture(null)} className="btn-secondary flex-1">Annuler</button>
              <button
                onClick={() => markPaid.mutate({ id: payingFacture.id, moyen: payMoyen, date: payDate })}
                disabled={markPaid.isPending || !payDate}
                className="btn-primary flex-1"
              >
                {markPaid.isPending ? 'Enregistrement…' : 'Confirmer le paiement'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Avoir ───────────────────────────────────────── */}
      {avoirTarget && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={e => e.target === e.currentTarget && setAvoirTarget(null)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 animate-slide-up">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-2xl bg-red-100 ring-4 ring-red-50 flex items-center justify-center flex-shrink-0">
                <RotateCcw className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h2 className="font-bold text-slate-800">Rembourser / annuler cette facture</h2>
                <p className="text-xs text-slate-400">{avoirTarget.numero}</p>
              </div>
            </div>

            {/* Explication simple */}
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 mb-5 space-y-2">
              <p className="text-sm font-bold text-red-800">Effet immédiat :</p>
              <div className="space-y-1.5 text-sm text-red-700">
                <p>✓ Facture <strong>{avoirTarget.numero}</strong> marquée <em>Annulée</em></p>
                <p>✓ Client remboursé de <strong>{formatEuros(avoirTarget.montant_total)}</strong></p>
                <p>✓ Montant retiré du CA (compté en négatif)</p>
              </div>
            </div>

            {/* Détail technique light */}
            <div className="text-xs text-slate-500 mb-6 p-2.5 bg-slate-50 rounded-lg border border-slate-100">
              <p className="font-semibold text-slate-600 mb-1">Techniquement :</p>
              <p>Un remboursement = facture négative qui annule l'original. Les deux restent en historique (loi).</p>
            </div>

            <div className="flex gap-3">
              <button onClick={() => setAvoirTarget(null)} className="btn-secondary flex-1 text-sm">
                Garder la facture
              </button>
              <button
                onClick={() => creerAvoir.mutate(avoirTarget)}
                disabled={creerAvoir.isPending}
                className="btn flex-1 bg-red-600 hover:bg-red-700 text-white text-sm gap-1.5"
              >
                {creerAvoir.isPending ? 'Annulation…' : 'Oui, annuler'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
