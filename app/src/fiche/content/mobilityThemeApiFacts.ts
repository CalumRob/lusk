import type { Payload, Indicateur } from '@/payload/types'
import type { ModeContexteComparaison, TerritoryComparisonContext } from '@/fiche/comparisonContext'
import { libellePorteeMembres } from '@/fiche/comparisonContext'
import type { ThemeResponse } from '@/payload/themeAcquisition'
import { nativeFactContractFromEnvelope, semanticComparisonForTheme, themeFactsEnvelopeFromSemantic } from '@/payload/themeFactsAdapter'
import { meanComparisonResources } from '@/payload/comparisonResources'
import { celluleStatusReason, isCelluleStatus, type CelluleStatus } from '@/payload/celluleStatus'
import { territoryFactsFor } from './territoryFacts'
import type { ComparisonScopeKind, FactProvenance, MobilityResourceFailure, MobilityTrajectoryContract,
  NamedTrajectoryReference, NumericFact, SelectedTrajectoryComparison, TerritoryFacts } from './territoryFacts'
import type { ComparisonReference } from './territoryFacts'

type Row = Record<string, unknown>

const isRecord = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
/** A selected mean was requested but the served comparison does not honour it. */
export class MeanComparisonContractError extends Error {}
const rows = (value: unknown, field: string): Row[] => {
  if (!Array.isArray(value) || value.some((row) => !isRecord(row))) {
    throw new Error(`Réponse Mobilité invalide : ${field}`)
  }
  return value
}
const text = (value: unknown): value is string => typeof value === 'string'
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Failure metadata is presentation-neutral: malformed entries never become numeric reads. */
function resourceFailuresFrom(response: unknown): MobilityResourceFailure[] {
  if (!isRecord(response) || !Array.isArray(response.resource_failures)) return []
  return response.resource_failures.flatMap((entry) => {
    if (!isRecord(entry) || !text(entry.resource) ||
        (entry.stage !== 'facts' && entry.stage !== 'comparison')) return []
    return [{
      key: entry.resource,
      label: text(entry.label) ? entry.label : null,
      stage: entry.stage,
      message: text(entry.message) ? entry.message : '',
    }]
  })
}

function mergeResourceFailures(
  current: readonly MobilityResourceFailure[] | undefined,
  incoming: readonly MobilityResourceFailure[],
): MobilityResourceFailure[] {
  const seen = new Set<string>()
  return [...(current ?? []), ...incoming].filter((failure) => {
    const key = `${failure.key}\u0000${failure.stage}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function apiSources(value: unknown): FactProvenance[] {
  if (!Array.isArray(value) || !value.length) throw new Error('Sources SQL Mobilité invalides')
  return value.map((source) => {
    if (!isRecord(source) || !text(source.source_id) || !text(source.name) ||
        !text(source.version) || !(source.reference_date === null || text(source.reference_date)) ||
        !(source.publication_date === null || text(source.publication_date))) {
      throw new Error('Provenance SQL Mobilité invalide')
    }
    return { sourceId: source.source_id, source: source.name, version: source.version,
      referenceDate: source.reference_date, publicationDate: source.publication_date,
      lineage: { ...source } }
  })
}

function indicatorFromSql(
  target: Payload['territoires'][number],
  indicatorId: unknown,
  value: unknown,
  status: unknown,
  unit: unknown,
  sourceRows: unknown,
  detail: string | null = null,
  sex: string | null = null,
  dimension: string | null = null,
  nativeContractValue?: unknown,
  numericAxisValue?: number | null,
): Indicateur {
  if (!text(indicatorId) || !text(unit) || !text(status)) throw new Error('Fait SQL Mobilité invalide')
  const provenance = apiSources(sourceRows)
  const measured = status === 'measured'
  if (measured && !finite(value)) throw new Error(`Valeur mesurée absente : ${indicatorId}`)
  const nativeContract = nativeFactContractFromEnvelope(nativeContractValue)
  return {
    territoire: target.territoire, type: target.type, theme: 'mobilite', key: indicatorId,
    detail, sex: sex as Indicateur['sex'], dimension, value: measured ? value as number : null, unit,
    rider: measured ? null : isCelluleStatus(status) ? celluleStatusReason(status) : status,
    vintage_source: provenance[0]?.source ?? '', vintage_version: provenance[0]?.version ?? '',
    vintage_date_reference: provenance[0]?.referenceDate ?? null,
    vintage_date_publication: provenance[0]?.publicationDate ?? null,
    ...(nativeContract ? { nativeContract } : {}),
    ...(numericAxisValue === undefined ? {} : { numericAxisValue }),
    rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null,
    fact_sources: provenance.map((source) => ({ ...source, sourceId: source.sourceId ?? '' })),
  }
}

function payloadFromSql(payload: Payload, response: Row): Payload {
  const target = payload.territoires.find((item) => item.territoire ===
    (isRecord(response.territory) ? response.territory.territory_id : null))
  if (!target || !isRecord(response.territory) || response.territory.territory_type !== target.type) {
    throw new Error('Territoire de la réponse Mobilité invalide')
  }

  const indicators = rows(response.indicators, 'indicators').map((fact) => {
    if (!text(fact.indicator_id) || !isRecord(fact.dimensions)) throw new Error('Fait indicateur SQL Mobilité invalide')
    const dimensions = fact.dimensions
    for (const key of ['detail', 'sex', 'axis', 'observation_period', 'state_role']) {
      if (key in dimensions && dimensions[key] !== null && !text(dimensions[key])) {
        throw new Error(`Dimension SQL Mobilité invalide : ${key}`)
      }
    }
    if ('numeric_axis_value' in dimensions && dimensions.numeric_axis_value !== null &&
        !finite(dimensions.numeric_axis_value)) throw new Error('Axe numérique SQL Mobilité invalide')
    const descriptor = rows(response.indicator_metadata, 'indicator_metadata')
      .find((item) => item.indicator_id === fact.indicator_id)
    if (descriptor && Array.isArray(descriptor.axes)) {
      for (const key of ['detail', 'sex'] as const) {
        if (dimensions[key] !== undefined && dimensions[key] !== null &&
            !descriptor.axes.some((axis) => isRecord(axis) && axis.name === key && axis.key === dimensions[key])) {
          throw new Error(`Coordonnée SQL Mobilité non déclarée : ${key}`)
        }
      }
    }
    if (text(dimensions.axis) && descriptor && Array.isArray(descriptor.axis_values) &&
        !descriptor.axis_values.includes(dimensions.axis)) throw new Error('Axe SQL Mobilité non déclaré')
    return indicatorFromSql(target, fact.indicator_id, fact.value, fact.status, fact.unit, fact.sources,
      text(dimensions.detail) ? dimensions.detail : text(dimensions.axis) ? dimensions.axis : null,
      text(dimensions.sex) ? dimensions.sex : null,
      text(dimensions.observation_period) ? dimensions.observation_period : null,
      descriptor?.native_contract,
      dimensions.numeric_axis_value === undefined ? undefined : dimensions.numeric_axis_value as number | null)
  })
  const territories = [...payload.territoires]
  if (response.service_reference !== undefined) {
    const reference = response.service_reference
    if (!isRecord(reference) || !isRecord(reference.territory) ||
        reference.territory.territory_type !== 'region' || !text(reference.territory.territory_id) ||
        !text(reference.territory.name) || reference.indicator_id !== 'nb_buildings') {
      throw new Error('Référence SQL des services invalide')
    }
    const referenceTerritory: Payload['territoires'][number] = {
      territoire: reference.territory.territory_id, type: 'region', nom: reference.territory.name,
      departement: null, epci: null,
    }
    if (!territories.some((territory) => territory.territoire === referenceTerritory.territoire)) {
      territories.push(referenceTerritory)
    }
    if (target.territoire !== referenceTerritory.territoire) {
      indicators.push(indicatorFromSql(referenceTerritory, reference.indicator_id, reference.value,
        reference.status, reference.unit, reference.sources))
    }
  }
  rows(response.readings, 'readings')
  // #627 - the retired BPE profile and building access envelopes are no
  // longer parsed: the semantic catalogue excludes those legacy resources, and
  // the production AEDAR evidence owns the accessibility surface.
  return { ...payload, territoires: territories, indicateurs: indicators, histoires: [] }
}

function presentationOnlyPayload(payload: Payload): Payload {
  return { ...payload, indicateurs: [], histoires: [] }
}

function loadingFacts(payload: Payload, territoryId: string, context?: TerritoryComparisonContext): TerritoryFacts {
  const empty = territoryFactsFor(presentationOnlyPayload(payload), territoryId, context)
  if (!empty) throw new Error('Territoire inconnu')
  return empty
}

/** Build Variant E's entire reachable numeric fact model from one theme-facts response. */
export function mobilityFactsFromThemeApi(
  payload: Payload,
  territoryId: string,
  response: unknown,
  context?: TerritoryComparisonContext,
): TerritoryFacts {
  if (response === null) {
    return loadingFacts(payload, territoryId, context)
  }
  const target = payload.territoires.find((territory) => territory.territoire === territoryId)
  if (!target || !isRecord(response) || !Array.isArray(response.resource_reads)) {
    throw new Error('Lectures sémantiques Mobilité invalides')
  }
  const normalized = themeFactsEnvelopeFromSemantic('mobilite', response as ThemeResponse,
    { territoire: target.territoire, type: target.type })
  const projected = payloadFromSql(payload, normalized)
  let facts = territoryFactsFor(projected, territoryId, context)
  if (!facts) throw new Error('Territoire inconnu')
  const curveDescriptor = rows(normalized.indicator_metadata, 'indicator_metadata')
    .find((row) => row.indicator_id === 'raccordement_courbe')
  let trajectoryContract: MobilityTrajectoryContract | null = null
  if (curveDescriptor && isRecord(curveDescriptor.comparison_contract)) {
    if (curveDescriptor.comparison_contract.statistic !== 'mean' ||
        curveDescriptor.comparison_contract.scope !== 'selected_group') {
      throw new Error('Contrat de comparaison de trajectoire Mobilité non pris en charge')
    }
    const axes = curveDescriptor.axis_values
    if (curveDescriptor.axis_kind !== 'duration_minute' || !Array.isArray(axes) || axes.length < 2 ||
        axes.some((axis) => !text(axis)) || !text(curveDescriptor.comparison_point) ||
        !Array.isArray(curveDescriptor.axis_numeric_values) ||
        curveDescriptor.axis_numeric_values.length !== axes.length ||
        curveDescriptor.axis_numeric_values.some((value) => !finite(value)) ||
        new Set(axes).size !== axes.length ||
        curveDescriptor.axis_numeric_values.some((value, index, values) => index > 0 && value <= values[index - 1]!)) {
      throw new Error('Descripteur de trajectoire Mobilité invalide')
    }
    const axisValues = axes as string[]
    const axisNumericValues = curveDescriptor.axis_numeric_values as number[]
    const focalAxes = facts.mobility.indicators.filter((fact) => fact.key === 'raccordement_courbe')
      .map((fact) => fact.detail)
    const rawCurveRows = rows(normalized.indicators, 'indicators')
      .filter((row) => row.indicator_id === 'raccordement_courbe')
    if (curveDescriptor.completeness !== 'dense_complete' ||
        !axisValues.includes(curveDescriptor.comparison_point) ||
        focalAxes.length !== axisValues.length ||
        focalAxes.some((axis, index) => axis !== axisValues[index]) ||
        rawCurveRows.length !== axisValues.length ||
        rawCurveRows.some((row, index) => !isRecord(row.dimensions) ||
          row.dimensions.axis !== axisValues[index] ||
          row.dimensions.numeric_axis_value !== axisNumericValues[index])) {
      throw new Error('Grille de trajectoire Mobilité incomplète ou désordonnée')
    }
    trajectoryContract = { axisKind: 'duration_minute', axisValues, axisNumericValues,
      comparisonPoint: curveDescriptor.comparison_point, comparisonStatistic: 'mean', comparisonScope: 'selected_group' }
    const numericByAxis = new Map(axisValues.map((axis, index) => [axis, axisNumericValues[index]!]))
    facts = { ...facts, mobility: { ...facts.mobility,
      indicators: facts.mobility.indicators.map((fact) => fact.key === 'raccordement_courbe'
        ? { ...fact, axisValue: numericByAxis.get(fact.detail ?? '') } : fact) } }
  }
  const namedTrajectoryReferences: NamedTrajectoryReference[] = rows(normalized.named_reference_evidence,
    'named_reference_evidence').filter((row) => row.indicator_id === 'raccordement_courbe').map((reference) => {
    if (!text(reference.id) || !text(reference.label) || !text(reference.role) ||
        !text(reference.statistic) || !text(reference.unit)) throw new Error('Référence nommée Mobilité invalide')
    const points = rows(reference.points, 'named_reference_evidence.points').map((point) => {
      if (!text(point.axis) || !text(point.observation_period) ||
          !isCelluleStatus(point.status) ||
          !(point.status === 'measured' ? finite(point.value) : point.value === null)) {
        throw new Error('Point de référence nommée Mobilité invalide')
      }
      const provenance = apiSources(rows(point.provenance, 'named_reference_evidence.provenance').map((source) => {
        if (!text(source.source_id) || !text(source.name) || !text(source.version) ||
            !(source.reference_date === null || text(source.reference_date)) ||
            !(source.publication_date === null || text(source.publication_date))) {
          throw new Error('Provenance de référence nommée Mobilité invalide')
        }
        return { source_id: source.source_id, name: source.name, version: source.version,
          reference_date: source.reference_date, publication_date: source.publication_date }
      }))
      const source = provenance[0] ?? null
      return { key: reference.indicator_id as string, detail: point.axis,
        axisValue: trajectoryContract?.axisNumericValues[trajectoryContract.axisValues.indexOf(point.axis as string)],
        value: point.status === 'measured' ? point.value as number : null, unit: reference.unit as string,
        availability: point.status === 'measured' ? 'complete' as const : 'incomplete' as const,
        provenance: source, sourceLineage: provenance, comparison: null, comparisonBasis: 'territory-median' as const,
        reason: point.status === 'measured' ? null : celluleStatusReason(point.status as CelluleStatus) }
    })
    return { indicatorId: 'raccordement_courbe', id: reference.id as string, label: reference.label as string,
      role: reference.role as string, statistic: reference.statistic as string, unit: reference.unit as string, points }
  })
  // #627 / #1048 slice 3 — Mobilité has no selected-reading resource in the
  // native catalogue: the snapshot reading adapter and its legacy metadata
  // lookup are gone; no lecture is fabricated from a retired story declaration.
  const resourceFailures = resourceFailuresFrom(response)
  return { ...facts, mobility: { ...facts.mobility, namedTrajectoryReferences, trajectoryContract,
    comparisonStatistic: 'median',
    ...(resourceFailures.length ? { resourceFailures } : {}) } }
}

function selectedTrajectoryComparison(
  facts: TerritoryFacts,
  resultRows: readonly Row[],
  context?: TerritoryComparisonContext,
  envelope?: Row,
  expectedSelection?: readonly { territory_type: string; territory_id: string }[],
  comparisonFailures: readonly MobilityResourceFailure[] = [],
): SelectedTrajectoryComparison | null {
  const contract = facts.mobility.trajectoryContract
  if (!contract) return null
  const result = resultRows.find((candidate) => candidate.indicator_id === 'raccordement_courbe')
  if (!result) {
    // An isolated comparison publication failure leaves the focal curve
    // healthy and makes the reference explicitly unavailable; malformed
    // responses without that recorded failure still fail closed.
    return comparisonFailures.some((failure) => failure.key === 'raccordement_courbe')
      ? null
      : (() => { throw new Error('Comparaison moyenne de trajectoire Mobilité absente') })()
  }
  if (result.status !== 'available') return null
  if (result.statistic !== contract.comparisonStatistic || result.source_facet !== contract.comparisonPoint ||
      !finite(result.mean) || !finite(result.selected_member_count) || !finite(result.eligible_count) ||
      result.selected_member_count < 2 || result.eligible_count !== result.selected_member_count ||
      !Array.isArray(result.comparison_sources) || result.comparison_sources.length === 0 ||
      (!context?.scope.label && !expectedSelection?.length)) throw new Error('Comparaison moyenne de trajectoire Mobilité invalide')
  const meanCurve = result.mean_curve
  const sourceScope = isRecord(meanCurve) && isRecord(meanCurve.scope) ? meanCurve.scope : null
  const envelopeScope = envelope && isRecord(envelope.scope) ? envelope.scope : null
  const sourceSelection = envelope?.selection
  const expectedKeys = (expectedSelection ?? []).map((item) => `${item.territory_type}/${item.territory_id}`).sort()
  const actualSelection = Array.isArray(sourceSelection) ? sourceSelection.filter(isRecord)
    .map((item) => `${String(item.territory_type)}/${String(item.territory_id)}`).sort() : []
  const explicitSelectionMatches = envelopeScope?.kind === 'explicit_selection' &&
    sourceScope?.kind === 'explicit_selection' && expectedKeys.length >= 2 &&
    actualSelection.length === expectedKeys.length &&
    actualSelection.every((key, index) => key === expectedKeys[index]) &&
    finite(envelopeScope.member_count) && envelopeScope.member_count === result.selected_member_count
  // A fixed comparison requested without typed members is served either as the
  // focal commune's published density class or, for an EPCI/département, as
  // the existing same-level Bretagne universe. The producer declares the scope;
  // the adapter only binds it to the focal identity it was asked about.
  const sameLevelMatches = (facts.territory.type === 'epci' || facts.territory.type === 'departement') &&
    envelopeScope?.kind === 'same_level' && sourceScope?.kind === 'same_level' &&
    envelopeScope.territory_type === facts.territory.type && sourceScope.territory_type === facts.territory.type
  const densityClassMatches = context?.mode === 'densite' &&
    envelopeScope?.kind === 'density_class' && sourceScope?.kind === 'density_class' &&
    sourceScope.territory_type === facts.territory.type &&
    text(sourceScope.density_class_code) && sourceScope.density_class_code === facts.territory.densityClassCode &&
    envelopeScope.density_class_code === sourceScope.density_class_code
  const modeMatches = expectedSelection !== undefined
    // A preset expanded to typed members (including the density preset) is a
    // selected_comparison: only its explicit membership may be accepted.
    ? explicitSelectionMatches
    : densityClassMatches ||
      ((context?.mode === 'epci' || context?.mode === 'bretagne') &&
        (explicitSelectionMatches || sameLevelMatches))
  if (!sourceScope || !envelopeScope || !modeMatches ||
      envelopeScope.member_count !== result.selected_member_count ||
      (expectedSelection === undefined && sourceSelection != null) ||
      (expectedSelection !== undefined && (!Array.isArray(sourceSelection) ||
        sourceSelection.length !== expectedSelection.length || actualSelection.some((key, index) => key !== expectedKeys[index])))) {
    throw new Error('Portée réelle de la courbe moyenne Mobilité invalide')
  }
  if (!isRecord(meanCurve) || meanCurve.statistic !== contract.comparisonStatistic ||
      meanCurve.axis_kind !== contract.axisKind || !Array.isArray(meanCurve.points) ||
      meanCurve.selected_member_count !== result.selected_member_count ||
      meanCurve.eligible_count !== result.eligible_count ||
      !sourceScope || !envelopeScope) {
    throw new Error('Courbe moyenne de comparaison Mobilité invalide')
  }
  const points = rows(meanCurve.points, 'mean_curve.points')
  if (points.length !== contract.axisValues.length || points.some((point, index) =>
    point.axis !== contract.axisValues[index] || point.status !== 'measured' || !finite(point.value))) {
    throw new Error('Courbe moyenne Mobilité partielle, non mesurée ou désordonnée')
  }
  const facetPoint = points.find((point) => point.axis === contract.comparisonPoint)
  if (!facetPoint || Math.abs((facetPoint.value as number) - result.mean as number) > 1e-12) {
    throw new Error('Facette de comparaison Mobilité incohérente avec sa moyenne')
  }
  const reasons = meanCurve.model_zero_reason_counts
  if (!isRecord(reasons) || Object.values(reasons).some((count) => !finite(count) || count < 0)) {
    throw new Error('Motifs de zéros du modèle Mobilité invalides')
  }
  const lineage = apiSources(rows(result.comparison_sources, 'comparison_sources').map((source) => ({
    source_id: source.source_id, name: source.name, version: source.version,
    reference_date: source.reference_date, publication_date: source.publication_date,
  })))
  return { statistic: 'mean', scope: expectedSelection !== undefined
    // The API answered the typed selection it was sent: name that explicit
    // peer set, never the producer-pooled density-class artifact.
    ? { kind: 'selection', territoryIds: expectedSelection.map((member) => member.territory_id),
        label: context?.scope.label ?? libellePorteeMembres(expectedSelection) }
    : context?.scope ?? { kind: 'selection', label: 'Groupe comparé' },
    selectedMemberCount: result.selected_member_count, eligibleCount: result.eligible_count,
    modelZeroReasonCounts: reasons as Record<string, number>, sourceLineage: lineage,
    points: points.map((point) => ({ key: 'raccordement_courbe', detail: point.axis as string,
      axisValue: contract.axisNumericValues[contract.axisValues.indexOf(point.axis as string)],
      value: point.value as number, unit: facts.mobility.indicators.find((fact) => fact.key === 'raccordement_courbe')?.unit ?? '%',
      availability: 'complete', provenance: lineage[0] ?? null, sourceLineage: lineage,
      comparison: null, comparisonBasis: 'territory-mean', reason: null })) }
}

/**
 * #981 — la portée présentée d'une comparaison servie. Le contexte résolu fait
 * foi quand il porte un libellé (preset ou groupe tapé). Une sélection tapée
 * sans contexte reste une comparaison valide : sa portée est dérivée des
 * membres effectivement demandés, jamais d'un preset inventé — et une réponse
 * servie n'est jamais jetée faute de libellé humain.
 */
function porteeComparaison(
  context: TerritoryComparisonContext | undefined,
  expectedSelection?: readonly { territory_type: string; territory_id: string }[],
): { mode: ModeContexteComparaison; kind: ComparisonScopeKind; label: string } | null {
  if (context && text(context.scope.label)) {
    return { mode: context.mode, kind: context.scope.kind, label: context.scope.label }
  }
  if (expectedSelection?.length) {
    return { mode: 'custom', kind: 'selection', label: libellePorteeMembres(expectedSelection) }
  }
  return null
}

/** Replace only comparison references; focal SQL facts and provenance remain untouched. */
export function applyThemeComparisonApiFacts(
  facts: TerritoryFacts,
  response: unknown,
  context?: TerritoryComparisonContext,
  expectedSelection?: readonly { territory_type: string; territory_id: string }[],
  meanResources: readonly string[] = meanComparisonResources('mobilite'),
): TerritoryFacts {
  const comparisonFailures = resourceFailuresFrom(response)
    .filter((failure) => failure.stage === 'comparison')
  if (isRecord(response) && Array.isArray(response.comparison_reads)) {
    response = semanticComparisonForTheme(response, undefined, undefined,
      { type: facts.territory.type, id: facts.territory.code })
  }
  if (!isRecord(response) || (response.contract !== 'theme-comparison-v1' &&
      response.contract !== 'indicator-comparison-v1' && response.contract !== undefined) ||
      (response.theme_id !== 'mobilite' && response.theme_id !== undefined)) {
    throw new Error('Réponse de comparaison Mobilité invalide')
  }
  const resultRows = Array.isArray(response.results) ? rows(response.results, 'results')
    : isRecord(response.result) ? [response.result] : rows(response.results, 'results')
  const profileRows = response.profile_comparisons === undefined ? [] : rows(response.profile_comparisons, 'profile_comparisons')
  const meanRequested = expectedSelection !== undefined &&
    expectedSelection.every((member) => member.territory_type === 'commune') &&
    (resultRows.some((result) => meanResources.includes(result.indicator_id as string) &&
      result.statistic === 'mean') ||
     profileRows.some((result) => meanResources.includes(result.indicator as string) &&
      result.statistic === 'mean'))
  const comparisons = new Map<string, Row>()
  for (const result of resultRows) {
    if (text(result.indicator_id)) comparisons.set(result.indicator_id, result)
    else if (text(result.indicator)) comparisons.set(result.indicator, result)
  }
  const portee = porteeComparaison(context, expectedSelection)
  const comparisonFor = (fact: NumericFact, detail: unknown = null, sex: unknown = null): NumericFact => {
    const result = comparisons.get(fact.key) ?? profileRows.find((candidate) =>
      candidate.indicator === fact.key && isRecord(candidate.facet) &&
      candidate.facet.detail === detail && candidate.facet.sex === sex)
    const expectsMean = expectedSelection !== undefined &&
      expectedSelection.every((member) => member.territory_type === 'commune') &&
      meanResources.includes(fact.key)
    if (expectsMean && result && result.statistic !== 'mean') {
      // The page-2 network figure asks for the owner-approved mean. A median
      // answer is an integrity failure, never a value to relabel or segment.
      throw new MeanComparisonContractError(`Comparaison moyenne attendue pour ${fact.key}`)
    }
    if (!result || result.status !== 'available' ||
        (result.direction !== 'high' && result.direction !== 'low')) return { ...fact, comparison: null }
    const meanValue = finite(result.mean) ? result.mean : null
    const medianValue = finite(result.median) ? result.median : null
    const reference: ComparisonReference | null = meanValue !== null ? { kind: 'mean', value: meanValue }
      : medianValue !== null ? { kind: 'median', value: medianValue } : null
    if (expectsMean) {
      if (reference?.kind !== 'mean' || !Array.isArray(result.eligible_members) ||
          result.unit !== fact.unit) {
        throw new MeanComparisonContractError(`Moyenne de comparaison incomplète pour ${fact.key}`)
      }
      reference.eligibleMembers = (result.eligible_members as unknown[])
        .filter((member): member is string => typeof member === 'string')
      const selectedIds = new Set((expectedSelection ?? []).map((member) => member.territory_id))
      if (selectedIds.size && reference.eligibleMembers.some((member) => !selectedIds.has(member))) {
        // The API's identity evidence must name communes the caller actually
        // asked for; a foreign member is a hard integrity failure (#997).
        throw new MeanComparisonContractError(`Identité éligible hors sélection pour ${fact.key}`)
      }
    }
    const rank = finite(result.rank) && finite(result.rank_size)
      ? { position: result.rank, size: result.rank_size,
        ...(finite(result.rank_ties) ? { ties: result.rank_ties } : {}) } : null
    if (!portee) return { ...fact, comparison: null }
    return { ...fact, comparison: { direction: result.direction === 'low' ? 'moins-est-mieux' : 'plus-est-mieux',
      scope: portee, rank, reference } }
  }
  const indicators = facts.mobility.indicators.map((fact) => comparisonFor(fact, fact.detail, fact.sex ?? null))
  const resourceFailures = mergeResourceFailures(facts.mobility.resourceFailures, comparisonFailures)
  return { ...facts, mobility: { ...facts.mobility, indicators,
    comparisonStatistic: meanRequested ? 'mean' : 'median',
    ...(resourceFailures.length ? { resourceFailures } : {}),
    selectedTrajectoryComparison: selectedTrajectoryComparison(facts, resultRows, context, response, expectedSelection, comparisonFailures) } }
}

export function clearThemeComparisonApiFacts(facts: TerritoryFacts): TerritoryFacts {
  const clear = (fact: NumericFact): NumericFact => ({ ...fact, comparison: null })
  const resourceFailures = (facts.mobility.resourceFailures ?? [])
    .filter((failure) => failure.stage === 'facts')
  const { resourceFailures: _discarded, ...mobility } = facts.mobility
  return { ...facts, mobility: { ...mobility, comparisonStatistic: 'median',
    indicators: facts.mobility.indicators.map(clear),
    ...(resourceFailures.length ? { resourceFailures } : {}),
    selectedTrajectoryComparison: null,
  } }
}
