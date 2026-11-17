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
import { number, ratiosOf, sourceOf, statusLabels, statusOf } from './model'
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

const PROXIMITY_NOTE = '* « Proches » : tous les seuils d’une même voie EPCI ou unité urbaine sont atteints ou à moins de 10 % en dessous.'
const PARTIAL_EPCI_NOTE = '* Périmètre breton seulement : les moyennes, les rangs et le nuage portent sur les communes bretonnes du groupe ; les conditions SRU utilisent le groupement administratif complet.'
const MIXED_REFERENCE_NOTE = 'Groupe mixte : taux SRU publiés ou parts RPLS selon la commune ; les comptes SRU et RPLS n’ont pas le même périmètre.'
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

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count > 1 ? pluralForm : singular}`
}

function omittedNote(counts: Record<HabitatSruStatus, number>): string | null {
  const parts = [
    counts.entrant ? plural(counts.entrant, 'sans inventaire', 'sans inventaire') : null,
    counts.discordant ? plural(counts.discordant, 'discordance', 'discordances') : null,
    counts.unknown ? plural(counts.unknown, 'proximité à vérifier', 'proximités à vérifier') : null,
  ].filter((part): part is string => part !== null)
  return parts.length ? `${parts.join(' · ')}.` : null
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

function cloudPointFor(commune: HlmCommune, focalCode: string): HabitatSruCloudPointEvidence | null {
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

export interface HabitatSruSectionInput {
  territory: { type: 'commune'; code: string; name: string }
  focal: HlmCommune
  group: readonly HlmCommune[]
  comparisonLabel: string | null
  comparisonNone: boolean
  partialEpci: boolean
}

export function buildHabitatSruSection(input: HabitatSruSectionInput): HabitatSruSection {
  const { focal, group } = input
  const counts = snapshotCategories(group)
  const categories = CATEGORY_LABELS.map((category) => ({
    ...category,
    count: counts[category.key],
  }))
  const mixedReference = group.some((commune) => commune.inventory !== null)
    && group.some((commune) => commune.inventory === null)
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
      comparisonLabel: input.comparisonLabel,
      comparisonNone: input.comparisonNone,
      partialEpci: input.partialEpci,
      mixedReference,
      comparisonNote: input.comparisonNone || group.some((commune) => commune.code === focal.code)
        ? null
        : 'Commune suivie hors du groupe : pas de rang.',
      categories,
      omittedNote: input.comparisonNone ? null : omittedNote(counts),
      proximityNote: PROXIMITY_NOTE,
      partialEpciNote: input.partialEpci ? PARTIAL_EPCI_NOTE : null,
      mixedReferenceNote: input.comparisonNone ? null : mixedReference ? MIXED_REFERENCE_NOTE : null,
      footerNote: FOOTER_NOTE,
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
  return objective ? `${objective} — ${evidence.statusLabel}` : evidence.statusLabel
}
