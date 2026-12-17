/**
 * The app's half of the retained payload contract: raw JSON shapes in, typed
 * structures out; drift is a loud typed PayloadError, never silent wrong
 * figures.
 *
 * What the app validates:
 * - territoires-metadata: the shared reference provenance registry (density
 *   class labels and source records); the territory reference itself comes
 *   from the v2 data layer (`@/donnees`), never a static /data/ file.
 * - run-report: mode + ISO timestamp + per-source statuts
 * - vintages: the shared source table, one row per dataset — two ISO dates or
 *   null (base roulante / pas encore mise en ligne)
 *
 * What the app does NOT validate: key multiplicity and producer stamp
 * equality — those remain the pipeline contract before publishing.
 */

import type {
  RunReport,
  StatutRun,
  Territoire,
  Vintage,
  TerritoryMetadata,
} from './types'

export type PayloadErrorKind = 'fetch' | 'validation'

/** The typed error for the UI's error state — a file that failed to load or to validate. */
export class PayloadError extends Error {
  readonly kind: PayloadErrorKind
  readonly file: string
  readonly status?: number

  constructor(kind: PayloadErrorKind, file: string, message: string, status?: number) {
    super(message)
    this.name = 'PayloadError'
    this.kind = kind
    this.file = file
    this.status = status
  }
}

type LigneBrute = Record<string, unknown>

const STATUTS_SOURCE: readonly StatutRun['status'][] = [
  'frais',
  'échec',
  'à traiter à la main',
]

const MODES_SOURCE: readonly StatutRun['mode'][] = ['cron', 'manuel']

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/

function estObjet(x: unknown): x is LigneBrute {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

function estChaine(x: unknown): x is string {
  return typeof x === 'string'
}

function estChaineNonVide(x: unknown): x is string { return estChaine(x) && x.length > 0 }

function estUneDe<T extends string>(x: unknown, valeurs: readonly T[]): x is T {
  return typeof x === 'string' && (valeurs as readonly string[]).includes(x)
}

/**
 * Un rang ordinal directionnel (ADR-0015) : 1 = meilleur, un entier ≥ 1 — ou
 * null (NA = pas de groupe de comparaison à ce niveau). Une fraction (le
 * percentile retiré du payload) ou un rang ≤ 0 est une dérive du contrat.
 */
function estDateIso(x: unknown): x is string {
  if (!estChaine(x) || !DATE_ISO.test(x)) return false
  const [annee, mois, jour] = x.split('-').map(Number)
  const date = new Date(Date.UTC(annee, mois - 1, jour))
  return (
    date.getUTCFullYear() === annee &&
    date.getUTCMonth() === mois - 1 &&
    date.getUTCDate() === jour
  )
}

/** Nombre ou null — null = non calculable pour ce territoire. */
function erreur(fichier: string, ligne: number, detail: string): PayloadError {
  return new PayloadError(
    'validation',
    fichier,
    `Payload invalide (${fichier}, ligne ${ligne}) : ${detail}.`,
  )
}

function exiger(x: unknown, fichier: string, ligne: number, detail: string): asserts x {
  if (!x) throw erreur(fichier, ligne, detail)
}

function lireChaine(ligne: LigneBrute, champ: string, fichier: string, i: number): string {
  const valeur = ligne[champ]
  exiger(estChaine(valeur), fichier, i, `« ${champ} » doit être une chaîne`)
  return valeur
}

/** Validate the shared territorial-reference registry and its provenance. */
export function validerTerritoiresMetadata(brut: unknown, fichier: string): TerritoryMetadata {
  exiger(estObjet(brut), fichier, 0, 'les métadonnées territoriales doivent être un objet')
  const meta = brut as LigneBrute
  exiger(meta['schema_version'] === '1', fichier, 0, '« schema_version » inconnue')
  exiger(estChaineNonVide(meta['territory_reference_label']), fichier, 0, '« territory_reference_label » doit être renseigné')
  exiger(estObjet(meta['density_classes']), fichier, 0, '« density_classes » doit être un objet')
  const classes = meta['density_classes'] as LigneBrute
  const entries = Object.entries(classes)
  exiger(entries.length === 7, fichier, 0, '« density_classes » doit publier exactement sept classes')
  exiger(
    entries.every(([key]) => /^[1-7]$/.test(key)) &&
      entries.every(([key, value]) => estObjet(value) && (value as LigneBrute)['code'] === key),
    fichier,
    0,
    '« density_classes » doit contenir exactement les codes 1 à 7',
  )
  const labelsPublics = new Set<string>()
  for (const [key, value] of entries) {
    exiger(estObjet(value), fichier, 0, `« density_classes.${key} » doit être un objet`)
    const classe = value as LigneBrute
    exiger(classe['code'] === key, fichier, 0, `« density_classes.${key}.code » doit égaler sa clé`)
    exiger(estChaineNonVide(classe['libelle_insee']), fichier, 0, `« density_classes.${key}.libelle_insee » doit être renseigné`)
    exiger(estChaineNonVide(classe['libelle_public']), fichier, 0, `« density_classes.${key}.libelle_public » doit être renseigné`)
    exiger(!labelsPublics.has(classe['libelle_public'] as string), fichier, 0, 'les libellés publics de densité ne doivent pas être en double')
    labelsPublics.add(classe['libelle_public'] as string)
  }

  exiger(estObjet(meta['source_records']), fichier, 0, '« source_records » doit être un objet')
  const sourceRecords = meta['source_records'] as LigneBrute
  for (const [id, value] of Object.entries(sourceRecords)) {
    exiger(estObjet(value), fichier, 0, `« source_records.${id} » doit être un objet`)
    const source = value as LigneBrute
    for (const champ of ['dataset', 'publisher', 'url', 'licence', 'vintage', 'freshness']) {
      exiger(estChaineNonVide(source[champ]), fichier, 0, `« source_records.${id}.${champ} » doit être renseigné`)
    }
    if (id === 'classe_densite_communale') {
      exiger(estChaine(source['sha256']) && /^[0-9a-f]{64}$/.test(source['sha256'] as string), fichier, 0, '« source_records.classe_densite_communale.sha256 » doit être une empreinte SHA-256')
    }
    if (id === 'classe_littorale_communale') {
      exiger(estChaine(source['sha256']) && /^[0-9a-f]{64}$/.test(source['sha256'] as string), fichier, 0, '« source_records.classe_littorale_communale.sha256 » doit être une empreinte SHA-256')
      exiger(estChaineNonVide(source['definition']), fichier, 0, '« source_records.classe_littorale_communale.definition » doit être renseigné')
      exiger(estChaineNonVide(source['coverage']), fichier, 0, '« source_records.classe_littorale_communale.coverage » doit être renseigné')
      // Le registre des modalités source est une donnée AMONT : l'app valide
      // sa forme (chaînes non vides, uniques, non vide) et s'y réfère pour
      // l'appartenance. Elle ne duplique jamais Mer/Estuaire.
      const classements = source['classements']
      exiger(
        Array.isArray(classements) &&
          classements.length > 0 &&
          classements.every((valeur) => estChaineNonVide(valeur)) &&
          new Set(classements as string[]).size === classements.length,
        fichier,
        0,
        '« source_records.classe_littorale_communale.classements » doit être une liste non vide de modalités uniques',
      )
    }
  }
  exiger(Object.keys(sourceRecords).includes('classe_densite_communale'), fichier, 0, 'la source classe_densite_communale doit être déclarée')

  return {
    schema_version: '1',
    source_records: sourceRecords as TerritoryMetadata['source_records'],
    territory_reference_label: meta['territory_reference_label'] as string,
    density_classes: classes as TerritoryMetadata['density_classes'],
  }
}

/** Cross-check published commune labels against the pipeline-owned registry. */
export function verifierClassesDensite(
  territoires: Territoire[],
  metadata: TerritoryMetadata | null | undefined,
  fichier = 'reference-territoriale',
): void {
  const communes = territoires.filter((territoire) => territoire.type === 'commune')
  const publie = communes.some((territoire) => territoire.classe_densite_code !== undefined)
  if (!publie) return
  exiger(metadata !== null && metadata !== undefined, fichier, 0, 'les métadonnées territoriales sont requises lorsque les classes de densité sont publiées')
  for (const territoire of communes) {
    const code = territoire.classe_densite_code
    const classe = code === null || code === undefined ? undefined : metadata.density_classes[code]
    exiger(classe !== undefined, fichier, 0, `classe de densité inconnue « ${String(code)} » pour « ${territoire.territoire} »`)
    exiger(territoire.classe_densite_libelle_insee === classe.libelle_insee, fichier, 0, `libellé INSEE incohérent pour « ${territoire.territoire} »`)
    exiger(territoire.classe_densite_libelle_public === classe.libelle_public, fichier, 0, `libellé public incohérent pour « ${territoire.territoire} »`)
  }
  for (const territoire of territoires.filter((territoire) => territoire.type !== 'commune')) {
    exiger(territoire.classe_densite_code === null, fichier, 0, `un territoire ${territoire.type} porte une classe de densité`)
  }
}

/**
 * #1041 — cross-file guard for the producer-owned littoral classification.
 * It is ALL or NOTHING: once any commune carries `littoral_code`, every
 * commune must be C or NC and every non-commune must be null. A missing
 * classification is never interpreted as NC here, and the provenance record
 * must exist in the shared territorial metadata.
 */
export function verifierClassificationLittorale(
  territoires: Territoire[],
  metadata: TerritoryMetadata | null | undefined,
  fichier = 'reference-territoriale',
): void {
  const publie = territoires.some(
    (territoire) => territoire.littoral_code !== undefined,
  )
  if (!publie) return
  exiger(
    metadata !== null && metadata !== undefined &&
      metadata.source_records['classe_littorale_communale'] !== undefined,
    fichier,
    0,
    'la source classe_littorale_communale est requise lorsque le littoral est publié',
  )
  const registre = metadata!.source_records['classe_littorale_communale']!.classements
  exiger(
    Array.isArray(registre) &&
      registre.length > 0 &&
      registre.every((valeur) => estChaineNonVide(valeur)) &&
      new Set(registre).size === registre.length,
    fichier,
    0,
    'le registre des classements littoraux servis doit être une liste non vide de modalités uniques',
  )
  for (const territoire of territoires) {
    if (territoire.type === 'commune') {
      exiger(
        territoire.littoral_code === 'C' || territoire.littoral_code === 'NC',
        fichier,
        0,
        `classification littorale manquante ou inconnue pour « ${territoire.territoire} »`,
      )
    } else {
      exiger(
        territoire.littoral_code === null,
        fichier,
        0,
        `un territoire ${territoire.type} porte une classification littorale`,
      )
    }
  }
}

/** The run report (CONTEXT.md §Run report) — null when absent. */
export function validerRapportRun(brut: unknown, fichier: string): RunReport | null {
  if (brut === null) return null
  exiger(estObjet(brut), fichier, 0, 'le rapport de run doit être un objet ou null')

  const mode = lireChaine(brut, 'mode', fichier, 0)
  const timestamp = lireChaine(brut, 'timestamp', fichier, 0)

  exiger(Array.isArray(brut['statuts']), fichier, 0, '« statuts » doit être un tableau')
  const statuts = (brut['statuts'] as unknown[]).map((ligne, i) => {
    const ligneIndexee = i + 1
    exiger(estObjet(ligne), fichier, ligneIndexee, 'chaque statut doit être un objet')
    const id = lireChaine(ligne, 'id', fichier, ligneIndexee)
    const modeSource = ligne['mode']
    const status = ligne['status']
    exiger(estUneDe(modeSource, MODES_SOURCE), fichier, ligneIndexee, `« mode » inconnu « ${String(modeSource)} »`)
    exiger(estUneDe(status, STATUTS_SOURCE), fichier, ligneIndexee, `« status » inconnu « ${String(status)} »`)
    return { id, mode: modeSource, status }
  })

  return { mode, timestamp, statuts }
}

/**
 * The shared vintage table (vintages.json) — one row per dataset of the run.
 * Optional (404 → null), like the run report: the story blocks read it to
 * cite THEIR datasets, but a payload without it still renders (no invented
 * sourcing — the source line simply doesn't show).
 */
export function validerVintages(brut: unknown, fichier: string): Vintage[] | null {
  if (brut === null) return null
  exiger(Array.isArray(brut), fichier, 0, 'la table des vintages doit être un tableau')
  return (brut as unknown[]).map((ligne, i) => {
    const ligneIndexee = i + 1
    exiger(estObjet(ligne), fichier, ligneIndexee, 'chaque vintage doit être un objet')
    const id = lireChaine(ligne, 'id', fichier, ligneIndexee)
    const source = lireChaine(ligne, 'source', fichier, ligneIndexee)
    const version = lireChaine(ligne, 'version', fichier, ligneIndexee)
    const licence = lireChaine(ligne, 'licence', fichier, ligneIndexee)
    const dateReference = ligne['date_reference']
    const datePublication = ligne['date_publication']
    // Les deux dates sont ISO ou null (date_publication null = pas encore
    // mise en ligne, date_reference null = base roulante) — le même traitement
    // que vintage_date_* des indicateurs (ADR-0009).
    exiger(
      dateReference === null || estDateIso(dateReference),
      fichier,
      ligneIndexee,
      '« date_reference » doit être une date ISO (AAAA-MM-JJ) ou null',
    )
    exiger(
      datePublication === null || estDateIso(datePublication),
      fichier,
      ligneIndexee,
      '« date_publication » doit être une date ISO (AAAA-MM-JJ) ou null',
    )
    return { id, source, version, licence, date_reference: dateReference, date_publication: datePublication }
  })
}
