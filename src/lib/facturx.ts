// ============================================================
// ORCHESTRATION FACTUR-X
// - Devis   → PDF simple
// - Facture → Factur-X 1.0.7 profil BASIC : PDF/A-3b + XML CII embarqué
//   (pièce jointe « factur-x.xml », relation « Alternative »), métadonnées
//   XMP PDF/A + extension Factur-X, profil couleur sRGB (OutputIntent),
//   polices intégrées, identifiant de fichier.
// ============================================================
import { PDFDocument, PDFName, PDFString, PDFHexString, AFRelationship } from 'pdf-lib'
import type { Devis, Facture, LignePrestation, Client, ParametresCompte } from '../types/database'
import { generateDocumentPdf } from './pdf-generator.js'
import { generateFacturXXml, typeDocumentFacturX, type FactureOrigine } from './facturx-xml.js'

export interface GenerateInput {
  document: Devis | Facture
  type: 'devis' | 'facture'
  lignes: LignePrestation[]
  client: Client
  parametres: ParametresCompte
  /** Pour un avoir : la facture qu'il annule (sinon déduite des notes) */
  factureOrigine?: FactureOrigine | null
}

export interface GenerateResult {
  blob: Blob
  filename: string
  isFacturX: boolean
}

const PRODUCTEUR = 'DVFacture'
const FX_NS = 'urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#'

function xmlEsc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Date ISO sans millisecondes, identique à la date « D:…Z » du dictionnaire Info
function isoSeconde(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function fxProperty(name: string, description: string): string {
  return `
              <rdf:li rdf:parseType="Resource">
                <pdfaProperty:name>${name}</pdfaProperty:name>
                <pdfaProperty:valueType>Text</pdfaProperty:valueType>
                <pdfaProperty:category>external</pdfaProperty:category>
                <pdfaProperty:description>${description}</pdfaProperty:description>
              </rdf:li>`
}

function buildXmp(m: { title: string; author: string; subject: string; keywords: string; date: Date }): string {
  const date = isoSeconde(m.date)
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
      <pdfaid:part>3</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:format>application/pdf</dc:format>
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(m.title)}</rdf:li></rdf:Alt></dc:title>
      <dc:creator><rdf:Seq><rdf:li>${xmlEsc(m.author)}</rdf:li></rdf:Seq></dc:creator>
      <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(m.subject)}</rdf:li></rdf:Alt></dc:description>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
      <pdf:Producer>${PRODUCTEUR}</pdf:Producer>
      <pdf:Keywords>${xmlEsc(m.keywords)}</pdf:Keywords>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
      <xmp:CreatorTool>${PRODUCTEUR}</xmp:CreatorTool>
      <xmp:CreateDate>${date}</xmp:CreateDate>
      <xmp:ModifyDate>${date}</xmp:ModifyDate>
      <xmp:MetadataDate>${date}</xmp:MetadataDate>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:fx="${FX_NS}">
      <fx:DocumentType>INVOICE</fx:DocumentType>
      <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
      <fx:Version>1.0</fx:Version>
      <fx:ConformanceLevel>BASIC</fx:ConformanceLevel>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
      <pdfaExtension:schemas>
        <rdf:Bag>
          <rdf:li rdf:parseType="Resource">
            <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
            <pdfaSchema:namespaceURI>${FX_NS}</pdfaSchema:namespaceURI>
            <pdfaSchema:prefix>fx</pdfaSchema:prefix>
            <pdfaSchema:property>
              <rdf:Seq>${fxProperty('DocumentFileName', 'The name of the embedded XML document')}${fxProperty('DocumentType', 'The type of the hybrid document in capital letters, e.g. INVOICE or ORDER')}${fxProperty('Version', 'The actual version of the standard applying to the embedded XML document')}${fxProperty('ConformanceLevel', 'The conformance level of the embedded XML document')}
              </rdf:Seq>
            </pdfaSchema:property>
          </rdf:li>
        </rdf:Bag>
      </pdfaExtension:schemas>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes)
  globalThis.crypto.getRandomValues(arr)
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('').toUpperCase()
}

/** Transforme le PDF de la facture en Factur-X PDF/A-3b. */
export async function buildFacturX(pdfBytes: Uint8Array, xml: string, meta: { numero: string; vendeur: string; libelle: string }): Promise<Uint8Array> {
  const { srgbIcc } = await import('./pdfa-assets.js')
  const pdfDoc = await PDFDocument.load(pdfBytes, { updateMetadata: false })
  const ctx = pdfDoc.context
  const now = new Date(Math.floor(Date.now() / 1000) * 1000)

  const title = `${meta.libelle} ${meta.numero}`
  const author = meta.vendeur.trim() || PRODUCTEUR
  const subject = `Facture électronique Factur-X ${meta.numero} (profil BASIC, EN 16931)`
  const keywords = 'Factur-X, facture électronique, EN 16931'

  // Dictionnaire Info — doit correspondre exactement aux métadonnées XMP
  pdfDoc.setTitle(title)
  pdfDoc.setAuthor(author)
  pdfDoc.setSubject(subject)
  pdfDoc.setKeywords([keywords])
  pdfDoc.setProducer(PRODUCTEUR)
  pdfDoc.setCreator(PRODUCTEUR)
  pdfDoc.setCreationDate(now)
  pdfDoc.setModificationDate(now)

  // Métadonnées XMP (non compressées, comme l'exige PDF/A)
  const xmp = new TextEncoder().encode(buildXmp({ title, author, subject, keywords, date: now }))
  const metadataRef = ctx.register(ctx.stream(xmp, { Type: 'Metadata', Subtype: 'XML' }))
  pdfDoc.catalog.set(PDFName.of('Metadata'), metadataRef)

  // Profil couleur de sortie sRGB
  const iccRef = ctx.register(ctx.flateStream(srgbIcc(), { N: 3 }))
  const outputIntentRef = ctx.register(ctx.obj({
    Type: 'OutputIntent',
    S: 'GTS_PDFA1',
    OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
    Info: PDFString.of('sRGB IEC61966-2.1'),
    DestOutputProfile: iccRef,
  }))
  pdfDoc.catalog.set(PDFName.of('OutputIntents'), ctx.obj([outputIntentRef]))

  // Pièce jointe XML (pdf-lib ajoute aussi l'entrée /AF du catalogue)
  await pdfDoc.attach(new TextEncoder().encode(xml), 'factur-x.xml', {
    mimeType: 'text/xml',
    description: 'Factur-X XML invoice',
    creationDate: now,
    modificationDate: now,
    afRelationship: AFRelationship.Alternative,
  })

  // Identifiant de fichier obligatoire en PDF/A
  const id = PDFHexString.of(randomHex(16))
  ctx.trailerInfo.ID = ctx.obj([id, id])

  return pdfDoc.save({ useObjectStreams: false })
}

/**
 * Génère le fichier téléchargeable :
 * - Devis  → PDF simple
 * - Facture → Factur-X (PDF/A-3b + XML CII embarqué, profil BASIC EN 16931)
 */
export async function generateDownloadableDocument({ document, type, lignes, client, parametres, factureOrigine }: GenerateInput): Promise<GenerateResult> {
  const pdfBytes = await generateDocumentPdf({ document, type, lignes, client, parametres })

  if (type === 'devis') {
    return {
      blob: new Blob([pdfBytes as BlobPart], { type: 'application/pdf' }),
      filename: `${document.numero}.pdf`,
      isFacturX: false,
    }
  }

  const facture = document as Facture
  const xml = generateFacturXXml({ facture, lignes, client, parametres, factureOrigine })
  const typeCode = typeDocumentFacturX(facture, lignes)
  const libelle = typeCode === '381' ? 'Avoir' : typeCode === '386' ? "Facture d'acompte" : 'Facture'
  const finalBytes = await buildFacturX(pdfBytes, xml, { numero: facture.numero, vendeur: parametres.nom_entreprise, libelle })

  return {
    blob: new Blob([finalBytes as BlobPart], { type: 'application/pdf' }),
    filename: `${document.numero}.pdf`,
    isFacturX: true,
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = window.document.createElement('a')
  a.href = url
  a.download = filename
  window.document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
