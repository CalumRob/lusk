/**
 * THROWAWAY #1039 — project the local snapshot fixture into the real typed
 * Habitat Cahier section. This is the prototype's only factual projection; the
 * renderer consumes the resolved evidence and never re-derives SRU status,
 * comparison means, ranks or category partitions in the browser component.
 */
import type {
  HabitatSruCategoryEvidence,
  HabitatSruCloudPointEvidence,
  HabitatSruEvidence,
  HabitatSruLevyEvidence,
  HabitatSruMetricEvidence,
  HabitatSruSection,
  HabitatSruStatus,
} from '@/fiche/content/habitatSruSnapshot'
import { HABITAT_SRU_COPY } from '@/fiche/content/habitatPresentationCopy'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import { text } from '@/fiche/content/themeContent'
import type { CahierTooltipComparison, CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import { formatServedRank, formatServedRankAria } from '@/fiche/figureGrammaire'
import { number, ratiosOf, sourceOf, statusLabels, statusOf, stockOf } from './model'
import type { HlmCommune } from './model'
import { compareSnapshotValues, snapshotCategories, snapshotComparison, valueFor } from './snapshotProjection'
import type { LevySnapshotMetric, SnapshotMetric } from './snapshotProjection'

const SOURCES: readonly ContentSource[] = [
  {
    id: 'sru-2026',
    source: 'Ministère chargé du logement — Communes et inventaire SRU',
    version: '2026 · inventaire 2025',
    referenceDate: '2025-01-01',
    publicationDate: null,
    url: 'https://www.data.gouv.fr/datasets/communes-et-inventaire-sru',
  },
  {
    id: 'rpls-2025',
    source: 'SDES — RPLS',
    version: 'agrégats communaux',
    referenceDate: '2025-01-01',
    publicationDate: null,
    url: 'https://www.statistiques.developpement-durable.gouv.fr/media/8938/download?inline',
    datedLinks: [{ label: '2025', url: 'https://www.statistiques.developpement-durable.gouv.fr/media/8938/download?inline' }],
  },
  {
    id: 'rp-2023',
    source: 'INSEE — recensement de la population, logements',
    version: '2023',
    referenceDate: null,
    publicationDate: null,
    url: 'https://api.insee.fr/melodi/file/DS_RP_LOGEMENT_PRINC/DS_RP_LOGEMENT_PRINC_2023_CSV_FR',
  },
]

/** Page-level source register; the section body carries its three measured sources. */
export const HABITAT_SNAPSHOT_SOURCE_REGISTER: readonly ContentSource[] = [
  ...SOURCES,
  {
    id: 'sru-proximity',
    source: 'INSEE — populations et compositions EPCI / unités urbaines',
    version: 'EPCI 2025 · population et UU 2026',
    referenceDate: null,
    publicationDate: null,
  },
]

const PROXIMITY_NOTE = '* « Proches » : Commune hors champ, mais tous les seuils de la loi SRU sont atteints ou à moins de 10 % en dessous.'
const PARTIAL_EPCI_NOTE = '* Périmètre breton seulement : les moyennes, les rangs et le nuage portent sur les communes bretonnes du groupe ; les conditions SRU utilisent le groupement administratif complet.'
const FOOTER_NOTE = 'Prototype #1039 · données d’exploration, hors publication. La base légale est représentée par le taux SRU publié ; son effectif exact n’est pas diffusé. Les logements vacants sont exclus de la base virtuelle. Selon la commune, les comptes SRU et RPLS n’ont pas le même périmètre.'

const CATEGORY_LABELS: readonly {
  key: HabitatSruCategoryEvidence['key']
  label: string
  definition: string | null
}[] = [
  { key: 'met', label: 'Objectif atteint', definition: null },
  { key: 'deficit', label: 'Déficit', definition: null },
  {
    key: 'carence',
    label: 'Carence',
    definition: 'Déficit prononcé au sens de la loi SRU, distinct du déficit simple.',
  },
  { key: 'exempt', label: 'Exemptées', definition: null },
  { key: 'near', label: 'Proches*', definition: null },
  { key: 'outside', label: 'Non concerné', definition: null },
]

function omittedNote(counts: Record<HabitatSruStatus, number>): string | null {
  return counts.unknown ? `${counts.unknown} ${counts.unknown === 1 ? 'proximité à vérifier' : 'proximités à vérifier'}.` : null
}

function displayCounts(communes: readonly HlmCommune[]) {
  const counts = snapshotCategories(communes)
  return { ...counts, near: counts.near + counts.discordant, discordant: 0, entrant: 0 }
}

function categoriesFor(counts: ReturnType<typeof displayCounts>): readonly HabitatSruCategoryEvidence[] {
  return CATEGORY_LABELS.map((category) => ({ ...category, count: counts[category.key] }))
}

function badgeObjective(target: number | null): string | null {
  if (target === null) return null
  return `Objectif : ${number(target, Number.isInteger(target) ? 0 : 1)} %`
}

type LevyRank = ReturnType<typeof compareSnapshotValues>['rank']

/** Median, never a mean: a few fiscal-base outliers would distort the group reference. */
function median(values: readonly number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** The ratio is rapporté to missing dwellings, never a price per dwelling. */
const ratioOfLevy = (commune: HlmCommune) => (commune.shortfall ?? 0) > 0
  ? (commune.levy ?? 0) / commune.shortfall! : 0

function shareLabel(share: number | null): string {
  if (share === null) return 'Non disponible'
  const percent = Math.round(share * 1000) / 10
  return `${number(percent, Number.isInteger(percent) ? 0 : 1)} %`
}

const euro = (value: number | null) => value === null ? 'Non disponible' : `${number(value)} €`

interface LevyStats {
  subject: readonly HlmCommune[]
  total: number
  payers: number
  payerLevies: number[]
  share: number | null
  shortfall: number
  ratio: number
}

function levyStats(members: readonly HlmCommune[]): LevyStats {
  const subject = members.filter((commune) => commune.levy !== null && commune.levy !== undefined)
  const total = subject.reduce((sum, commune) => sum + commune.levy!, 0)
  const payerLevies = subject.filter((commune) => commune.levy! > 0).map((commune) => commune.levy!)
  const shortfall = members.reduce((sum, commune) => sum + (commune.shortfall ?? 0), 0)
  return {
    subject, total, payers: payerLevies.length, payerLevies,
    share: members.length ? payerLevies.length / members.length : null,
    shortfall, ratio: shortfall > 0 ? total / shortfall : 0,
  }
}

/** Same served-rank mechanism as the other SRU metrics: rank 1 = largest, ties shown. */
function levyRank(code: string, metric: LevySnapshotMetric, values: readonly { code: string; value: number }[]): LevyRank {
  return compareSnapshotValues(code, metric, values).rank
}

function comparisonCell(value: string | null, rank: LevyRank, ariaLabel: string): CahierTooltipComparison | null {
  if (value === null) return null
  return { value, rank: formatServedRank(rank), rankAria: formatServedRankAria(rank), rankEvidence: rank, ariaLabel }
}

function levyEvidence(line: string | null, rows: HabitatSruLevyEvidence['rows']): HabitatSruLevyEvidence {
  return { line, tooltipTitle: HABITAT_SRU_COPY.levy.tooltipTitle, note: HABITAT_SRU_COPY.levy.note, rows }
}

const rankAria = (rank: LevyRank) => formatServedRankAria(rank) ?? 'non disponible'

/** The three commune display states and their comparison rows, resolved once. */
function communeLevy(focal: HlmCommune, group: readonly HlmCommune[], comparisonNone: boolean): HabitatSruLevyEvidence {
  const copy = HABITAT_SRU_COPY.levy
  const levy = focal.levy ?? null
  const noLine = levy === null || focal.exempt === true
  const line = noLine ? null
    : levy! > 0 ? `${copy.amountPrefix} : ${number(levy)} €`
      : copy.none
  if (noLine) return levyEvidence(line, [])

  const medianLevy = median(levyStats(group).payerLevies)
  const share = levyStats(group).share
  const medianShortfall = median(group.map((commune) => commune.shortfall ?? 0))
  const medianRatio = median(group.map(ratioOfLevy))
  const ranks = {
    levy: levyRank(focal.code, 'levy', group.map((commune) => ({ code: commune.code, value: commune.levy ?? 0 }))),
    shortfall: levyRank(focal.code, 'shortfall', group.map((commune) => ({ code: commune.code, value: commune.shortfall ?? 0 }))),
    ratio: levyRank(focal.code, 'levyPerShortfall', group.map((commune) => ({ code: commune.code, value: ratioOfLevy(commune) }))),
  }
  const focalLevy = levy! > 0 ? euro(levy) : copy.none
  const rows: CahierTooltipRow[] = [
    {
      label: copy.rows.levy, value: focalLevy, tone: 'neutral',
      ariaLabel: `${copy.rows.levy} : ${focalLevy}. Référence : ${copy.rows.levyMedian} (${euro(medianLevy)}) ; ${copy.rows.payerShare} : ${shareLabel(share)}.`,
      comparison: comparisonNone ? null : comparisonCell(
        euro(medianLevy), ranks.levy,
        `Groupe comparé : ${copy.rows.levyMedian}, ${euro(medianLevy)} ; ${shareLabel(share)} de communes qui paient ; rang ${rankAria(ranks.levy)}, communes qui ne paient pas comptées à 0 €.`,
      ),
    },
    { label: copy.rows.levyMedian, value: euro(medianLevy), tone: 'neutral', comparison: null },
    { label: copy.rows.payerShare, value: shareLabel(share), tone: 'neutral', comparison: null },
    {
      label: copy.rows.shortfall, value: number(focal.shortfall ?? 0), tone: 'neutral',
      comparison: comparisonNone ? null : comparisonCell(
        number(medianShortfall), ranks.shortfall,
        `Groupe comparé : médiane des logements manquants, ${number(medianShortfall)} ; rang ${rankAria(ranks.shortfall)}.`,
      ),
    },
    {
      label: copy.rows.perShortfall, value: `${number(ratioOfLevy(focal))} €`, tone: 'neutral',
      comparison: comparisonNone ? null : comparisonCell(
        `${number(medianRatio)} €`, ranks.ratio,
        `Groupe comparé : médiane du rapport prélèvement / logements manquants, ${number(medianRatio)} € ; rang ${rankAria(ranks.ratio)}.`,
      ),
    },
  ]
  return levyEvidence(line, rows)
}

/** EPCI and département: plain sums of member communes, compared with same-level peers. */
function aggregateLevy(
  code: string,
  members: readonly HlmCommune[],
  peers: readonly { code: string; members: readonly HlmCommune[] }[],
  comparisonNone: boolean,
): HabitatSruLevyEvidence {
  const copy = HABITAT_SRU_COPY.levy
  const focal = levyStats(members)
  if (!focal.subject.length) return levyEvidence(null, [])
  const unit = focal.payers === 1 ? copy.communeSingular : copy.communePlural
  const line = focal.payers > 0
    ? `${copy.amountPrefix} : ${number(focal.total)} € · ${number(focal.payers)} ${unit}`
    : copy.none
  const peerStats = peers.map((peer) => levyStats(peer.members))
  const rankOf = (metric: LevySnapshotMetric, values: readonly number[]) => levyRank(code, metric, [
    ...peers.map((peer, index) => ({ code: peer.code, value: values[index]! })),
    { code, value: values[values.length - 1]! },
  ])
  const ranks = {
    levy: rankOf('levy', [...peerStats.map((peer) => peer.total), focal.total]),
    payers: rankOf('levyPayers', [...peerStats.map((peer) => peer.payers), focal.payers]),
    shortfall: rankOf('shortfall', [...peerStats.map((peer) => peer.shortfall), focal.shortfall]),
    ratio: rankOf('levyPerShortfall', [...peerStats.map((peer) => peer.ratio), focal.ratio]),
  }
  const medianLevy = median(peerStats.map((peer) => peer.total))
  const medianPayers = median(peerStats.map((peer) => peer.payers))
  const medianShortfall = median(peerStats.map((peer) => peer.shortfall))
  const medianRatio = median(peerStats.map((peer) => peer.ratio))
  const rows: CahierTooltipRow[] = [
    {
      label: copy.rows.levy, value: euro(focal.total), tone: 'neutral',
      comparison: comparisonNone ? null : comparisonCell(
        euro(medianLevy), ranks.levy,
        `Groupe comparé : ${copy.rows.levyMedianPeers}, ${euro(medianLevy)} ; rang ${rankAria(ranks.levy)} (somme des communes membres).`,
      ),
    },
    { label: copy.rows.levyMedianPeers, value: euro(medianLevy), tone: 'neutral', comparison: null },
    {
      label: copy.rows.payers, value: `${number(focal.payers)} ${unit}`, tone: 'neutral',
      comparison: comparisonNone ? null : comparisonCell(
        medianPayers === null ? null : number(medianPayers), ranks.payers,
        `Groupe comparé : médiane du nombre de communes qui paient, ${number(medianPayers)} ; rang ${rankAria(ranks.payers)}.`,
      ),
    },
    {
      label: copy.rows.shortfallSum, value: number(focal.shortfall), tone: 'neutral',
      comparison: comparisonNone ? null : comparisonCell(
        number(medianShortfall), ranks.shortfall,
        `Groupe comparé : médiane des sommes de logements manquants, ${number(medianShortfall)} ; rang ${rankAria(ranks.shortfall)}.`,
      ),
    },
    {
      label: copy.rows.perShortfall, value: `${number(focal.ratio)} €`, tone: 'neutral',
      comparison: comparisonNone ? null : comparisonCell(
        `${number(medianRatio)} €`, ranks.ratio,
        `Groupe comparé : médiane du rapport prélèvement / logements manquants, ${number(medianRatio)} € ; rang ${rankAria(ranks.ratio)}.`,
      ),
    },
  ]
  return levyEvidence(line, rows)
}

function proseFor(focal: HlmCommune, comparisonNone: boolean): readonly TextBlock[] {
  const sourceCaveat = comparisonNone
    ? null
    : 'Lorsque le groupe comparé mêle des taux SRU publiés et des parts RPLS, ces sources n’ont ni le même périmètre ni le même millésime.'
  const second = focal.scope
    ? 'Le repère d’objectif tracé sur la base virtuelle est hypothétique : l’obligation légale porte sur la base légale. Le statut officiel de la commune reste indépendant de la position des points.'
    : 'Aucun objectif légal ne s’applique ici : la proximité signalée relève d’une convention d’analyse, pas d’une obligation ni d’une prévision. Le statut officiel reste indépendant de la position des points.'
  return [
    [text('Le parc social se lit sur deux bases. La base légale rapporte le stock aux résidences principales ; la base virtuelle rapporte le même stock aux résidences principales et secondaires. Les résidences secondaires peuvent abaisser la part virtuelle sans qu’un logement social disparaisse, mais l’écart entre les deux bases tient aussi à l’instrument et au millésime de chaque source.')],
    [text(sourceCaveat ? `${second} ${sourceCaveat}` : second)],
  ]
}

function metricFor(
  key: SnapshotMetric,
  focal: HlmCommune,
  group: readonly HlmCommune[],
  comparisonNone: boolean,
): HabitatSruMetricEvidence {
  const comparison = snapshotComparison(focal, group, key)
  const title = key === 'actual'
    ? (focal.legalRate !== null ? 'Base légale SRU' : 'Base résidences principales')
    : 'Base virtuelle : principales + secondaires'
  return {
    key,
    title,
    focalValue: valueFor(focal, key),
    comparisonMean: comparisonNone ? null : comparison.mean,
    comparisonRank: comparisonNone ? null : comparison.rank,
    objectiveVisible: focal.target !== null && (key === 'virtual' || focal.legalRate !== null),
    unavailableNote: comparisonNone
      ? null
      : comparison.mean === null
        ? 'Comparaison indisponible'
        : null,
  }
}

function cloudPointFor(commune: HlmCommune, focalCode: string | null): HabitatSruCloudPointEvidence | null {
  const ratios = ratiosOf(commune)
  if (!ratios) return null
  return {
    code: commune.code,
    name: commune.name,
    status: statusOf(commune),
    statusLabel: statusLabels[statusOf(commune)],
    x: ratios.x,
    y: ratios.y,
    legalRate: commune.legalRate,
    target: commune.target,
    actualLabel: commune.legalRate !== null ? 'Base légale SRU' : 'Résidences principales',
    sourceLabel: sourceOf(commune),
    isFocal: commune.code === focalCode,
  }
}

interface HabitatComparisonInput {
  comparisonLabel: string | null
  comparisonNone: boolean
  partialEpci: boolean
}

export interface HabitatSruSectionInput extends HabitatComparisonInput {
  territory: { type: 'commune'; code: string; name: string }
  focal: HlmCommune
  group: readonly HlmCommune[]
}

function comparisonCategories(input: HabitatComparisonInput, communes: readonly HlmCommune[]) {
  const counts = displayCounts(communes)
  return {
    comparisonLabel: input.comparisonLabel,
    comparisonNone: input.comparisonNone,
    partialEpci: input.partialEpci,
    categories: categoriesFor(counts),
    categoryUnit: 'communes' as const,
    omittedNote: input.comparisonNone ? null : omittedNote(counts),
    proximityNote: PROXIMITY_NOTE,
  }
}

export function buildHabitatSruSection(input: HabitatSruSectionInput): HabitatSruSection {
  const { focal, group } = input
  const ordered = [
    ...group.filter((commune) => commune.code !== focal.code),
    focal,
  ]
  const points = ordered
    .map((commune) => cloudPointFor(commune, focal.code))
    .filter((point): point is HabitatSruCloudPointEvidence => point !== null)
  const status = statusOf(focal)

  return {
    key: 'parc-social-communal',
    label: HABITAT_SRU_COPY.sectionTitle,
    availability: 'complete',
    indicators: [],
    evidence: {
      kind: 'habitat-sru-parc-social',
      territory: input.territory,
      focalName: focal.name,
      status,
      statusLabel: statusLabels[status],
      levy: communeLevy(focal, group, input.comparisonNone),
      target: focal.target,
      entry: focal.entry ?? null,
      classificationNote: focal.classificationNote || null,
      prose: proseFor(focal, input.comparisonNone),
      sources: SOURCES,
      figureTitles: HABITAT_SRU_COPY.figures,
      metrics: [
        metricFor('actual', focal, group, input.comparisonNone),
        metricFor('virtual', focal, group, input.comparisonNone),
      ],
      ...comparisonCategories(input, group),
      comparisonNote: input.comparisonNone || group.some((commune) => commune.code === focal.code)
        ? null
        : 'Commune suivie hors du groupe : pas de rang.',
      partialEpciNote: input.partialEpci ? PARTIAL_EPCI_NOTE : null,
      footerNote: FOOTER_NOTE,
      points,
    },
    provenance: SOURCES.map((source) => `${source.source} ${source.version}`),
    lecture: null,
    explorationTargets: [],
  }
}

export interface HabitatAggregatePeer {
  code: string
  name: string
  members: readonly HlmCommune[]
}

interface HabitatAggregateInput extends HabitatComparisonInput {
  territory: { type: 'epci' | 'departement'; code: string; name: string }
  members: readonly HlmCommune[]
  peers: readonly HabitatAggregatePeer[]
}

function summedShares(communes: readonly HlmCommune[]) {
  let stock = 0, principal = 0, secondary = 0
  for (const commune of communes) {
    const count = stockOf(commune)
    // Do not report a territory-wide share for an incomplete inventory.
    if (count === null) return { actual: null, virtual: null }
    stock += count
    principal += commune.principal
    secondary += commune.secondary
  }
  return {
    actual: principal > 0 ? 100 * stock / principal : null,
    virtual: principal + secondary > 0 ? 100 * stock / (principal + secondary) : null,
  }
}

export function buildHabitatAggregateSection(input: HabitatAggregateInput): HabitatSruSection {
  const { territory, members } = input
  const shares = summedShares(members)
  const peers = input.comparisonNone ? [] : input.peers
  const observations = peers.map((peer) => ({ ...peer, shares: summedShares(peer.members) }))
  const counts = displayCounts(members)
  const level = territory.type === 'epci' ? 'EPCI' : 'départements'
  const metric = (key: SnapshotMetric, title: string): HabitatSruMetricEvidence => {
    const comparison = compareSnapshotValues(territory.code, key, observations.map((peer) => ({ code: peer.code, value: peer.shares[key] })))
    return {
      key, title, focalValue: shares[key], comparisonMean: comparison.mean,
      comparisonRank: comparison.rank, objectiveVisible: false,
      unavailableNote: !input.comparisonNone && comparison.mean === null ? 'Comparaison indisponible' : null,
    }
  }
  const points = [...observations.filter((peer) => peer.code !== territory.code), { ...territory, shares }]
    .flatMap(({ code, name, shares: { actual: x, virtual: y } }): HabitatSruCloudPointEvidence[] => x === null || y === null ? [] : [{
      code, name, x, y, isFocal: code === territory.code, status: null, statusLabel: null,
      legalRate: null, target: null, actualLabel: 'Résidences principales', sourceLabel: 'Stocks SRU ou RPLS et recensement',
    }])
  return {
    key: 'parc-social-communal',
    label: HABITAT_SRU_COPY.sectionTitle,
    availability: 'complete',
    indicators: [],
    evidence: {
      kind: 'habitat-sru-parc-social', territory, focalName: territory.name,
      status: null, statusLabel: null, levy: aggregateLevy(territory.code, members, peers, input.comparisonNone),
      target: null, entry: null, classificationNote: null,
      memberStatuses: categoriesFor(counts),
      memberOmittedNote: omittedNote(counts),
      memberPoints: members.map((commune) => cloudPointFor(commune, null))
        .filter((point): point is HabitatSruCloudPointEvidence => point !== null),
      prose: [
        [text('Le même stock social est rapporté à deux bases du recensement : les résidences principales seules, puis les résidences principales et secondaires. Chaque part est calculée à partir des effectifs additionnés, pas d’une moyenne des taux communaux.')],
        [text('Le stock provient de l’inventaire SRU lorsqu’il est disponible et du RPLS sinon. Ces parts ne sont pas des taux légaux SRU : les situations concernent les communes, pas un objectif pour le territoire.')],
        ...(!input.comparisonNone ? [[text(`Chaque territoire mesurable pèse autant dans la moyenne du groupe comparé. Le tableau dénombre les communes qui composent ces ${level}, pas les territoires eux-mêmes.`)]] : []),
      ],
      sources: SOURCES,
      figureTitles: HABITAT_SRU_COPY.figures,
      metrics: [metric('actual', 'Base résidences principales'), metric('virtual', 'Base virtuelle : principales + secondaires')],
      ...comparisonCategories(input, peers.flatMap((peer) => peer.members)),
      comparisonNote: input.comparisonNone || !peers.length || peers.some((peer) => peer.code === territory.code)
        ? null : 'Territoire suivi hors du groupe : pas de rang.',
      partialEpciNote: input.partialEpci ? '* Pour les EPCI à cheval sur la Bretagne, seules les communes bretonnes sont prises en compte.' : null,
      footerNote: 'Prototype #1039 · données d’exploration, hors publication. Les logements vacants sont exclus. Les inventaires SRU et RPLS n’ont pas le même périmètre.',
      points,
    },
    provenance: SOURCES.map((source) => `${source.source} ${source.version}`),
    lecture: null,
    explorationTargets: [],
  }
}

/** Badge copy is app-owned presentation over the evidence's served status/target. */
export function habitatStatusBadge(evidence: HabitatSruEvidence): string {
  const objective = badgeObjective(evidence.target)
  return objective ? `${objective} — ${evidence.statusLabel}` : evidence.statusLabel ?? ''
}
