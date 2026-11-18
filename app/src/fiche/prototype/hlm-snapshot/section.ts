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
  HabitatSruMetricEvidence,
  HabitatSruSection,
  HabitatSruStatus,
} from '@/fiche/content/habitatSruSnapshot'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import { text } from '@/fiche/content/themeContent'
import { number, ratiosOf, sourceOf, statusLabels, statusOf, statusOrder, stockOf } from './model'
import type { HlmCommune } from './model'
import { snapshotCategories, snapshotComparison, valueFor } from './snapshotProjection'
import type { SnapshotMetric } from './snapshotProjection'

const SOURCES: readonly ContentSource[] = [
  {
    id: 'sru-2026',
    source: 'Ministère chargé du logement — inventaire SRU',
    version: '2026 · inventaire 2025',
    referenceDate: '2025-01-01',
    publicationDate: null,
    url: 'https://www.ecologie.gouv.fr/politiques-publiques/larticle-55-loi-solidarite-renouvellement-urbain-sru',
  },
  {
    id: 'rpls-2025',
    source: 'SDES — RPLS',
    version: '2025',
    referenceDate: '2025-01-01',
    publicationDate: null,
    url: 'https://www.statistiques.developpement-durable.gouv.fr/media/8938/download?inline',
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

function badgeObjective(target: number | null): string | null {
  if (target === null) return null
  return `Objectif : ${number(target, Number.isInteger(target) ? 0 : 1)} %`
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
  group: readonly HlmCommune[]
  comparisonLabel: string | null
  comparisonNone: boolean
  partialEpci: boolean
}

export interface HabitatSruSectionInput extends HabitatComparisonInput {
  territory: { type: 'commune'; code: string; name: string }
  focal: HlmCommune
}

function comparisonCategories(input: HabitatComparisonInput) {
  const counts = displayCounts(input.group)
  return {
    comparisonLabel: input.comparisonLabel,
    comparisonNone: input.comparisonNone,
    partialEpci: input.partialEpci,
    categories: CATEGORY_LABELS.map((category) => ({ ...category, count: counts[category.key] })),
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
    label: 'Le parc social communal',
    availability: 'complete',
    indicators: [],
    evidence: {
      kind: 'habitat-sru-parc-social',
      territory: input.territory,
      focalName: focal.name,
      status,
      statusLabel: statusLabels[status],
      target: focal.target,
      entry: focal.entry ?? null,
      classificationNote: focal.classificationNote || null,
      prose: proseFor(focal, input.comparisonNone),
      sources: SOURCES,
      figureTitles: {
        bars: 'La place du logement social',
        cloud: input.comparisonNone ? 'Le parc social dans la commune' : 'Le parc social dans le groupe comparé',
      },
      metrics: [
        metricFor('actual', focal, group, input.comparisonNone),
        metricFor('virtual', focal, group, input.comparisonNone),
      ],
      ...comparisonCategories(input),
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

interface HabitatAggregateInput extends HabitatComparisonInput {
  territory: { type: 'epci' | 'departement'; code: string; name: string }
  members: readonly HlmCommune[]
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
  const reference = summedShares(input.comparisonNone ? [] : input.group)
  const counts = displayCounts(members)
  const metric = (key: SnapshotMetric, title: string): HabitatSruMetricEvidence => ({
    key, title, focalValue: shares[key], comparisonMean: reference[key],
    comparisonRank: null, objectiveVisible: false,
    unavailableNote: !input.comparisonNone && reference[key] === null ? 'Comparaison indisponible' : null,
  })
  return {
    key: 'parc-social-communal',
    label: territory.type === 'epci' ? 'Le parc social intercommunal' : 'Le parc social départemental',
    availability: 'complete',
    indicators: [],
    evidence: {
      kind: 'habitat-sru-parc-social', territory, focalName: territory.name,
      status: null, statusLabel: null, target: null, entry: null, classificationNote: null,
      memberStatuses: statusOrder.filter((key) => counts[key] > 0).map((key) => ({
        key, count: counts[key], label: CATEGORY_LABELS.find((category) => category.key === key)?.label ?? statusLabels[key],
      })),
      prose: [
        [text('Le même stock social est rapporté à deux bases du recensement : les résidences principales seules, puis les résidences principales et secondaires. Chaque part est calculée à partir des effectifs additionnés, pas d’une moyenne des taux communaux.')],
        [text('Le stock provient de l’inventaire SRU lorsqu’il est disponible et du RPLS sinon. Ces parts ne sont pas des taux légaux SRU : les badges décrivent les situations des communes, pas un objectif pour le territoire.')],
      ],
      sources: SOURCES,
      figureTitles: { bars: 'La place du logement social', cloud: 'Le parc social dans les communes du territoire' },
      metrics: [metric('actual', 'Base résidences principales'), metric('virtual', 'Base virtuelle : principales + secondaires')],
      ...comparisonCategories(input),
      comparisonNote: null,
      partialEpciNote: input.partialEpci ? '* Pour les EPCI à cheval sur la Bretagne, seules les communes bretonnes sont prises en compte.' : null,
      footerNote: 'Prototype #1039 · données d’exploration, hors publication. Les logements vacants sont exclus. Les inventaires SRU et RPLS n’ont pas le même périmètre.',
      points: members.map((commune) => cloudPointFor(commune, null)).filter((point) => point !== null),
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
