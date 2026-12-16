/**
 * La page 1 du Cahier Mobilité (Accès aux services) lue sur la couche v2 et la
 * loi unique (#1505).
 *
 * Aucun client sémantique v1 n'est porté ici : les lectures passent par
 * `donnees/` et les statistiques de groupe / rangs par `comparaison/loi.ts`.
 * - `aedar_diversite` (types d'équipements) et `aedar_volume` (équipements /
 *   adresse) sont les deux ressources de synthèse, lues en entier pour les
 *   figures qui comparent (aperçu voiture, rampes, comparaisons, rangs) ;
 * - `aedar_part` (part des adresses, par TYPEQU × horizon × mode) est lue PAR
 *   TERRITOIRE (`ressourcePourCibles`) pour les figures à un seul territoire
 *   (gaufre du profil d'équipements, base du Bac à sable) ;
 * - le Bac à sable charge son TYPEQU sélectionné selon la même règle : par
 *   cibles quand il ne compare pas, ressource filtrée sur l'axe `typequ` en
 *   entier quand le groupe comparé est actif ; ses comparaisons et rangs sont
 *   calculés par la loi, jamais servis par un client v1.
 *
 * Les constructeurs de contenu existants (`aedarAccessSection.ts`) portent la
 * mise en forme et la prose ; ce module leur fournit des évidences construites
 * uniquement depuis les faits v2 et la loi, avec la provenance du descripteur
 * (attribution seule porte un nom, jamais un identifiant technique).
 */
import {
  cleTerritoire,
  ErreurReferencePerimee,
  reference as lireReference,
  ressource,
  ressourcePourCibles,
  type Catalogue,
  type FiltreRessource,
  type MembreReference,
  type Reference,
  type RessourceLue,
  type TypeTerritoire,
} from '@/donnees'
import {
  echelleUnite,
  lireValeurPropre,
  positionsEligiblesGroupe,
  statistiqueGroupeRessource,
} from '@/comparaison/loi'
import { libelleCleV2 } from '@/contenu/libellesV2'
import { rangOrienteDeLigne } from '@/comparaison/rangOriente'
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
  aedarPrototypeSections,
  type AedarAccessSectionOptions,
} from '@/fiche/content/aedarAccessSection'
import type { AedarDiversityLossMapMetadata } from '@/fiche/content/aedarDiversityLossMaps'
import { AEDAR_EQUIPMENT_BUCKET_HORIZONS } from '@/fiche/content/aedarEquipmentBuckets'
import { AEDAR_AGGREGATE_READING_MEASURES, AEDAR_RAMP_MODES } from '@/fiche/content/aedarTimeRampFacts'
import { AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU } from '@/fiche/content/aedarAccessSection'
import type {
  AedarEquipmentExplorerV2,
  ContentSource,
  MobiliteContentSection,
  ThemeContent,
} from '@/fiche/content/themeContent'
import { sourceIdentity, uniqueBy, uniqueSources } from '@/fiche/content/sourceRegister'
import { sourceDepuisDescripteur } from '@/contenu/decouverteV2'
import { sourcesDeCellule, sourcesDescripteur } from '@/fiche/content/sourcesV2'
import { statistiquesRessource, trouverLigne } from './donneesMobiliteV2'
import type { ComparaisonMobiliteV2 } from './donneesMobiliteV2'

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
const HORIZONS = AEDAR_EQUIPMENT_BUCKET_HORIZONS.map(String)
const MODES = AEDAR_RAMP_MODES
const STATISTIQUES_DISTRIBUTION = ['min', 'decile1', 'decile2', 'decile3', 'decile4', 'decile5',
  'decile6', 'decile7', 'decile8', 'decile9', 'max'] as const
const LECTURE_SHARE = /^count_(\d+)_([a-z0-9_]+)_(share|mean)$/u

type SourceLecteur = ReturnType<typeof sourceDepuisDescripteur>

function sourceNeutre(): SourceAedar {
  return {
    source_id: '', vintage_id: '', source_url: '', licence: '', attribution: '',
    reference_date: null, publication_date: null,
  }
}

function sourceDepuisLecteur(source: SourceLecteur): SourceAedar {
  return {
    source_id: source.sourceId ?? '',
    vintage_id: source.vintageId ?? source.version ?? '',
    source_url: source.url ?? '',
    licence: source.licence ?? '',
    attribution: source.name,
    reference_date: source.referenceDate ?? null,
    publication_date: source.publicationDate ?? null,
  }
}

function sourceDeCellule(ressourceLue: RessourceLue, ligneIndex: number, position: number): SourceAedar {
  const ligne = ressourceLue.lignes[ligneIndex]
  if (!ligne) return sourceNeutre()
  const source = sourcesDeCellule(ressourceLue, ligne, position)[0]
  if (source) return sourceDepuisLecteur(source)
  const premiere = sourcesDescripteur(ressourceLue.descripteur)[0]
  return premiere ? sourceDepuisLecteur(premiere) : sourceNeutre()
}

function libelleTypequObligatoire(ressourceId: string, typequ: string): string {
  const libelle = libelleCleV2(RESSOURCE_PART, 'typequ', typequ)
    ?? libelleCleV2(ressourceId, 'typequ', typequ)
  if (libelle === undefined) throw new Error(`Libellé v2 absent pour ${ressourceId}.typequ.${typequ}.`)
  return libelle
}

function positionFocale(ressourceLue: RessourceLue, focalPos: number): number {
  return ressourceLue.cibles === null ? focalPos : 0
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

function identiteSourceAedar(source: SourceAedar): string {
  return sourceIdentity({
    sourceId: source.source_id,
    vintageId: source.vintage_id,
    referenceDate: source.reference_date,
    publicationDate: source.publication_date,
  })
}

function sourcesAedarUniques(sources: readonly SourceAedar[]): SourceAedar[] {
  return uniqueBy(sources.filter((source) => source.source_id.length > 0), identiteSourceAedar)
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

interface CelluleComparaisonOptions {
  readonly ressourceLue: RessourceLue
  readonly ligneIndex: number
  readonly groupe: readonly number[]
  readonly focalPosition: number
  readonly reference: Reference
  readonly propre: number | null
  readonly direction: 'plus-est-mieux' | 'moins-est-mieux'
  readonly measure: string
  readonly typequ: string | null
  readonly source: SourceAedar
}

function celluleComparaison(options: CelluleComparaisonOptions): AedarComparisonCell {
  const { ressourceLue, ligneIndex, groupe, focalPosition, reference, propre, direction, measure, typequ, source } = options
  const positions = positionsEligiblesGroupe(ressourceLue, ligneIndex, groupe)
  const statistique = statistiqueGroupeRessource(ressourceLue, ligneIndex, groupe, { reference })
  const valeurGroupe = positions.length >= 2 && statistique.valeur !== null ? statistique.valeur : null
  const rang: ComparisonRank | null = propre !== null && positions.length >= 2
    ? rangOrienteDeLigne(ressourceLue, ligneIndex, groupe, focalPosition, direction)
    : null
  return {
    typequ,
    measure,
    group_value: valeurGroupe,
    group_coverage_status: valeurGroupe === null ? null : 'covered',
    group_n_addresses: null,
    group_n_observed: null,
    statistic: statistiquesRessource(ressourceLue, ligneIndex).kind,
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

function construireResume(
  ressources: ReadonlyMap<string, RessourceLue>,
  reference: Reference,
  focalPos: number,
  comparaison: ComparaisonMobiliteV2 | null,
  territory: TerritoryIdentity,
): ResumeConstruit {
  const diversite = ressources.get(RESSOURCE_DIVERSITE) ?? null
  const volume = ressources.get(RESSOURCE_VOLUME) ?? null
  if (!diversite && !volume) return { summary: null, comparison: null, source: null, contentVersion: 'v2', statisticKind: null }
  const statisticKind = diversite?.lignes.length
    ? statistiquesRessource(diversite, 0).kind
    : volume?.lignes.length ? statistiquesRessource(volume, 0).kind : null
  const token = [diversite?.contentHash, volume?.contentHash].filter(Boolean).join('+') || 'v2'
  const resumeSource = diversite
    ? sourceDeCellule(diversite, 0, positionFocale(diversite, focalPos))
    : sourceDeCellule(volume!, 0, positionFocale(volume!, focalPos))
  let nAddresses: number | null = null
  const lirePremiereAdresse = (ressourceLue: RessourceLue | null): void => {
    if (!ressourceLue || nAddresses !== null) return
    const position = positionFocale(ressourceLue, focalPos)
    for (const ligne of ressourceLue.lignes) {
      if (ligne.type === 'composantes') {
        const denominateur = ligne.denominateurs[position]
        if (typeof denominateur === 'number' && Number.isFinite(denominateur) && denominateur > 0) {
          nAddresses = denominateur
          return
        }
      }
    }
  }
  lirePremiereAdresse(diversite)
  lirePremiereAdresse(volume)

  const cells: AedarComparisonCell[] = []
  const readings = Object.entries(AEDAR_AGGREGATE_READING_MEASURES).map(([readingId, sourceMeasure]) => {
    const correspondance = LECTURE_SHARE.exec(sourceMeasure)
    if (!correspondance) {
      return {
        measure: readingId,
        value: null,
        status: 'not_available' as const,
        n_typequ: null, n_addresses: nAddresses, n_observed: null,
        coverage_status: null, statistic: 'direct' as const,
        ...sourceNeutre(),
      }
    }
    const [, horizon, mode, statistique] = correspondance
    const ressourceLue = statistique === 'share' ? diversite : volume
    let ligneIndex = -1
    if (ressourceLue) {
      try {
        ligneIndex = trouverLigne(ressourceLue, { horizon, mode })
      } catch {
        ligneIndex = -1
      }
    }
    if (!ressourceLue || ligneIndex < 0) {
      return {
        measure: readingId,
        value: null,
        status: 'not_available' as const,
        n_typequ: null, n_addresses: nAddresses, n_observed: null,
        coverage_status: null, statistic: 'direct' as const,
        ...sourceNeutre(),
      }
    }
    const position = positionFocale(ressourceLue, focalPos)
    const valeur = lireValeurPropre(ressourceLue, ligneIndex, position).valeur
    const source = sourceDeCellule(ressourceLue, ligneIndex, position)
    if (comparaison && comparaison.groupe.length > 0) {
      cells.push(celluleComparaison({
        ressourceLue,
        ligneIndex,
        groupe: comparaison.groupe,
        focalPosition: position,
        reference,
        propre: valeur,
        direction: 'plus-est-mieux',
        measure: readingId,
        typequ: null,
        source,
      }))
    }
    return {
      measure: readingId,
      value: valeur,
      status: valeur === null ? 'not_available' as const : 'measured' as const,
      n_typequ: null,
      n_addresses: nAddresses,
      n_observed: null,
      coverage_status: valeur === null ? null : 'covered',
      statistic: 'direct' as const,
      ...source,
    }
  })
  const sourcesResume = sourcesAedarUniques(readings.map((reading) => ({
    source_id: reading.source_id,
    vintage_id: reading.vintage_id,
    source_url: reading.source_url,
    licence: reading.licence,
    attribution: reading.attribution,
    reference_date: reading.reference_date,
    publication_date: reading.publication_date,
  })))
  const sourcePrincipale = sourcesResume[0] ?? resumeSource
  const summary: AedarTerritorySummary = {
    territory: {
      territory_type: territory.type as AedarTerritoryType,
      territory_id: territory.code,
    },
    summaryContentVersion: token,
    aedarContentVersion: token,
    referenceContentVersion: reference.version,
    readings,
    provenance: { contentVersion: token, sources: sourcesResume },
  }
  const comparisonLabel = comparaison ? libelleComparaisonResume(comparaison.scope, territory, statisticKind) : null
  const comparison: AedarComparisonEvidence | null = comparaison && cells.length > 0
    ? {
      label: comparisonLabel ?? comparaison.scope.label ?? 'Groupe comparé',
      contentVersion: token,
      referenceContentVersion: reference.version,
      summaryContentVersion: token,
      aedarContentVersion: token,
      cells,
    }
    : null
  return { summary, comparison, source: sourcePrincipale, contentVersion: token, statisticKind }
}

/* ---------------------------------------------------------- faits TYPEQU (part) */

function construireFaitsPart(
  part: RessourceLue,
  cible: MembreReference,
  focalPos: number,
): { facts: AedarFact[]; source: SourceAedar; nAddresses: number } {
  const position = positionFocale(part, focalPos)
  const typequKeys = part.descripteur.axes.find((axe) => axe.name === 'typequ')?.keys ?? []
  if (typequKeys.length === 0) throw new Error('La ressource aedar_part ne déclare pas l’axe typequ.')
  const indexParCoord = new Map<string, number>()
  part.lignes.forEach((ligne, index) => {
    indexParCoord.set(`${ligne.coordonnees.typequ}|${ligne.coordonnees.horizon}|${ligne.coordonnees.mode}`, index)
  })
  const echelle = echelleUnite(part.descripteur.unit)
  const source = sourceDeCellule(part, 0, position)
  let nAddresses = 0
  for (const ligne of part.lignes) {
    if (ligne.type !== 'composantes') continue
    const denominateur = ligne.denominateurs[position]
    if (typeof denominateur === 'number' && Number.isFinite(denominateur) && denominateur > 0) {
      nAddresses = denominateur
      break
    }
  }
  const facts: AedarFact[] = typequKeys.map((typequ) => {
    const measures: Record<string, number | null> = {}
    for (const horizon of HORIZONS) {
      for (const mode of MODES) {
        const ligneIndex = indexParCoord.get(`${typequ}|${horizon}|${mode}`)
        let valeur: number | null = null
        if (ligneIndex !== undefined) {
          const propre = lireValeurPropre(part, ligneIndex, position).valeur
          if (propre !== null) {
            const fraction = propre / echelle
            valeur = Number.isFinite(fraction) ? fraction : null
          }
        }
        measures[`count_${horizon}_${mode}_share`] = valeur
      }
    }
    const couvert = Object.values(measures).some((valeurMesure) => valeurMesure !== null)
    return {
      territory_id: cible.id,
      territory_type: cible.type as AedarTerritoryType,
      typequ,
      typequ_label: libelleTypequObligatoire(RESSOURCE_PART, typequ),
      identity: {},
      n_addresses: nAddresses,
      n_observed: 0,
      coverage_status: couvert ? 'covered' : 'uncovered',
      measures,
      ...source,
    }
  })
  return { facts, source, nAddresses }
}

/* ----------------------------------------------------- détail TYPEQU (Bac à sable) */

export interface DetailExplorateurV2 {
  readonly fact: AedarFact
  readonly comparison: AedarComparisonEvidence | null
  readonly contentVersion: string
  readonly referenceContentVersion: string
}

interface LecturesTypequ {
  readonly moyenne: RessourceLue
  readonly distribution: RessourceLue
  readonly reference: Reference | null
}

/**
 * La lecture du TYPEQU sélectionné pour le Bac à sable : par cibles pour une
 * figure à un seul territoire (pas de groupe), ressource filtrée sur `typequ`
 * en entier quand le groupe comparé est actif (la loi lit les membres).
 */
async function lireTypequV2(meta: AedarEquipmentExplorerV2, typequ: string): Promise<LecturesTypequ> {
  const compare = meta.group !== null && meta.group.length > 0
  const focalKey = cleTerritoire(meta.focal.type as TypeTerritoire, meta.focal.id)
  const filtre: FiltreRessource = { typequ }
  if (compare) {
    const [moyenne, distribution, referenceV2] = await Promise.all([
      ressource(RESSOURCE_MOYENNE, filtre),
      ressource(RESSOURCE_DISTRIBUTION, filtre),
      lireReference(),
    ])
    return { moyenne, distribution, reference: referenceV2 }
  }
  const [moyenne, distribution] = await Promise.all([
    ressourcePourCibles(RESSOURCE_MOYENNE, [focalKey], filtre),
    ressourcePourCibles(RESSOURCE_DISTRIBUTION, [focalKey], filtre),
  ])
  return { moyenne, distribution, reference: null }
}

function construireDetailTypequ(
  lectures: LecturesTypequ,
  meta: AedarEquipmentExplorerV2,
  typequ: string,
): DetailExplorateurV2 {
  const { moyenne, distribution, reference } = lectures
  const position = positionFocale(moyenne, meta.focalPosition)
  const positionDistribution = positionFocale(distribution, meta.focalPosition)
  const indexMoyenne = new Map<string, number>()
  moyenne.lignes.forEach((ligne, index) => indexMoyenne.set(
    `${ligne.coordonnees.horizon}|${ligne.coordonnees.mode}`,
    index,
  ))
  const indexDistribution = new Map<string, number>()
  distribution.lignes.forEach((ligne, index) => indexDistribution.set(
    `${ligne.coordonnees.horizon}|${ligne.coordonnees.mode}|${ligne.coordonnees.statistique}`,
    index,
  ))
  const source = sourceDeCellule(moyenne, 0, position)
  let nAddresses = 0
  for (const ligne of moyenne.lignes) {
    if (ligne.type !== 'composantes') continue
    const denominateur = ligne.denominateurs[position]
    if (typeof denominateur === 'number' && Number.isFinite(denominateur) && denominateur > 0) {
      nAddresses = denominateur
      break
    }
  }
  const measures: Record<string, number | null> = {}
  const cells: AedarComparisonCell[] = []
  const groupe = meta.group !== null && meta.group.length > 0 ? meta.group : null
  const ajouterCellule = (
    ressourceLue: RessourceLue,
    ligneIndex: number,
    measure: string,
    propre: number | null,
    positionCellule: number,
  ): void => {
    if (!groupe || !reference) return
    cells.push(celluleComparaison({
      ressourceLue,
      ligneIndex,
      groupe,
      focalPosition: positionCellule,
      reference,
      propre,
      direction: 'plus-est-mieux',
      measure,
      typequ,
      source: sourceDeCellule(ressourceLue, ligneIndex, positionCellule),
    }))
  }

  for (const horizon of HORIZONS) {
    for (const mode of MODES) {
      const ligneIndex = indexMoyenne.get(`${horizon}|${mode}`)
      let valeur: number | null = null
      if (ligneIndex !== undefined) valeur = lireValeurPropre(moyenne, ligneIndex, position).valeur
      const cleMesure = `count_${horizon}_${mode}_mean`
      measures[cleMesure] = valeur
      if (ligneIndex !== undefined) ajouterCellule(moyenne, ligneIndex, cleMesure, valeur, position)
      for (const statistique of STATISTIQUES_DISTRIBUTION) {
        const ligneDistribution = indexDistribution.get(`${horizon}|${mode}|${statistique}`)
        let valeurStat: number | null = null
        if (ligneDistribution !== undefined) {
          valeurStat = lireValeurPropre(distribution, ligneDistribution, positionDistribution).valeur
        }
        const cleStat = `count_${horizon}_${mode}_${statistique}`
        measures[cleStat] = valeurStat
        if (ligneDistribution !== undefined) {
          ajouterCellule(distribution, ligneDistribution, cleStat, valeurStat, positionDistribution)
        }
      }
    }
  }
  const contentVersion = `${moyenne.contentHash}+${distribution.contentHash}`
  const referenceContentVersion = reference?.version ?? meta.referenceVersion
  const fact: AedarFact = {
    ...source,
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
  const comparison: AedarComparisonEvidence | null = groupe && cells.length > 0
    ? {
      label: meta.comparisonLabel ?? meta.scope?.label ?? 'Groupe comparé',
      contentVersion,
      referenceContentVersion,
      cells,
    }
    : null
  return { fact, comparison, contentVersion, referenceContentVersion }
}

/**
 * Charge le TYPEQU sélectionné du Bac à sable depuis la couche v2 et la loi.
 * Utilisé par le composant, et préchauffé à l'acquisition pour le TYPEQU initial
 * (mêmes arguments : la session de la couche sert la seconde demande sans
 * nouvelle requête).
 */
export async function chargerDetailExplorateurV2(
  meta: AedarEquipmentExplorerV2,
  typequ: string,
): Promise<DetailExplorateurV2> {
  const lectures = await lireTypequV2(meta, typequ)
  return construireDetailTypequ(lectures, meta, typequ)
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

export interface OptionsAcquisitionAedarV2 {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly cible: MembreReference
  readonly focalPos: number
  readonly comparaison: ComparaisonMobiliteV2 | null
  readonly territory: TerritoryIdentity
}

function ressourceDeclaree(catalogue: Catalogue, id: string): boolean {
  return catalogue.parId.has(id)
}

async function chargerOptionnelle<T>(promesse: Promise<T>): Promise<T | null> {
  try {
    return await promesse
  } catch (error) {
    if (error instanceof ErreurReferencePerimee) throw error
    return null
  }
}

/**
 * Acquiert les données de la page 1 depuis la couche v2 : synthèses entières,
 * part par cibles du territoire focal, et préchauffage du TYPEQU initial du Bac
 * à sable. Retourne null quand le catalogue ne déclare aucune ressource AEDAR
 * v2 (aucune lecture réseau n'est émise dans ce cas).
 */
export async function acquerirAedarV2(
  options: OptionsAcquisitionAedarV2,
): Promise<DonneesAedarV2 | null> {
  const { reference, catalogue, cible, focalPos, comparaison, territory } = options
  if (!RESSOURCES_AEDAR_V2.some((id) => ressourceDeclaree(catalogue, id))) return null
  const cleFocale = cleTerritoire(cible.type as TypeTerritoire, cible.id)
  const [diversite, volume, part] = await Promise.all([
    ressourceDeclaree(catalogue, RESSOURCE_DIVERSITE)
      ? chargerOptionnelle(ressource(RESSOURCE_DIVERSITE))
      : Promise.resolve(null),
    ressourceDeclaree(catalogue, RESSOURCE_VOLUME)
      ? chargerOptionnelle(ressource(RESSOURCE_VOLUME))
      : Promise.resolve(null),
    ressourceDeclaree(catalogue, RESSOURCE_PART)
      ? chargerOptionnelle(ressourcePourCibles(RESSOURCE_PART, [cleFocale]))
      : Promise.resolve(null),
  ])
  if (!diversite && !volume && !part) return null
  const ressources = new Map<string, RessourceLue>()
  if (diversite) ressources.set(RESSOURCE_DIVERSITE, diversite)
  if (volume) ressources.set(RESSOURCE_VOLUME, volume)
  const resume = construireResume(ressources, reference, focalPos, comparaison, territory)
  let detail: AedarReady | null = null
  let detailSource: SourceAedar | null = null
  if (part) {
    try {
      const faitsPart = construireFaitsPart(part, cible, focalPos)
      detailSource = faitsPart.source
      const token = part.contentHash
      detail = {
        status: 'ready',
        facts: faitsPart.facts,
        contentVersion: token,
        referenceContentVersion: reference.version,
        provenance: { contentVersion: token, sources: [detailSource] },
      }
    } catch {
      detail = null
    }
  }
  const scope = comparaison?.scope ?? null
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
  const explorerMeta: AedarEquipmentExplorerV2 = {
    focal: { type: cible.type, id: cible.id },
    focalPosition: focalPos,
    group: comparaison ? [...comparaison.groupe] : null,
    scope,
    comparisonLabel: comparisonLabelExplorateur,
    referenceVersion: reference.version,
  }
  // Préchaîne le TYPEQU initial par les mêmes arguments que le composant : la
  // seconde demande est servie par la session de la couche sans requête.
  if (ressourceDeclaree(catalogue, RESSOURCE_MOYENNE) && ressourceDeclaree(catalogue, RESSOURCE_DISTRIBUTION)) {
    try {
      await chargerDetailExplorateurV2(explorerMeta, AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU)
    } catch (error) {
      if (error instanceof ErreurReferencePerimee) throw error
      // Le composant porte l'état d'erreur honnête de son TYPEQU sélectionné.
    }
  }
  const sourcesBrutes: SourceAedar[] = []
  if (resume.source) sourcesBrutes.push(resume.source)
  if (detailSource) sourcesBrutes.push(detailSource)
  if (part) {
    sourcesBrutes.push(sourceDeCellule(part, 0, positionFocale(part, focalPos)))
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

/** Vrai si le catalogue v2 déclare au moins une ressource AEDAR (`aedar_*`). */
export function cataloguePorteAedarV2(catalogue: Catalogue): boolean {
  return RESSOURCES_AEDAR_V2.some((id) => ressourceDeclaree(catalogue, id))
}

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
    const explorerRequest: AedarComparisonRequest | null = meta.group !== null && meta.scope
      ? {
        intent: intentionDepuisScope(meta.scope),
        label: meta.comparisonLabel ?? meta.scope.label ?? 'Groupe comparé',
      }
      : null
    return {
      ...section,
      evidence: {
        ...section.evidence,
        v2Aedar: meta,
        comparisonRequest: explorerRequest,
      },
    }
  })
}

/**
 * Remplace la page 1 du Cahier (Accès aux services) par les sections AEDAR v2 et
 * inscrit leurs sources déclarées au registre du Cahier.
 */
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
