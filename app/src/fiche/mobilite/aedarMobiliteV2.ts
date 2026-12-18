/**
 * La page 1 du Cahier Mobilité (Accès aux services) : déclarations de Cellules
 * AEDAR et présentation.
 *
 * Les lectures passent uniquement par l'acquisition partagée (`@/cellules`) :
 * les synthèses `aedar_diversite` / `aedar_volume` (niveau entier), la part
 * `aedar_part` par cibles pour la gaufre au seul horizon choisi, et le Bac à
 * sable par niveau quand le groupe comparé est actif (cibles sinon). Les
 * statistiques de groupe et les rangs viennent de `comparerCohorte` (loi +
 * direction) ; la provenance vient des `CohortSource` servies.
 */
import {
  acquireCelluleRefs,
  cleDemandeCellule,
  type AdmittedCohort,
  type CelluleLevel,
  type CelluleRefRead,
  type CelluleScope,
  type CohortValue,
} from '@/cellules'
import {
  catalogue as lireCatalogue,
  cleTerritoire,
  reference as lireReference,
  type Catalogue,
  type MembreReference,
  type Reference,
} from '@/donnees'
import { aValeur, echelleUnite, positionOfficielleDuGroupe } from '@/comparaison/loi'
import { comparerCohorte, kindStatistiqueCohorte } from '@/comparaison/comparaisonCohorte'
import { libelleCleV2 } from '@/contenu/libellesV2'
import { sourceDepuisDescripteur } from '@/contenu/decouverteV2'
import { comparisonScopeLabel } from '@/fiche/content/comparisonScopeLabel'
import { libelleStatistiqueReference } from '@/fiche/content/territoryFacts'
import type { ComparisonRank, ComparisonScope, StatistiqueReference, TerritoryIdentity } from '@/fiche/content/territoryFacts'
import type { AedarFact, AedarTerritorySummary } from '@/fiche/content/aedarV2Contract'
import type {
  AedarComparisonCell,
  AedarComparisonEvidence,
  AedarComparisonIntent,
  AedarComparisonRequest,
} from '@/fiche/content/aedarV2Contract'
import {
  aedarPendingPrototypeSections,
  aedarPrototypeSections,
  type AedarAccessSectionOptions,
} from '@/fiche/content/aedarAccessSection'
import type { AedarDiversityLossMapMetadata } from '@/fiche/content/aedarDiversityLossMaps'
import type { AedarEquipmentHorizon } from '@/fiche/content/aedarEquipmentBuckets'
import { AEDAR_AGGREGATE_READING_MEASURES } from '@/fiche/content/aedarTimeRampFacts'
import { AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU } from '@/fiche/content/aedarAccessSection'
import type {
  AedarEquipmentExplorerV2,
  ContentSource,
  MobiliteContentSection,
  ThemeContent,
} from '@/fiche/content/themeContent'
import { uniqueSources } from '@/fiche/content/sourceRegister'
import { provenanceDepuisCohorte } from '@/fiche/content/sourcesV2'
import type { FactProvenance } from '@/fiche/content/territoryFacts'
import { clesAxe, creerCollecteurDeclarations } from './declarationsV2'
import { niveauOfficielDuGroupe, type ComparaisonMobiliteV2 } from './donneesMobiliteV2'

type AedarReady = Extract<import('@/fiche/content/aedarV2Contract').AedarFetchResult, { status: 'ready' }>
type AedarTerritoryType = AedarFact['territory_type']
type SourceAedar = Pick<AedarFact,
  'source_id' | 'vintage_id' | 'source_url' | 'licence' | 'attribution' | 'reference_date' | 'publication_date'>

const RESSOURCE_DIVERSITE = 'aedar_diversite'
const RESSOURCE_VOLUME = 'aedar_volume'
const RESSOURCE_PART = 'aedar_part'
const RESSOURCE_MOYENNE = 'aedar_moyenne'
const RESSOURCE_DISTRIBUTION = 'aedar_distribution'
const RESSOURCES_AEDAR_V2 = [RESSOURCE_DIVERSITE, RESSOURCE_VOLUME, RESSOURCE_PART, RESSOURCE_MOYENNE, RESSOURCE_DISTRIBUTION] as const
const LECTURE_SHARE = /^count_(\d+)_([a-z0-9_]+)_(share|mean)$/u
const HORIZON_DEFAUT: AedarEquipmentHorizon = 15

interface LatticeAedar {
  readonly horizons: readonly string[]
  readonly modes: readonly string[]
  readonly modesSynthese: readonly string[]
  readonly statistiques: readonly string[]
}

function premierAxe(catalogue: Catalogue, resources: readonly string[], axe: string): readonly string[] {
  for (const resource of resources) {
    const cles = clesAxe(catalogue, resource, axe)
    if (cles.length > 0) return cles
  }
  return []
}

/** Les grilles AEDAR lues sur les axes des descripteurs, jamais recopiées. */
function latticeAedar(catalogue: Catalogue): LatticeAedar {
  return {
    horizons: premierAxe(
      catalogue,
      [RESSOURCE_DIVERSITE, RESSOURCE_VOLUME, RESSOURCE_PART, RESSOURCE_MOYENNE, RESSOURCE_DISTRIBUTION],
      'horizon',
    ),
    modes: premierAxe(catalogue, [RESSOURCE_PART, RESSOURCE_MOYENNE, RESSOURCE_DISTRIBUTION], 'mode'),
    modesSynthese: premierAxe(catalogue, [RESSOURCE_DIVERSITE, RESSOURCE_VOLUME], 'mode'),
    statistiques: clesAxe(catalogue, RESSOURCE_DISTRIBUTION, 'statistique'),
  }
}

/* --------------------------------------------------------------- sources */

function sourceNeutre(): SourceAedar {
  return {
    source_id: '', vintage_id: '', source_url: '', licence: '', attribution: '',
    reference_date: null, publication_date: null,
  }
}

/** L'enveloppe AEDAR d'une provenance déjà traduite par `sourcesV2`. */
function sourceAedarDepuisProvenance(provenance: FactProvenance): SourceAedar {
  return {
    source_id: provenance.sourceId ?? '',
    vintage_id: provenance.version,
    source_url: provenance.url ?? '',
    licence: provenance.licence ?? '',
    attribution: provenance.source,
    reference_date: provenance.referenceDate,
    publication_date: provenance.publicationDate,
  }
}

function sourceDescripteur(id: string, catalogue: Catalogue): SourceAedar {
  const source = catalogue.parId.get(id)?.descripteur.sources[0]
  return source
    ? sourceAedarDepuisProvenance(provenanceDepuisCohorte(sourceDepuisDescripteur(source)))
    : sourceNeutre()
}

function valeurFocale(cohorte: AdmittedCohort, focal: { type: string; id: string }): CohortValue | null {
  return cohorte.values.find((value) => value.type === focal.type && value.territory === focal.id) ?? null
}

function sourceDeCohorte(
  cohorte: AdmittedCohort,
  focal: { type: string; id: string },
  catalogue: Catalogue,
): SourceAedar {
  const source = valeurFocale(cohorte, focal)?.sources[0]
  return source
    ? sourceAedarDepuisProvenance(provenanceDepuisCohorte(source))
    : sourceDescripteur(cohorte.cell.resource, catalogue)
}

function libelleTypequObligatoire(ressourceId: string, typequ: string): string {
  const libelle = libelleCleV2(RESSOURCE_PART, 'typequ', typequ)
    ?? libelleCleV2(ressourceId, 'typequ', typequ)
  if (libelle === undefined) throw new Error(`Libellé v2 absent pour ${ressourceId}.typequ.${typequ}.`)
  return libelle
}

function entreeSourcePourRegistre(source: SourceAedar): ContentSource {
  return {
    id: source.source_id,
    source: source.attribution,
    version: source.vintage_id,
    referenceDate: source.reference_date,
    publicationDate: source.publication_date,
    ...(source.source_url ? { url: source.source_url } : {}),
    ...(source.licence ? { licence: source.licence } : {}),
  }
}

function sourcesPourRegistre(sources: readonly SourceAedar[]): readonly ContentSource[] {
  return uniqueSources(sources
    .filter((source) => source.source_id.length > 0)
    .map(entreeSourcePourRegistre))
}

/* --------------------------------------------------------- déclarations */

export interface ContexteDeclarationAedar {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly cible: MembreReference
  readonly comparaison: ComparaisonMobiliteV2 | null
  readonly horizon?: AedarEquipmentHorizon
  readonly typequInitial?: string
}

function niveauOfficielAedar(reference: Reference, comparaison: ComparaisonMobiliteV2 | null): CelluleLevel | null {
  return niveauOfficielDuGroupe(reference, comparaison)
}

/**
 * Déclare les Cellules de la page 1 : synthèses en entier au niveau focal (et
 * au niveau officiel du groupe), part par cibles au seul horizon choisi, et
 * détail du TYPEQU initial (B207) selon la même règle de portée.
 */
export interface DeclarationsPage1Groupes {
  readonly syntheses: readonly CelluleRefRead[]
  readonly part: readonly CelluleRefRead[]
  readonly detail: readonly CelluleRefRead[]
}

/**
 * Same page 1 declarations, split by the figure data they feed (#1561):
 * summaries/ramps (`aedar_diversite`, `aedar_volume`), waffle shares
 * (`aedar_part`, chosen horizon + focal targets) and the explorer's detail
 * (`aedar_moyenne`, `aedar_distribution`). Each group goes through the one
 * `@/cellules` acquisition so figures fill independently.
 */
export function declarationsPage1AedarGroupes(contexte: ContexteDeclarationAedar): DeclarationsPage1Groupes {
  const { reference, catalogue, cible, comparaison } = contexte
  if (!RESSOURCES_AEDAR_V2.some((id) => catalogue.parId.has(id))) {
    return { syntheses: [], part: [], detail: [] }
  }
  const niveau = cible.type as CelluleLevel
  const focalKey = cleTerritoire(niveau, cible.id)
  const niveauOfficiel = niveauOfficielAedar(reference, comparaison)
  const groupActive = comparaison !== null && comparaison.groupe.length > 0
  const horizon = String(contexte.horizon ?? HORIZON_DEFAUT)
  const typequInitial = contexte.typequInitial ?? AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU
  const lattice = latticeAedar(catalogue)

  const collecteurSyntheses = creerCollecteurDeclarations(catalogue)
  const collecteurPart = creerCollecteurDeclarations(catalogue)
  const collecteurDetail = creerCollecteurDeclarations(catalogue)
  const ajouterNiveau = (
    collecteur: ReturnType<typeof creerCollecteurDeclarations>,
    resource: string,
    coordinates: Readonly<Record<string, string>>,
  ): void => {
    const scope: CelluleScope = { kind: 'niveau' }
    collecteur.ajouter(resource, coordinates, niveau, scope)
    if (niveauOfficiel && niveauOfficiel !== niveau) collecteur.ajouter(resource, coordinates, niveauOfficiel, scope)
  }
  for (const resource of [RESSOURCE_DIVERSITE, RESSOURCE_VOLUME] as const) {
    for (const mode of lattice.modesSynthese) for (const h of lattice.horizons) {
      ajouterNiveau(collecteurSyntheses, resource, { horizon: h, mode })
    }
  }
  const typequKeys = clesAxe(catalogue, RESSOURCE_PART, 'typequ')
  const scopeCibles: CelluleScope = { kind: 'cibles', cibles: [focalKey] }
  for (const typequ of typequKeys) {
    for (const mode of lattice.modes) {
      collecteurPart.ajouter(RESSOURCE_PART, { typequ, horizon, mode }, niveau, scopeCibles)
    }
  }
  const detailCoords: Array<{ resource: string; coordinates: Record<string, string> }> = []
  for (const h of lattice.horizons) for (const mode of lattice.modes) {
    detailCoords.push({ resource: RESSOURCE_MOYENNE, coordinates: { typequ: typequInitial, horizon: h, mode } })
    for (const statistique of lattice.statistiques) {
      detailCoords.push({
        resource: RESSOURCE_DISTRIBUTION,
        coordinates: { typequ: typequInitial, horizon: h, mode, statistique },
      })
    }
  }
  for (const { resource, coordinates } of detailCoords) {
    if (groupActive) ajouterNiveau(collecteurDetail, resource, coordinates)
    else collecteurDetail.ajouter(resource, coordinates, niveau, scopeCibles)
  }
  return {
    syntheses: [...collecteurSyntheses.reads],
    part: [...collecteurPart.reads],
    detail: [...collecteurDetail.reads],
  }
}

export function declarationsPage1Aedar(contexte: ContexteDeclarationAedar): CelluleRefRead[] {
  const groupes = declarationsPage1AedarGroupes(contexte)
  return [...groupes.syntheses, ...groupes.part, ...groupes.detail]
}

/** Déclare les Cellules du TYPEQU choisi dans le Bac à sable. */
export function declarationsDetailExplorateur(
  reference: Reference,
  catalogue: Catalogue,
  meta: AedarEquipmentExplorerV2,
  typequ: string,
): CelluleRefRead[] {
  const niveau = meta.focal.type as CelluleLevel
  const focalKey = cleTerritoire(niveau, meta.focal.id)
  const comparable = meta.group !== null && meta.group.length > 0
  const niveauOfficiel = comparable && meta.group
    ? (() => {
        const position = positionOfficielleDuGroupe(reference, meta.group)
        const membre = position === null ? null : reference.membres[position]
        return membre ? membre.type as CelluleLevel : null
      })()
    : null
  const scope: CelluleScope = comparable ? { kind: 'niveau' } : { kind: 'cibles', cibles: [focalKey] }
  const lattice = latticeAedar(catalogue)
  const collecteur = creerCollecteurDeclarations(catalogue)
  const ajouterMesure = (resource: string, coordinates: Readonly<Record<string, string>>): void => {
    collecteur.ajouter(resource, coordinates, niveau, scope)
    if (comparable && niveauOfficiel && niveauOfficiel !== niveau) {
      collecteur.ajouter(resource, coordinates, niveauOfficiel, { kind: 'niveau' })
    }
  }
  for (const h of lattice.horizons) for (const mode of lattice.modes) {
    ajouterMesure(RESSOURCE_MOYENNE, { typequ, horizon: h, mode })
    for (const statistique of lattice.statistiques) {
      ajouterMesure(RESSOURCE_DISTRIBUTION, { typequ, horizon: h, mode, statistique })
    }
  }
  return [...collecteur.reads]
}

/* ---------------------------------------------------- synthèse diversité / volume */

interface ResumeConstruit {
  readonly summary: AedarTerritorySummary | null
  readonly comparison: AedarComparisonEvidence | null
  readonly source: SourceAedar | null
  readonly contentVersion: string
  readonly statisticKind: StatistiqueReference | null
}

function libellePortee(scope: ComparisonScope, territory: TerritoryIdentity): string | null {
  const portee = comparisonScopeLabel(scope.kind, scope.label, territory.epciName)
  return portee ?? scope.label ?? null
}

function libelleComparaisonResume(
  scope: ComparisonScope,
  territory: TerritoryIdentity,
  kind: StatistiqueReference | null,
): string | null {
  const portee = libellePortee(scope, territory)
  if (!portee || kind === null) return null
  return `${libelleStatistiqueReference(kind)} des ${portee}`
}

function intentionDepuisScope(scope: ComparisonScope): AedarComparisonIntent {
  switch (scope.kind) {
    case 'selection': return { kind: 'selected_comparison', members: [] }
    case 'communes-densite': return { kind: 'fixed_comparison', context: 'density_class' }
    case 'communes-littoral': return { kind: 'fixed_comparison', context: 'littoral' }
    case 'communes-epci': return { kind: 'fixed_comparison', context: 'epci' }
    case 'communes-bretagne': return { kind: 'fixed_comparison', context: 'bretagne' }
    case 'epcis-bretagne':
    case 'departements-bretagne': return { kind: 'fixed_comparison', context: 'same_level' }
  }
}

function kindDuGroupe(
  resultat: ReturnType<typeof comparerCohorte>['statistique'],
  cohorte: AdmittedCohort,
): 'moyenne_poolee' | 'somme' | 'minimum' | 'maximum' | 'moyenne_des_valeurs' {
  return resultat?.kind ?? kindStatistiqueCohorte(cohorte) ?? 'moyenne_poolee'
}

function celluleComparaison(
  cohorte: AdmittedCohort,
  resultat: ReturnType<typeof comparerCohorte>,
  options: {
    readonly focal: { type: string; id: string }
    readonly measure: string
    readonly typequ: string | null
    readonly direction: 'plus-est-mieux' | 'moins-est-mieux'
    readonly catalogue: Catalogue
  },
): AedarComparisonCell {
  const { focal, measure, typequ, direction, catalogue } = options
  const source = sourceDeCohorte(cohorte, focal, catalogue)
  const valeurGroupe = resultat.statistique?.valeur ?? null
  const rang: ComparisonRank | null = resultat.rang
  return {
    typequ,
    measure,
    group_value: valeurGroupe,
    group_coverage_status: valeurGroupe === null ? null : 'covered',
    group_n_addresses: null,
    group_n_observed: null,
    statistic: kindDuGroupe(resultat.statistique, cohorte),
    source_id: source.source_id,
    vintage_id: source.vintage_id,
    reference_date: source.reference_date,
    publication_date: source.publication_date,
    ...(rang ? { rank: rang.position, rank_size: rang.size, rank_ties: rang.ties ?? null } : {
      rank: null, rank_size: null, rank_ties: null,
    }),
    direction: direction === 'plus-est-mieux' ? 'high' : 'low',
  }
}

interface ContexteCohortes {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly cible: MembreReference
  readonly focal: { type: string; id: string }
  readonly focalPos: number
  readonly comparaison: ComparaisonMobiliteV2 | null
  readonly parCle: ReadonlyMap<string, AdmittedCohort>
  readonly niveauOfficiel: CelluleLevel | null
}

function cohorteNiveau(
  ctx: ContexteCohortes,
  resource: string,
  coordinates: Readonly<Record<string, string>>,
  level: CelluleLevel,
): AdmittedCohort | null {
  return ctx.parCle.get(cleDemandeCellule({ resource, coordinates: { ...coordinates } }, level, { kind: 'niveau' })) ?? null
}

function construireResume(
  ctx: ContexteCohortes,
  territory: TerritoryIdentity,
): ResumeConstruit {
  const lattice = latticeAedar(ctx.catalogue)
  const diversite = new Map<string, AdmittedCohort>()
  const volume = new Map<string, AdmittedCohort>()
  for (const mode of lattice.modesSynthese) for (const horizon of lattice.horizons) {
    const cD = cohorteNiveau(ctx, RESSOURCE_DIVERSITE, { horizon, mode }, ctx.focal.type as CelluleLevel)
    const cV = cohorteNiveau(ctx, RESSOURCE_VOLUME, { horizon, mode }, ctx.focal.type as CelluleLevel)
    if (cD?.availability.status === 'available') diversite.set(`${horizon}|${mode}`, cD)
    if (cV?.availability.status === 'available') volume.set(`${horizon}|${mode}`, cV)
  }
  const premiereDiversite = [...diversite.values()][0]
  const premiereVolume = [...volume.values()][0]
  if (!premiereDiversite && !premiereVolume) {
    return { summary: null, comparison: null, source: null, contentVersion: ctx.reference.version, statisticKind: null }
  }
  const kindBrut = premiereDiversite ? kindStatistiqueCohorte(premiereDiversite)
    : premiereVolume ? kindStatistiqueCohorte(premiereVolume) : null
  const statisticKind = kindBrut as StatistiqueReference | null
  const token = ctx.reference.version
  const resumeSource = premiereDiversite
    ? sourceDeCohorte(premiereDiversite, ctx.focal, ctx.catalogue)
    : sourceDeCohorte(premiereVolume!, ctx.focal, ctx.catalogue)
  let nAddresses: number | null = null
  const lireAdresses = (cohortByCoord: ReadonlyMap<string, AdmittedCohort>): void => {
    if (nAddresses !== null) return
    for (const cohort of cohortByCoord.values()) {
      const focal = valeurFocale(cohort, ctx.focal)
      const denominateur = focal?.denominateur
      if (typeof denominateur === 'number' && Number.isFinite(denominateur) && denominateur > 0) {
        nAddresses = denominateur
        return
      }
    }
  }
  lireAdresses(diversite)
  lireAdresses(volume)

  const cells: AedarComparisonCell[] = []
  const readings = Object.entries(AEDAR_AGGREGATE_READING_MEASURES).map(([readingId, sourceMeasure]) => {
    const correspondance = LECTURE_SHARE.exec(sourceMeasure)
    if (!correspondance) {
      return {
        measure: readingId, value: null, status: 'not_available' as const,
        n_typequ: null, n_addresses: nAddresses, n_observed: null,
        coverage_status: null, statistic: 'direct' as const, ...sourceNeutre(),
      }
    }
    const [, horizon, mode, statistique] = correspondance
    const cohortByCoord = statistique === 'share' ? diversite : volume
    const cohorte = cohortByCoord.get(`${horizon}|${mode}`)
    if (!cohorte) {
      return {
        measure: readingId, value: null, status: 'not_available' as const,
        n_typequ: null, n_addresses: nAddresses, n_observed: null,
        coverage_status: null, statistic: 'direct' as const, ...sourceNeutre(),
      }
    }
    const source = sourceDeCohorte(cohorte, ctx.focal, ctx.catalogue)
    const groupe = ctx.comparaison && ctx.comparaison.groupe.length > 0 ? ctx.comparaison.groupe : []
    const cohorteOfficielle = ctx.niveauOfficiel && ctx.niveauOfficiel !== ctx.focal.type
      ? cohorteNiveau(ctx, cohorte.cell.resource, cohorte.cell.coordinates, ctx.niveauOfficiel)
      : null
    const resultat = comparerCohorte({
      cohorte,
      ...(cohorteOfficielle ? { cohortesOfficielles: [cohorteOfficielle] } : {}),
      reference: ctx.reference,
      groupe,
      focal: ctx.focal,
      direction: 'plus-est-mieux',
    })
    const valeur = resultat.focal.value
    if (groupe.length > 0) {
      cells.push(celluleComparaison(cohorte, resultat, {
        focal: ctx.focal, measure: readingId, typequ: null,
        direction: 'plus-est-mieux', catalogue: ctx.catalogue,
      }))
    }
    return {
      measure: readingId, value: valeur,
      status: valeur === null ? 'not_available' as const : 'measured' as const,
      n_typequ: null, n_addresses: nAddresses, n_observed: null,
      coverage_status: valeur === null ? null : 'covered',
      statistic: 'direct' as const, ...source,
    }
  })
  const sourcesResume = uniqueSources(readings
    .filter((reading) => reading.source_id.length > 0)
    .map((reading) => ({
      sourceId: reading.source_id,
      vintageId: reading.vintage_id,
      referenceDate: reading.reference_date,
      publicationDate: reading.publication_date,
      source: {
        source_id: reading.source_id, vintage_id: reading.vintage_id,
        source_url: reading.source_url, licence: reading.licence,
        attribution: reading.attribution, reference_date: reading.reference_date,
        publication_date: reading.publication_date,
      } satisfies SourceAedar,
    })))
    .map((enveloppe) => enveloppe.source)
  const sourcePrincipale = sourcesResume[0] ?? resumeSource
  const summary: AedarTerritorySummary = {
    territory: {
      territory_type: ctx.cible.type as AedarTerritoryType,
      territory_id: ctx.cible.id,
    },
    summaryContentVersion: token,
    aedarContentVersion: token,
    referenceContentVersion: ctx.reference.version,
    readings,
    provenance: { contentVersion: token, sources: sourcesResume },
  }
  const comparisonLabel = ctx.comparaison
    ? libelleComparaisonResume(ctx.comparaison.scope, territory, statisticKind)
    : null
  const comparison: AedarComparisonEvidence | null = ctx.comparaison && cells.length > 0
    ? {
      label: comparisonLabel ?? ctx.comparaison.scope.label ?? 'Groupe comparé',
      contentVersion: token,
      referenceContentVersion: ctx.reference.version,
      summaryContentVersion: token,
      aedarContentVersion: token,
      cells,
    }
    : null
  return { summary, comparison, source: sourcePrincipale, contentVersion: token, statisticKind }
}

/* ---------------------------------------------------------- faits TYPEQU (part) */

function construireFaitsPart(
  ctx: ContexteCohortes,
  horizonChoisi: AedarEquipmentHorizon,
): { facts: AedarFact[]; source: SourceAedar; nAddresses: number } | null {
  const descripteurPart = ctx.catalogue.parId.get(RESSOURCE_PART)?.descripteur
  const typequKeys = clesAxe(ctx.catalogue, RESSOURCE_PART, 'typequ')
  if (!descripteurPart || typequKeys.length === 0) return null
  const lattice = latticeAedar(ctx.catalogue)
  const niveau = ctx.focal.type as CelluleLevel
  const focalKey = cleTerritoire(niveau, ctx.focal.id)
  const scopeCibles: CelluleScope = { kind: 'cibles', cibles: [focalKey] }
  const parTypequMode = new Map<string, AdmittedCohort>()
  let echelle = echelleUnite(descripteurPart.unit)
  let source: SourceAedar | null = null
  let nAddresses = 0
  for (const typequ of typequKeys) for (const mode of lattice.modes) {
    const cohorte = ctx.parCle.get(cleDemandeCellule(
      { resource: RESSOURCE_PART, coordinates: { typequ, horizon: String(horizonChoisi), mode } },
      niveau,
      scopeCibles,
    ))
    if (!cohorte || cohorte.availability.status !== 'available') continue
    parTypequMode.set(`${typequ}|${mode}`, cohorte)
    if (cohorte.echelle !== undefined) echelle = cohorte.echelle
    if (!source) source = sourceDeCohorte(cohorte, ctx.focal, ctx.catalogue)
    if (!nAddresses) {
      const focalValue = valeurFocale(cohorte, ctx.focal)
      const denominateur = focalValue?.denominateur
      if (typeof denominateur === 'number' && Number.isFinite(denominateur) && denominateur > 0) nAddresses = denominateur
    }
  }
  const sourcePart = source ?? sourceDescripteur(RESSOURCE_PART, ctx.catalogue)
  const facts: AedarFact[] = typequKeys.map((typequ) => {
    const measures: Record<string, number | null> = {}
    for (const horizon of lattice.horizons) for (const mode of lattice.modes) {
      const cleMesure = `count_${horizon}_${mode}_share`
      let valeur: number | null = null
      if (Number(horizon) === horizonChoisi) {
        const cohorte = parTypequMode.get(`${typequ}|${mode}`)
        const propre = cohorte ? valeurFocale(cohorte, ctx.focal) : null
        if (propre && aValeur(propre.status, propre.value) && echelle > 0) {
          const fraction = propre.value / echelle
          valeur = Number.isFinite(fraction) ? fraction : null
        }
      }
      measures[cleMesure] = valeur
    }
    const couvert = Object.values(measures).some((valeurMesure) => valeurMesure !== null)
    return {
      territory_id: ctx.cible.id,
      territory_type: ctx.cible.type as AedarTerritoryType,
      typequ,
      typequ_label: libelleTypequObligatoire(RESSOURCE_PART, typequ),
      identity: {},
      n_addresses: nAddresses,
      n_observed: 0,
      coverage_status: couvert ? 'covered' : 'uncovered',
      measures,
      ...sourcePart,
    }
  })
  return { facts, source: sourcePart, nAddresses }
}

/* ----------------------------------------------------- détail TYPEQU (Bac à sable) */

export interface DetailExplorateurV2 {
  readonly fact: AedarFact
  readonly comparison: AedarComparisonEvidence | null
  readonly contentVersion: string
  readonly referenceContentVersion: string
}

interface ContexteDetail {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly meta: AedarEquipmentExplorerV2
  readonly typequ: string
  readonly cohorts: readonly AdmittedCohort[]
}

function construireDetailTypequ(ctx: ContexteDetail): DetailExplorateurV2 {
  const { reference, catalogue, meta, typequ, cohorts } = ctx
  const niveau = meta.focal.type as CelluleLevel
  const focal = { type: meta.focal.type as CelluleLevel, id: meta.focal.id }
  const focalKey = cleTerritoire(niveau, focal.id)
  const comparable = meta.group !== null && meta.group.length > 0
  const scope: CelluleScope = comparable ? { kind: 'niveau' } : { kind: 'cibles', cibles: [focalKey] }
  const positionOfficielle = comparable && meta.group ? positionOfficielleDuGroupe(reference, meta.group) : null
  const membreOfficiel = positionOfficielle === null ? null : reference.membres[positionOfficielle] ?? null
  const niveauOfficiel = membreOfficiel && membreOfficiel.type !== niveau
    ? membreOfficiel.type as CelluleLevel
    : null
  const parCle = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const cohortePour = (resource: string, coordinates: Readonly<Record<string, string>>, level: CelluleLevel): AdmittedCohort | null =>
    parCle.get(cleDemandeCellule({ resource, coordinates: { ...coordinates } }, level, scope)) ?? null
  const cohorteOfficiellePour = (resource: string, coordinates: Readonly<Record<string, string>>): AdmittedCohort | null =>
    niveauOfficiel
      ? parCle.get(cleDemandeCellule({ resource, coordinates: { ...coordinates } }, niveauOfficiel, { kind: 'niveau' })) ?? null
      : null
  const groupes = comparable && meta.group ? [...meta.group] : []
  const comparer = (cohorte: AdmittedCohort): ReturnType<typeof comparerCohorte> => {
    const officielle = cohorteOfficiellePour(cohorte.cell.resource, cohorte.cell.coordinates)
    return comparerCohorte({
      cohorte,
      ...(officielle ? { cohortesOfficielles: [officielle] } : {}),
      reference,
      groupe: groupes,
      focal,
      direction: 'plus-est-mieux',
    })
  }

  const measures: Record<string, number | null> = {}
  const cells: AedarComparisonCell[] = []
  let source: SourceAedar | null = null
  let nAddresses = 0
  const noterSource = (cohorte: AdmittedCohort): void => {
    if (!source) source = sourceDeCohorte(cohorte, focal, catalogue)
    if (!nAddresses) {
      const focalValue = valeurFocale(cohorte, focal)
      const denominateur = focalValue?.denominateur
      if (typeof denominateur === 'number' && Number.isFinite(denominateur) && denominateur > 0) nAddresses = denominateur
    }
  }
  const ajouter = (
    resource: string,
    coordinates: Record<string, string>,
    measure: string,
  ): number | null => {
    const cohorte = cohortePour(resource, coordinates, niveau)
    if (!cohorte || cohorte.availability.status !== 'available') {
      measures[measure] = null
      return null
    }
    noterSource(cohorte)
    const resultat = comparer(cohorte)
    const valeur = resultat.focal.value
    measures[measure] = valeur
    if (comparable) {
      cells.push(celluleComparaison(cohorte, resultat, {
        focal, measure, typequ, direction: 'plus-est-mieux', catalogue,
      }))
    }
    return valeur
  }
  const lattice = latticeAedar(catalogue)
  for (const horizon of lattice.horizons) for (const mode of lattice.modes) {
    ajouter(RESSOURCE_MOYENNE, { typequ, horizon, mode }, `count_${horizon}_${mode}_mean`)
    for (const statistique of lattice.statistiques) {
      ajouter(RESSOURCE_DISTRIBUTION, { typequ, horizon, mode, statistique },
        `count_${horizon}_${mode}_${statistique}`)
    }
  }
  const sourceDetail = source ?? sourceDescripteur(RESSOURCE_MOYENNE, catalogue)
  const contentVersion = reference.version
  const referenceContentVersion = reference.version
  const fact: AedarFact = {
    ...sourceDetail,
    territory_id: meta.focal.id,
    territory_type: meta.focal.type as AedarTerritoryType,
    typequ,
    typequ_label: libelleTypequObligatoire(RESSOURCE_MOYENNE, typequ),
    identity: {},
    n_addresses: nAddresses,
    n_observed: 0,
    coverage_status: Object.values(measures).some((valeurMesure) => valeurMesure !== null) ? 'covered' : 'uncovered',
    measures,
  }
  const comparison: AedarComparisonEvidence | null = comparable && cells.length > 0
    ? {
      label: meta.comparisonLabel ?? meta.scope?.label ?? 'Groupe comparé',
      contentVersion,
      referenceContentVersion,
      cells,
    }
    : null
  return { fact, comparison, contentVersion, referenceContentVersion }
}

/** Acquiert le TYPEQU sélectionné du Bac à sable via l'acquisition partagée. */
export async function chargerDetailExplorateurV2(
  meta: AedarEquipmentExplorerV2,
  typequ: string,
): Promise<DetailExplorateurV2> {
  const [referenceV2, catalogueV2] = await Promise.all([lireReference(), lireCatalogue()])
  const reads = declarationsDetailExplorateur(referenceV2, catalogueV2, meta, typequ)
  const cohorts = await acquireCelluleRefs(reads)
  return construireDetailTypequ({ reference: referenceV2, catalogue: catalogueV2, meta, typequ, cohorts })
}

/* -------------------------------------------------------- acquisition et contenu */

export interface DonneesAedarV2 {
  readonly territory: TerritoryIdentity
  readonly summary: AedarTerritorySummary | null
  readonly detail: AedarReady | null
  readonly comparison: AedarComparisonEvidence | null
  readonly comparisonRequest: AedarComparisonRequest | null
  readonly comparisonLabel: string | null
  readonly explorerMeta: AedarEquipmentExplorerV2 | null
  readonly sources: readonly ContentSource[]
}

export interface OptionsConstructionAedarV2 {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly cible: MembreReference
  readonly focalPos: number
  readonly comparaison: ComparaisonMobiliteV2 | null
  readonly territory: TerritoryIdentity
  readonly cohorts: readonly AdmittedCohort[]
  readonly horizon?: AedarEquipmentHorizon
  /** Stable per-group slices when the caller keeps them apart (#1561). */
  readonly cohortsSyntheses?: readonly AdmittedCohort[] | null
  readonly cohortsPart?: readonly AdmittedCohort[] | null
}

const SANS_COMPARAISON = {}
const cacheResumesAedar = new WeakMap<object, WeakMap<readonly AdmittedCohort[], ResumeConstruit>>()
const cacheFaitsPartAedar = new WeakMap<readonly AdmittedCohort[], Map<number, ReturnType<typeof construireFaitsPart>>>()

/** Memoised by the stable cohorts slice and the active comparison (#1561). */
function resumeMemoise(
  options: OptionsConstructionAedarV2,
  ctx: ContexteCohortes,
  territory: TerritoryIdentity,
  syntheses: readonly AdmittedCohort[],
): ResumeConstruit {
  const cleComparaison: object = options.comparaison ?? SANS_COMPARAISON
  let parComparaison = cacheResumesAedar.get(cleComparaison)
  if (parComparaison === undefined) {
    parComparaison = new WeakMap()
    cacheResumesAedar.set(cleComparaison, parComparaison)
  }
  const existant = parComparaison.get(syntheses)
  if (existant !== undefined) return existant
  const resume = construireResume(ctx, territory)
  if (syntheses.length > 0) parComparaison.set(syntheses, resume)
  return resume
}

function faitsPartMemoises(
  ctx: ContexteCohortes,
  part: readonly AdmittedCohort[],
  horizon: AedarEquipmentHorizon,
): ReturnType<typeof construireFaitsPart> {
  let parHorizon = cacheFaitsPartAedar.get(part)
  if (parHorizon === undefined) {
    parHorizon = new Map()
    cacheFaitsPartAedar.set(part, parHorizon)
  }
  if (parHorizon.has(horizon)) return parHorizon.get(horizon) ?? null
  const partPresent = part.some((cohort) =>
    cohort.cell.resource === RESSOURCE_PART && cohort.availability.status === 'available')
  const faits = partPresent ? construireFaitsPart(ctx, horizon) : null
  if (part.length > 0) parHorizon.set(horizon, faits)
  return faits
}

const detailsMemoises = new WeakMap<object, Map<string, AedarReady>>()
const explorersMemoises = new WeakMap<object, Map<string, {
  readonly meta: AedarEquipmentExplorerV2
  readonly comparisonRequest: AedarComparisonRequest | null
  readonly comparisonLabelResume: string | null
}>>()

/** Construit les données AEDAR de la page 1 depuis les cohortes acquises. */
export function construireDonneesAedarV2(options: OptionsConstructionAedarV2): DonneesAedarV2 | null {
  const { reference, catalogue, cible, focalPos, comparaison, territory, cohorts } = options
  const syntheses = options.cohortsSyntheses !== undefined
    ? options.cohortsSyntheses ?? []
    : cohorts.filter((cohort) => cohort.cell.resource !== RESSOURCE_PART)
  const part = options.cohortsPart !== undefined
    ? options.cohortsPart ?? []
    : cohorts.filter((cohort) => cohort.cell.resource === RESSOURCE_PART)
  const parCle = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const focal = { type: cible.type, id: cible.id }
  const niveauOfficiel = niveauOfficielAedar(reference, comparaison)
  const ctx: ContexteCohortes = {
    reference, catalogue, cible, focal, focalPos, comparaison, parCle, niveauOfficiel,
  }
  const resume = resumeMemoise(options, ctx, territory, syntheses)
  const horizon = options.horizon ?? HORIZON_DEFAUT
  let detail: AedarReady | null = null
  let detailSource: SourceAedar | null = null
  // No `aedar_part` cohort yet means the shares are still loading — never
  // build an all-null profile that would read as a published unavailability.
  const faitsPart = faitsPartMemoises(ctx, part, horizon)
  if (faitsPart) {
    detailSource = faitsPart.source
    const token = reference.version
    let parVersion = detailsMemoises.get(faitsPart)
    if (parVersion === undefined) {
      parVersion = new Map()
      detailsMemoises.set(faitsPart, parVersion)
    }
    const enCache = parVersion.get(token)
    if (enCache !== undefined) {
      detail = enCache
    } else {
      detail = {
        status: 'ready',
        facts: faitsPart.facts,
        contentVersion: token,
        referenceContentVersion: reference.version,
        provenance: { contentVersion: token, sources: [detailSource] },
      }
      parVersion.set(token, detail)
    }
  }
  if (!resume.summary && !detail) return null
  const scope = comparaison?.scope ?? null
  const cleExplorer = [
    reference.version, cible.type, cible.id, focalPos,
    territory.code, territory.name, territory.type, territory.epciName ?? '',
    resume.statisticKind ?? '',
  ].join('|')
  const cleComparaison: object = comparaison ?? SANS_COMPARAISON
  let parComparaisonExplorer = explorersMemoises.get(cleComparaison)
  if (parComparaisonExplorer === undefined) {
    parComparaisonExplorer = new Map()
    explorersMemoises.set(cleComparaison, parComparaisonExplorer)
  }
  let explorer = parComparaisonExplorer.get(cleExplorer)
  if (explorer === undefined) {
    const comparisonLabelResume = scope ? libelleComparaisonResume(scope, territory, resume.statisticKind) : null
    const comparisonRequest: AedarComparisonRequest | null = comparaison && scope
      ? {
        intent: intentionDepuisScope(scope),
        label: comparisonLabelResume ?? scope.label ?? 'Groupe comparé',
        ...(scope.kind === 'communes-littoral' && cible.littoralCode
          ? { expectedLittoralCode: cible.littoralCode as 'C' | 'NC' } : {}),
      }
      : null
    const comparisonLabelExplorateur = scope ? libellePortee(scope, territory) ?? scope.label ?? 'Groupe comparé' : null
    const meta: AedarEquipmentExplorerV2 = {
      focal: { type: cible.type, id: cible.id },
      focalPosition: focalPos,
      group: comparaison ? [...comparaison.groupe] : null,
      scope,
      comparisonLabel: comparisonLabelExplorateur,
      referenceVersion: reference.version,
    }
    explorer = { meta, comparisonRequest, comparisonLabelResume }
    parComparaisonExplorer.set(cleExplorer, explorer)
  }
  const { meta: explorerMeta, comparisonRequest, comparisonLabelResume } = explorer
  const sourcesBrutes: SourceAedar[] = []
  if (resume.source) sourcesBrutes.push(resume.source)
  if (detailSource) sourcesBrutes.push(detailSource)
  if (!detailSource) {
    const premierePart = cohorts.find((cohort) => cohort.cell.resource === RESSOURCE_PART && cohort.availability.status === 'available')
    if (premierePart) sourcesBrutes.push(sourceDeCohorte(premierePart, focal, catalogue))
  }
  const sources = sourcesPourRegistre(sourcesBrutes)
  return {
    territory,
    summary: resume.summary,
    detail,
    comparison: resume.comparison,
    comparisonRequest,
    comparisonLabel: comparisonLabelResume,
    explorerMeta,
    sources,
  }
}

export interface OptionsAcquisitionAedarV2 {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly cible: MembreReference
  readonly focalPos: number
  readonly comparaison: ComparaisonMobiliteV2 | null
  readonly territory: TerritoryIdentity
  readonly horizon?: AedarEquipmentHorizon
  readonly typequInitial?: string
}

export async function acquerirAedarV2(options: OptionsAcquisitionAedarV2): Promise<DonneesAedarV2 | null> {
  if (!cataloguePorteAedarV2(options.catalogue)) return null
  const horizon = options.horizon ?? HORIZON_DEFAUT
  const reads = declarationsPage1Aedar({
    reference: options.reference,
    catalogue: options.catalogue,
    cible: options.cible,
    comparaison: options.comparaison,
    horizon,
    typequInitial: options.typequInitial,
  })
  const cohorts = await acquireCelluleRefs(reads)
  return construireDonneesAedarV2({ ...options, cohorts, horizon })
}

/** Vrai si le catalogue v2 déclare au moins une ressource AEDAR (`aedar_*`). */
export function cataloguePorteAedarV2(catalogue: Catalogue): boolean {
  return RESSOURCES_AEDAR_V2.some((id) => catalogue.parId.has(id))
}

const cacheSectionsExplorateur = new WeakMap<object, WeakMap<object, MobiliteContentSection>>()

/** Les cinq sections AEDAR v2 dans l'ordre de la page 1 (mêmes clés/contrats). */
export function construireSectionsAedarV2(
  donnees: DonneesAedarV2,
  lossMapMetadata: AedarDiversityLossMapMetadata,
): readonly MobiliteContentSection[] {
  const options: AedarAccessSectionOptions & { lossMapMetadata: AedarDiversityLossMapMetadata } = {
    comparison: donnees.comparison,
    comparisonRequest: donnees.comparisonRequest,
    comparisonPending: false,
    comparisonAccessibleLabel: donnees.comparisonLabel,
    lossMapMetadata,
  }
  const sections = aedarPrototypeSections(donnees.summary, donnees.detail, donnees.territory, options)
  if (!donnees.explorerMeta) return sections
  const meta = donnees.explorerMeta
  return sections.map((section) => {
    if (section.key !== 'aedar-equipment-explorer' || section.evidence?.kind !== 'aedar-equipment-explorer') return section
    let parMeta = cacheSectionsExplorateur.get(section)
    if (parMeta === undefined) {
      parMeta = new WeakMap()
      cacheSectionsExplorateur.set(section, parMeta)
    }
    const existante = parMeta.get(meta)
    if (existante !== undefined) return existante
    const explorerRequest: AedarComparisonRequest | null = meta.group !== null && meta.scope
      ? {
        intent: intentionDepuisScope(meta.scope),
        label: meta.comparisonLabel ?? meta.scope.label ?? 'Groupe comparé',
      }
      : null
    const suivante: MobiliteContentSection = {
      ...section,
      evidence: {
        ...section.evidence,
        v2Aedar: meta,
        comparisonRequest: explorerRequest,
      },
    }
    parMeta.set(meta, suivante)
    return suivante
  })
}

/**
 * Page 1 structure while its Cellules are still arriving (#1561): the same
 * AEDAR section anchors, labels and skeleton frames, with no numeric claim.
 */
export function appliquerSectionsAedarEnChargement(
  content: ThemeContent,
  territory: TerritoryIdentity,
  lossMapMetadata: AedarDiversityLossMapMetadata,
): ThemeContent {
  const sections = aedarPendingPrototypeSections(territory, { lossMapMetadata })
  const first = content.units[0]
  if (!first) return content
  const carOverview = sections.find((section) => section.key === 'aedar-car-overview')
  const introduction = carOverview?.evidence?.kind === 'aedar-car-overview'
    ? carOverview.evidence.unitIntroduction
    : (first.introduction ?? [])
  const firstAccess = first as Extract<ThemeContent['units'][number], { key: 'acces-aux-services' }>
  const units = [
    { ...firstAccess, introduction, rundown: [], sections },
    ...content.units.slice(1),
  ] as ThemeContent['units']
  return { ...content, introduction, units }
}

export function appliquerSectionsAedarV2(
  content: ThemeContent,
  donnees: DonneesAedarV2,
  lossMapMetadata: AedarDiversityLossMapMetadata,
): ThemeContent {
  const sections = construireSectionsAedarV2(donnees, lossMapMetadata)
  const first = content.units[0]
  const carOverview = sections.find((section) => section.key === 'aedar-car-overview')
  const introduction = carOverview?.evidence?.kind === 'aedar-car-overview'
    ? carOverview.evidence.unitIntroduction
    : (first?.introduction ?? [])
  if (!first) return content
  const firstAccess = first as Extract<ThemeContent['units'][number], { key: 'acces-aux-services' }>
  const units = [
    { ...firstAccess, introduction, rundown: [], sections },
    ...content.units.slice(1),
  ] as ThemeContent['units']
  const sourceRegister = uniqueSources([
    ...content.sourceRegister,
    ...donnees.sources.map((source) => ({
      id: source.id,
      source: source.source,
      version: source.version,
      referenceDate: source.referenceDate,
      publicationDate: source.publicationDate,
      ...(source.url ? { url: source.url } : {}),
      ...(source.licence ? { licence: source.licence } : {}),
    })),
  ])
  return { ...content, introduction, units, sourceRegister }
}
