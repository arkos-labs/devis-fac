import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { formatEuros, cn } from '@/lib/utils'
import type { Client } from '@/types/database'
import { Phone, Mail, MapPin, X, UserPlus, BookUser, Users, Building2, TrendingUp, Clock, ChevronRight } from 'lucide-react'
import { PageHeader, StatTile, StatusTabs, SearchField, ClientAvatar, EmptyState, ListSkeleton, SURFACE, normalizeText } from '@/components/ui/DocList'
import toast from 'react-hot-toast'
import { DEMO_CLIENTS, DEMO_FACTURES } from '@/lib/mockData'
import { useOpenOnNouveau } from '@/lib/useOpenOnNouveau'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

// ── Formulaire client ─────────────────────────────────────────
interface ClientForm {
  type_client: 'particulier' | 'professionnel'
  nom: string; email: string; telephone: string
  nom_entreprise: string; siret: string; tva_intracommunautaire: string
  adresse: string; ville: string; code_postal: string; notes: string
}

const FORM_VIDE: ClientForm = {
  type_client: 'particulier',
  nom: '', email: '', telephone: '',
  nom_entreprise: '', siret: '', tva_intracommunautaire: '',
  adresse: '', ville: '', code_postal: '', notes: ''
}

export default function ClientsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [form, setForm] = useState<ClientForm>(FORM_VIDE)
  const [filterType, setFilterType] = useState<'tous' | 'particulier' | 'professionnel'>('tous')
  const [sortBy, setSortBy] = useState<'nom' | 'ca'>('nom')

  // ── Requête ─────────────────────────────────────────────────
  const { data: clients = [], isLoading } = useQuery<Client[]>({
    queryKey: ['clients', user?.id],
    queryFn: async () => {
      if (IS_DEMO) return DEMO_CLIENTS
      const { data, error } = await supabase
        .from('clients').select('*').eq('user_id', user!.id).order('nom')
      if (error) throw error
      return (data ?? []) as Client[]
    },
    enabled: !!user,
    initialData: IS_DEMO ? DEMO_CLIENTS : undefined,
  })

  // CA encaissé et reste dû par client, calculés depuis les factures
  const { data: statsByClient = {} } = useQuery<Record<string, { ca: number; du: number }>>({
    queryKey: ['clients-stats', user?.id],
    queryFn: async () => {
      let rows: { client_id: string | null; statut: string; montant_total: number }[]
      if (IS_DEMO) rows = DEMO_FACTURES
      else {
        const { data, error } = await supabase.from('factures').select('client_id, statut, montant_total').eq('user_id', user!.id)
        if (error) throw error
        rows = data ?? []
      }
      const acc: Record<string, { ca: number; du: number }> = {}
      for (const f of rows) {
        if (!f.client_id) continue
        const e = (acc[f.client_id] ??= { ca: 0, du: 0 })
        if (f.statut === 'payee') e.ca += f.montant_total
        else if (f.statut === 'en_attente' || f.statut === 'retard') e.du += f.montant_total
      }
      return acc
    },
    enabled: !!user,
  })

  // ── Mutations ────────────────────────────────────────────────
  const upsertClient = useMutation({
    mutationFn: async (f: ClientForm) => {
      if (editingClient) {
        const { error } = await supabase.from('clients').update({
          ...f, dernier_contact: new Date().toISOString()
        }).eq('id', editingClient.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('clients').insert({
          ...f, user_id: user!.id
        })
        if (error) throw error
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      toast.success(editingClient ? 'Client mis à jour !' : 'Client ajouté !')
      closeModal()
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  const deleteClient = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('clients').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      toast.success('Client supprimé')
    },
    onError: (e) => toast.error(`Erreur : ${(e as Error).message}`),
  })

  // ── Helpers ──────────────────────────────────────────────────
  const openNew = () => { setEditingClient(null); setForm(FORM_VIDE); setShowModal(true) }
  useOpenOnNouveau(openNew)
  const openEdit = (c: Client) => {
    setEditingClient(c)
    setForm({ type_client: c.type_client ?? 'particulier', nom: c.nom, email: c.email ?? '', telephone: c.telephone ?? '',
      nom_entreprise: c.nom_entreprise ?? '', siret: c.siret ?? '', tva_intracommunautaire: c.tva_intracommunautaire ?? '',
      adresse: c.adresse ?? '', ville: c.ville ?? '', code_postal: c.code_postal ?? '', notes: c.notes ?? '' })
    setShowModal(true)
  }
  const closeModal = () => { setShowModal(false); setEditingClient(null); setForm(FORM_VIDE) }

  const q = normalizeText(search.trim())
  const filtered = clients
    .filter(c => filterType === 'tous' || (c.type_client ?? 'particulier') === filterType)
    .filter(c => !q || normalizeText(`${c.nom} ${c.nom_entreprise ?? ''} ${c.email ?? ''} ${c.ville ?? ''}`).includes(q)
      || (c.telephone ?? '').replace(/\s/g, '').includes(search.replace(/\s/g, '')))
    .sort((a, b) => sortBy === 'ca'
      ? (statsByClient[b.id]?.ca ?? 0) - (statsByClient[a.id]?.ca ?? 0)
      : (a.nom_entreprise || a.nom).localeCompare(b.nom_entreprise || b.nom, 'fr', { sensitivity: 'base' }))

  const nbPros = clients.filter(c => c.type_client === 'professionnel').length
  const caTotal = Object.values(statsByClient).reduce((s, v) => s + v.ca, 0)
  const aEncaisser = Object.values(statsByClient).reduce((s, v) => s + v.du, 0)
  const debiteurs = Object.values(statsByClient).filter(v => v.du > 0).length
  const debutMois = new Date(); debutMois.setDate(1); debutMois.setHours(0, 0, 0, 0)
  const nouveaux = clients.filter(c => c.date_creation && new Date(c.date_creation) >= debutMois).length
  const top = Math.max(1, ...Object.values(statsByClient).map(v => v.ca))

  const ContactButtons = (c: Client) => (
    <>
      {c.telephone && (
        <a href={`tel:${c.telephone}`} onClick={e => e.stopPropagation()} title="Appeler" aria-label={`Appeler ${c.nom}`}
          className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 ring-1 ring-slate-200/80 transition-colors">
          <Phone size={15} />
        </a>
      )}
      {c.email && (
        <a href={`mailto:${c.email}`} onClick={e => e.stopPropagation()} title="Envoyer un email" aria-label={`Écrire à ${c.nom}`}
          className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 ring-1 ring-slate-200/80 transition-colors">
          <Mail size={15} />
        </a>
      )}
    </>
  )

  const TypeBadge = (c: Client) => c.type_client === 'professionnel'
    ? <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-violet-700 bg-violet-50 ring-1 ring-violet-100"><Building2 size={10} /> Pro</span>
    : null

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <PageHeader title="Clients" eyebrow="Carnet d'adresses" icon={BookUser} tone="violet" subtitle={`${clients.length} client${clients.length > 1 ? 's' : ''} · ${nbPros} professionnel${nbPros > 1 ? 's' : ''}`}>
        <button id="add-client-btn" onClick={openNew} className="btn-primary">
          <UserPlus size={16} /> Ajouter un client
        </button>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Clients" value={String(clients.length)} hint={nouveaux ? `+${nouveaux} ce mois-ci` : 'Aucun nouveau ce mois-ci'} tone="indigo" icon={Users}
          onClick={() => setFilterType('tous')} active={filterType === 'tous'} />
        <StatTile label="Professionnels" value={String(nbPros)} hint={`${clients.length - nbPros} particulier${clients.length - nbPros > 1 ? 's' : ''}`} tone="violet" icon={Building2}
          onClick={() => setFilterType('professionnel')} active={filterType === 'professionnel'} />
        <StatTile label="CA encaissé" value={formatEuros(caTotal)} hint="Toutes factures payées" tone="emerald" icon={TrendingUp}
          onClick={() => setSortBy('ca')} active={sortBy === 'ca'} />
        <StatTile label="À encaisser" value={formatEuros(aEncaisser)} hint={debiteurs ? `${debiteurs} client${debiteurs > 1 ? 's' : ''} concerné${debiteurs > 1 ? 's' : ''}` : 'Tout est réglé'} tone="amber" icon={Clock} />
      </div>

      <div className="flex flex-col xl:flex-row gap-3 xl:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <StatusTabs
            value={filterType}
            onChange={setFilterType}
            tabs={[
              { key: 'tous',          label: 'Tous',           count: clients.length },
              { key: 'particulier',   label: 'Particuliers',   count: clients.length - nbPros, dot: 'bg-sky-400' },
              { key: 'professionnel', label: 'Professionnels', count: nbPros,                  dot: 'bg-violet-500' },
            ]}
          />
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100/80 ring-1 ring-slate-200/60" role="group" aria-label="Trier">
            {([['nom', 'A → Z'], ['ca', 'Meilleurs clients']] as const).map(([k, label]) => (
              <button key={k} onClick={() => setSortBy(k)} aria-pressed={sortBy === k}
                className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all',
                  sortBy === k ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80' : 'text-slate-500 hover:text-slate-800')}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <SearchField value={search} onChange={setSearch} placeholder="Nom, email, téléphone, ville…" />
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={search || filterType !== 'tous' ? 'Aucun client ne correspond' : 'Aucun client pour l\'instant'}
          text={search || filterType !== 'tous' ? 'Essayez un autre filtre ou une autre recherche.' : 'Ajoutez votre premier client pour lui faire un devis.'}
          action={!search && filterType === 'tous' ? <button onClick={openNew} className="btn-primary"><UserPlus size={16} /> Ajouter un client</button> : undefined}
        />
      ) : (
        <>
          {/* Mobile / tablette : cartes */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filtered.map(c => {
              const st = statsByClient[c.id]
              return (
                <div key={c.id} role="button" tabIndex={0}
                  onClick={() => navigate(`/clients/${c.id}`)}
                  onKeyDown={e => e.key === 'Enter' && navigate(`/clients/${c.id}`)}
                  className={cn('rounded-2xl p-4 text-left cursor-pointer active:scale-[0.99] transition-transform', SURFACE)}>
                  <div className="flex items-start gap-3">
                    <ClientAvatar name={c.nom_entreprise || c.nom} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="font-bold text-slate-900 truncate">{c.nom_entreprise || c.nom}</p>
                        {TypeBadge(c)}
                      </div>
                      {c.nom_entreprise && <p className="text-xs text-slate-500 truncate">{c.nom}</p>}
                      <p className="text-xs text-slate-400 truncate flex items-center gap-1 mt-0.5">
                        {c.ville && <><MapPin size={11} className="flex-shrink-0" />{c.ville}</>}
                        {c.ville && c.telephone && <span>·</span>}
                        {c.telephone && <span className="whitespace-nowrap">{c.telephone}</span>}
                      </p>
                    </div>
                    <ChevronRight size={18} className="text-slate-300 flex-shrink-0 mt-2" />
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">CA encaissé</p>
                      <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatEuros(st?.ca ?? 0)}
                        {st && st.du > 0 && <span className="ml-1.5 text-xs font-bold text-amber-600">+{formatEuros(st.du)} dû</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">{ContactButtons(c)}</div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Desktop : tableau */}
          <div className={cn('hidden lg:block rounded-2xl overflow-hidden', SURFACE)}>
            <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_auto] gap-4 px-5 py-3 bg-slate-50/70 border-b border-slate-100 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">
              <span>Client</span><span>Contact</span><span>Chiffre d'affaires</span><span className="w-[208px] text-right">Actions</span>
            </div>
            <div className="divide-y divide-slate-100">
              {filtered.map(c => {
                const st = statsByClient[c.id]
                return (
                  <div key={c.id} onClick={() => navigate(`/clients/${c.id}`)}
                    className="group grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_auto] gap-4 items-center px-5 py-3.5 hover:bg-indigo-50/30 transition-colors cursor-pointer">
                    <div className="flex items-center gap-3 min-w-0">
                      <ClientAvatar name={c.nom_entreprise || c.nom} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{c.nom_entreprise || c.nom}</p>
                          {TypeBadge(c)}
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {c.nom_entreprise ? c.nom : null}
                          {c.nom_entreprise && c.ville ? ' · ' : null}
                          {c.ville ?? (!c.nom_entreprise ? '—' : null)}
                        </p>
                      </div>
                    </div>
                    <div className="min-w-0 text-xs text-slate-500 space-y-0.5">
                      {c.email && <p className="truncate flex items-center gap-1.5"><Mail size={11} className="text-slate-400 flex-shrink-0" />{c.email}</p>}
                      {c.telephone && <p className="truncate flex items-center gap-1.5"><Phone size={11} className="text-slate-400 flex-shrink-0" />{c.telephone}</p>}
                      {!c.email && !c.telephone && <p className="text-slate-300">—</p>}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatEuros(st?.ca ?? 0)}
                        {st && st.du > 0 && <span className="ml-1.5 text-[11px] font-bold text-amber-600">+{formatEuros(st.du)} dû</span>}
                      </p>
                      <div className="mt-1.5 h-1 rounded-full bg-slate-100 overflow-hidden max-w-[160px]">
                        <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-sky-400" style={{ width: `${Math.round(((st?.ca ?? 0) / top) * 100)}%` }} />
                      </div>
                    </div>
                    <div className="w-[208px] flex items-center justify-end gap-1.5">
                      <div className="flex items-center gap-1.5 opacity-60 group-hover:opacity-100 transition-opacity">{ContactButtons(c)}</div>
                      <button onClick={e => { e.stopPropagation(); openEdit(c) }}
                        className="whitespace-nowrap px-3 py-2 rounded-xl text-xs font-bold text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100 transition-colors">
                        Modifier
                      </button>
                      <span className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-300 group-hover:text-indigo-500 transition-colors">
                        <ChevronRight size={18} />
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      {/* ── Modal ajout/édition ─────────────────────────────── */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={e => e.target === e.currentTarget && closeModal()}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto animate-slide-up">
            {/* Header */}
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-800">
                {editingClient ? 'Modifier le client' : 'Nouveau client'}
              </h2>
              <button onClick={closeModal} className="btn-icon btn-ghost">
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form
              onSubmit={e => { e.preventDefault(); upsertClient.mutate(form) }}
              className="p-6 space-y-4"
            >
              <div className="flex gap-4 mb-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="type_client" value="particulier"
                    checked={form.type_client === 'particulier'}
                    onChange={() => setForm(f => ({ ...f, type_client: 'particulier' }))} />
                  <span className="text-sm font-medium text-slate-700">Particulier</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="type_client" value="professionnel"
                    checked={form.type_client === 'professionnel'}
                    onChange={() => setForm(f => ({ ...f, type_client: 'professionnel' }))} />
                  <span className="text-sm font-medium text-slate-700">Professionnel</span>
                </label>
              </div>

              {form.type_client === 'professionnel' && (
                <div className="space-y-4">
                  <div className="form-group">
                    <label className="label">Nom de l'entreprise *</label>
                    <input required className="input" placeholder="Société ABC"
                      value={form.nom_entreprise} onChange={e => setForm(f => ({ ...f, nom_entreprise: e.target.value }))} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="form-group">
                      <label className="label">SIRET</label>
                      <input className="input" placeholder="12345678900012"
                        value={form.siret} onChange={e => setForm(f => ({ ...f, siret: e.target.value }))} />
                    </div>
                    <div className="form-group">
                      <label className="label">TVA Intracommunautaire</label>
                      <input className="input" placeholder="FR01123456789"
                        value={form.tva_intracommunautaire} onChange={e => setForm(f => ({ ...f, tva_intracommunautaire: e.target.value }))} />
                    </div>
                  </div>
                </div>
              )}

              <div className="form-group">
                <label className="label">{form.type_client === 'professionnel' ? 'Nom du contact *' : 'Nom complet *'}</label>
                <input required className="input" placeholder="Marie Dupont"
                  value={form.nom} onChange={e => setForm(f => ({ ...f, nom: e.target.value }))} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="label">Email</label>
                  <input type="email" className="input" placeholder="marie@exemple.fr"
                    value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="label">Téléphone</label>
                  <input className="input" placeholder="06 12 34 56 78"
                    value={form.telephone} onChange={e => setForm(f => ({ ...f, telephone: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="label">Adresse</label>
                <input className="input" placeholder="12 rue de la Paix"
                  value={form.adresse} onChange={e => setForm(f => ({ ...f, adresse: e.target.value }))} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="label">Ville</label>
                  <input className="input" placeholder="Paris"
                    value={form.ville} onChange={e => setForm(f => ({ ...f, ville: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="label">Code postal</label>
                  <input className="input" placeholder="75001"
                    value={form.code_postal} onChange={e => setForm(f => ({ ...f, code_postal: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="label">Notes internes</label>
                <textarea className="input resize-none" rows={3} placeholder="Remarques, préférences…"
                  value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={closeModal} className="btn-secondary flex-1">Annuler</button>
                <button type="submit" disabled={upsertClient.isPending} className="btn-primary flex-1">
                  {upsertClient.isPending ? (
                    <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Enregistrement…</>
                  ) : editingClient ? 'Mettre à jour' : 'Ajouter le client'}
                </button>
              </div>

              {editingClient && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Supprimer ce client ? Cette action est irréversible.')) {
                      deleteClient.mutate(editingClient.id)
                      closeModal()
                    }
                  }}
                  className="btn-danger btn-sm w-full mt-2"
                >
                  Supprimer le client
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
