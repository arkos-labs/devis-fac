// ============================================================
// GÉNÉRATEUR XML CII — Factur-X 1.0.7, profil BASIC (EN 16931)
// Respecte :
// - l'ordre des éléments imposé par le schéma XSD CII D16B (profil BASIC) ;
// - les règles métier EN 16931 (totaux, TVA, catégories, exonérations) ;
// - les exigences françaises de la réforme (SIREN, adresse électronique,
//   cadre de facturation BT-23, notes PMT/PMD/AAB, référence de la facture
//   d'origine pour les avoirs).
// ============================================================
import type { Facture, LignePrestation, Client, ParametresCompte } from '../types/database'

// Caractères interdits en XML 1.0 + échappement des entités
function esc(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  return String(value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .trim()
}

// Format UN/CEFACT 102 : AAAAMMJJ (lu directement dans la chaîne pour
// éviter tout décalage de fuseau horaire)
function toDate102(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (m) return `${m[1]}${m[2]}${m[3]}`
  const d = new Date(value)
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const money = (n: number) => round2(n).toFixed(2)
const qty = (n: number) => String(Math.round(n * 10000) / 10000)

// SIREN = 9 premiers chiffres du SIRET (identifiant légal exigé par la réforme)
function sirenDe(siret: string | null | undefined): string {
  const digits = (siret ?? '').replace(/\D/g, '')
  return digits.length >= 9 ? digits.slice(0, 9) : digits
}

// Unités → codes UN/ECE Recommandation 20
function unitCode(unite: string | null | undefined): string {
  const u = (unite ?? '').toLowerCase().trim().replace(/\.$/, '')
  if (['h', 'heure', 'heures', 'hr'].includes(u)) return 'HUR'
  if (['j', 'jour', 'jours'].includes(u)) return 'DAY'
  if (['min', 'minute', 'minutes'].includes(u)) return 'MIN'
  if (['semaine', 'semaines'].includes(u)) return 'WEE'
  if (['mois'].includes(u)) return 'MON'
  if (['m²', 'm2', 'mètre carré', 'metre carre'].includes(u)) return 'MTK'
  if (['m³', 'm3'].includes(u)) return 'MTQ'
  if (['m', 'ml', 'mètre', 'metre', 'mètre linéaire'].includes(u)) return 'MTR'
  if (['km'].includes(u)) return 'KMT'
  if (['kg'].includes(u)) return 'KGM'
  if (['l', 'litre', 'litres'].includes(u)) return 'LTR'
  if (['lot', 'lots'].includes(u)) return 'LO'
  return 'C62' // unité / forfait / pièce
}

// Adresse saisie en texte libre → ligne, code postal, ville (meilleur effort)
function parseAdresse(adresse: string | null | undefined) {
  const txt = (adresse ?? '').replace(/\s*\n\s*/g, ', ').trim()
  const m = /^(.*?)[,\s]*\b(\d{5})\s+([^,\d][^,]*)$/.exec(txt)
  if (m) return { ligne: m[1].replace(/[,\s]+$/, ''), codePostal: m[2], ville: m[3].trim() }
  return { ligne: txt, codePostal: '', ville: '' }
}

function adresseXml(a: { ligne: string; codePostal: string; ville: string }, pays: string) {
  return `
        <ram:PostalTradeAddress>${a.codePostal ? `
          <ram:PostcodeCode>${esc(a.codePostal)}</ram:PostcodeCode>` : ''}${a.ligne ? `
          <ram:LineOne>${esc(a.ligne)}</ram:LineOne>` : ''}${a.ville ? `
          <ram:CityName>${esc(a.ville)}</ram:CityName>` : ''}
          <ram:CountryID>${esc(pays || 'FR')}</ram:CountryID>
        </ram:PostalTradeAddress>`
}

export interface FactureOrigine {
  numero: string
  date_creation: string
}

export interface FacturXInput {
  facture: Facture
  lignes: LignePrestation[]
  client: Client
  parametres: ParametresCompte
  /** Facture annulée par cet avoir (BT-25), si connue */
  factureOrigine?: FactureOrigine | null
}

export type TypeFacturX = '380' | '381' | '386'

export function typeDocumentFacturX(facture: Facture, lignes: LignePrestation[]): TypeFacturX {
  if (facture.avoir_de_facture_id) return '381'
  const total = lignes.reduce((s, l) => s + l.montant_ligne, 0)
  if (total < 0) return '381'
  const libelle = `${facture.titre ?? ''} ${lignes[0]?.description ?? ''}`.trim().toLowerCase()
  if (libelle.startsWith('acompte')) return '386'
  return '380'
}

/** Montants (arrondis au centime) partagés par le XML et le PDF. */
export function calculTotaux(lignes: LignePrestation[], parametres: ParametresCompte) {
  const tauxTva = parametres.assujetti_tva ? Number(parametres.taux_tva) || 0 : 0
  const totalHT = round2(lignes.reduce((s, l) => s + round2(l.montant_ligne), 0))
  const totalTVA = parametres.assujetti_tva ? round2(totalHT * tauxTva / 100) : 0
  return { tauxTva, totalHT, totalTVA, totalTTC: round2(totalHT + totalTVA) }
}

/**
 * Génère le XML CII Factur-X (profil BASIC). Les avoirs (381) sont exprimés
 * en montants positifs, comme l'exige la norme : c'est le type de document
 * qui indique qu'il s'agit d'un crédit.
 */
export function generateFacturXXml({ facture, lignes, client, parametres, factureOrigine }: FacturXInput): string {
  const typeCode = typeDocumentFacturX(facture, lignes)
  const signe = typeCode === '381' && lignes.reduce((s, l) => s + l.montant_ligne, 0) < 0 ? -1 : 1
  const lignesNorm = [...lignes]
    .sort((a, b) => a.ordre - b.ordre)
    .map(l => ({ ...l, prix_unitaire: l.prix_unitaire * signe, montant_ligne: round2(l.montant_ligne * signe) }))

  const { tauxTva, totalHT, totalTVA, totalTTC } = calculTotaux(lignesNorm, parametres)
  const isPro = client.type_client === 'professionnel'
  const categorieTva = parametres.assujetti_tva ? (tauxTva > 0 ? 'S' : 'Z') : 'E'

  // ── Lignes ───────────────────────────────────────────────
  const lignesXml = lignesNorm.map((l, i) => {
    // Le prix net ne peut pas être négatif (BR-27) : une ligne de remise
    // est exprimée avec une quantité négative.
    const negatif = l.prix_unitaire < 0
    const prix = Math.abs(l.prix_unitaire)
    const quantite = negatif ? -Math.abs(l.quantite) : l.quantite
    const nom = [l.description, l.detail].filter(Boolean).join(' — ') || 'Prestation'
    return `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>${i + 1}</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>${esc(nom)}</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${money(prix)}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="${unitCode(l.unite)}">${qty(quantite)}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${categorieTva}</ram:CategoryCode>
          <ram:RateApplicablePercent>${money(tauxTva)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${money(l.montant_ligne)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`
  }).join('')

  // ── Vendeur ──────────────────────────────────────────────
  const sellerSiren = sirenDe(parametres.siret)
  const sellerTva = (parametres.tva_intracommunautaire ?? '').replace(/\s/g, '')
  const seller = `
      <ram:SellerTradeParty>
        <ram:Name>${esc(parametres.nom_entreprise)}</ram:Name>${sellerSiren ? `
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">${sellerSiren}</ram:ID>
        </ram:SpecifiedLegalOrganization>` : ''}${adresseXml(parseAdresse(parametres.adresse_entreprise), parametres.code_pays)}${sellerSiren ? `
        <ram:URIUniversalCommunication>
          <ram:URIID schemeID="0225">${sellerSiren}</ram:URIID>
        </ram:URIUniversalCommunication>` : ''}${sellerTva ? `
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">${esc(sellerTva)}</ram:ID>
        </ram:SpecifiedTaxRegistration>` : sellerSiren ? `
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="FC">${sellerSiren}</ram:ID>
        </ram:SpecifiedTaxRegistration>` : ''}
      </ram:SellerTradeParty>`

  // ── Acheteur ─────────────────────────────────────────────
  const buyerName = isPro && client.nom_entreprise ? client.nom_entreprise : client.nom
  const buyerSiren = isPro ? sirenDe(client.siret) : ''
  const buyerTva = isPro ? (client.tva_intracommunautaire ?? '').replace(/\s/g, '') : ''
  const buyerAdresse = { ligne: (client.adresse ?? '').trim(), codePostal: (client.code_postal ?? '').trim(), ville: (client.ville ?? '').trim() }
  const buyer = `
      <ram:BuyerTradeParty>
        <ram:Name>${esc(buyerName)}</ram:Name>${buyerSiren ? `
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">${buyerSiren}</ram:ID>
        </ram:SpecifiedLegalOrganization>` : ''}${adresseXml(buyerAdresse, 'FR')}${buyerSiren ? `
        <ram:URIUniversalCommunication>
          <ram:URIID schemeID="0225">${buyerSiren}</ram:URIID>
        </ram:URIUniversalCommunication>` : client.email ? `
        <ram:URIUniversalCommunication>
          <ram:URIID schemeID="EM">${esc(client.email)}</ram:URIID>
        </ram:URIUniversalCommunication>` : ''}${buyerTva ? `
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">${esc(buyerTva)}</ram:ID>
        </ram:SpecifiedTaxRegistration>` : ''}
      </ram:BuyerTradeParty>`

  // ── Notes obligatoires (mentions légales françaises) ─────
  const penalites = facture.taux_penalites_retard ?? 12
  const indemnite = facture.indemnite_recouvrement ?? 40
  const notes: Array<[string, string | null]> = [
    [facture.titre ?? '', null],
    [`Pénalités de retard : ${penalites} % par an, exigibles dès le lendemain de la date d'échéance.`, 'PMD'],
    [`Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : ${money(indemnite)} EUR.`, 'PMT'],
    ["Pas d'escompte pour paiement anticipé.", 'AAB'],
  ]
  if (typeCode === '381' && facture.notes_client) notes.push([facture.notes_client, null])
  const notesXml = notes.filter(([c]) => c.trim()).map(([c, code]) => `
    <ram:IncludedNote>
      <ram:Content>${esc(c)}</ram:Content>${code ? `
      <ram:SubjectCode>${code}</ram:SubjectCode>` : ''}
    </ram:IncludedNote>`).join('')

  // ── TVA ──────────────────────────────────────────────────
  const exoneration = categorieTva === 'E' ? `
        <ram:ExemptionReason>TVA non applicable, article 293 B du CGI</ram:ExemptionReason>` : ''
  const exonerationCode = categorieTva === 'E' ? `
        <ram:ExemptionReasonCode>VATEX-FR-FRANCHISE</ram:ExemptionReasonCode>` : ''

  // ── Paiement ─────────────────────────────────────────────
  const iban = (parametres.iban ?? '').replace(/\s/g, '').toUpperCase()
  const paymentMeans = iban ? `
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount>
          <ram:IBANID>${esc(iban)}</ram:IBANID>
        </ram:PayeePartyCreditorFinancialAccount>
      </ram:SpecifiedTradeSettlementPaymentMeans>` : ''
  const dateEcheance = toDate102(facture.date_echeance || facture.date_creation)

  // ── Avoir : référence à la facture d'origine (BT-25/BT-26) ─
  const origineNumero = factureOrigine?.numero
    ?? /factur\w*\s+(?:n°\s*)?([A-Z0-9][\w\-/]*)/i.exec(facture.notes_client ?? '')?.[1]
  const referenceOrigine = typeCode === '381' && origineNumero ? `
      <ram:InvoiceReferencedDocument>
        <ram:IssuerAssignedID>${esc(origineNumero)}</ram:IssuerAssignedID>${factureOrigine?.date_creation ? `
        <ram:FormattedIssueDateTime>
          <qdt:DateTimeString format="102">${toDate102(factureOrigine.date_creation)}</qdt:DateTimeString>
        </ram:FormattedIssueDateTime>` : ''}
      </ram:InvoiceReferencedDocument>` : ''

  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:BusinessProcessSpecifiedDocumentContextParameter>
      <ram:ID>S1</ram:ID>
    </ram:BusinessProcessSpecifiedDocumentContextParameter>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${esc(facture.numero)}</ram:ID>
    <ram:TypeCode>${typeCode}</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">${toDate102(facture.date_creation)}</udt:DateTimeString>
    </ram:IssueDateTime>${notesXml}
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${lignesXml}
    <ram:ApplicableHeaderTradeAgreement>${seller}${buyer}
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>
      <ram:ActualDeliverySupplyChainEvent>
        <ram:OccurrenceDateTime>
          <udt:DateTimeString format="102">${toDate102(facture.date_creation)}</udt:DateTimeString>
        </ram:OccurrenceDateTime>
      </ram:ActualDeliverySupplyChainEvent>
    </ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:PaymentReference>${esc(facture.numero)}</ram:PaymentReference>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>${paymentMeans}
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${money(totalTVA)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>${exoneration}
        <ram:BasisAmount>${money(totalHT)}</ram:BasisAmount>
        <ram:CategoryCode>${categorieTva}</ram:CategoryCode>${exonerationCode}
        <ram:RateApplicablePercent>${money(tauxTva)}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      <ram:SpecifiedTradePaymentTerms>
        <ram:DueDateDateTime>
          <udt:DateTimeString format="102">${dateEcheance}</udt:DateTimeString>
        </ram:DueDateDateTime>
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${money(totalHT)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${money(totalHT)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${money(totalTVA)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${money(totalTTC)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${money(totalTTC)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>${referenceOrigine}
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`
}
