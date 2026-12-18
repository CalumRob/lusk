/**
 * Semantic assembly of AEDAR evidence for Mobilité. ThemeContent owns the
 * wording; the renderer lays sections out through the shared Cahier primitives.
 */
import type { AedarFetchResult, AedarTerritorySummary } from './aedarV2Contract'
import { aedarAggregateComparisonCell, aedarComparisonRank } from './aedarV2Contract'
import type { AedarComparisonEvidence, AedarComparisonRequest } from './aedarV2Contract'
import { aedarTimeRampSummary, AEDAR_AGGREGATE_READING_MEASURES, AEDAR_EQUIPMENT_QUANTILE_STATISTICS } from './aedarTimeRampFacts'
import { AEDAR_EQUIPMENT_BUCKET_THRESHOLD, classifyAedarEquipmentTypes } from './aedarEquipmentBuckets'
import { AEDAR_TYPEQU_BPE_YEAR, AEDAR_TYPEQU_REGISTRY } from './aedarTypequRegistry'
import { aedarDiversityLossSection } from './aedarDiversityLossMaps'
import type { AedarDiversityLossMapMetadata } from './aedarDiversityLossMaps'
import type { AedarTimeRampValues } from './aedarTimeRampFacts'
import type { ComparisonRank, TerritoryIdentity } from './territoryFacts'
import { emphasis, link, modeEmphasis, text, territoryLead, territoryTypeLabel } from './themeContent'
import { uniqueSources } from './sourceRegister'
import { formaterNombreFR } from '@/payload/selectors'
import type { AedarAccessSection, AedarCarAccessOverviewSection, AedarDiversityLossSection, AedarEquipmentExplorerSection, AedarEquipmentProfileSection, AedarEvidenceSource, AedarRampMode, AedarTimeRampEvidence, TextBlock } from './themeContent'

/** Blank map slots and the highlighted ramp horizon share the provisional AEDAR15 horizon. */
export const AEDAR_PROTOTYPE_HORIZON_MINUTES = 15

/** Owner title of the equipment-share waffle (dialog, figure and PDF table). */
export function aedarWaffleTitre(horizonMinutes: number = AEDAR_PROTOTYPE_HORIZON_MINUTES): string {
  return `Part des adresses résidentielles situées à ${horizonMinutes} minutes ou moins par mode de transport.`
}
export const AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU = 'B207'

/** Section labels are stable editorial content, shared by the ready and pending skeletons (#769). */
export const AEDAR_CAR_OVERVIEW_SECTION_LABEL = 'L’offre accessible en voiture'
export const AEDAR_ACCESS_SECTION_LABEL = 'La ville du 1/12, du 1/6, du 1/4 et du 1/3 d’heure'
export const AEDAR_EQUIPMENT_PROFILE_SECTION_LABEL = 'Au moins un quart des adresses'
export const AEDAR_EQUIPMENT_EXPLORER_SECTION_LABEL = 'Bac à sable'
export const AEDAR_SUMMARY_UNAVAILABLE_MESSAGE = 'Les données AEDAR ne sont pas disponibles.'
export const AEDAR_DETAIL_UNAVAILABLE_MESSAGE = 'Les détails AEDAR ne sont pas disponibles.'

/**
 * App-owned presentation descriptors (key/label/unit) of the two car-overview
 * readings. The AEDAR producer/API contract declares only measure column names
 * (`count_<horizon>_<mode>_<statistic>`) — no display units — so these
 * descriptors live in this semantic content module, single-sourced and consumed
 * by BOTH the hydrated and the pending builders so pending facts cannot drift
 * (#889 Standards review).
 */
export const AEDAR_CAR_OVERVIEW_SCALAR_READINGS = [
  { key: 'meanDiversity', label: 'Types d’équipements', unit: 'types / adresse' },
  { key: 'meanVolume', label: 'Établissements', unit: 'établissements / adresse' },
] as const

type AedarReady = Extract<AedarFetchResult, { status: 'ready' }>

function sameAedarPublication(left: AedarTerritorySummary, right: AedarTerritorySummary): boolean {
  return left.summaryContentVersion === right.summaryContentVersion
    && left.aedarContentVersion === right.aedarContentVersion
    && left.referenceContentVersion === right.referenceContentVersion
}

/** Explicit single-territory reference evidence behind the comparison lines. */
export interface AedarReferenceEvidence {
  data: AedarTerritorySummary
  territory: { type: string; id: string }
  label: string
}

export interface AedarEquipmentReferenceTarget {
  territory: { type: string; id: string }
  label: string
}

export interface AedarAccessSectionOptions {
  reference?: AedarReferenceEvidence | null
  comparison?: AedarComparisonEvidence | null
  comparisonRequest?: AedarComparisonRequest | null
  comparisonPending?: boolean
  comparisonAccessibleLabel?: string | null
  /** Supplied by the production Mobility cahier when it displays published loss maps. */
  lossMapMetadata?: AedarDiversityLossMapMetadata
}

function compatibleComparison(data: AedarTerritorySummary, options: AedarAccessSectionOptions): AedarComparisonEvidence | null {
  const comparison = options.comparison
  return comparison?.summaryContentVersion === data.summaryContentVersion
    && comparison.aedarContentVersion === data.aedarContentVersion
    && comparison.referenceContentVersion === data.referenceContentVersion
    ? comparison : null
}

/** Group totals and ranks are producer-served registry-wide readings, never client sums. */
function groupTotal(comparison: AedarComparisonEvidence, measure: string): number | null {
  const reading = Object.entries(AEDAR_AGGREGATE_READING_MEASURES).find(([, sourceMeasure]) => sourceMeasure === measure)?.[0]
  const value = reading ? aedarAggregateComparisonCell(comparison, reading)?.group_value : null
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/** The same registry-wide reading's served ordinal; null when the cell is not ranked. */
function groupRank(comparison: AedarComparisonEvidence, measure: string): ComparisonRank | null {
  const reading = Object.entries(AEDAR_AGGREGATE_READING_MEASURES).find(([, sourceMeasure]) => sourceMeasure === measure)?.[0]
  return reading ? aedarComparisonRank(aedarAggregateComparisonCell(comparison, reading)) : null
}

function rampEvidence(
  values: AedarTimeRampValues,
  referenceValues: readonly AedarTimeRampValues[] | null,
  referenceLabel: string | null,
): AedarTimeRampEvidence {
  const referenceRamp = referenceValues?.find((candidate) => candidate.rampKey === values.rampKey
    && Object.values(candidate.territory).some((series) => series.some((value) => value !== null))) ?? null
  const reference: Readonly<Record<AedarRampMode, readonly (number | null)[]>> | null = referenceRamp
    ? {
        car: referenceRamp.territory.car,
        bike_lts4: referenceRamp.territory.bike_lts4,
        bike_lts2: referenceRamp.territory.bike_lts2,
        transit: referenceRamp.territory.transit,
        walk: referenceRamp.territory.walk,
      }
    : null
  return {
    kind: 'aedar-time-ramp',
    rampKey: values.rampKey,
    figureTitle: values.rampKey === 'diversity' ? 'Diversité de l’offre accessible (moyenne par adresse)' : 'Établissements accessibles (moyenne par adresse)',
    xAxis: values.xAxis,
    yAxis: values.yAxis,
    territory: values.territory,
    reference,
    referenceRanks: null,
    referenceLabel: reference ? referenceLabel : null,
    availability: values.availability,
    provenance: values.provenance,
    sourceCoverage: 'complete',
  }
}

/**
 * Build the AEDAR section from validated, complete AEDAR fetches.
 * Fails closed: an error result never reaches this seam (the wrapper keeps the
 * production content and shows the honest unavailable state instead).
 */
const cacheSectionsAedar = new WeakMap<object, Map<string, unknown>>()

function memoSection<T>(owner: object, cle: string, construire: () => T): T {
  let parCle = cacheSectionsAedar.get(owner)
  if (parCle === undefined) {
    parCle = new Map()
    cacheSectionsAedar.set(owner, parCle)
  }
  if (parCle.has(cle)) return parCle.get(cle) as T
  const section = construire()
  parCle.set(cle, section)
  return section
}

const idsObjets = new WeakMap<object, number>()
let prochainIdObjet = 1

function idObjet(valeur: object | null | undefined): string {
  if (valeur === null || valeur === undefined) return '-'
  let id = idsObjets.get(valeur)
  if (id === undefined) {
    id = prochainIdObjet
    prochainIdObjet += 1
    idsObjets.set(valeur, id)
  }
  return String(id)
}

function cleOptionsAedar(
  territory: Pick<TerritoryIdentity, 'type' | 'code' | 'name'>,
  options: AedarAccessSectionOptions,
): string {
  return [
    territory.type, territory.code, territory.name,
    options.reference?.label ?? '', options.reference?.territory.type ?? '', options.reference?.territory.id ?? '',
    idObjet(options.reference?.data), idObjet(options.comparison), idObjet(options.comparisonRequest),
    options.comparisonRequest?.intent.kind ?? '', options.comparisonRequest?.label ?? '',
    options.comparisonPending ? '1' : '0', options.comparisonAccessibleLabel ?? '',
  ].join('|')
}

export function aedarAccessSection(
  data: AedarTerritorySummary,
  territory: TerritoryIdentity,
  options: AedarAccessSectionOptions = {},
): AedarAccessSection {
  return memoSection(data, `access|${cleOptionsAedar(territory, options)}`, () =>
    construireAedarAccessSection(data, territory, options))
}

function construireAedarAccessSection(
  data: AedarTerritorySummary,
  territory: TerritoryIdentity,
  options: AedarAccessSectionOptions,
): AedarAccessSection {
  const values = aedarTimeRampSummary(data)
  const candidate = options.reference
  const source = data.provenance.sources[0]
  const referenceSource = candidate?.data.provenance.sources[0]
  const reference = candidate && source && referenceSource && sameAedarPublication(candidate.data, data)
    && (['source_id', 'vintage_id', 'reference_date', 'publication_date'] as const)
      .every((key) => source[key] === referenceSource[key])
    ? candidate : null
  const referenceValues = reference
    ? aedarTimeRampSummary(reference.data)
    : null
  const comparison = compatibleComparison(data, options)
  const referenceLabel = comparison?.label ?? (reference ? `Moyenne de ${reference.label}` : null)
  const ramps = values.map((ramp) => {
    const evidence = rampEvidence(ramp, referenceValues, referenceLabel)
    if (!comparison) return evidence
    const statistic = ramp.rampKey === 'diversity' ? 'share' : 'mean'
    const reference = Object.fromEntries(Object.keys(ramp.territory).map((mode) => [mode,
      ramp.xAxis.values.map((horizon) => groupTotal(comparison, `count_${horizon}_${mode}_${statistic}`)),
    ])) as unknown as Record<AedarRampMode, readonly (number | null)[]>
    const referenceRanks = Object.fromEntries(Object.keys(ramp.territory).map((mode) => [mode,
      ramp.xAxis.values.map((horizon) => groupRank(comparison, `count_${horizon}_${mode}_${statistic}`)),
    ])) as unknown as Record<AedarRampMode, readonly (ComparisonRank | null)[]>
    return { ...evidence, reference, referenceRanks, referenceLabel }
  })
  const diversity = ramps.find((ramp) => ramp.rampKey === 'diversity')
  const horizonIndex = diversity?.xAxis.values.indexOf(AEDAR_PROTOTYPE_HORIZON_MINUTES) ?? -1
  const carDiversity = horizonIndex >= 0 ? diversity?.territory.car[horizonIndex] : null
  const walkDiversity = horizonIndex >= 0 ? diversity?.territory.walk[horizonIndex] : null
  const diversityGapValue = carDiversity !== null && carDiversity !== undefined && walkDiversity !== null && walkDiversity !== undefined
    ? carDiversity - walkDiversity
    : null
  const diversityGapProse = diversityGapValue === null ? null : [
    text(`de types d’équipements de ${diversityGapValue >= 0 ? 'moins' : 'plus'} accessibles `),
    emphasis('à pied', 'foot'),
    text(' qu’en '),
    emphasis('voiture', 'car'),
    text(` dans ${territoryTypeLabel(territory)} en ${AEDAR_PROTOTYPE_HORIZON_MINUTES} min`),
  ]
  const availability = ramps.every((ramp) => ramp.availability === 'complete') ? 'complete' as const : 'incomplete' as const
  const provenance = data.provenance.sources.map((source) => source.source_id)
  return {
    key: 'aedar-access',
    label: AEDAR_ACCESS_SECTION_LABEL,
    availability,
    indicators: [],
    evidence: {
      kind: 'aedar-access',
      territory: { code: territory.code, name: territory.name },
      horizonMinutes: AEDAR_PROTOTYPE_HORIZON_MINUTES,
      mapFigureTitle: [
        text('Quelle diversité de l’offre est accessible en '),
        emphasis('15 minutes'),
        text(' depuis les adresses résidentielles ?'),
      ],
      ramps,
      comparisonLabel: referenceLabel && ramps.some((ramp) => ramp.reference !== null)
        ? referenceLabel : null,
      sectionProse: [[
        text(`La diversité décrit le nombre de différents types d'équipements (catégories BPE) accessibles sur un total de ${AEDAR_TYPEQU_REGISTRY.length} catégories recensées. Le nombre d’établissements ci-dessous décrit le volume de l’offre, y compris plusieurs établissements d’un même type. Les deux variables sont ici présentées pour chaque mode (sélectionnable via la légende) aux horizons de 5, 10, 15 et 20 minutes pour élucider l'importance que peuvent avoir les temps de trajet dans l'accessibilité des différents modes.`),
      ]],
      diversityGap: {
        horizonMinutes: AEDAR_PROTOTYPE_HORIZON_MINUTES,
        territoryLead: territoryLead(territory, false),
        value: diversityGapValue,
        prose: diversityGapProse,
      },
      sources: aedarEvidenceSources(data),
      availability,
      provenance,
    },
    provenance: [...provenance],
    lecture: null,
    explorationTargets: [],
  }
}

const cacheSourcesEvidence = new WeakMap<object, AedarEvidenceSource[]>()

function aedarEvidenceSources(data: AedarReady | AedarTerritorySummary): AedarEvidenceSource[] {
  const existantes = cacheSourcesEvidence.get(data)
  if (existantes) return existantes
  // Same shared source line as every other cahier figure: the descriptor's
  // attribution as written, the vintage edition, licence and url. No second
  // credit format and no internal code name. Credit EVERY source read, deduped
  // through the same shared identity as other figures.
  const contentVersion = 'facts' in data ? data.contentVersion : data.aedarContentVersion
  const mapped = data.provenance.sources.map((source) => ({
    label: source.attribution || 'Source',
    version: source.vintage_id,
    url: source.source_url,
    credit: source.licence ?? null,
    // #1021 - the native source-record identity, licence and clocks are carried
    // additively; display copy above stays untouched.
    sourceId: source.source_id,
    licence: source.licence,
    referenceDate: source.reference_date,
    publicationDate: source.publication_date,
    contentVersion,
    referenceContentVersion: data.referenceContentVersion,
  }))
  const uniques = uniqueSources(mapped)
  cacheSourcesEvidence.set(data, uniques)
  return uniques
}

/** Read the producer-published 15-minute means; the app never rebuilds them from TYPEQU facts. */
function carAccessMeans(data: AedarTerritorySummary) {
  const readingByMeasure = new Map(data.readings.map((reading) => [reading.measure, reading]))
  const keyBySourceMeasure = new Map(Object.entries(AEDAR_AGGREGATE_READING_MEASURES).map(([key, source]) => [source, key]))
  const valueFor = (sourceMeasure: string): number | null => {
    const reading = readingByMeasure.get(keyBySourceMeasure.get(sourceMeasure) ?? '')
    return reading?.status === 'measured' && typeof reading.value === 'number' && Number.isFinite(reading.value)
      ? reading.value : null
  }
  const first = data.readings[0]
  return {
    meanDiversity: valueFor('count_15_car_share'),
    meanVolume: valueFor('count_15_car_mean'),
    nAddresses: first?.n_addresses !== null && first?.n_addresses !== undefined && first.n_addresses > 0
      ? first.n_addresses : null,
    // Credit every source of the cells read (deduped), same shared path as other figures.
    sources: aedarEvidenceSources(data),
  }
}

/**
 * Car-overview copy shared by the ready and the pending skeleton (#769): the
 * wording is static editorial content; only the address count and the source
 * link wait for the aggregate read (null keeps the prose grammatical and never
 * fabricates a number).
 */
function carOverviewUnitIntroduction(
  territory: TerritoryIdentity,
  nAddresses: number | null,
  sourceUrl: string | null,
): readonly TextBlock[] {
  return [
    [
      text(`Cette page présente l’accès aux équipements issus de la Base permanente des équipements (BPE ${AEDAR_TYPEQU_BPE_YEAR}, INSEE) selon le mode de déplacement depuis les adresses résidentielles de la Base de données nationale des bâtiments (BDNB${nAddresses !== null ? `, ${formaterNombreFR(nAddresses, 0)} adresses résidentielles ${territoryLead(territory, false)}` : ''}). Elle s’appuie sur les jeux de données `),
      ...(sourceUrl ? [link('AEDAR', sourceUrl)] : [text('AEDAR')]),
      text('.'),
    ],
    [
      text('Elle positionne le territoire en termes d’accès. Cet accès est différencié en fonction de sa répartition spatiale, des inégalités potentielles qu’il implique, du temps de trajet autorisé pour accéder aux équipements (5, 10, 15 ou 20 minutes), de la catégorie d’équipement BPE (dont la liste exhaustive accompagnée de descriptions est téléchargeable '),
      link('à ce lien', 'https://www.insee.fr/fr/metadonnees/source/serie/s1161'),
      text('), et du mode de transport.'),
    ],
    [
      text('Les modes de transport suivants y sont différenciés : '),
      modeEmphasis('Marche', 'walk'), text(', '),
      modeEmphasis('Transports en commun', 'transit'), text(', '),
      modeEmphasis('Vélo LTS 2', 'bike_lts2'), text(' (averse au risque), '),
      modeEmphasis('Vélo LTS 4', 'bike_lts4'), text(' (tolérant au risque), '),
      modeEmphasis('Voiture', 'car'), text('.'),
    ],
  ]
}

function carOverviewProse(horizonMinutes: number): readonly TextBlock[] {
  return [[
    text(`La diversité décrit le nombre de différents types d’équipements (catégories BPE) accessibles sur un total de ${AEDAR_TYPEQU_REGISTRY.length} catégories recensées. Ici, elle est définie sur la base de trajets de ${horizonMinutes} minutes. Les carreaux de la carte sont colorés en fonction de la diversité médiane des adresses qu’ils couvrent.`),
  ], [
    text('Le nombre d’établissements ci-dessous décrit le volume de l’offre, y compris plusieurs établissements d’un même type. Ces moyennes incluent les adresses sans accès. Pour une sélection, la moyenne du groupe est pondérée par le nombre d’adresses résidentielles de chaque territoire ; les courbes suivent cette règle cellule par cellule.'),
  ]]
}

/** Shared overview presentation, consumed by the ready and pending builders alike (#889 review). */
function carOverviewMapFigureTitle(horizonMinutes: number): TextBlock {
  return [text(`Diversité de l’offre accessible en voiture en ${horizonMinutes} minutes`)]
}

function carOverviewScalarFigureTitle(horizonMinutes: number): string {
  return `En voiture en ${horizonMinutes} minutes (moyenne par adresse)`
}

/** Display producer-published address means; the app never rebuilds them from TYPEQU or address files. */
export function aedarCarAccessOverviewSection(
  data: AedarTerritorySummary,
  territory: TerritoryIdentity,
  options: AedarAccessSectionOptions = {},
): AedarCarAccessOverviewSection {
  return memoSection(data, `overview|${cleOptionsAedar(territory, options)}`, () =>
    construireAedarCarAccessOverviewSection(data, territory, options))
}

function construireAedarCarAccessOverviewSection(
  data: AedarTerritorySummary,
  territory: TerritoryIdentity,
  options: AedarAccessSectionOptions,
): AedarCarAccessOverviewSection {
  const horizonMinutes = AEDAR_PROTOTYPE_HORIZON_MINUTES
  const means = carAccessMeans(data)
  const { meanDiversity, meanVolume, nAddresses } = means
  const reference = options.reference
  const source = data.provenance.sources[0]
  const referenceSource = reference?.data.provenance.sources[0]
  const sameSourceClock = source && referenceSource
    && (['source_id', 'vintage_id', 'reference_date', 'publication_date'] as const)
      .every((key) => source[key] === referenceSource[key])
  const referenceMeans = reference && sameSourceClock && sameAedarPublication(reference.data, data)
    ? carAccessMeans(reference.data)
    : null
  const comparison = compatibleComparison(data, options)
  const scalars = AEDAR_CAR_OVERVIEW_SCALAR_READINGS.map((reading) => {
    const value = means[reading.key]
    const referenceValue = comparison ? groupTotal(comparison, `count_${horizonMinutes}_car_${reading.key === 'meanDiversity' ? 'share' : 'mean'}`)
      : referenceMeans?.[reading.key] ?? null
    return {
      ...reading, value,
      rank: comparison && options.comparisonRequest
        ? aedarAggregateComparisonCell(comparison, reading.key)?.rank ?? null : null,
      rankSize: comparison && options.comparisonRequest
        ? aedarAggregateComparisonCell(comparison, reading.key)?.rank_size ?? null : null,
      rankTies: comparison && options.comparisonRequest
        ? aedarAggregateComparisonCell(comparison, reading.key)?.rank_ties ?? null : null,
      rankDirection: comparison && options.comparisonRequest
        ? aedarAggregateComparisonCell(comparison, reading.key)?.direction ?? null : null,
      rankUnavailableLabel: null,
      // Keep an explicit mark inside every scalar while a requested group is
      // pending, rejected, or simply has no comparable published cell.
      comparisonUnavailableLabel: (options.comparisonRequest || reference || comparison || options.comparisonPending) && referenceValue === null
        ? 'Groupe comparé : Indisponible' : null,
      comparisonAccessibleLabel: options.comparisonRequest?.intent.kind === 'selected_comparison'
        ? options.comparisonRequest.label
        : reference ? `Moyenne de ${reference.label}` : options.comparisonAccessibleLabel ?? options.comparisonRequest?.label ?? null,
      reference: comparison && value !== null && referenceValue !== null ? {
        kind: 'selection-mean' as const, label: comparison.label, value: referenceValue, unit: reading.unit,
      } : reference && value !== null && referenceValue !== null ? {
        kind: 'territory-mean' as const,
        territory: { ...reference.territory, name: reference.label },
        label: `Moyenne — ${reference.label}`, value: referenceValue, unit: reading.unit,
      } : null,
    }
  })
  const availability = meanDiversity !== null && meanVolume !== null ? 'complete' as const : 'incomplete' as const
  return {
    key: 'aedar-car-overview', label: AEDAR_CAR_OVERVIEW_SECTION_LABEL, availability,
    indicators: [], lecture: null, explorationTargets: [],
    provenance: data.provenance.sources.map((source) => source.source_id),
    evidence: {
      kind: 'aedar-car-overview', territory: { type: territory.type, code: territory.code, name: territory.name },
      horizonMinutes, mapModes: ['car'],
      mapFigureTitle: carOverviewMapFigureTitle(horizonMinutes),
      meanDiversity, meanVolume, nAddresses, scalars,
      scalarFigureTitle: carOverviewScalarFigureTitle(horizonMinutes),
      comparisonLabel: scalars.some((scalar) => scalar.reference !== null)
        ? comparison?.label ?? (reference ? `Moyenne de ${reference.label}` : null) : null,
      unitIntroduction: carOverviewUnitIntroduction(territory, nAddresses, source?.source_url ?? null),
      availability, sources: means.sources,
      prose: carOverviewProse(horizonMinutes),
    },
  }
}

/**
 * #769 pending counterpart of the car overview: same label, prose and blank
 * map slot (fixed geometry). Pending roles reserve their own presentation, but
 * every numeric reading and provenance stays unknown. Never a fabricated fact.
 */
export function aedarPendingCarAccessOverviewSection(territory: TerritoryIdentity,
  options: { sourcePending?: boolean; comparisonPending?: boolean } = {},
): AedarCarAccessOverviewSection {
  const horizonMinutes = AEDAR_PROTOTYPE_HORIZON_MINUTES
  return {
    key: 'aedar-car-overview', label: AEDAR_CAR_OVERVIEW_SECTION_LABEL, availability: 'incomplete',
    indicators: [], lecture: null, explorationTargets: [],
    provenance: [],
    evidence: {
      kind: 'aedar-car-overview', territory: { type: territory.type, code: territory.code, name: territory.name },
      horizonMinutes, mapModes: ['car'],
      mapFigureTitle: carOverviewMapFigureTitle(horizonMinutes),
      meanDiversity: null, meanVolume: null, nAddresses: null,
      sourcePending: options.sourcePending,
      scalars: AEDAR_CAR_OVERVIEW_SCALAR_READINGS.map((reading) => ({ ...reading, value: null, reference: null,
        comparisonPending: options.comparisonPending })),
      scalarFigureTitle: carOverviewScalarFigureTitle(horizonMinutes),
      comparisonLabel: null,
      unitIntroduction: carOverviewUnitIntroduction(territory, null, null),
      availability: 'incomplete', sources: [],
      prose: carOverviewProse(horizonMinutes),
    },
  }
}

/** The ordered access profile is a distinct section, not another figure in the access/ramp section. */
export function aedarEquipmentProfileSection(data: AedarReady): AedarEquipmentProfileSection {
  return memoSection(data, 'profile', () => construireAedarEquipmentProfileSection(data))
}

function construireAedarEquipmentProfileSection(data: AedarReady): AedarEquipmentProfileSection {
  const availability = classifyAedarEquipmentTypes(data.facts, {
    horizonMinutes: AEDAR_PROTOTYPE_HORIZON_MINUTES,
  }).status
  return {
    key: 'aedar-equipment-profile',
    label: AEDAR_EQUIPMENT_PROFILE_SECTION_LABEL,
    availability,
    indicators: [],
    evidence: {
      kind: 'aedar-equipment-profile',
      facts: data.facts,
      threshold: AEDAR_EQUIPMENT_BUCKET_THRESHOLD,
      initialHorizonMinutes: AEDAR_PROTOTYPE_HORIZON_MINUTES,
      figureTitle: aedarWaffleTitre(),
      sources: aedarEvidenceSources(data),
      prose: [[
        text('Chaque case représente un type BPE, classé une seule fois selon le mode le plus lent qui donne accès à au moins '),
        emphasis(`${Math.round(AEDAR_EQUIPMENT_BUCKET_THRESHOLD * 100)}%`, 'neutral'),
        text(' des adresses : à pied, '), modeEmphasis('transports en commun', 'transit'),
        text(', '), modeEmphasis('vélo LTS2', 'bike_lts2'), text(', '),
        modeEmphasis('vélo LTS4', 'bike_lts4'), text(', puis '),
        modeEmphasis('voiture', 'car'),
        text('. L’horizon de temps est sélectionnable. « Inaccessible » signifie qu’aucun des modes n’atteint le seuil de 25% des adresses.'),
      ], [
        text('Les '), modeEmphasis('transports en commun', 'transit'), text(' incluent la '), modeEmphasis('marche', 'walk'), text('.'),
      ], [
        text('Sélectionnez une case, un mode de transport ou le bouton « parcourir les équipements » pour voir les statistiques détaillées.'),
      ]],
    },
    provenance: data.provenance.sources.map((source) => source.source_id),
    lecture: null,
    explorationTargets: [],
  }
}

export function aedarEquipmentExplorerSection(data: AedarReady, options: AedarAccessSectionOptions = {}): AedarEquipmentExplorerSection {
  const cle = [
    'explorer', options.reference?.label ?? '', options.reference?.territory.type ?? '',
    options.reference?.territory.id ?? '', idObjet(options.reference?.data),
    idObjet(options.comparison), idObjet(options.comparisonRequest),
    options.comparisonRequest?.intent.kind ?? '',
    options.comparisonRequest?.label ?? '', options.comparisonPending ? '1' : '0',
  ].join('|')
  return memoSection(data, cle, () => construireAedarEquipmentExplorerSection(data, options))
}

function construireAedarEquipmentExplorerSection(
  data: AedarReady,
  options: AedarAccessSectionOptions,
): AedarEquipmentExplorerSection {
  const source = data.provenance.sources[0]
  const summarySource = options.reference?.data.provenance.sources[0]
  const reference = options.reference && data.contentVersion === options.reference.data.aedarContentVersion
    && data.referenceContentVersion === options.reference.data.referenceContentVersion && source && summarySource
    && (['source_id', 'vintage_id', 'reference_date', 'publication_date'] as const)
      .every((key) => source[key] === summarySource[key])
    ? { territory: options.reference.territory, label: options.reference.label } : null
  return {
    key: 'aedar-equipment-explorer',
    label: AEDAR_EQUIPMENT_EXPLORER_SECTION_LABEL,
    availability: 'complete',
    indicators: [],
    evidence: {
      kind: 'aedar-equipment-explorer',
      // The top-level comparison uses summary clocks; TYPEQU detail comparisons
      // are acquired by the explorer against the typed facts clocks below.
      comparison: null,
      comparisonRequest: options.comparisonRequest,
      reference,
      contentVersion: data.contentVersion,
      referenceContentVersion: data.referenceContentVersion,
      facts: data.facts,
      initialTypequ: AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU,
      initialHorizonMinutes: AEDAR_PROTOTYPE_HORIZON_MINUTES,
      introduction: [[
        text('Vous pouvez ici explorer chaque catégorie BPE individuellement pour en visualiser, pour chaque mode de transport (sélectionnable), la distribution temporelle.'),
      ], [
        text('Vous pouvez aussi sélectionner un horizon temporel et visualiser les inégalités d’accès entre les adresses les mieux loties et les moins bien loties.'),
      ]],
      volumeFigureTitle: 'Établissements accessibles (moyenne par adresse)',
      volumeYAxisTitle: 'Volume de l’offre',
      distributionFigureTitle: 'Distribution des établissements accessibles par décile',
      distributionStatistics: AEDAR_EQUIPMENT_QUANTILE_STATISTICS,
      distributionAxisTitle: 'Décile',
      distributionYAxisTitle: 'Nombre d’établissements',
      /** Stable display noun for the count measures (the producer declares no unit). */
      distributionValueUnit: 'établissement',
      distributionDescription: 'Les barres montrent les seuils publiés : minimum, déciles et maximum.',
      distributionUnavailableDescription: 'Distribution indisponible pour ce type d’équipement et cet horizon.',
      sources: aedarEvidenceSources(data),
    },
    provenance: data.provenance.sources.map((source) => source.source_id),
    lecture: null,
    explorationTargets: [],
  }
}

const cacheDiversityLoss = new WeakMap<object, WeakMap<object, AedarDiversityLossSection>>()

function diversityLossMemoisee(
  metadata: AedarDiversityLossMapMetadata,
  owner: object,
  territory: TerritoryIdentity,
  sources: AedarEvidenceSource[],
): AedarDiversityLossSection {
  let parProprietaire = cacheDiversityLoss.get(metadata)
  if (parProprietaire === undefined) {
    parProprietaire = new WeakMap()
    cacheDiversityLoss.set(metadata, parProprietaire)
  }
  const existante = parProprietaire.get(owner)
  if (existante !== undefined) return existante
  const section = aedarDiversityLossSection(metadata, territory, sources)
  parProprietaire.set(owner, section)
  return section
}

type AedarPrototypeSectionsWithoutLoss = [AedarCarAccessOverviewSection, AedarAccessSection, AedarEquipmentProfileSection, AedarEquipmentExplorerSection]
type AedarPrototypeSectionsWithLoss = [AedarCarAccessOverviewSection, AedarDiversityLossSection, AedarAccessSection, AedarEquipmentProfileSection, AedarEquipmentExplorerSection]

export function aedarPrototypeSections(
  summary: AedarTerritorySummary | null,
  detail: AedarReady | null,
  territory: TerritoryIdentity,
  options: AedarAccessSectionOptions & { lossMapMetadata: AedarDiversityLossMapMetadata },
): AedarPrototypeSectionsWithLoss
export function aedarPrototypeSections(
  summary: AedarTerritorySummary | null,
  detail: AedarReady | null,
  territory: TerritoryIdentity,
  options?: Omit<AedarAccessSectionOptions, 'lossMapMetadata'>,
): AedarPrototypeSectionsWithoutLoss
export function aedarPrototypeSections(
  summary: AedarTerritorySummary | null,
  detail: AedarReady | null,
  territory: TerritoryIdentity,
  options: AedarAccessSectionOptions = {},
): AedarPrototypeSectionsWithoutLoss | AedarPrototypeSectionsWithLoss {
  const carOverview = summary
    ? aedarCarAccessOverviewSection(summary, territory, options)
    : aedarPendingCarAccessOverviewSection(territory)
  const access: AedarAccessSection = summary ? aedarAccessSection(summary, territory, options) : {
    key: 'aedar-access', label: AEDAR_ACCESS_SECTION_LABEL, availability: 'incomplete' as const,
    indicators: [], evidence: null, provenance: [], lecture: null, explorationTargets: [],
  }
  const equipmentProfile: AedarEquipmentProfileSection = detail ? aedarEquipmentProfileSection(detail) : {
    key: 'aedar-equipment-profile', label: AEDAR_EQUIPMENT_PROFILE_SECTION_LABEL, availability: 'incomplete' as const,
    indicators: [], evidence: null, provenance: [], lecture: null, explorationTargets: [],
  }
  const equipmentExplorer: AedarEquipmentExplorerSection = detail ? aedarEquipmentExplorerSection(detail, options) : {
    key: 'aedar-equipment-explorer', label: AEDAR_EQUIPMENT_EXPLORER_SECTION_LABEL, availability: 'incomplete' as const,
    indicators: [], evidence: null, provenance: [], lecture: null, explorationTargets: [],
  }
  if (options.lossMapMetadata) {
    const diversity = diversityLossMemoisee(
      options.lossMapMetadata,
      summary ?? detail ?? territory,
      territory,
      summary ? aedarEvidenceSources(summary) : detail ? aedarEvidenceSources(detail) : [],
    )
    return [carOverview, diversity, access, equipmentProfile, equipmentExplorer]
  }
  return [carOverview, access, equipmentProfile, equipmentExplorer]
}

/**
 * #769 — pending skeleton of the production AEDAR surface, in the EXACT order
 * of `aedarPrototypeSections`: the published loss maps stay mounted at their
 * final position and every numeric section keeps its label as an honest
 * placeholder (evidence null -> the renderer's « Chargement des données
 * AEDAR… » state), so resolving the aggregates replaces content in place
 * instead of inserting prose/sections above the reader's current position.
 */
export function aedarPendingPrototypeSections(
  territory: TerritoryIdentity,
  options: { lossMapMetadata: AedarDiversityLossMapMetadata; sourcePending?: boolean; comparisonPending?: boolean },
): AedarPrototypeSectionsWithLoss {
  return [
    aedarPendingCarAccessOverviewSection(territory, options),
    aedarDiversityLossSection(options.lossMapMetadata, territory),
    {
      key: 'aedar-access', label: AEDAR_ACCESS_SECTION_LABEL, availability: 'incomplete',
      indicators: [], evidence: null, provenance: [], lecture: null, explorationTargets: [],
    },
    {
      key: 'aedar-equipment-profile', label: AEDAR_EQUIPMENT_PROFILE_SECTION_LABEL, availability: 'incomplete',
      indicators: [], evidence: null, provenance: [], lecture: null, explorationTargets: [],
    },
    {
      key: 'aedar-equipment-explorer', label: AEDAR_EQUIPMENT_EXPLORER_SECTION_LABEL, availability: 'incomplete',
      indicators: [], evidence: null, provenance: [], lecture: null, explorationTargets: [],
    },
  ]
}
