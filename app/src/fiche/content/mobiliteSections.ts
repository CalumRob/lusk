import { comparisonScopeLabel } from './comparisonScopeLabel'
import { LIBELLES_STATISTIQUE_REFERENCE, MOBILITE_RESEAU_MODE_LABELS, libelleStatistiqueReference } from './territoryFacts'
import type {
  ComparisonReference,
  FactAvailability,
  FactComparison,
  FactProvenance,
  NumericFact,
  SelectedTrajectoryComparison,
  StatistiqueReference,
  TerritoryFacts,
  TerritoryIdentity,
} from './territoryFacts'
import type { ThemeMetadata, TrajectoryMetadata } from '@/payload/types'
import { declaredSourcesFor, uniqueSources } from './sourceRegister'
import type {
  ContentFact,
  ContentIndicator,
  ContentSource,
  ComparisonTrajectoryContent,
  ExplorationTarget,
  MobiliteBarCategoryEvidence,
  MobiliteBarSegmentEvidence,
  MobiliteBarsFigureEvidence,
  MobiliteNetworksSection,
  MobilitePairedColumnEvidence,
  MobiliteRaccordementEvidence,
  MobiliteRaccordementSection,
  MobiliteRatioEvidence,
  MobiliteShareEvidence,
  MobiliteShareSection,
  MobiliteStationnementRavitaillementSection,
  MobiliteTrajectoryAxis,
  TextBlock,
  TextSegment,
} from './themeContent'

/**
 * Mobilité section builders (#954).
 *
 * The builders own the section anatomy and editorial copy. Every plotted value,
 * comparison reference, unit, producer identity and millésime still comes from
 * the published facts and the producer metadata; nothing numeric is copied here.
 */

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  reseaux_par_habitant: 'Longueur du réseau par habitant',
  places_stationnement_velo_1000: 'Places de stationnement vélo pour 1 000 hab.',
  places_stationnement_voiture_1000: 'Places de stationnement voiture pour 1 000 hab.',
  stationnement_velo_par_voiture: 'Places de stationnement vélo pour 1 place voiture',
  bornes_recharge: 'Bornes de recharge pour véhicules électriques',
  bornes_recharge_1000: 'Bornes de recharge pour 1 000 hab.',
  stations_service: 'Stations-service',
  stations_service_1000: 'Stations-service pour 1 000 hab.',
  bornes_ev_par_station_service: 'Bornes de recharge par station-service',
}

const DETAIL_LABELS: Readonly<Record<string, string>> = {
  'reseaux_par_habitant:t_km_1000': 'Longueur — à pied',
  'reseaux_par_habitant:b_km_1000': 'Longueur — à vélo',
  'reseaux_par_habitant:c_km_1000': 'Longueur — en voiture',
  'reseaux:t_longueur': 'Longueur brute — à pied',
  'reseaux:b_longueur': 'Longueur brute — à vélo',
  'reseaux:c_longueur': 'Longueur brute — en voiture',
  'offre_cyclable:protege_km_1000': 'Protégé',
  'offre_cyclable:partage_km_1000': 'Partagé',
}

/**
 * #1305 — the indicator keys each Page section declares, in show order. They
 * drive both its loaded indicators and its declared sources, so the Sources
 * page can list them before any value arrives.
 */
const NETWORKS_INDICATOR_KEYS = ['reseaux_par_habitant', 'offre_cyclable', 'reseaux'] as const
const STATIONNEMENT_RAVITAILLEMENT_INDICATOR_KEYS = [
  'places_stationnement_velo_1000',
  'places_stationnement_voiture_1000',
  'stationnement_velo_par_voiture',
  'bornes_recharge',
  'bornes_recharge_1000',
  'stations_service',
  'stations_service_1000',
  'bornes_ev_par_station_service',
] as const
const SHARE_INDICATOR_KEYS = ['offre_tc'] as const
const RACCORDEMENT_INDICATOR_KEYS = ['raccordement_courbe', 'raccordement_tc'] as const

function text(value: string): TextSegment {
  return { kind: 'text', value }
}

function formatNumber(value: number, maximumFractionDigits = 1): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits }).format(value)
}

function numericValue(fact: NumericFact): number | null {
  return fact.availability === 'complete' && fact.value !== null && Number.isFinite(fact.value)
    ? fact.value
    : null
}

function hasValue(fact: NumericFact): boolean {
  return fact.availability !== 'absent'
}

function complete(fact: NumericFact): fact is NumericFact & { value: number } {
  return fact.availability === 'complete' && fact.value !== null
}

function absentFact(key: string, unit: string, detail: string | null = null): NumericFact {
  return {
    key,
    detail,
    label: null,
    value: null,
    unit,
    availability: 'absent',
    provenance: null,
    comparison: null,
    comparisonBasis: 'territory-median',
    reason: null,
  }
}

function indicatorFor(facts: TerritoryFacts, key: string): NumericFact | null {
  return facts.mobility.indicators.find((fact) => fact.key === key) ?? null
}

function detailFactFor(
  facts: TerritoryFacts,
  key: string,
  detail: string,
  unit: string,
  metadata?: ThemeMetadata,
): NumericFact {
  const fact = facts.mobility.indicators.find(
    (candidate) => candidate.key === key && candidate.detail === detail,
  )
  if (!fact) return absentFact(key, unit, detail)
  return {
    ...fact,
    detailLabel:
      fact.detailLabel
      ?? metadata?.detail_labels?.[key]?.[detail]
      ?? DETAIL_LABELS[`${key}:${detail}`]
      ?? detail,
  }
}

function contentFact(fact: NumericFact, fallbackLabel: string): ContentFact {
  return { fact, label: fact.label ?? fallbackLabel }
}

function contentDetailFact(
  facts: TerritoryFacts,
  key: string,
  detail: string,
  unit: string,
  metadata?: ThemeMetadata,
): ContentFact {
  const fact = detailFactFor(facts, key, detail, unit, metadata)
  return {
    fact,
    label: fact.detailLabel ?? fact.label ?? DETAIL_LABELS[`${key}:${detail}`] ?? detail,
  }
}

function contentIndicatorFact(
  facts: TerritoryFacts,
  key: string,
  unit: string,
  label: string,
  metadata?: ThemeMetadata,
): ContentFact {
  const fact = indicatorFor(facts, key) ?? absentFact(key, unit)
  return contentFact(
    { ...fact, label: fact.label ?? metadata?.indicator_labels?.[key] ?? label },
    label,
  )
}

function sourceFrom(provenance: FactProvenance | null, metadata?: ThemeMetadata): ContentSource | null {
  if (!provenance) return null
  const record = provenance.sourceId ? metadata?.source_records?.[provenance.sourceId] : undefined
  const displayVersion = compactStampVersion(provenance.version, provenance.referenceDate)
  return {
    id: provenance.sourceId ?? '',
    source: record?.publisher ?? provenance.source,
    version: provenance.version,
    referenceDate: provenance.referenceDate,
    publicationDate: provenance.publicationDate,
    ...(displayVersion === provenance.version ? {} : { displayVersion }),
    url: record?.url ?? provenance.url ?? null,
    licence: record?.licence ?? provenance.licence ?? null,
  }
}

const ISO_PERIOD = /^\d{4}-\d{2}(?:-\d{2})?$/u
const ISO_DAY = /^(\d{4}-\d{2})-\d{2}$/u

/**
 * #1006 — compact source-stamp precision. A period-shaped served version is
 * already the published millésime and is shown verbatim (a month, a year, a
 * multi-year window). An opaque dataset token says nothing to a reader, so the
 * compact stamp states the month of the source's actual reference clock
 * instead. The factual version and both dates are never rewritten: only this
 * display precision is derived, and it is derived from the served clock.
 */
export function compactStampVersion(version: string, referenceDate: string | null): string {
  if (ISO_PERIOD.test(version)) return version.slice(0, 7)
  if (/\d{4}/u.test(version)) return version
  const month = referenceDate ? ISO_DAY.exec(referenceDate)?.[1] : null
  return month ?? version
}

/** Toutes les provenances servies pour une cellule (sa lignée complète, pas la seule première). */
function provenancesDeFact(
  fact: Pick<NumericFact, 'provenance' | 'sourceLineage'>,
): readonly FactProvenance[] {
  if (fact.sourceLineage && fact.sourceLineage.length > 0) return fact.sourceLineage
  return fact.provenance ? [fact.provenance] : []
}

function sourcesFor(values: readonly ContentFact[], metadata?: ThemeMetadata): ContentSource[] {
  const sources: ContentSource[] = []
  for (const value of values) {
    for (const provenance of provenancesDeFact(value.fact)) {
      const source = sourceFrom(provenance, metadata)
      if (source) sources.push(source)
    }
  }
  return uniqueSources(sources)
}

/**
 * v2 declared sources: when the producer theme metadata is gone (#1507), the
 * facts of the declared resources carry their descriptor source sets. They
 * are listed before/without any value arriving.
 */
function declaredSourcesOrFacts(
  keys: readonly string[],
  metadata: ThemeMetadata | undefined,
  facts: TerritoryFacts,
): ContentSource[] {
  if (metadata) return declaredSourcesFor(keys, metadata)
  const wanted = new Set(keys)
  return sourcesFor(
    facts.mobility.indicators
      .filter((fact) => wanted.has(fact.key))
      .map((fact) => ({ fact, label: fact.label ?? '' })),
  )
}

function sourceIdsFor(values: readonly ContentFact[]): string[] {
  const ids = new Set<string>()
  for (const value of values) {
    for (const provenance of provenancesDeFact(value.fact)) {
      if (provenance.sourceId) ids.add(provenance.sourceId)
    }
  }
  return [...ids]
}

function targetFor(fact: NumericFact, territory: TerritoryIdentity): ExplorationTarget | null {
  if (!hasValue(fact)) return null
  const label = fact.label ?? fact.detailLabel ?? fact.detail ?? fact.key
  return {
    kind: 'indicator',
    theme: 'mobilite',
    key: fact.key,
    detail: fact.detail,
    label,
    territory,
  }
}

function targetsFor(
  values: readonly ContentFact[],
  territory: TerritoryIdentity,
): ExplorationTarget[] {
  return values
    .map((value) => targetFor(value.fact, territory))
    .filter((target): target is ExplorationTarget => target !== null)
}

function indicatorsFor(facts: TerritoryFacts, keys: readonly string[]): ContentIndicator[] {
  return keys
    .map((key) => indicatorFor(facts, key))
    .filter((fact): fact is NumericFact => fact !== null)
    .map((fact) => contentFact(fact, fact.label ?? fact.key))
}

/**
 * The statistic named by the comparison the figure actually serves: its own
 * reference kind when one is served, otherwise the published aggregation basis
 * (which the producer keeps even when the reference is unavailable). A basis
 * that is neither a territory mean nor a median names no plain statistic, so
 * the label then keeps the scope alone rather than inventing one.
 */
const STATISTIQUE_PAR_BASE: Partial<Record<NumericFact['comparisonBasis'], StatistiqueReference>> = {
  'territory-median': 'median',
  'territory-mean': 'mean',
  'groupe-moyenne-poolee': 'moyenne_poolee',
  'groupe-somme': 'somme',
  'groupe-minimum': 'minimum',
  'groupe-maximum': 'maximum',
  'groupe-moyenne-des-valeurs': 'moyenne_des_valeurs',
}

function comparisonStatisticLabel(
  comparison: FactComparison,
  basis: NumericFact['comparisonBasis'],
): string | null {
  if (comparison.reference) return libelleStatistiqueReference(comparison.reference.kind)
  const kind = STATISTIQUE_PAR_BASE[basis]
  return kind ? LIBELLES_STATISTIQUE_REFERENCE[kind] : null
}

/**
 * One comparison sentence for a figure, derived from the comparisons the
 * figure actually serves. A fact whose own reference is unavailable does not
 * make the whole figure unavailable while another fact serves the same cohort:
 * the served reference is what the reader is being compared with. Only when no
 * fact carries a reference does the label say « indisponible », and it then
 * takes its statistic from the published basis rather than assuming a median.
 */
export function comparisonLabelFor(
  values: readonly ContentFact[],
  territory: TerritoryIdentity,
): string | null {
  const comparisons = values.flatMap((value) => (value.fact.comparison
    ? [{ comparison: value.fact.comparison, basis: value.fact.comparisonBasis }]
    : []))
  if (!comparisons.length) return null
  const served = comparisons.find(({ comparison }) => comparison.reference !== null) ?? null
  const chosen = served ?? comparisons[0]!
  const scope = comparisonScopeLabel(
    chosen.comparison.scope.kind,
    chosen.comparison.scope.label,
    territory.epciName,
  )
  if (!scope) return null
  const statistic = comparisonStatisticLabel(chosen.comparison, chosen.basis)
  const label = statistic ? `${statistic} des ${scope}` : scope
  return served ? label : `Comparaison indisponible — ${label}`
}

function availabilityFor(values: readonly ContentFact[]): FactAvailability {
  const present = values.filter((value) => hasValue(value.fact))
  if (!present.length) return 'absent'
  return present.every((value) => complete(value.fact)) ? 'complete' : 'incomplete'
}

function percentOf(fact: NumericFact): string | null {
  const value = numericValue(fact)
  return value === null ? null : formatNumber(value)
}

/**
 * C2 — one grammatical paragraph for the shared-public-space page.
 * Each clause is published from the facts and stays silent when its part is
 * missing; the second clause keeps its own subject when the first is silent.
 */
export function buildPartageSubtitle(facts: TerritoryFacts): readonly TextBlock[] {
  const uneVoiture = facts.mobility.indicators.find(
    (fact) => fact.key === 'voitures_menage' && fact.detail === 'une_voiture',
  ) ?? null
  const deuxPlus = facts.mobility.indicators.find(
    (fact) => fact.key === 'voitures_menage' && fact.detail === 'deux_plus',
  ) ?? null
  const une = uneVoiture ? numericValue(uneVoiture) : null
  const deux = deuxPlus ? numericValue(deuxPlus) : null
  const surface = percentOf(indicatorFor(facts, 'surface_reseaux_routiers') ?? absentFact('surface_reseaux_routiers', '%'))
  const clauses: string[] = []
  if (une !== null && deux !== null) {
    clauses.push(
      `${formatNumber(une + deux)} % des ménages ont au moins une voiture`,
    )
  }
  if (deux !== null) {
    clauses.push(une !== null
      ? `${formatNumber(deux)} % en ont deux ou plus`
      : `${formatNumber(deux)} % des ménages ont deux voitures ou plus`)
  }
  if (surface !== null) {
    clauses.push(`L’emprise routière couvre ${surface} % de la surface du territoire`)
  }
  return clauses.length ? [[text(`${clauses.join('. ')}.`)]] : []
}

function networkProse(): readonly TextBlock[] {
  return [
    [text('Trois réseaux sont rapportés à 1 000 habitants : voies vraisemblablement praticables à pied, aménagements cyclables et voirie vraisemblablement accessible en voiture. Les longueurs brutes sont disponibles dans les infobulles.')],
    [text('Le vélo distingue les aménagements protégés du trafic motorisé et les aménagements partagés avec lui, selon la classification Geovelo. Leurs longueurs forment le total cyclable.')],
  ]
}

function stationnementProse(): readonly TextBlock[] {
  return [[text('Les places vélo proviennent du hub Ecolab, à partir d’OpenStreetMap. Les places voiture sont estimées depuis les surfaces de parkings et le stationnement linéaire cartographié ; ce ne sont pas des places comptées. Les barres rapportent les deux offres à 1 000 habitants.')]]
}

function ravitaillementProse(): readonly TextBlock[] {
  return [[text('Les bornes de recharge (IRVE) et les stations-service (BPE, INSEE) sont rapportées à 1 000 habitants. Le rapport indique le nombre de bornes par station-service ; il reste indisponible là où aucune station n’est recensée.')]]
}

function parkingRatioNote(
  bikeSpaces: ContentFact,
  carSpaces: ContentFact,
  bikePerCar: ContentFact,
): string | null {
  if (bikePerCar.fact.value !== null) return null
  if (carSpaces.fact.value === 0) {
    return 'Rapport non calculé : aucune place de stationnement voiture estimée ne fournit un dénominateur positif.'
  }
  if (bikeSpaces.fact.value !== null || carSpaces.fact.value !== null) {
    return 'Rapport indisponible : les deux mesures de stationnement sont nécessaires pour le calculer.'
  }
  return null
}

function ravitaillementRatioNote(
  bornes: ContentFact,
  stations: ContentFact,
  ratio: ContentFact,
): string | null {
  if (ratio.fact.value !== null) return null
  if (stations.fact.value === 0) {
    return 'Rapport non calculé : le territoire ne compte aucune station-service.'
  }
  if (bornes.fact.value !== null || stations.fact.value !== null) {
    return 'Rapport indisponible : les deux dénombrements sont nécessaires pour le calculer.'
  }
  return null
}

function commonUnit(values: readonly ContentFact[], fallback: string): string {
  const units = [...new Set(values.map((value) => value.fact.unit).filter((unit) => unit.trim().length > 0))]
  return units.length === 1 ? units[0]! : fallback
}

/** Machine-float partition check: no policy threshold, only round-off slack. */
function isPartition(
  parts: readonly (number | null)[],
  total: number | null,
): boolean {
  if (total === null || parts.some((part) => part === null || !Number.isFinite(part))) return false
  const sum = (parts as number[]).reduce((value, part) => value + part, 0)
  const scale = Math.max(1, Math.abs(total), ...parts.map((part) => Math.abs(part as number)))
  return Math.abs(sum - total) <= Number.EPSILON * scale * 64
}

function partitionValues(values: readonly ContentFact[]): (number | null)[] {
  return values.map((value) => value.fact.value)
}

/** The served group reference of a fact, or null when it is a fixed/median one. */
function meanReference(fact: NumericFact | null): ComparisonReference | null {
  const reference = fact?.comparison?.reference
  return reference && reference.kind !== 'median' ? reference : null
}

/** Whether the active comparison expects a group statistic (never a fixed legacy median). */
function estComparaisonMoyenne(statistic: StatistiqueReference | undefined): boolean {
  return statistic !== undefined && statistic !== 'median'
}

/** Equal counts never prove one population: the actual identities must agree. */
function sameEligibleMembers(references: readonly ComparisonReference[]): boolean {
  if (references.some((reference) => !reference.eligibleMembers?.length)) return false
  const first = [...references[0]!.eligibleMembers!].sort()
  return references.every((reference) => {
    const members = [...reference.eligibleMembers!].sort()
    return members.length === first.length && members.every((member, index) => member === first[index])
  })
}

function sameMeanUnit(facts: readonly NumericFact[]): boolean {
  // Producer detail units differ in punctuation across resources
  // (« km / 1 000 hab » vs « km / 1 000 hab. »). Normalise only that machine
  // formatting; the unit/denominator itself stays the producer's fact.
  const key = (unit: string) => unit.trim().toLocaleLowerCase('fr-FR')
    .replace(/\s+/gu, ' ').replace(/\.$/u, '')
  return new Set(facts.map((fact) => key(fact.unit))).size === 1
}

/**
 * #997 — the compared bike bar may be drawn as the protected/shared stack only
 * when the served total and partition means share the actual eligible communes,
 * the same unit/denominator and recompose the total within machine-float slack.
 * Otherwise the figure says so explicitly; it never shrinks, zeroes or stacks a
 * partial population.
 */
function comparisonSplitState(
  total: ContentFact,
  rawTotal: ContentFact | null,
  segments: readonly MobiliteBarSegmentEvidence[],
  meanExpected: boolean,
): { split: boolean; note: string | null } {
  const totalReference = meanReference(total.fact)
  if (!totalReference) {
    // A legitimate median (the producer's declared default for a fixed group)
    // is not a missing mean: only a selected mean contract can be unavailable.
    return { split: false, note: meanExpected && total.fact.comparison?.reference?.kind !== 'median'
      ? 'Répartition comparée Protégé/Partagé indisponible : la moyenne du total cyclable n’est pas servie.'
      : null }
  }
  const segmentReferences = segments.map((segment) => meanReference(segment.value.fact))
  if (!segments.length) {
    // The focal protected/shared partition is already missing: its own splitNote
    // states that honestly. Never blame the compared means for the focal gap.
    return { split: false, note: null }
  }
  if (segments.length !== 2 || segmentReferences.some((reference) => reference === null)) {
    return { split: false,
      note: 'Répartition comparée Protégé/Partagé indisponible : une moyenne servie est incomplète.' }
  }
  const references = [totalReference, ...segmentReferences as ComparisonReference[]]
  if (!sameEligibleMembers(references)) {
    return { split: false,
      note: 'Répartition comparée Protégé/Partagé indisponible : les moyennes servies ne portent pas les mêmes communes.' }
  }
  if (!sameMeanUnit([total.fact, ...segments.map((segment) => segment.value.fact)])) {
    return { split: false,
      note: 'Répartition comparée Protégé/Partagé indisponible : les moyennes servies ne partagent pas la même unité.' }
  }
  if (!isPartition(segmentReferences.map((reference) => reference!.value), totalReference.value)) {
    return { split: false,
      note: 'Répartition comparée Protégé/Partagé indisponible : les moyennes servies ne recomposent pas la moyenne du total.' }
  }
  const rawSegments = segments.map((segment) => segment.rawValue)
  if (rawTotal && rawSegments.every((raw): raw is ContentFact => raw !== null)) {
    const rawTotalReference = meanReference(rawTotal.fact)
    const rawReferences = rawSegments.map((raw) => meanReference(raw.fact))
    if (!rawTotalReference || rawReferences.some((reference) => reference === null)) {
      return { split: false,
        note: 'Répartition comparée Protégé/Partagé indisponible : une moyenne brute servie est incomplète.' }
    }
    const allRaw = [rawTotalReference, ...rawReferences as ComparisonReference[]]
    if (!sameEligibleMembers(allRaw)) {
      return { split: false,
        note: 'Répartition comparée Protégé/Partagé indisponible : les moyennes brutes servies ne portent pas les mêmes communes.' }
    }
    if (!sameMeanUnit([rawTotal.fact, ...rawSegments.map((raw) => raw.fact)])) {
      return { split: false,
        note: 'Répartition comparée Protégé/Partagé indisponible : les moyennes brutes servies ne partagent pas la même unité.' }
    }
    if (!isPartition(rawReferences.map((reference) => reference!.value), rawTotalReference.value)) {
      return { split: false,
        note: 'Répartition comparée Protégé/Partagé indisponible : les moyennes brutes servies ne recomposent pas la moyenne du total.' }
    }
  }
  return { split: true, note: null }
}

/** Narrow data-failure state: only resources actually used by this figure. */
function figureResourceNotes(
  facts: TerritoryFacts,
  keys: readonly string[],
): Pick<MobiliteBarsFigureEvidence, 'unavailableResources' | 'unavailableComparisons'> {
  const relevant = (facts.mobility.resourceFailures ?? []).filter((failure) => keys.includes(failure.key))
  const factsFailures = relevant.filter((failure) => failure.stage === 'facts')
  const factsFailedKeys = new Set(factsFailures.map((failure) => failure.key))
  const labels = (failures: typeof relevant) => [...new Set(failures
    .map((failure) => failure.label ?? failure.key))]
  const unavailable = labels(factsFailures)
  // A missing focal publication already explains its comparison: never repeat
  // the same resource as a second unavailable-comparison sentence.
  const comparisons = labels(relevant.filter((failure) =>
    failure.stage === 'comparison' && !factsFailedKeys.has(failure.key)))
  return {
    ...(unavailable.length ? { unavailableResources: unavailable } : {}),
    ...(comparisons.length ? { unavailableComparisons: comparisons } : {}),
  }
}

export function buildMobiliteNetworksSection(
  facts: TerritoryFacts,
  metadata?: ThemeMetadata,
): MobiliteNetworksSection {
  const networkModes = [
    { mode: 'walkTransit' as const, tone: 't' as const, density: 't_km_1000', raw: 't_longueur', axis: 'à pied' },
    { mode: 'bike' as const, tone: 'b' as const, density: 'b_km_1000', raw: 'b_longueur', axis: 'à vélo' },
    { mode: 'car' as const, tone: 'c' as const, density: 'c_km_1000', raw: 'c_longueur', axis: 'en voiture' },
  ]
  const bikeSegments = [
    {
      key: 'protege_km_1000',
      // App-owned legend identities: the legend names the two drawn cycling
      // networks in full, so the producer's short tooltip label stays a tooltip
      // label and the total bike key never appears beside them (#974).
      legendLabel: 'Réseau cyclable protégé',
      value: contentDetailFact(facts, 'offre_cyclable', 'protege_km_1000', 'km / 1 000 hab.', metadata),
      rawValue: contentDetailFact(facts, 'offre_cyclable', 'protege_longueur', 'km', metadata),
    },
    {
      key: 'partage_km_1000',
      legendLabel: 'Réseau cyclable partagé',
      value: contentDetailFact(facts, 'offre_cyclable', 'partage_km_1000', 'km / 1 000 hab.', metadata),
      rawValue: contentDetailFact(facts, 'offre_cyclable', 'partage_longueur', 'km', metadata),
    },
  ] as const
  const categories: MobiliteBarCategoryEvidence[] = networkModes.map((definition) => {
    const value = contentDetailFact(
      facts,
      'reseaux_par_habitant',
      definition.density,
      'km / 1 000 hab.',
      metadata,
    )
    const rawFact = contentDetailFact(facts, 'reseaux', definition.raw, 'km', metadata)
    // App-owned raw row wording: the new page says walking only, so a stale
    // producer alias ("à pied ou en transports en commun") never leaks out.
    const rawValue: ContentFact = { ...rawFact, label: `Longueur brute — ${definition.axis}` }
    const normalizedSplit = isPartition(partitionValues(bikeSegments.map((segment) => segment.value)), value.fact.value)
    const rawSplit = isPartition(
      partitionValues(bikeSegments.map((segment) => segment.rawValue)),
      rawValue.fact.value,
    )
    const segments = definition.mode === 'bike' && normalizedSplit
      ? bikeSegments.map((segment) => ({
        key: segment.key,
        label: segment.value.label,
        legendLabel: segment.legendLabel,
        value: segment.value,
        rawValue: rawSplit ? segment.rawValue : null,
      }))
      : []
    const splitNote = definition.mode === 'bike' && !normalizedSplit
      ? 'Répartition Protégé/Partagé indisponible : les deux parties publiées ne recomposent pas le total.'
      : null
    const comparisonSplit = definition.mode === 'bike'
      ? comparisonSplitState(value, rawValue, segments, estComparaisonMoyenne(facts.mobility.comparisonStatistic))
      : null
    return {
      key: definition.mode,
      label: MOBILITE_RESEAU_MODE_LABELS[definition.mode],
      axisLabel: definition.axis,
      tone: definition.tone,
      value,
      rawValue,
      segments,
      splitNote,
      ...(comparisonSplit?.split ? { comparisonSplit: true } : {}),
      ...(comparisonSplit?.note ? { comparisonSplitNote: comparisonSplit.note } : {}),
    }
  })
  const allFacts = [
    ...categories.map((category) => category.value),
    ...categories.flatMap((category) => category.segments.flatMap((segment) =>
      segment.rawValue ? [segment.value, segment.rawValue] : [segment.value])),
    ...categories.flatMap((category) => category.rawValue ? [category.rawValue] : []),
  ]
  const hasAny = allFacts.some((value) => hasValue(value.fact))
  const densityFacts = categories.map((category) => category.value)
  const figureUnit = commonUnit(densityFacts, 'km / 1 000 hab.')
  const evidence = hasAny
    ? {
      kind: 'mobilite-networks' as const,
      territory: { code: facts.territory.code, name: facts.territory.name },
      territoryName: facts.territory.name,
      mapFigureTitle: 'Cartes des réseaux de mobilité, par mode',
      figure: {
        figureTitle: 'Longueur du réseau par habitant',
        unit: figureUnit,
        xAxisTitle: 'Réseau',
        yAxisTitle: figureUnit,
        categories,
        comparisonLabel: comparisonLabelFor(densityFacts, facts.territory),
        ...figureResourceNotes(facts, allFacts.map((value) => value.fact.key)),
      },
      prose: networkProse(),
      sources: sourcesFor(allFacts, metadata),
    }
    : null
  return {
    key: 'reseaux',
    label: 'Réseaux',
    availability: availabilityFor(allFacts),
    indicators: indicatorsFor(facts, NETWORKS_INDICATOR_KEYS),
    evidence,
    provenance: sourceIdsFor(allFacts),
    declaredSources: declaredSourcesOrFacts(NETWORKS_INDICATOR_KEYS, metadata, facts),
    // The AEDAR section contract deliberately carries no Marelle (`lecture`).
    lecture: null,
    explorationTargets: targetsFor(allFacts, facts.territory),
  }
}

function stationnementColumn(facts: TerritoryFacts, metadata?: ThemeMetadata): MobilitePairedColumnEvidence {
  const bikeSpaces = contentIndicatorFact(
    facts,
    'places_stationnement_velo_1000',
    'places / 1 000 hab',
    SOURCE_LABELS.places_stationnement_velo_1000,
    metadata,
  )
  const carSpaces = contentIndicatorFact(
    facts,
    'places_stationnement_voiture_1000',
    'places / 1 000 hab',
    SOURCE_LABELS.places_stationnement_voiture_1000,
    metadata,
  )
  const ratioFact = contentIndicatorFact(
    facts,
    'stationnement_velo_par_voiture',
    'places vélo / place voiture',
    SOURCE_LABELS.stationnement_velo_par_voiture,
    metadata,
  )
  const allFacts = [bikeSpaces, carSpaces, ratioFact]
  const ratio: MobiliteRatioEvidence = {
    // App-owned caption: the value line already carries the bike ÷ car
    // anatomy, so the caption reads as its sentence-case legend (#974). The
    // producer keeps ownership of the value, its unit and its scale.
    label: 'places de stationnement vélo pour 1 place voiture',
    value: ratioFact,
    note: parkingRatioNote(bikeSpaces, carSpaces, ratioFact),
  }
  return {
    key: 'stationnement',
    prose: stationnementProse(),
    sources: sourcesFor(allFacts, metadata),
    bars: {
      figureTitle: 'Stationnement vélo et voiture',
      unit: commonUnit([bikeSpaces, carSpaces], 'places / 1 000 hab.'),
      xAxisTitle: 'Mode',
      yAxisTitle: commonUnit([bikeSpaces, carSpaces], 'places / 1 000 hab.'),
      categories: [
        {
          key: 'bike-parking',
          label: 'Vélo',
          axisLabel: 'Vélo',
          tone: 'b',
          value: bikeSpaces,
          rawValue: null,
          segments: [],
          splitNote: null,
        },
        {
          key: 'car-parking',
          label: 'Voiture',
          axisLabel: 'Voiture',
          tone: 'c',
          value: carSpaces,
          rawValue: null,
          segments: [],
          splitNote: null,
        },
      ],
      comparisonLabel: comparisonLabelFor(allFacts, facts.territory),
      ...figureResourceNotes(facts, allFacts.map((value) => value.fact.key)),
    },
    ratio,
  }
}

function ravitaillementColumn(facts: TerritoryFacts, metadata?: ThemeMetadata): MobilitePairedColumnEvidence {
  const bornes = contentIndicatorFact(
    facts,
    'bornes_recharge_1000',
    'bornes / 1 000 hab',
    SOURCE_LABELS.bornes_recharge_1000,
    metadata,
  )
  const stations = contentIndicatorFact(
    facts,
    'stations_service_1000',
    'stations / 1 000 hab',
    SOURCE_LABELS.stations_service_1000,
    metadata,
  )
  const bornesRaw = contentIndicatorFact(
    facts,
    'bornes_recharge',
    'bornes',
    SOURCE_LABELS.bornes_recharge,
    metadata,
  )
  const stationsRaw = contentIndicatorFact(
    facts,
    'stations_service',
    'stations',
    SOURCE_LABELS.stations_service,
    metadata,
  )
  const ratioFact = contentIndicatorFact(
    facts,
    'bornes_ev_par_station_service',
    'bornes / station',
    SOURCE_LABELS.bornes_ev_par_station_service,
    metadata,
  )
  const allFacts = [bornes, stations, bornesRaw, stationsRaw, ratioFact]
  const ratio: MobiliteRatioEvidence = {
    // The factual producer label stays below the charging ÷ fuel anatomy.
    label: ratioFact.label,
    value: ratioFact,
    note: ravitaillementRatioNote(bornesRaw, stationsRaw, ratioFact),
  }
  return {
    key: 'ravitaillement',
    prose: ravitaillementProse(),
    sources: sourcesFor(allFacts, metadata),
    bars: {
      figureTitle: 'Bornes de recharge et station-services',
      // The two facts keep their native numerators (bornes / stations); the
      // shared axis is the approved common denominator with a neutral noun.
      unit: commonUnit([bornes, stations], 'équipements / 1 000 hab.'),
      xAxisTitle: 'Équipement',
      yAxisTitle: commonUnit([bornes, stations], 'équipements / 1 000 hab.'),
      categories: [
        {
          key: 'charging',
          label: 'Bornes de recharge',
          axisLabel: 'Bornes',
          // #976 — a distinct app-owned ink for charging, owned by the brand
          // role; the car ink stays the driving-mode identity, and the
          // fuel-station category keeps the theme ink beside it.
          tone: 'brand',
          value: bornes,
          rawValue: bornesRaw,
          segments: [],
          splitNote: null,
        },
        {
          key: 'fuel-stations',
          label: 'Stations-service',
          axisLabel: 'Stations-service',
          // #976 — the fuel-station category already carries the car meaning
          // (the ratio's fuel icon is car-coloured too); it takes the existing
          // car ink so the pair stays distinct from the brand-green charging
          // bar without a new colour.
          tone: 'c',
          value: stations,
          rawValue: stationsRaw,
          segments: [],
          splitNote: null,
        },
      ],
      comparisonLabel: comparisonLabelFor(allFacts, facts.territory),
      ...figureResourceNotes(facts, allFacts.map((value) => value.fact.key)),
    },
    ratio,
  }
}

export function buildMobiliteStationnementRavitaillementSection(
  facts: TerritoryFacts,
  metadata?: ThemeMetadata,
): MobiliteStationnementRavitaillementSection {
  const columns = [
    stationnementColumn(facts, metadata),
    ravitaillementColumn(facts, metadata),
  ] as const
  const allFacts = columns.flatMap((column) => [
    ...column.bars.categories.map((category) => category.value),
    ...column.bars.categories.flatMap((category) => category.rawValue ? [category.rawValue] : []),
    column.ratio.value,
  ])
  const hasAny = allFacts.some((value) => hasValue(value.fact))
  return {
    key: 'stationnement-ravitaillement',
    label: 'Se garer et se ravitailler',
    availability: availabilityFor(allFacts),
    indicators: indicatorsFor(facts, STATIONNEMENT_RAVITAILLEMENT_INDICATOR_KEYS),
    evidence: hasAny ? { kind: 'mobilite-stationnement-ravitaillement', columns } : null,
    provenance: sourceIdsFor(allFacts),
    declaredSources: declaredSourcesOrFacts(STATIONNEMENT_RAVITAILLEMENT_INDICATOR_KEYS, metadata, facts),
    lecture: null,
    explorationTargets: targetsFor(allFacts, facts.territory),
  }
}

/** App-owned page-3 editorial presentation (#1006): stable wording, not producer facts. */
export const MOBILITE_RACCORDEMENT_FIGURE_TITLE =
  'Population bretonne joignable selon le temps de trajet'
export const MOBILITE_TRAVEL_TIME_AXIS_TITLE = 'Temps de trajet'

/**
 * §7.5 — proximity is not service frequency, timetable amplitude or destinations.
 */
function shareProse(): readonly TextBlock[] {
  return [[text('Une proximité à vol d’oiseau, pas une mesure de la fréquence, des horaires ni des destinations desservies. Seuls les arrêts référencés par Korrigo entrent dans le calcul ; un réseau absent de cette base reste invisible.')]]
}

function percentText(fact: NumericFact): string | null {
  const value = numericValue(fact)
  return value === null ? null : formatNumber(value, 0)
}

/**
 * §16 — condensed §7.5/7.6 copy at the AEDAR page's concision. The numbered
 * sentence is emitted only when the published scalar and its marker label are
 * both available; otherwise the remaining prose stays grammatical and silent.
 */
export function raccordementProse(
  facts: TerritoryFacts,
  markerValue: ContentFact | null,
  markerLabel: string | null,
  hasComparison: boolean,
): readonly TextBlock[] {
  const blocks: string[] = [
    'La courbe lit la part de la population bretonne joignable depuis le territoire par des trajets planifiés aller simple entre arrêts, au meilleur départ du jour étudié et avec une marche de correspondance plafonnée.'
      + (hasComparison ? ' Le pointillé représente la moyenne du groupe comparé.' : ''),
  ]
  const part = markerValue ? percentText(markerValue.fact) : null
  if (part !== null && markerLabel) {
    blocks.push(facts.territory.type === 'commune'
      ? `À ${markerLabel}, ${part} % de la population bretonne est joignable depuis les arrêts du territoire.`
      : `À ${markerLabel}, les communes du territoire permettent de rejoindre en moyenne ${part} % de la population bretonne.`)
  }
  blocks.push('Les parts portent sur toute la population bretonne ; aux niveaux agrégés, les courbes des communes membres ont le même poids, zéros du modèle inclus. Le trajet bâtiment–arrêt et le retour ne sont pas modélisés.')
  return blocks.map((value) => [text(value)])
}

function finiteAxisValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * Read the numeric trajectory axis from the producer descriptor. Detail names
 * are never parsed and array indices are never used as coordinates: a missing
 * or invalid coordinate leaves that point unpositioned.
 */
function trajectoryAxisFor(facts: TerritoryFacts): MobiliteTrajectoryAxis | null {
  const contract = facts.mobility.trajectoryContract
  const declared = contract && contract.axisValues.length === contract.axisNumericValues.length
    ? contract.axisValues.map((detail, index) => ({
      detail,
      numericValue: contract.axisNumericValues[index],
    }))
    : facts.mobility.indicators
      .filter((fact) => fact.key === 'raccordement_courbe')
      .flatMap((fact) => fact.detail !== null && finiteAxisValue(fact.axisValue)
        ? [{ detail: fact.detail, numericValue: fact.axisValue }]
        : [])
  const values = declared.filter((value): value is { detail: string; numericValue: number } =>
    Boolean(value.detail) && finiteAxisValue(value.numericValue))
  if (values.length < 2) return null
  const unique = new Map(values.map((value) => [value.detail, value.numericValue]))
  if (unique.size !== values.length) return null
  const numeric = [...unique.values()]
  if (numeric.some((value, index) => index > 0 && value <= numeric[index - 1]!)) return null
  return { values: [...unique].map(([detail, numericValue]) => ({ detail, numericValue })),
    minimum: Math.min(...numeric), maximum: Math.max(...numeric) }
}

const TRAJECTORY_TICK_MINUTES = [0, 15, 30, 45, 60, 90, 120, 180, 240, 300, 360] as const
const MOBILE_TICK_MINUTES = new Set<number>([0, 45, 90, 180, 360])

/** App-owned duration wording (tick labels and the marker), never a raw key id. */
export function libelleDureeMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`
}

export function libelleRepereDureeMinutes(minutes: number): string {
  return minutes < 60 ? `${minutes} min` : `${libelleDureeMinutes(minutes)} (${minutes} min)`
}

function trajectoireDepuisContrat(facts: TerritoryFacts): TrajectoryMetadata | null {
  const contract = facts.mobility.trajectoryContract
  if (!contract) return null
  const parMinutes = new Map<number, string>()
  contract.axisValues.forEach((detail, index) => {
    const minutes = contract.axisNumericValues[index]
    if (typeof minutes === 'number' && Number.isFinite(minutes)) parMinutes.set(minutes, detail)
  })
  const ticks = TRAJECTORY_TICK_MINUTES.flatMap((minutes) => {
    const detail = parMinutes.get(minutes)
    return detail ? [{
      detail,
      label: libelleDureeMinutes(minutes),
      mobile: MOBILE_TICK_MINUTES.has(minutes),
    }] : []
  })
  if (ticks.length === 0) return null
  const markerMinutes = contract.axisNumericValues[contract.axisValues.indexOf(contract.comparisonPoint)]
  const marker = typeof markerMinutes === 'number' && Number.isFinite(markerMinutes)
    ? { detail: contract.comparisonPoint, label: libelleRepereDureeMinutes(markerMinutes) }
    : null
  return {
    endpoints: [contract.axisValues[0]!, contract.axisValues[contract.axisValues.length - 1]!],
    axis: 'numeric',
    axisLabels: { x: `${MOBILITE_TRAVEL_TIME_AXIS_TITLE} (minutes)`, y: 'Population joignable (%)' },
    ticks,
    ...(marker ? { marker } : {}),
  }
}

function trajectoryMetadataFor(facts: TerritoryFacts, metadata?: ThemeMetadata): TrajectoryMetadata | null {
  const fromContract = trajectoireDepuisContrat(facts)
  if (fromContract) return fromContract
  const page = metadata?.indicator_pages?.raccordement_courbe
  return page?.family === 'trajectory' ? page.trajectory : null
}

function trajectoryComparisonLabel(
  comparison: SelectedTrajectoryComparison | null,
  territory: TerritoryIdentity,
): string | null {
  if (!comparison) return null
  const scope = comparisonScopeLabel(comparison.scope.kind, comparison.scope.label, territory.epciName)
  return scope ? `Moyenne des ${scope}` : null
}

export function buildMobiliteShareSection(
  facts: TerritoryFacts,
  metadata?: ThemeMetadata,
): MobiliteShareSection {
  const value = contentIndicatorFact(
    facts,
    'offre_tc',
    '%',
    'Part des bâtiments près d’un arrêt',
    metadata,
  )
  const allFacts = [value]
  const notes = figureResourceNotes(facts, ['offre_tc'])
  const evidence: MobiliteShareEvidence | null = value.fact.availability === 'absent' &&
    !(notes.unavailableResources?.length ?? 0)
    ? null
    : {
      kind: 'mobilite-share',
      figureTitle: value.label,
      territoryName: facts.territory.name,
      value,
      unit: value.fact.unit,
      comparisonLabel: comparisonLabelFor(allFacts, facts.territory),
      prose: shareProse(),
      sources: sourcesFor(allFacts, metadata),
      ...notes,
    }
  return {
    key: 'couverture-du-territoire',
    label: 'Couverture du territoire',
    availability: availabilityFor(allFacts),
    indicators: indicatorsFor(facts, SHARE_INDICATOR_KEYS),
    evidence,
    provenance: sourceIdsFor(allFacts),
    declaredSources: declaredSourcesOrFacts(SHARE_INDICATOR_KEYS, metadata, facts),
    lecture: null,
    explorationTargets: targetsFor(allFacts, facts.territory),
  }
}

export function buildMobiliteRaccordementSection(
  facts: TerritoryFacts,
  metadata?: ThemeMetadata,
): MobiliteRaccordementSection {
  const points = facts.mobility.indicators
    .filter((fact) => fact.key === 'raccordement_courbe')
    .map((fact) => contentFact(fact, fact.label ?? fact.detail ?? fact.key))
  const markerFact = indicatorFor(facts, 'raccordement_tc')
  const markerValue = markerFact
    ? contentFact(
      { ...markerFact, label: markerFact.label ?? metadata?.indicator_labels?.raccordement_tc ?? null },
      markerFact.label ?? metadata?.indicator_labels?.raccordement_tc ?? 'Population bretonne jointe en 90 minutes en transports en commun',
    )
    : null
  const selected = facts.mobility.selectedTrajectoryComparison ?? null
  const comparison: ComparisonTrajectoryContent | null = selected
    ? {
      statistic: selected.statistic,
      scope: selected.scope,
      selectedMemberCount: selected.selectedMemberCount,
      eligibleCount: selected.eligibleCount,
      modelZeroReasonCounts: selected.modelZeroReasonCounts,
      points: selected.points.map((fact) => contentFact(fact, fact.detail ?? fact.key)),
    }
    : null
  const trajectory = trajectoryMetadataFor(facts, metadata)
  const markerLabel = trajectory?.marker?.label ?? null
  const axis = trajectoryAxisFor(facts)
  const notes = figureResourceNotes(facts, ['raccordement_courbe', 'raccordement_tc'])
  const allFacts = [...points, ...(markerValue ? [markerValue] : [])]
  const hasAny = points.length > 0 || markerValue !== null ||
    (notes.unavailableResources?.length ?? 0) > 0 || (notes.unavailableComparisons?.length ?? 0) > 0
  const evidence: MobiliteRaccordementEvidence | null = hasAny
    ? {
      kind: 'mobilite-raccordement',
      // Owner-approved figure title and axis label: stable app presentation,
      // never a renderer literal and never a rewritten producer descriptor.
      figureTitle: MOBILITE_RACCORDEMENT_FIGURE_TITLE,
      xAxisTitle: MOBILITE_TRAVEL_TIME_AXIS_TITLE,
      territoryName: facts.territory.name,
      level: facts.territory.type,
      points,
      comparison,
      trajectory,
      axis,
      markerValue,
      comparisonLabel: trajectoryComparisonLabel(selected, facts.territory),
      prose: raccordementProse(facts, markerValue, markerLabel, comparison !== null),
      sources: sourcesFor(allFacts, metadata),
      ...notes,
    }
    : null
  return {
    key: 'visiter-la-bretagne',
    label: 'Visiter la Bretagne',
    availability: availabilityFor(allFacts),
    indicators: indicatorsFor(facts, RACCORDEMENT_INDICATOR_KEYS),
    evidence,
    provenance: sourceIdsFor(allFacts),
    declaredSources: declaredSourcesOrFacts(RACCORDEMENT_INDICATOR_KEYS, metadata, facts),
    lecture: null,
    explorationTargets: targetsFor(allFacts, facts.territory),
  }
}

