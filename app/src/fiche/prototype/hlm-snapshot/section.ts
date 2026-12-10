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
import { isNouvelEntrant, number, ratiosOf, sourceOf, statusLabels, statusOf, stockOf } from './model'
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
  {
    id: 'pf-2025',
    source: 'DGCL — fiches DGF / OFGL dotations-communes',
    version: '2025 · Potentiel fiscal 4 taxes par hab.',
    referenceDate: '2025-01-01',
    publicationDate: null,
    url: 'https://data.ofgl.fr/explore/dataset/dotations-communes/',
  },
]

/** Page-level source register; the section body carries the measured sources above (incl. the PF producer of the modelled gross). */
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
  { key: 'entrant', ...HABITAT_SRU_COPY.levy.entrantCategory },
  { key: 'near', label: 'Proches*', definition: null },
  { key: 'outside', label: 'Non concerné', definition: null },
]

function omittedNote(counts: Record<HabitatSruStatus, number>): string | null {
  return counts.unknown ? `${counts.unknown} ${counts.unknown === 1 ? 'proximité à vérifier' : 'proximités à vérifier'}.` : null
}

function displayCounts(communes: readonly HlmCommune[]) {
  const counts = snapshotCategories(communes)
  return { ...counts, near: counts.near + counts.discordant, discordant: 0, 'no-inventory': 0 }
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

/**
 * Modelled gross (« brut reconstitué », hors majoration de carence) :
 * 0.25 × pfHab2025 × shortfall, the statutory rate of CCH art. L. 302-7
 * (25 % du potentiel fiscal par habitant × logements manquants), not a fit.
 * PF year verdict for the 2026 levy: exercice 2025 — the 2026 arrêtés read
 * « potentiel fiscal par habitant … en 2025 » / « au 01/01/2025 », and only
 * PF2025 puts 11 non-carencée payers of this fixture exactly at ratio 0.25
 * (none above), where PF2024/PF2023 put 13 above. The model ignores the
 * 5 %-of-fonctionnement cap and the 4 000 € floor of L. 302-7, hence
 * « reconstitué », never the notified gross. Computable only for a subject,
 * non-exempt commune with a known shortfall and a known PF.
 *
 * Carence range (art. L. 302-9-1 CCH): « Le prélèvement majoré ne peut être
 * supérieur à cinq fois le prélèvement mentionné à l'article L. 302-7 » and
 * « ne peut excéder 5 % [7,5 % si PF/hab ≥ 150 % du médian] du montant des
 * dépenses réelles de fonctionnement … au titre du pénultième exercice ».
 * For a carencée reading the gross total (base + majoration, before the
 * deductible expenditure that L. 302-7/L. 302-9-1 still deducts) therefore
 * lies, per member, between max(base, net) — deductions being ≥ 0, the
 * gross cannot fall below the net it produces (35299: base ≈ 32 753 € but
 * net 62 134 €, so the true gross total is at least the net) — and
 * 5 × base. The DRF ceiling is NOT applied here: no reliable per-commune
 * DRF series is in scope for this prototype (spot checks: Theix-Noyalo
 * CA2024 DRF 9.5 M€ → 5 % = 475 k€ < 5 × base 570 k€, so the DRF cap would
 * bind there unless its 7,5 % bracket applies; Saint-Méloir-des-Ondes
 * BP2025 DRF ≈ 4.0 M€ → 5 % ≈ 199 k€ > 5 × base 164 k€, so ×5 binds first).
 */
const grossFor = (commune: HlmCommune): number | null =>
  levySubject(commune) && hasShortfall(commune) && typeof commune.pfHab2025 === 'number'
    ? 0.25 * commune.pfHab2025 * commune.shortfall!
    : null

/** Any subject member in carence makes an aggregate net include a majoration. */
const carenceeAmong = (members: readonly HlmCommune[]) =>
  members.some((commune) => levySubject(commune) && commune.carence === true)

/** Any member inside the L. 302-7 entry-exemption window (see isNouvelEntrant). */
const entrantAmong = (members: readonly HlmCommune[]) => members.some((commune) => isNouvelEntrant(commune))

const entrantAria = (commune: HlmCommune): string => {
  const copy = HABITAT_SRU_COPY.levy
  // Never assert the exemption over a positive published charge.
  return (commune.levy ?? 0) > 0
    ? copy.entrantChargedAriaNote.replace('{entryYear}', String(commune.entryYear)).replace('{value}', euro(commune.levy!))
    : copy.entrantAriaNote.replace('{entryYear}', String(commune.entryYear))
}

const entrantMembersAria = (members: readonly HlmCommune[]): string => {
  const copy = HABITAT_SRU_COPY.levy
  return members.some((commune) => isNouvelEntrant(commune) && (commune.levy ?? 0) > 0)
    ? copy.entrantMembersChargedAriaNote
    : copy.entrantMembersAriaNote
}

interface LevySums {
  levy: number
  shortfall: number
  subject: number
  shortfallKnown: number
  /** Sum of modelled base grosses (hors majoration) over gross-known members. */
  gross: number
  grossKnown: number
  /** Subject members whose gross cannot be modelled (unknown shortfall/PF). */
  grossExcluded: number
  /** Member-wise lower bound of the gross total: Σ min(max(baseᵢ, netᵢ), capᵢ). */
  grossLower: number
  /** Member-wise legal upper bound: Σ (5 × baseᵢ for carencée members, baseᵢ otherwise). */
  grossUpper: number
}

/** Sums over subject communes only; an unmeasured shortfall neither adds a fake zero nor counts in a rank. */
function levySums(members: readonly HlmCommune[]): LevySums {
  const subject = members.filter(levySubject)
  const withShortfall = subject.filter(hasShortfall)
  let gross = 0, grossLower = 0, grossUpper = 0, grossKnown = 0
  for (const commune of subject) {
    const base = grossFor(commune)
    if (base === null) continue
    // Members without a modelled gross (e.g. 35150, unknown shortfall)
    // contribute to neither sum nor bounds; callers disclose the exclusion
    // in the brut aria-label (grossExcluded), never as a silent total.
    const cap = commune.carence === true ? 5 * base : base
    gross += base
    grossLower += Math.min(Math.max(base, commune.levy ?? 0), cap)
    grossUpper += cap
    grossKnown += 1
  }
  return {
    levy: subject.reduce((sum, commune) => sum + (commune.levy ?? 0), 0),
    shortfall: withShortfall.reduce((sum, commune) => sum + commune.shortfall!, 0),
    subject: subject.length,
    shortfallKnown: withShortfall.length,
    gross,
    grossKnown,
    grossExcluded: subject.length - grossKnown,
    grossLower,
    grossUpper,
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

/**
 * Displayed modelled gross: a single ≈ value hors majoration, or — when any
 * summed member is carencée — the legal range [lower, upper] of levySums.
 * The formula/year explanation travels in the aria-label only (no tooltip).
 */
function grossDisplay(sums: LevySums, carencee: boolean): { text: string; ariaNote: string } {
  const copy = HABITAT_SRU_COPY.levy
  // No computable gross — or a zero partial sum with members excluded, where
  // the unknown members could only raise it — reads as unknown, never ≈ 0 €.
  if (sums.grossKnown === 0 || (sums.gross === 0 && sums.grossExcluded > 0)) {
    return { text: copy.unknown, ariaNote: '' }
  }
  const partial = sums.grossExcluded > 0
    ? ` ${copy.partialGrossAriaNote.replace('{known}', String(sums.grossKnown)).replace('{excluded}', String(sums.grossExcluded))}`
    : ''
  if (!carencee) {
    return { text: `${copy.grossPrefix} ${euro(sums.gross)}`, ariaNote: `${copy.brut.singleAriaNote}${partial}` }
  }
  return {
    text: `${copy.grossPrefix} ${number(sums.grossLower)} – ${euro(sums.grossUpper)}`,
    ariaNote: `${copy.brut.rangeAriaNote}${partial}`,
  }
}

const shortfallPartialNote = (sums: LevySums): string =>
  sums.subject > sums.shortfallKnown
    ? ` ${HABITAT_SRU_COPY.levy.partialShortfallAriaNote
      .replace('{known}', String(sums.shortfallKnown))
      .replace('{excluded}', String(sums.subject - sums.shortfallKnown))}`
    : ''

/** The compared triple: sums over communes subject to SRU, carrying the focal's served ranks on net and shortfall only. */
function groupScalars(
  members: readonly HlmCommune[],
  ranks: { levy: LevyRank; shortfall: LevyRank },
) {
  const copy = HABITAT_SRU_COPY.levy
  const sums = levySums(members)
  // A sum exists only when its own measure exists: subject communes for the levy,
  // published shortfalls for the gap, modelled grosses for the gross. A dash
  // never carries a rank sentence; the modelled gross never carries a rank.
  const levyValue = sums.subject > 0 ? euro(sums.levy) : copy.unknown
  const gross = grossDisplay(sums, carenceeAmong(members))
  const shortfallValue = sums.shortfallKnown > 0 ? number(sums.shortfall) : copy.unknown
  return [
    levyScalar(copy.scalarLabels.shortfall, shortfallValue, shortfallValue === copy.unknown ? null : ranks.shortfall,
      `Groupe comparé : somme des logements manquants des communes soumises au SRU, ${shortfallValue}.${rankNote(ranks.shortfall, shortfallValue, copy.unknown)}${shortfallPartialNote(sums)}`),
    levyScalar(copy.scalarLabels.levy, levyValue, levyValue === copy.unknown ? null : ranks.levy,
      `Groupe comparé : somme des prélèvements nets des communes soumises au SRU, ${levyValue}.${rankNote(ranks.levy, levyValue, copy.unknown)}`),
    levyScalar(copy.scalarLabels.gross, gross.text, null,
      `Groupe comparé : somme des bruts 2026 reconstitués des communes soumises au SRU, ${gross.text}.${gross.ariaNote ? ` ${gross.ariaNote}` : ''}`),
  ] as const
}

function communeLevy(focal: HlmCommune, group: readonly HlmCommune[], comparisonNone: boolean): HabitatSruLevyEvidence {
  const copy = HABITAT_SRU_COPY.levy
  const state = levyState(focal)
  const subject = state === 'subject'
  const subjectPeers = group.filter(levySubject)
  const shortfallPeers = subjectPeers.filter(hasShortfall)
  // Levy rank follows assujettissement: a nouvel entrant inside the L. 302-7
  // exemption window is excluded from the levy denominator (like exemptée),
  // itself included. The shortfall rank keeps entrants: they remain subject
  // to the triennial rattrapage (L. 302-8), so a known shortfall still ranks.
  const levyPeers = subjectPeers.filter((commune) => !isNouvelEntrant(commune))
  const ranks = subject && !comparisonNone ? {
    levy: !isNouvelEntrant(focal)
      ? levyRank(focal.code, 'levy', levyPeers.map((commune) => ({ code: commune.code, value: commune.levy ?? 0 })))
      : null,
    shortfall: hasShortfall(focal)
      ? levyRank(focal.code, 'shortfall', shortfallPeers.map((commune) => ({ code: commune.code, value: commune.shortfall! })))
      : null,
  } : { levy: null, shortfall: null }
  // Hors champ → a state; exempt → in scope but pays nothing; subject → its levy.
  const levyValue = state === 'out-of-scope' ? copy.unknown : euro(focal.levy ?? 0)
  const gross = grossDisplay(levySums([focal]), focal.carence === true)
  const shortfallValue = subject && hasShortfall(focal) ? number(focal.shortfall!) : copy.unknown
  return {
    state,
    focal: [
      levyScalar(copy.scalarLabels.shortfall, shortfallValue, null, `${copy.scalarLabels.shortfall} : ${shortfallValue}.`),
      levyScalar(copy.scalarLabels.levy, levyValue, null,
        `${copy.scalarLabels.levy} : ${levyValue}.${isNouvelEntrant(focal) ? ` ${entrantAria(focal)}` : ''}`),
      levyScalar(copy.scalarLabels.gross, gross.text, null,
        `${copy.scalarLabels.gross} : ${gross.text}.${gross.ariaNote ? ` ${gross.ariaNote}` : ''}`),
    ],
    group: comparisonNone ? null : { scalars: groupScalars(group, ranks) },
  }
}

/** EPCI and département: the focal triple sums over its member communes, ranks over subject peers. */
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
  // Levy rank basis = displayed quantity: a territory ranks on its full
  // displayed sum (window entrants' actually-charged levies included, e.g.
  // Plouigneau's 12 882 € inside dept 29's 511 227 €). Eligibility follows
  // assujettissement: a territory with no non-window subject member (all
  // entrants, like Morlaix agglo) leaves the denominator entirely.
  const hasNonEntrantSubject = (ms: readonly HlmCommune[]) =>
    levySums(ms.filter((commune) => !isNouvelEntrant(commune))).subject > 0
  const peerSums = peers
    .filter((peer) => hasNonEntrantSubject(peer.members))
    .map((peer) => ({ code: peer.code, sums: levySums(peer.members) }))
  const shortfallPeers = peers.map((peer) => ({ code: peer.code, sums: levySums(peer.members) }))
    .filter((peer) => peer.sums.shortfallKnown > 0)
  const ranks = subject && !comparisonNone ? {
    levy: hasNonEntrantSubject(members) ? levyRank(code, 'levy', [
      ...peerSums.map((peer) => ({ code: peer.code, value: peer.sums.levy })),
      { code, value: focal.levy },
    ]) : null,
    shortfall: focal.shortfallKnown > 0
      ? levyRank(code, 'shortfall', [
        ...shortfallPeers.map((peer) => ({ code: peer.code, value: peer.sums.shortfall })),
        { code, value: focal.shortfall },
      ])
      : null,
  } : { levy: null, shortfall: null }
  const levyValue = subject ? euro(focal.levy) : copy.unknown
  const gross = grossDisplay(focal, carenceeAmong(members))
  const shortfallValue = subject && focal.shortfallKnown > 0 ? number(focal.shortfall) : copy.unknown
  return {
    state,
    focal: [
      levyScalar(copy.scalarLabels.shortfall, shortfallValue, null,
        `Somme des logements manquants des communes soumises au SRU : ${shortfallValue}.${shortfallPartialNote(focal)}`),
      levyScalar(copy.scalarLabels.levy, levyValue, null,
        `Somme des prélèvements nets des communes soumises au SRU : ${levyValue}.${entrantAmong(members) ? ` ${entrantMembersAria(members)}` : ''}`),
      levyScalar(copy.scalarLabels.gross, gross.text, null,
        `Somme des bruts 2026 reconstitués des communes soumises au SRU : ${gross.text}.${gross.ariaNote ? ` ${gross.ariaNote}` : ''}`),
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
    // The legal target is drawn on BOTH bases whenever the focal has one —
    // including the résidences-principales fallback (RPLS value) of a subject
    // commune with no published legal rate (e.g. Lécousse, target 20 %).
    // Non-subject focals have target null, so still no marker.
    objectiveVisible: focal.target !== null,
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
      target: null, classificationNote: null,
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
