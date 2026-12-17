/**
 * The payload selectors — pure functions, the ONLY logic worth locking in
 * the payload layer. Raw payload in, French product strings out. No DOM, no
 * network, no fetch layer here.
 *
 * Vocabulary from CONTEXT.md: territoire, thème, indicateur, rang, vintage.
 * Outputs are French — the product language.
 */

import type {
  Payload,
  SourceClock,
  SourceRecord,
  SourceVintageRecord,
  Territoire,
  Theme,
} from './types'
import { SOURCES_METHODES, datasetDeSource } from '@/methodes/sources'
import { THEMES_METHODES } from '@/methodes/indicateurs'
import type { ThemeConstruit } from '@/methodes/indicateurs'
import { LIBELLES_INDICATEURS_APP } from '@/fiche/content/libellesAffichage'


const MOIS_FRANCAIS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
]

/** ISO timestamp → "3 août 2026" (UTC — the pipeline stamps UTC, CONTEXT.md §Run report). */
function formaterDateFrancaise(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${date.getUTCDate()} ${MOIS_FRANCAIS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

/** The reference lookup: id → territoire (the names live here, joined by everything else). */
export function trouverTerritoire(payload: Payload, id: string): Territoire | null {
  return payload.territoires.find((t) => t.territoire === id) ?? null
}

/** French number: comma decimal separator, thin-space thousands, zeros trimmed. */
export function formaterNombreFR(x: number, decimalesMax: number): string {
  const fixe = x.toFixed(decimalesMax)
  const [entiers, decPart = ''] = fixe.split('.')
  const decs = decPart.replace(/0+$/, '')
  const groupes = entiers.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return decs ? `${groupes},${decs}` : groupes
}

/** The known licence codes → their French names (the vintages table's `licence` column). */
const LICENCES: Record<string, string> = {
  lov2: 'Licence Ouverte 2.0',
  odbl: 'ODbL — © OpenStreetMap contributors',
}

/** The licence's display name — the raw code when the map doesn't know it (never invented). */
function formaterLicence(code: string): string {
  return LICENCES[code] ?? code
}

interface SourceConsumerRecord {
  key: string
  label: string
  /** Le thème du consommateur — tout thème publiant source_records (#467 :
   *  les Pages d'indicateur de Programmes et subventions déclarent leurs
   *  sources par le MÊME contrat, la jointure ne les exclut plus ; le
   *  registre éditorial Méthodes (THEMES_METHODES) reste le sien). */
  theme: Theme | null
  caveat: string | null
  /**
   * La disposition de navigation du consommateur (#872). « indicator » —
   * l'identité ressource est une Page d'indicateur COURANTE du catalogue
   * partagé de l'app : elle seule reçoit un lien de page. « declaration » —
   * une déclaration de source sans page courante (déclaration retirée ou
   * ressource nommée sans page) : représentée en texte, jamais une URL de
   * page fabriquée. « territory-reference » — le référentiel territorial.
   * La présence d'une déclaration n'est pas l'existence d'une page ; la
   * présentation d'une page n'est pas la disponibilité factuelle de l'API.
   */
  kind: 'declaration' | 'territory-reference'
}

interface SourceDatasetRecord {
  id: string
  dataset: string
  publisher: string
  url: string | null
  licence: string | null
  vintage: string | null
  freshness: string | null
  sha256: string | null
  dateReference: string | null
  datePublication: string | null
  vintages: SourceVintageRecord[]
  clocks: SourceClock[]
  caveat: string | null
  /** #1044 — producer-owned definition/coverage/classements, passed through the existing source-record seam. */
  definition?: string | null
  coverage?: string | null
  classements?: readonly string[]
  acquisitionUrl?: string | null
  methodology?: SourceRecord['methodology']
  consumers: SourceConsumerRecord[]
  replie: boolean
  themes: Theme[]
}

function clocksPourThemes(themes: readonly Theme[]): SourceClock[] {
  const clocks: SourceClock[] = []
  for (const theme of themes) {
    const documentation = THEMES_METHODES[theme as keyof typeof THEMES_METHODES]
    for (const [name, clock] of [
      ['Horloge lente', documentation?.horlogeLente],
      ['Horloges du thème', documentation?.deuxHorloges],
    ] as const) {
      if (!clock) continue
      for (const entry of clock.entrees) {
        clocks.push({ name: `${name} · ${entry.donnee}`, frequency: entry.frequence, reference: entry.reference, trigger: clock.declencheur })
      }
    }
  }
  return clocks
}

/**
 * Canonical published source authority. Metadata source_records is preferred;
 * the legacy editorial registry is only an input adapter while old payloads
 * migrate. All grouping, vintage and clock semantics live here.
 */
export function sourceRecords(payload: Payload, options: { includeUnpublished?: boolean } = {}): SourceDatasetRecord[] {
  const metadataRecords = new Map<string, SourceRecord>()
  for (const metadata of Object.values(payload.themeMetadata ?? {})) {
    for (const [id, record] of Object.entries(metadata?.source_records ?? {})) {
      metadataRecords.set(id, { ...record, id })
    }
  }
  for (const [id, record] of Object.entries(payload.territoryMetadata?.source_records ?? {})) {
    metadataRecords.set(id, { ...record, id })
  }
  const vintages = new Map((payload.vintages ?? []).map((v) => [v.id, v]))
  const records = new Map<string, SourceDatasetRecord>()
  const metadataPourJeu = (id: string, datasetId: string): SourceRecord | undefined =>
    metadataRecords.get(datasetId) ?? metadataRecords.get(id) ?? [...metadataRecords.entries()].find(([metadataId]) => datasetDeSource(metadataId) === datasetId)?.[1]

  for (const [id, editorial] of Object.entries(SOURCES_METHODES)) {
    const datasetId = datasetDeSource(id)
    let record = records.get(datasetId)
    const metadata = metadataPourJeu(id, datasetId)
    const authoredVintages = metadata?.vintages?.map((row) => {
      const dynamic = vintages.get(row.id)
      return dynamic
        ? { ...row, version: dynamic.version, licence: formaterLicence(dynamic.licence), dateReference: dynamic.date_reference, datePublication: dynamic.date_publication }
        : row
    })
    if (!record) {
      record = {
        id: datasetId,
        dataset: metadata?.dataset ?? editorial.nom,
        publisher: metadata?.publisher ?? editorial.editeur,
        url: metadata?.url ?? editorial.url,
        licence: metadata?.licence ?? null,
        vintage: metadata?.vintage ?? null,
        freshness: metadata?.freshness ?? null,
        sha256: metadata?.sha256 ?? null,
        dateReference: null,
        datePublication: null,
        vintages: authoredVintages ?? [],
        clocks: metadata?.clocks ?? clocksPourThemes(editorial.themes),
        caveat: metadata?.caveat ?? editorial.caveat ?? null,
        definition: metadata?.definition ?? null,
        coverage: metadata?.coverage ?? null,
        classements: metadata?.classements ?? [],
        acquisitionUrl: metadata?.acquisition_url ?? null,
        methodology: metadata?.methodology,
        consumers: [],
        replie: true,
        themes: [...editorial.themes],
      }
      records.set(datasetId, record)
    }
    // A migrated metadata record is authoritative, including its complete
    // vintage rows. The vintages table may enrich an old record, but never
    // replaces or duplicates rows authored in canonical metadata.
    if (!metadata?.vintages?.length) {
      const vintage = vintages.get(id)
      record.vintages.push({
        id,
        label: editorial.libelle,
        version: vintage?.version ?? null,
        licence: vintage ? formaterLicence(vintage.licence) : metadata?.licence ?? null,
        dateReference: vintage?.date_reference ?? null,
        datePublication: vintage?.date_publication ?? null,
      })
    }
  }

  // Records authored by the payload but not yet represented in the legacy
  // registry still publish, without inventing a vintage row.
  for (const [id, metadata] of metadataRecords) {
    if (records.has(id)) continue
    records.set(id, {
      id,
      dataset: metadata.dataset,
      publisher: metadata.publisher,
      url: metadata.url,
      licence: metadata.licence,
      vintage: metadata.vintage,
      freshness: metadata.freshness,
      sha256: metadata.sha256 ?? null,
      dateReference: null,
      datePublication: null,
      vintages: metadata.vintages ?? [],
      clocks: metadata.clocks ?? [],
      caveat: metadata.caveat ?? null,
      definition: metadata.definition ?? null,
      coverage: metadata.coverage ?? null,
      classements: metadata.classements ?? [],
      acquisitionUrl: metadata.acquisition_url ?? null,
      methodology: metadata.methodology,
      consumers: [],
      replie: true,
      themes: [],
    })
  }

  for (const id of Object.keys(payload.territoryMetadata?.source_records ?? {})) {
    const record = records.get(id)
    if (!record) continue
    record.consumers.push({
      key: 'territory-reference',
      label: payload.territoryMetadata?.territory_reference_label ?? record.dataset,
      theme: null,
      caveat: null,
      kind: 'territory-reference',
    })
    record.replie = false
  }

  const metadataConsumers: Array<{ theme: Theme; key: string; primary: string }> = []
  const canonicalThemes = new Set<Theme>()
  for (const [theme, metadata] of Object.entries(payload.themeMetadata ?? {})) {
    if (!metadata?.source_records) continue
    // #408, supplanté #467 : la jointure couvre TOUT thème publiant
    // source_records — les Pages d'indicateur du sixième thème déclarent
    // leurs sources par le même contrat et l'autorité publiée doit les
    // résoudre (L'indicateur, la page Sources). Le registre éditorial des
    // cinq thèmes (THEMES_METHODES — l'ancienne matrice de Méthodes, retirée
    // par #410) ne sert plus que de repli statique ci-dessous.
    canonicalThemes.add(theme as Theme)
    for (const [key, primary] of Object.entries(metadata?.sources ?? {})) {
      metadataConsumers.push({ theme: theme as Theme, key, primary })
    }
  }
  // Old fixtures and pre-migration payloads have no source_records metadata;
  // this adapter is deliberately the only remaining static fallback.
  if (options.includeUnpublished || metadataConsumers.length === 0) {
    const fallbackThemes = (Object.keys(THEMES_METHODES) as ThemeConstruit[])
      .filter((theme) => !canonicalThemes.has(theme as Theme))
    for (const theme of fallbackThemes) {
      for (const [key, documentation] of Object.entries(THEMES_METHODES[theme].indicateurs)) {
        if (documentation.sourceId) metadataConsumers.push({ theme, key, primary: documentation.sourceId })
      }
    }
  }
  for (const record of records.values()) {
    const seenConsumers = new Set<string>()
    for (const consumer of metadataConsumers) {
      const metadata = payload.themeMetadata?.[consumer.theme]
      if (datasetDeSource(consumer.primary) !== record.id) continue
      const consumerId = `${consumer.theme}:${consumer.key}`
      if (seenConsumers.has(consumerId)) continue
      seenConsumers.add(consumerId)
      // Les Pages d'indicateur sont retirées (#1507) : toute déclaration reste
      // un consommateur publié, rendu en texte, jamais une URL de page.
      record.consumers.push({
        key: consumer.key,
        label: LIBELLES_INDICATEURS_APP[consumer.theme]?.[consumer.key] ??
          metadata?.indicator_labels[consumer.key] ??
          THEMES_METHODES[consumer.theme as keyof typeof THEMES_METHODES]?.indicateurs[consumer.key]?.label ?? consumer.key,
        theme: consumer.theme,
        caveat: metadata?.indicator_caveats?.[consumer.key] ?? THEMES_METHODES[consumer.theme as keyof typeof THEMES_METHODES]?.indicateurs[consumer.key]?.caveat ?? null,
        kind: 'declaration',
      })
      if (!record.themes.includes(consumer.theme)) record.themes.push(consumer.theme)
    }
    const first = record.vintages[0]
    record.replie = record.vintages.length <= 1 || record.vintages.every((vintage) => vintage.licence === first?.licence && vintage.datePublication === first?.datePublication)
    if (record.replie) {
      record.licence ??= first?.licence ?? null
      record.vintage ??= etendue(record.vintages.map((vintage) => vintage.version))
      record.freshness ??= etendueDates(record.vintages.map((vintage) => vintage.datePublication))
      record.dateReference = etendueDates(record.vintages.map((vintage) => vintage.dateReference))
      record.datePublication = etendueDates(record.vintages.map((vintage) => vintage.datePublication))
    }
  }
  const all = [...records.values()]
  return options.includeUnpublished ? all : all.filter((record) => record.consumers.length > 0)
}

/** Les valeurs distinctes d'une colonne de fraîcheur, triées — vide quand aucune. */
function valeursDistinctes(valeurs: (string | null)[]): string[] {
  return [...new Set(valeurs.filter((v): v is string => v !== null))].sort()
}

/** L'étendue « X – Y » d'une colonne dont les valeurs diffèrent (la fenêtre des millésimes DVF). */
function etendue(valeurs: (string | null)[]): string | null {
  const distinctes = valeursDistinctes(valeurs)
  if (distinctes.length === 0) return null
  if (distinctes.length === 1) return distinctes[0]
  return `${distinctes[0]} – ${distinctes[distinctes.length - 1]}`
}

/** L'étendue des dates ISO, formatée en français — tri chronologique avant le formatage. */
function etendueDates(isos: (string | null)[]): string | null {
  const distinctes = valeursDistinctes(isos)
  if (distinctes.length === 0) return null
  if (distinctes.length === 1) return formaterDateFrancaise(distinctes[0])
  return `${formaterDateFrancaise(distinctes[0])} – ${formaterDateFrancaise(distinctes[distinctes.length - 1])}`
}

