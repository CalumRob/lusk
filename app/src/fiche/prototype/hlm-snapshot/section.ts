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
  HabitatSruLevyScalarEvidence,
  HabitatSruLevyState,
  HabitatSruMetricEvidence,
  HabitatSruSection,
  HabitatSruStatus,
} from '@/fiche/content/habitatSruSnapshot'
import { HABITAT_SRU_COPY } from '@/fiche/content/habitatPresentationCopy'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import { text } from '@/fiche/content/themeContent'
import { formatServedRankAria } from '@/fiche/figureGrammaire'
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

const euro = (value: number) => `${number(value)} €`

/** « Exemptée » is a SRU situation, not an exclusion from the SRU scope. */
const levyState = (commune: HlmCommune): HabitatSruLevyState =>
  commune.scope === false ? 'out-of-scope' : commune.exempt === true ? 'exempt' : 'subject'
const levySubject = (commune: HlmCommune) => levyState(commune) === 'subject'
const hasShortfall = (commune: HlmCommune) => commune.shortfall !== null && commune.shortfall !== undefined

interface LevySums { levy: number; shortfall: number; subject: number; shortfallKnown: number }

/** Sums over subject communes only; an unmeasured shortfall neither adds a fake zero nor counts in a rank. */
function levySums(members: readonly HlmCommune[]): LevySums {
  const subject = members.filter(levySubject)
  const withShortfall = subject.filter(hasShortfall)
  return {
    levy: subject.reduce((sum, commune) => sum + (commune.levy ?? 0), 0),
    shortfall: withShortfall.reduce((sum, commune) => sum + commune.shortfall!, 0),
    subject: subject.length,
    shortfallKnown: withShortfall.length,
  }
}

/** Same served-rank mechanism as the bars: rank 1 = largest, ties shown.
 *  A territory may appear twice in a selection (the focal alongside its peers):
 *  keep its last value once so the rank size counts distinct territories only. */
function levyRank(code: string, metric: LevySnapshotMetric, values: readonly { code: string; value: number }[]): LevyRank {
  const distinct = new Map<string, number>()
  for (const entry of values) distinct.set(entry.code, entry.value)
  return compareSnapshotValues(code, metric, [...distinct].map(([entryCode, value]) => ({ code: entryCode, value }))).rank
}

const rankNote = (rank: LevyRank, value: string, dash: string) => rank && value !== dash
  ? ` Rang ${formatServedRankAria(rank)} parmi les communes soumises au SRU du groupe comparé.`
  : ''

function levyScalar(
  label: string, value: string, rank: LevyRank, ariaLabel: string,
): HabitatSruLevyScalarEvidence {
  return { label, value, rank, ariaLabel }
}

/** The compared pair: sums over communes subject to SRU, carrying the focal's served ranks. */
function groupScalars(
  members: readonly HlmCommune[],
  ranks: { levy: LevyRank; shortfall: LevyRank },
) {
  const copy = HABITAT_SRU_COPY.levy
  const sums = levySums(members)
  // A sum exists only when its own measure exists: subject communes for the levy,
  // published shortfalls for the gap. A dash never carries a rank sentence.
  const levyValue = sums.subject > 0 ? euro(sums.levy) : copy.unknown
  const shortfallValue = sums.shortfallKnown > 0 ? number(sums.shortfall) : copy.unknown
  return [
    levyScalar(copy.scalarLabels.levy, levyValue, levyValue === copy.unknown ? null : ranks.levy,
      `Groupe comparé : somme des prélèvements des communes soumises au SRU, ${levyValue}.${rankNote(ranks.levy, levyValue, copy.unknown)}`),
    levyScalar(copy.scalarLabels.shortfall, shortfallValue, shortfallValue === copy.unknown ? null : ranks.shortfall,
      `Groupe comparé : somme des logements manquants des communes soumises au SRU, ${shortfallValue}.${rankNote(ranks.shortfall, shortfallValue, copy.unknown)}`),
  ] as const
}

function communeLevy(focal: HlmCommune, group: readonly HlmCommune[], comparisonNone: boolean): HabitatSruLevyEvidence {
  const copy = HABITAT_SRU_COPY.levy
  const state = levyState(focal)
  const subject = state === 'subject'
  const subjectPeers = group.filter(levySubject)
  const shortfallPeers = subjectPeers.filter(hasShortfall)
  const ranks = subject && !comparisonNone ? {
    levy: levyRank(focal.code, 'levy', subjectPeers.map((commune) => ({ code: commune.code, value: commune.levy ?? 0 }))),
    shortfall: hasShortfall(focal)
      ? levyRank(focal.code, 'shortfall', shortfallPeers.map((commune) => ({ code: commune.code, value: commune.shortfall! })))
      : null,
  } : { levy: null, shortfall: null }
  // Hors champ → a state; exempt → in scope but pays nothing; subject → its levy.
  const levyValue = state === 'out-of-scope' ? copy.unknown : euro(focal.levy ?? 0)
  const shortfallValue = subject && hasShortfall(focal) ? number(focal.shortfall!) : copy.unknown
  return {
    state,
    focal: [
      levyScalar(copy.scalarLabels.levy, levyValue, null, `${copy.scalarLabels.levy} : ${levyValue}.`),
      levyScalar(copy.scalarLabels.shortfall, shortfallValue, null, `${copy.scalarLabels.shortfall} : ${shortfallValue}.`),
    ],
    group: comparisonNone ? null : { scalars: groupScalars(group, ranks) },
  }
}

/** EPCI and département: the focal pair sums over its member communes, ranks over subject peers. */
function aggregateLevy(
  code: string,
  members: readonly HlmCommune[],
  peers: readonly { code: string; members: readonly HlmCommune[] }[],
  comparisonNone: boolean,
): HabitatSruLevyEvidence {
  const copy = HABITAT_SRU_COPY.levy
  const focal = levySums(members)
  const state: HabitatSruLevyState = focal.subject > 0 ? 'subject' : 'out-of-scope'
  const subject = state === 'subject'
  const peerSums = peers.map((peer) => ({ code: peer.code, sums: levySums(peer.members) }))
    .filter((peer) => peer.sums.subject > 0)
  const shortfallPeers = peers.map((peer) => ({ code: peer.code, sums: levySums(peer.members) }))
    .filter((peer) => peer.sums.shortfallKnown > 0)
  const ranks = subject && !comparisonNone ? {
    levy: levyRank(code, 'levy', [
      ...peerSums.map((peer) => ({ code: peer.code, value: peer.sums.levy })),
      { code, value: focal.levy },
    ]),
    shortfall: focal.shortfallKnown > 0
      ? levyRank(code, 'shortfall', [
        ...shortfallPeers.map((peer) => ({ code: peer.code, value: peer.sums.shortfall })),
        { code, value: focal.shortfall },
      ])
      : null,
  } : { levy: null, shortfall: null }
  const levyValue = subject ? euro(focal.levy) : copy.unknown
  const shortfallValue = subject && focal.shortfallKnown > 0 ? number(focal.shortfall) : copy.unknown
  return {
    state,
    focal: [
      levyScalar(copy.scalarLabels.levy, levyValue, null,
        `Somme des prélèvements des communes soumises au SRU : ${levyValue}.`),
      levyScalar(copy.scalarLabels.shortfall, shortfallValue, null,
        `Somme des logements manquants des communes soumises au SRU : ${shortfallValue}.`),
    ],
    group: comparisonNone ? null : { scalars: groupScalars(peers.flatMap((peer) => peer.members), ranks) },
  }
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
