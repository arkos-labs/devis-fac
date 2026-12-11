import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/lib/useSubscription'
import { formatEuros, formatDate } from '@/lib/utils'
import { Link } from 'react-router-dom'
import type { Devis, Client } from '@/types/database'
import {
  Plus, FileText, Sparkles, ScrollText, ChevronDown, Lock, Clock, CheckCircle2, TrendingUp,
  ArrowRight, Copy, Eye, Pencil, Download, Loader2, Archive, PenTool, Link2
} from 'lucide-react'
import { PageHeader, StatTile, StatusTabs, SearchField, ClientAvatar, IconAction, EmptyState, ListSkeleton, SURFACE, normalizeText } from '@/components/ui/DocList'
import { cn } from '@/lib/utils'
import PrintModal from '@/components/pdf/PrintModal'
import DevisModal, { type LigneForm, type DevisFormData } from '@/components/devis/DevisModal'
import toast from 'react-hot-toast'
import { DEMO_DEVIS } from '@/lib/mockData'
import { useOpenOnNouveau } from '@/lib/useOpenOnNouveau'
import { useDocumentDownload } from '@/lib/useDocumentDownload'
import { useMonthArchive } from '@/lib/useMonthArchive'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

export default function DevisPage() {
  const { user } = useAuth()
  const { isActive: isSubscribed, loading: subLoading } = useSubscription()
  const qc = useQueryClient()
  const { download, downloadingId, sendByEmail } = useDocumentDownload()
  const { exportMonth, isExporting } = useMonthArchive()
  const [search, setSearch] = useState('')
  const [filterStatut, setFilterStatut] = useState<string>('tous')
  const [showModal, setShowModal] = useState(false)
  const [editingDevis, setEditingDevis] = useState<Devis | null>(null)
  const [printDoc, setPrintDoc] = useState<Devis | null>(null)
  const [exportMonthValue, setExportMonthValue] = useState(() => new Date().toISOString().slice(0, 7))

  // ── Queries ──────────────────────────────────────────────────
  const { data: devisList = [], isLoading } = useQuery<Devis[]>({
    queryKey: ['devis', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_DEVIS
      console.log('🔍 Fetching devis...')
      const { data, error } = await supabase
        .from('devis')
        .select('*, clients(*)')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false })

      if (error) {
        console.error('❌ Erreur query:', error)
        throw error
      }
      console.log('✅ Devis trouvés:', data?.length ?? 0)
      return (data ?? []) as unknown as Devis[]
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_DEVIS : undefined,
  })

  // ── Mutation créer/modifier devis ────────────────────────────
  const saveDevis = useMutation({
    mutationFn: async ({ form, lignes }: { form: DevisFormData; lignes: LigneForm[]; send?: boolean }) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour créer un devis')
      let devisId: string
      const isNew = !editingDevis

      if (editingDevis) {
        const { error } = await supabase.from('devis').update({
          client_id: form.client_id,
          date_validite: form.date_validite || null,
          notes_client: form.notes_client || null,
          notes_internes: form.notes_internes || null,
          titre: form.titre || null,
          signature_activee: form.signature_activee,
          signature_token: form.signature_token,
        }).eq('id', editingDevis.id)
        if (error) throw error
        devisId = editingDevis.id
        await supabase.from('lignes_prestation')
          .delete().eq('document_id', devisId).eq('document_type', 'devis')
      } else {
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
        devisId = newDevis.id
      }

      const { error: lignesError } = await supabase.from('lignes_prestation').insert(
        lignes.map((l, i) => ({
          user_id: user!.id,
          document_type: 'devis' as const,
          document_id: devisId,
          ordre: i,
          description: l.description,
          detail: l.detail || null,
          quantite: l.quantite,
          unite: l.unite,
          prix_unitaire: l.prix_unitaire,
        }))
      )
      if (lignesError) throw lignesError

      if (isNew) {
        const { data: fullDevis } = await supabase
          .from('devis').select('*, clients(*)').eq('id', devisId).single()
        return fullDevis as unknown as Devis
      }
      return null
    },
    onSuccess: async (fullDevis, variables) => {
      qc.invalidateQueries({ queryKey: ['devis', user?.id] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success(editingDevis ? 'Devis mis à jour !' : 'Devis créé !')
      closeModal()
      if (variables.send && fullDevis) {
        await sendByEmail(fullDevis, 'devis', (fullDevis.clients as { email?: string } | null)?.email || '')
      }
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Mutation convertir en facture ────────────────────────────
  const convertirEnFacture = useMutation({
    mutationFn: async (devisId: string) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour convertir un devis en facture')
      const { data, error } = await supabase.rpc('convertir_devis_en_facture', {
        p_devis_id: devisId, p_user_id: user!.id
      })
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['devis', user?.id] })
      qc.invalidateQueries({ queryKey: ['factures'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success('Devis converti en facture !')
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Mise à jour statut ───────────────────────────────────────
  const updateStatut = useMutation({
    mutationFn: async ({ id, statut }: { id: string; statut: string }) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour modifier un devis')
      const { error } = await supabase.from('devis').update({ statut }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['devis', user?.id] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Dupliquer devis ──────────────────────────────────────────
  const dupliquerDevis = useMutation({
    mutationFn: async (devis: Devis) => {
      if (!isSubscribed) throw new Error('Abonnez-vous pour dupliquer un devis')
      const { data: lignesOriginales, error: errLignes } = await supabase
        .from('lignes_prestation')
        .select('*')
        .eq('document_id', devis.id)
        .eq('document_type', 'devis')
        .order('ordre')
      if (errLignes) throw errLignes

      const { data: numero, error: errNum } = await supabase.rpc('get_next_numero', {
        p_user_id: user!.id, p_type: 'devis'
      })
      if (errNum) throw errNum

      const { data: newDevis, error: errInsert } = await supabase.from('devis').insert({
        user_id: user!.id,
        client_id: devis.client_id,
        numero: numero as string,
        date_validite: devis.date_validite,
        notes_client: devis.notes_client,
        notes_internes: devis.notes_internes,
        titre: devis.titre,
        genere_par_ia: false,
        statut: 'en_attente',
        note_google_snapshot: devis.note_google_snapshot,
        nombre_avis_google_snapshot: devis.nombre_avis_google_snapshot,
      }).select().single()
      if (errInsert) throw errInsert

      if (lignesOriginales && lignesOriginales.length > 0) {
        const linesToInsert = lignesOriginales.map(l => ({
          user_id: user!.id,
          document_type: 'devis' as const,
          document_id: newDevis.id,
          ordre: l.ordre,
          description: l.description,
          detail: l.detail,
          quantite: l.quantite,
          unite: l.unite,
          prix_unitaire: l.prix_unitaire,
          is_upsell: l.is_upsell
        }))
        const { error: errLignesInsert } = await supabase.from('lignes_prestation').insert(linesToInsert)
        if (errLignesInsert) throw errLignesInsert
      }
      return newDevis
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['devis', user?.id] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success('Devis dupliqué avec succès !')
    },
    onError: (e) => toast.error(`Erreur duplication : ${(e as Error).message}`),
  })

  // ── Helpers ──────────────────────────────────────────────────
  const openNew = () => { setEditingDevis(null); setShowModal(true) }
  useOpenOnNouveau(openNew, { ready: !subLoading, allowed: isSubscribed, deniedMessage: 'Abonnement requis pour créer un devis' })
  const closeModal = () => { setShowModal(false); setEditingDevis(null) }

  const q = normalizeText(search.trim())
  const filtered = devisList.filter(d => {
    const client = d.clients as Client | undefined
    const matchSearch = !q || normalizeText(`${d.numero} ${client?.nom ?? ''} ${client?.nom_entreprise ?? ''} ${d.titre ?? ''}`).includes(q)
    const matchStatut = filterStatut === 'tous' || d.statut === filterStatut
    return matchSearch && matchStatut
  })

  const STATUT_CONFIG: Record<string, { label: string; pill: string; dot: string }> = {
    en_attente: { label: 'En attente', pill: 'text-amber-700 bg-amber-50 ring-amber-200',       dot: 'bg-amber-400' },
    accepte:    { label: 'Accepté',    pill: 'text-emerald-700 bg-emerald-50 ring-emerald-200', dot: 'bg-emerald-500' },
    signe:      { label: 'Signé',      pill: 'text-emerald-700 bg-emerald-50 ring-emerald-200', dot: 'bg-emerald-500' },
    facture:    { label: 'Facturé',    pill: 'text-sky-700 bg-sky-50 ring-sky-200',             dot: 'bg-sky-500' },
    refuse:     { label: 'Refusé',     pill: 'text-rose-700 bg-rose-50 ring-rose-200',          dot: 'bg-rose-400' },
    expire:     { label: 'Expiré',     pill: 'text-slate-500 bg-slate-100 ring-slate-200',      dot: 'bg-slate-300' },
  }

  const copierLienSignature = (d: Devis) => {
    const url = `${window.location.origin}/devis/signature/${d.signature_token}`
    navigator.clipboard.writeText(url)
    toast.success('Lien de signature copié')
  }

  const count = (s: string) => devisList.filter(d => d.statut === s).length
  const sum = (s: string) => devisList.filter(d => d.statut === s).reduce((t, d) => t + d.montant_total, 0)
  const signes = count('accepte') + count('signe') + count('facture')
  const conclus = signes + count('refuse')
  const tauxSignature = conclus > 0 ? Math.round((signes / conclus) * 100) : 0

  const StatusSelect = ({ d }: { d: Devis }) => {
    const cfg = STATUT_CONFIG[d.statut] ?? STATUT_CONFIG.expire
    if (d.signature_activee) {
      return (
        <span
          className={cn('inline-flex items-center gap-1.5 px-2 py-1 rounded-full ring-1 text-[11px] font-bold whitespace-nowrap', cfg.pill)}
          title={d.statut === 'signe' && d.signature_nom_signataire
            ? `Signé par ${d.signature_nom_signataire}${d.signature_date ? ' le ' + formatDate(d.signature_date) : ''}`
            : 'Signature électronique activée — le statut se met à jour automatiquement'}
        >
          <PenTool size={11} />
          {d.statut === 'en_attente' ? 'En attente de signature' : cfg.label}
        </span>
      )
    }
    return (
      <span className={cn('relative inline-flex items-center gap-1.5 pl-2 pr-6 py-1 rounded-full ring-1 text-[11px] font-bold', cfg.pill, !isSubscribed && 'opacity-60')}>
        <span className={cn('w-1.5 h-1.5 rounded-full', cfg.dot)} />
        {cfg.label}
        <ChevronDown size={12} className="absolute right-1.5 opacity-60" />
        <select
          value={d.statut}
          disabled={!isSubscribed}
          onClick={e => e.stopPropagation()}
          onChange={e => updateStatut.mutate({ id: d.id, statut: e.target.value })}
          aria-label={`Statut du devis ${d.numero}`}
          className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
        >
          {Object.entries(STATUT_CONFIG).filter(([k]) => k !== 'signe').map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </span>
    )
  }

  const Actions = ({ d }: { d: Devis }) => (
    <div className="flex items-center gap-0.5">
      <IconAction title={isSubscribed ? 'Modifier' : 'Abonnement requis'} disabled={!isSubscribed} tone="indigo"
        onClick={() => { setEditingDevis(d); setShowModal(true) }}>
        <Pencil size={15} />
      </IconAction>
      <IconAction title="Aperçu PDF" tone="indigo" onClick={() => setPrintDoc(d)}>
        <Eye size={15} />
      </IconAction>
      {d.signature_activee && (
        <IconAction title="Copier le lien de signature" tone="indigo" onClick={() => copierLienSignature(d)}>
          <Link2 size={15} />
        </IconAction>
      )}
      <IconAction title="Télécharger le PDF" tone="emerald" disabled={downloadingId === d.id} onClick={() => download(d, 'devis')}>
        {downloadingId === d.id ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
      </IconAction>
      <IconAction title={isSubscribed ? 'Dupliquer' : 'Abonnement requis'} disabled={dupliquerDevis.isPending || !isSubscribed}
        onClick={() => { if (confirm(`Dupliquer le devis ${d.numero} ?`)) dupliquerDevis.mutate(d) }}>
        <Copy size={14} />
      </IconAction>
    </div>
  )

  const FacturerButton = ({ d, full }: { d: Devis; full?: boolean }) => (
    <button
      title={isSubscribed ? 'Convertir en facture' : 'Abonnement requis'}
      disabled={d.statut === 'refuse' || d.statut === 'expire' || d.statut === 'facture' || convertirEnFacture.isPending || !isSubscribed}
      onClick={e => { e.stopPropagation(); if (confirm(`Convertir ${d.numero} en facture ?`)) convertirEnFacture.mutate(d.id) }}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all',
        'text-white bg-slate-900 hover:bg-emerald-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed',
        full && 'flex-1 py-2'
      )}
    >
      Facturer <ArrowRight size={13} />
    </button>
  )

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <PageHeader title="Devis" eyebrow="Activité" icon={ScrollText} tone="indigo" subtitle={<>{devisList.length} devis · <span className="font-semibold text-amber-600">{formatEuros(sum('en_attente'))}</span> en attente de signature</>}>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white ring-1 ring-slate-200/80">
          <input
            type="month"
            value={exportMonthValue}
            onChange={e => setExportMonthValue(e.target.value)}
            className="bg-transparent text-xs font-semibold text-slate-600 px-2 py-1.5 rounded-lg"
            title="Mois à exporter"
          />
          <button
            onClick={() => exportMonth(devisList, 'devis', exportMonthValue)}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            title="Télécharger tous les devis du mois sélectionné dans un ZIP"
          >
            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
            Exporter
          </button>
        </div>
        <button
          id="add-devis-btn"
          onClick={openNew}
          disabled={!isSubscribed}
          title={isSubscribed ? undefined : 'Abonnement requis pour créer un devis'}
          className="btn-primary disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={16} /> Nouveau devis
        </button>
      </PageHeader>

      {!isSubscribed && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900">
          <Lock size={16} className="text-amber-600 flex-shrink-0" />
          <p className="flex-1">Abonnement inactif : la création et l'envoi de devis sont désactivés.</p>
          <Link to="/abonnement" className="font-bold text-amber-900 underline underline-offset-2">S'abonner</Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="En attente" value={formatEuros(sum('en_attente'))} hint={`${count('en_attente')} devis à faire signer`} tone="amber" icon={Clock}
          onClick={() => setFilterStatut('en_attente')} active={filterStatut === 'en_attente'} />
        <StatTile label="Signés" value={formatEuros(sum('accepte') + sum('signe') + sum('facture'))} hint={`${signes} devis acceptés ou signés`} tone="emerald" icon={CheckCircle2}
          onClick={() => setFilterStatut('accepte')} active={filterStatut === 'accepte'} />
        <StatTile label="Taux de signature" value={`${tauxSignature} %`} hint={`${conclus} devis conclus`} tone="indigo" icon={TrendingUp} />
        <StatTile label="Total proposé" value={formatEuros(devisList.reduce((t, d) => t + d.montant_total, 0))} hint="Tous statuts confondus" tone="slate" icon={FileText}
          onClick={() => setFilterStatut('tous')} active={filterStatut === 'tous'} />
      </div>

      <div className="flex flex-col xl:flex-row gap-3 xl:items-center">
        <StatusTabs
          value={filterStatut}
          onChange={setFilterStatut}
          tabs={[
            { key: 'tous',       label: 'Tous',       count: devisList.length },
            { key: 'en_attente', label: 'En attente', count: count('en_attente'), dot: 'bg-amber-400' },
            { key: 'accepte',    label: 'Acceptés',   count: count('accepte'),    dot: 'bg-emerald-500' },
            { key: 'signe',      label: 'Signés',     count: count('signe'),      dot: 'bg-emerald-600' },
            { key: 'facture',    label: 'Facturés',   count: count('facture'),    dot: 'bg-sky-500' },
            { key: 'refuse',     label: 'Refusés',    count: count('refuse'),     dot: 'bg-rose-400' },
            { key: 'expire',     label: 'Expirés',    count: count('expire'),     dot: 'bg-slate-300' },
          ]}
        />
        <SearchField value={search} onChange={setSearch} placeholder="Rechercher un numéro, un client, un titre…" />
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={search || filterStatut !== 'tous' ? 'Aucun devis ne correspond' : 'Aucun devis pour l\'instant'}
          text={search || filterStatut !== 'tous' ? 'Essayez un autre filtre ou une autre recherche.' : 'Créez votre premier devis en quelques secondes.'}
          action={!search && filterStatut === 'tous' && isSubscribed
            ? <button onClick={openNew} className="btn-primary"><Plus size={16} /> Nouveau devis</button>
            : undefined}
        />
      ) : (
        <>
          {/* Mobile : cartes */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filtered.map(d => {
              const client = d.clients as Client | undefined
              const nom = client?.nom_entreprise || client?.nom || '—'
              return (
                <div key={d.id} className={cn('rounded-2xl p-4', SURFACE)}>
                  <div className="flex items-start gap-3">
                    <ClientAvatar name={nom} />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-900 truncate">{nom}</p>
                      <p className="text-xs text-slate-500 truncate flex items-center gap-1">
                        {d.numero}{d.genere_par_ia && <Sparkles size={11} className="text-indigo-400" />}{d.signature_activee && <PenTool size={11} className="text-violet-500" />} · {formatDate(d.date_creation)}
                      </p>
                      {d.titre && <p className="text-xs text-slate-400 truncate mt-0.5">{d.titre}</p>}
                    </div>
                    <p className="text-base font-extrabold text-slate-900 tabular-nums whitespace-nowrap">{formatEuros(d.montant_total)}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100">
                    {StatusSelect({ d })}
                    {Actions({ d })}
                  </div>
                  {(d.statut === 'accepte' || d.statut === 'signe') && <div className="mt-3 flex">{FacturerButton({ d, full: true })}</div>}
                </div>
              )
            })}
          </div>

          {/* Desktop : tableau */}
          <div className={cn('hidden lg:block rounded-2xl overflow-hidden', SURFACE)}>
            <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] gap-4 px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">
              <span>Client</span><span>Date</span><span className="text-right">Montant</span><span>Statut</span><span className="w-[264px] text-right">Actions</span>
            </div>
            <div className="divide-y divide-slate-100">
              {filtered.map(d => {
                const client = d.clients as Client | undefined
                const nom = client?.nom_entreprise || client?.nom || '—'
                return (
                  <div key={d.id} className="group grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] gap-4 items-center px-5 py-3.5 hover:bg-indigo-50/30 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <ClientAvatar name={nom} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{nom}</p>
                        <p className="text-xs text-slate-500 truncate flex items-center gap-1">
                          <span className="font-semibold text-indigo-600">{d.numero}</span>
                          {d.genere_par_ia && <Sparkles size={11} className="text-indigo-400" />}
                          {d.signature_activee && <PenTool size={11} className="text-violet-500" />}
                          {d.titre && <span className="truncate">· {d.titre}</span>}
                        </p>
                      </div>
                    </div>
                    <div className="text-sm text-slate-500">
                      {formatDate(d.date_creation)}
                      {d.date_validite && <p className="text-[11px] text-slate-400">valide → {formatDate(d.date_validite)}</p>}
                    </div>
                    <p className="text-sm font-extrabold text-slate-900 tabular-nums text-right">{formatEuros(d.montant_total)}</p>
                    <div>{StatusSelect({ d })}</div>
                    <div className="w-[264px] flex items-center justify-end gap-2">
                      <div className="opacity-60 group-hover:opacity-100 transition-opacity">{Actions({ d })}</div>
                      {FacturerButton({ d })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      {printDoc && (
        <PrintModal
          document={printDoc}
          type="devis"
          onClose={() => setPrintDoc(null)}
        />
      )}

      {showModal && (
        <DevisModal
          editingDevis={editingDevis}
          onSave={(form, lignes, send) => saveDevis.mutate({ form, lignes, send })}
          onClose={closeModal}
          isSaving={saveDevis.isPending}
        />
      )}
    </div>
  )
}
