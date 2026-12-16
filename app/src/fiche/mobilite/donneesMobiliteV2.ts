/**
 * Le Cahier Mobilité lu sur la couche v2 et la loi (#1505).
 *
 * Aucun client sémantique v1 n'est porté ici : les faits des pages 2 et 3
 * (`partage-de-lespace-public`, `offre-transports-commun`) sont relus depuis
 * les ressources publiées (`donnees/`) et les statistiques de groupe / rangs
 * viennent de la loi (`comparaison/loi.ts`) :
 * - la valeur propre d'un territoire est `lireValeurPropre` (échelle de l'unité
 *   appliquée une fois) ;
 * - une référence de comparaison est `statistiqueGroupeRessource` (Moyenne
 *   poolée pour une composable, Combinaison déclarée pour une ressource valeur,
 *   raccourci du niveau officiel quand le groupe EST l'EPCI / département /
 *   région) ;
 * - le rang est `rangs` de la loi sur le groupe, orienté par la direction
 *   (présentation app) ;
 * - les libellés viennent de la table unique `libelles-v2.json` et du contenu
 *   app ; aucun identifiant technique n'est un libellé lecteur ;
 * - la provenance vient du descripteur (`attribution` seule porte un nom,
 *   jamais `source_id`).
 *
 * Les clés internes des faits restent celles qu'attendent les constructeurs
 * de contenu existants (`reseaux_par_habitant`, détail `t_km_1000`…) et sont
 * mappées explicitement sur les coordonnées v2 ci-dessous.
 */
import {
  cleTerritoire,
  ErreurReferencePerimee,
  TYPES_TERRITOIRE,
  type Catalogue,
  type Descripteur,
  type LigneRessource,
  type MembreReference,
  type Reference,
  type RessourceLue,
  type SourceDescripteur,
  type TypeTerritoire,
} from '@/donnees'
export type { MembreReference }
import { catalogue, reference, ressource } from '@/donnees'
import {
  combinaisonLigne,
  lireValeurPropre,
  positionsEligiblesGroupe,
  statistiqueGroupeRessource,
  valeursLigne,
  type Groupe,
} from '@/comparaison/loi'
import { celluleStatusReason, porteValeur } from '@/payload/celluleStatus'
import { libelleCleV2, libelleRessourceV2 } from '@/contenu/libellesV2'
import { THEMES_METHODES, type DirectionRang } from '@/methodes/indicateurs'
import type {
  ComparisonReference,
  ComparisonRank,
  ComparisonScope,
  FactComparison,
  FactProvenance,
  MobilityResourceFailure,
  MobilityTrajectoryContract,
  NumericFact,
  SelectedTrajectoryComparison,
  StatistiqueReference,
  TerritoryFacts,
  TerritoryIdentity,
} from '../content/territoryFacts'
import {
  contextesDepuisReference,
  developperMembresCommunes,
  resoudreSelectionComparaison,
  type MembreSelection,
  type ResolutionSelectionComparaison,
} from '../comparisonContext'
import { territoiresDepuisReference } from '@/contenu/decouverteV2'
import type { Territoire } from '@/payload/types'

/** État résolu de la comparaison du Cahier sur la référence v2. */
export interface ComparaisonMobiliteV2 {
  readonly scope: ComparisonScope
  readonly groupe: Groupe
}

export interface ResolutionMobiliteV2 {
  readonly territoires: readonly Territoire[]
  readonly cible: Territoire | null
  readonly resolution: ResolutionSelectionComparaison | null
  readonly membres: readonly MembreSelection[] | null | undefined
  /** Vrai quand une sélection nommée exige une référence absente (échec fermé). */
  readonly membresErreur: boolean
  readonly comparaison: ComparaisonMobiliteV2 | null
}

function typeValide(type: string): TypeTerritoire | null {
  return (TYPES_TERRITOIRE as readonly string[]).includes(type) ? (type as TypeTerritoire) : null
}

/**
 * Résout la sélection de comparaison (`?comparaison=`) sur la référence v2,
 * exactement avec le même résolveur que la fiche (#860/#981), puis la traduit
 * en groupe de positions de la référence : la loi ne connaît que ces positions.
 */
export function resoudreMobiliteV2(
  referenceV2: Reference,
  type: string,
  id: string,
  demandeComparaison: unknown,
): ResolutionMobiliteV2 {
  const territoires = territoiresDepuisReference(referenceV2)
  const typeCible = typeValide(type)
  const cible = typeCible === null
    ? null
    : territoires.find((candidat) => candidat.type === typeCible && candidat.territoire === id) ?? null
  if (cible === null || typeCible === null) {
    return { territoires, cible: null, resolution: null, membres: null, membresErreur: false, comparaison: null }
  }
  const contextes = contextesDepuisReference(cible, territoires)
  const resolution = resoudreSelectionComparaison({
    territoire: cible,
    demande: demandeComparaison,
    contextes,
    territoires,
  })
  let membres = resolution.membres
  if (membres && cible.type === 'commune' && membres.some((membre) => membre.territory_type !== 'commune')) {
    membres = developperMembresCommunes(membres, territoires)
  }
  const membresErreur = resolution.membres === null
  const scope = resolution.contexte?.scope ?? null
  let groupe: Groupe | null = null
  if (scope !== null && resolution.contexte !== null) {
    if (membres === undefined) {
      // Défaut même niveau (EPCI, département) : tous les membres du même niveau.
      groupe = referenceV2.membres
        .map((membre, position) => (membre.type === cible.type ? position : -1))
        .filter((position) => position >= 0)
    } else if (membres && membres.length > 0) {
      const positions = new Set<number>()
      for (const membre of membres) {
        const position = referenceV2.positionParCle.get(cleTerritoire(membre.territory_type, membre.territory_id))
        if (position !== undefined) positions.add(position)
      }
      groupe = [...positions].sort((a, b) => a - b)
    }
    if (groupe !== null && groupe.length === 0) groupe = null
  }
  const comparaison: ComparaisonMobiliteV2 | null = scope !== null && resolution.contexte !== null && groupe !== null
    ? {
      scope: {
        kind: scope.kind,
        label: scope.label,
        ...(membres && membres.length > 0
          ? { territoryIds: membres.map((membre) => membre.territory_id) }
          : {}),
      },
      groupe,
    }
    : null
  return { territoires, cible, resolution, membres, membresErreur, comparaison }
}

/* --------------------------------------------- coordonnées v2 -> faits internes */

interface DefinitionFact {
  /** Ressource v2 publiée. */
  readonly resource: string
  /** Clé interne du fait (celle des constructeurs de contenu existants). */
  readonly key: string
  readonly detail: string | null
  readonly coordinates: Readonly<Record<string, string>>
  readonly detailLabel?: string
  readonly label?: string
  readonly axisValue?: number
  /** Nom de l'axe v2 du détail, pour le libellé de la table unique. */
  readonly axisName?: string
  readonly axisKey?: string
}

const RESSOURCES_MOBILITE = [
  'voitures_menage',
  'surface_reseaux_routiers',
  'reseaux_par_habitant',
  'reseaux',
  'offre_cyclable_par_habitant',
  'offre_cyclable',
  'places_stationnement_velo_1000',
  'places_stationnement_voiture_1000',
  'stationnement_velo_par_voiture',
  'bornes_recharge',
  'bornes_recharge_1000',
  'stations_service',
  'stations_service_1000',
  'bornes_ev_par_station_service',
  'offre_tc',
  'raccordement_courbe',
] as const

/** La clé interne qui nomme une ressource dans les messages de figure. */
const CLE_INTERNE_RESSOURCE: Readonly<Record<string, string>> = {
  offre_cyclable_par_habitant: 'offre_cyclable',
}

const DETAIL_CURVE_PATTERN = /^t(\d{4})$/u

/** Minutes déclarées par la clé de l'axe `duree` de `raccordement_courbe`. */
export function minutesDepuisCleDuree(cle: string): number {
  const correspondance = DETAIL_CURVE_PATTERN.exec(cle)
  if (!correspondance) throw new Error(`Clé de durée v2 invalide : « ${cle} ».`)
  const minutes = Number(correspondance[1])
  if (!Number.isInteger(minutes) || minutes < 0) throw new Error(`Clé de durée v2 invalide : « ${cle} ».`)
  return minutes
}

/** La clé interne du marqueur à 90 minutes (décision #1366 : t0090). */
export const MARQUEUR_DUREE_CLE = 't0090'
export const MARQUEUR_DUREE_LABEL = 'Population bretonne jointe en 90 minutes en transports en commun'

function libelleRessourceObligatoire(id: string): string {
  const libelle = libelleRessourceV2(id)
  if (libelle === undefined) throw new Error(`Libellé v2 absent de la table pour la ressource ${id}.`)
  return libelle
}

function libelleCleObligatoire(id: string, axe: string, cle: string): string {
  const libelle = libelleCleV2(id, axe, cle)
  if (libelle === undefined) throw new Error(`Libellé v2 absent de la table pour ${id}.${axe}.${cle}.`)
  return libelle
}

function definitionsSimples(): DefinitionFact[] {
  return [
    ...(['sans_voiture', 'une_voiture', 'deux_plus'] as const).map((cle): DefinitionFact => ({
      resource: 'voitures_menage',
      key: 'voitures_menage',
      detail: cle,
      coordinates: { voitures: cle },
      axisName: 'voitures',
      axisKey: cle,
    })),
    {
      resource: 'surface_reseaux_routiers',
      key: 'surface_reseaux_routiers',
      detail: null,
      coordinates: {},
    },
    ...(['t', 'b', 'c'] as const).map((mode): DefinitionFact => ({
      resource: 'reseaux_par_habitant',
      key: 'reseaux_par_habitant',
      detail: `${mode}_km_1000`,
      coordinates: { mode },
      axisName: 'mode',
      axisKey: mode,
    })),
    ...(['t', 'b', 'c'] as const).map((mode): DefinitionFact => ({
      resource: 'reseaux',
      key: 'reseaux',
      detail: `${mode}_longueur`,
      coordinates: { mode },
      axisName: 'mode',
      axisKey: mode,
    })),
    ...(['protege', 'partage'] as const).map((mesure): DefinitionFact => ({
      resource: 'offre_cyclable_par_habitant',
      key: 'offre_cyclable',
      detail: `${mesure}_km_1000`,
      coordinates: { mesure },
      axisName: 'mesure',
      axisKey: mesure,
    })),
    ...(['protege', 'partage'] as const).map((mesure): DefinitionFact => ({
      resource: 'offre_cyclable',
      key: 'offre_cyclable',
      detail: `${mesure}_longueur`,
      coordinates: { mesure },
      axisName: 'mesure',
      axisKey: mesure,
    })),
    ...(['places_stationnement_velo_1000', 'places_stationnement_voiture_1000',
      'stationnement_velo_par_voiture', 'bornes_recharge', 'bornes_recharge_1000',
      'stations_service', 'stations_service_1000', 'bornes_ev_par_station_service',
      'offre_tc'] as const).map((id): DefinitionFact => ({
      resource: id,
      key: id,
      detail: null,
      coordinates: {},
    })),
  ]
}

function definitionsCourbe(descripteur: Descripteur): DefinitionFact[] {
  const axe = descripteur.axes.find((candidat) => candidat.name === 'duree')
  if (!axe) throw new Error('La ressource raccordement_courbe ne déclare pas l’axe duree.')
  return axe.keys.map((cle): DefinitionFact => ({
    resource: 'raccordement_courbe',
    key: 'raccordement_courbe',
    detail: cle,
    coordinates: { duree: cle },
    detailLabel: libelleCleObligatoire('raccordement_courbe', 'duree', cle),
    axisValue: minutesDepuisCleDuree(cle),
  }))
}

/* ----------------------------------------------------------- provenance v2 */

function provenanceDepuisSource(source: SourceDescripteur): FactProvenance {
  const attribution = source.attribution?.trim()
  return {
    sourceId: source.source_id,
    // Un identifiant technique n'est jamais un nom lecteur : sans attribution
    // humaine la source reste sans nom (sa version et ses dates parlent).
    source: attribution ?? '',
    version: source.vintage_id,
    referenceDate: source.observation_date,
    publicationDate: source.publication_date,
    licence: source.license,
    url: source.url ?? null,
  }
}

export function provenanceDeCellule(
  ressourceLue: RessourceLue,
  ligne: LigneRessource,
  position: number,
): { provenance: FactProvenance | null; lineage: FactProvenance[] } {
  const indexJeu = ligne.indexJeuxSources[position]
  const jeu = indexJeu === undefined ? undefined : ressourceLue.descripteur.source_sets[indexJeu - 1]
  const lineage: FactProvenance[] = []
  const vues = new Set<string>()
  for (const indexSource of jeu ?? []) {
    const source = ressourceLue.descripteur.sources[indexSource - 1]
    if (!source) continue
    const cle = `${source.source_id}|${source.vintage_id}|${source.observation_date ?? ''}|${source.publication_date ?? ''}`
    if (vues.has(cle)) continue
    vues.add(cle)
    lineage.push(provenanceDepuisSource(source))
  }
  return { provenance: lineage[0] ?? null, lineage }
}

function provenanceDescripteur(descripteur: Descripteur): FactProvenance[] {
  const lineage: FactProvenance[] = []
  const vues = new Set<string>()
  for (const source of descripteur.sources) {
    const cle = `${source.source_id}|${source.vintage_id}|${source.observation_date ?? ''}|${source.publication_date ?? ''}`
    if (vues.has(cle)) continue
    vues.add(cle)
    lineage.push(provenanceDepuisSource(source))
  }
  return lineage
}

/* --------------------------------------------------------------- la loi */

type IndicateursMethodesMobilite = Readonly<Record<string, { readonly direction?: DirectionRang }>>

function directionPour(cle: string): DirectionRang | null {
  const indicateurs = THEMES_METHODES.mobilite.indicateurs as unknown as IndicateursMethodesMobilite
  return indicateurs[cle]?.direction ?? null
}

type BaseComparaison = NumericFact['comparisonBasis']

function statistiquesRessource(ressourceLue: RessourceLue, ligne: LigneRessource): {
  kind: StatistiqueReference
  basis: BaseComparaison
} {
  if (ressourceLue.descripteur.composable) {
    return { kind: 'moyenne_poolee', basis: 'groupe-moyenne-poolee' }
  }
  const combinaison = combinaisonLigne(ressourceLue.descripteur, ligne.coordonnees)
  switch (combinaison) {
    case 'somme': return { kind: 'somme', basis: 'groupe-somme' }
    case 'minimum': return { kind: 'minimum', basis: 'groupe-minimum' }
    case 'maximum': return { kind: 'maximum', basis: 'groupe-maximum' }
    case 'moyenne_des_valeurs': return { kind: 'moyenne_des_valeurs', basis: 'groupe-moyenne-des-valeurs' }
  }
}

export function classementOriente(
  ressourceLue: RessourceLue,
  ligneIndex: number,
  eligibles: readonly number[],
  propre: number,
  direction: DirectionRang,
): ComparisonRank {
  const valeurs = valeursLigne(ressourceLue, ligneIndex)
  let meilleurs = 0
  let egaux = 0
  for (const position of eligibles) {
    const valeur = valeurs.valeurs[position]
    if (typeof valeur !== 'number' || !Number.isFinite(valeur)) continue
    if (valeur === propre) egaux += 1
    if (direction === 'plus-est-mieux' ? valeur > propre : valeur < propre) meilleurs += 1
  }
  return {
    position: meilleurs + 1,
    size: eligibles.length,
    ties: egaux > 1 ? egaux : null,
  }
}

function comparaisonPour(
  ressourceLue: RessourceLue,
  ligneIndex: number,
  ligne: LigneRessource,
  propre: number | null,
  direction: DirectionRang | null,
  referenceV2: Reference,
  comparaison: ComparaisonMobiliteV2 | null,
): { comparison: FactComparison | null; basis: BaseComparaison } {
  const { kind, basis } = statistiquesRessource(ressourceLue, ligne)
  if (comparaison === null || direction === null) return { comparison: null, basis }
  const { scope, groupe } = comparaison
  const statistique = statistiqueGroupeRessource(ressourceLue, ligneIndex, groupe, { reference: referenceV2 })
  const positions = positionsEligiblesGroupe(ressourceLue, ligneIndex, groupe)
  // Un groupe d'une seule valeur ne porte pas de référence de comparaison
  // (même règle honnête que la fiche) ; la portée reste pour nommer l'absence.
  const assezDeValeurs = positions.length >= 2
  const reference: ComparisonReference | null = assezDeValeurs && statistique.valeur !== null
    ? {
      kind,
      value: statistique.valeur,
      eligibleMembers: positions.map((position) => referenceV2.membres[position]!.id),
    }
    : null
  const rank = propre !== null && assezDeValeurs
    ? classementOriente(ressourceLue, ligneIndex, positions, propre, direction)
    : null
  return {
    comparison: { direction, scope, rank, reference },
    basis,
  }
}

/* ----------------------------------------------------- acquisition de la page */

interface ContexteAcquisition {
  readonly reference: Reference
  readonly cible: MembreReference
  readonly focalPos: number
  readonly comparaison: ComparaisonMobiliteV2 | null
  readonly ressources: ReadonlyMap<string, RessourceLue>
}

export function trouverLigne(ressourceLue: RessourceLue, coordinates: Readonly<Record<string, string>>): number {
  const axes = ressourceLue.descripteur.axes
  const index = ressourceLue.lignes.findIndex((ligne) =>
    axes.length === Object.keys(coordinates).length &&
    axes.every((axe) => ligne.coordonnees[axe.name] === coordinates[axe.name]),
  )
  if (index < 0) {
    throw new Error(
      `Ligne absente de ${ressourceLue.id} pour ${JSON.stringify(coordinates)}.`,
    )
  }
  return index
}

function construireFact(ctx: ContexteAcquisition, definition: DefinitionFact): NumericFact | null {
  const ressourceLue = ctx.ressources.get(definition.resource)
  if (!ressourceLue) return null
  const ligneIndex = trouverLigne(ressourceLue, definition.coordinates)
  const ligne = ressourceLue.lignes[ligneIndex]!
  const statut = ligne.statuts[ctx.focalPos]
  if (statut === undefined) throw new Error(`Position ${ctx.focalPos} absente de ${ressourceLue.id}.`)
  const propre = lireValeurPropre(ressourceLue, ligneIndex, ctx.focalPos)
  const valeur = porteValeur(statut) ? propre.valeur : null
  const direction = directionPour(definition.key)
  const { comparison, basis } = comparaisonPour(
    ressourceLue,
    ligneIndex,
    ligne,
    valeur,
    direction,
    ctx.reference,
    ctx.comparaison,
  )
  const { provenance, lineage } = provenanceDeCellule(ressourceLue, ligne, ctx.focalPos)
  const label = definition.label ?? libelleRessourceObligatoire(definition.resource)
  const detailLabel = definition.detailLabel ?? (
    definition.axisName !== undefined && definition.axisKey !== undefined
      ? libelleCleObligatoire(definition.resource, definition.axisName, definition.axisKey)
      : null
  )
  return {
    key: definition.key,
    detail: definition.detail,
    ...(definition.axisValue !== undefined ? { axisValue: definition.axisValue } : {}),
    label,
    ...(detailLabel !== null ? { detailLabel } : {}),
    value: valeur,
    unit: ressourceLue.descripteur.unit,
    availability: valeur === null ? 'incomplete' : 'complete',
    provenance,
    sourceLineage: lineage,
    comparison,
    comparisonBasis: basis,
    reason: valeur === null ? celluleStatusReason(statut) : null,
  }
}

function construireContratTrajectoire(ressourceLue: RessourceLue): MobilityTrajectoryContract {
  const axe = ressourceLue.descripteur.axes.find((candidat) => candidat.name === 'duree')
  if (!axe) throw new Error('La ressource raccordement_courbe ne déclare pas l’axe duree.')
  const axisValues = [...axe.keys]
  if (axisValues.length < 2) throw new Error('La grille de durée de raccordement_courbe est incomplète.')
  const axisNumericValues = axisValues.map(minutesDepuisCleDuree)
  if (axisNumericValues.some((minutes, index) => index > 0 && minutes <= axisNumericValues[index - 1]!)) {
    throw new Error('La grille de durée de raccordement_courbe n’est pas strictement croissante.')
  }
  return {
    axisKind: 'duration_minute',
    axisValues,
    axisNumericValues,
    comparisonPoint: MARQUEUR_DUREE_CLE,
    comparisonStatistic: 'mean',
    comparisonScope: 'selected_group',
  }
}

function construireComparaisonTrajectoire(
  ctx: ContexteAcquisition,
  ressourceLue: RessourceLue,
): SelectedTrajectoryComparison | null {
  if (ctx.comparaison === null) return null
  const { scope, groupe } = ctx.comparaison
  const axe = ressourceLue.descripteur.axes.find((candidat) => candidat.name === 'duree')
  if (!axe) return null
  const lineage = provenanceDescripteur(ressourceLue.descripteur)
  const points: NumericFact[] = []
  let eligiblesMinimum = Number.POSITIVE_INFINITY
  for (const cle of axe.keys) {
    const ligneIndex = trouverLigne(ressourceLue, { duree: cle })
    const positions = positionsEligiblesGroupe(ressourceLue, ligneIndex, groupe)
    if (positions.length < 2) continue
    const statistique = statistiqueGroupeRessource(ressourceLue, ligneIndex, groupe, { reference: ctx.reference })
    if (statistique.valeur === null) continue
    eligiblesMinimum = Math.min(eligiblesMinimum, positions.length)
    points.push({
      key: 'raccordement_courbe',
      detail: cle,
      detailLabel: libelleCleObligatoire('raccordement_courbe', 'duree', cle),
      axisValue: minutesDepuisCleDuree(cle),
      label: libelleRessourceObligatoire('raccordement_courbe'),
      value: statistique.valeur,
      unit: ressourceLue.descripteur.unit,
      availability: 'complete',
      provenance: lineage[0] ?? null,
      sourceLineage: lineage,
      comparison: null,
      comparisonBasis: 'groupe-moyenne-des-valeurs',
      reason: null,
    })
  }
  if (points.length === 0) return null
  return {
    statistic: 'mean',
    scope,
    selectedMemberCount: groupe.length,
    eligibleCount: Number.isFinite(eligiblesMinimum) ? eligiblesMinimum : 0,
    modelZeroReasonCounts: {},
    sourceLineage: lineage,
    points,
  }
}

function identiteTerritoire(
  referenceV2: Reference,
  cible: MembreReference,
): TerritoryIdentity {
  const epci = cible.type === 'commune' && cible.epciId !== null
    ? referenceV2.membres.find((membre) => membre.type === 'epci' && membre.id === cible.epciId) ?? null
    : null
  return {
    code: cible.id,
    type: cible.type as TerritoryIdentity['type'],
    name: cible.nom,
    department: cible.departementId ?? (cible.type === 'departement' ? cible.id : null),
    epci: cible.type === 'commune' ? cible.epciId : null,
    ...(epci ? { epciName: epci.nom } : {}),
    densityClassCode: cible.classeDensiteCode,
  }
}

async function chargerRessources(
  catalogueV2: Catalogue,
): Promise<{ ressources: Map<string, RessourceLue>; failures: MobilityResourceFailure[] }> {
  const ressources = new Map<string, RessourceLue>()
  const failures: MobilityResourceFailure[] = []
  const entrees = RESSOURCES_MOBILITE.filter((id) => catalogueV2.parId.has(id))
  await Promise.all(entrees.map(async (id) => {
    try {
      ressources.set(id, await ressource(id))
    } catch (error) {
      if (error instanceof ErreurReferencePerimee) throw error
      failures.push({
        key: CLE_INTERNE_RESSOURCE[id] ?? id,
        label: libelleRessourceV2(id) ?? null,
        stage: 'facts',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }))
  return { ressources, failures }
}

export interface OptionsAcquisitionMobiliteV2 {
  readonly type: string
  readonly id: string
  readonly demandeComparaison?: unknown
  /** Référence et catalogue déjà lus par l'appelant (même promesses de session). */
  readonly reference?: Reference
  readonly catalogue?: Catalogue
}

export interface ResultatAcquisitionMobiliteV2 {
  readonly facts: TerritoryFacts
  readonly resolution: ResolutionMobiliteV2
  /** La cible résolue et sa position dans la référence vivante (page 1 v2). */
  readonly cible: MembreReference
  readonly focalPos: number
}

/**
 * Acquiert le Cahier Mobilité d'un territoire depuis la couche v2 et la loi.
 * Lève une erreur si le territoire est inconnu ou si le contrat publié est
 * invalide ; une ressource déclarée mais absente du catalogue est simplement
 * absente, une lecture échouée est portée en échec de ressource de la figure.
 */
export async function acquerirMobiliteV2(
  options: OptionsAcquisitionMobiliteV2,
): Promise<ResultatAcquisitionMobiliteV2> {
  const [referenceV2, catalogueV2] = await Promise.all([
    options.reference ? Promise.resolve(options.reference) : reference(),
    options.catalogue ? Promise.resolve(options.catalogue) : catalogue(),
  ])
  const resolution = resoudreMobiliteV2(referenceV2, options.type, options.id, options.demandeComparaison)
  if (resolution.cible === null) throw new Error(`Territoire inconnu : ${options.type}/${options.id}.`)
  const cible = referenceV2.parCle.get(cleTerritoire(resolution.cible.type as TypeTerritoire, resolution.cible.territoire))
  if (!cible) throw new Error(`Territoire absent de la référence v2 : ${options.type}/${options.id}.`)
  const focalPos = referenceV2.positionParCle.get(cleTerritoire(cible.type, cible.id))!
  const { ressources, failures } = await chargerRessources(catalogueV2)
  const ctx: ContexteAcquisition = {
    reference: referenceV2,
    cible,
    focalPos,
    comparaison: resolution.comparaison,
    ressources,
  }
  const definitions = definitionsSimples()
  const courbe = ressources.get('raccordement_courbe')
  if (courbe) definitions.push(...definitionsCourbe(courbe.descripteur))
  const facts = definitions
    .map((definition) => construireFact(ctx, definition))
    .filter((fact): fact is NumericFact => fact !== null)
  let trajectoryContract: MobilityTrajectoryContract | null = null
  let selectedTrajectoryComparison: SelectedTrajectoryComparison | null = null
  if (courbe) {
    trajectoryContract = construireContratTrajectoire(courbe)
    selectedTrajectoryComparison = construireComparaisonTrajectoire(ctx, courbe)
    // `raccordement_tc` : le marqueur de 90 minutes relu sur raccordement_courbe
    // au slot t0090 (décision #1366), jamais une ressource retirée.
    try {
      const ligneIndex = trouverLigne(courbe, { duree: MARQUEUR_DUREE_CLE })
      const ligne = courbe.lignes[ligneIndex]!
      const marqueur = construireFact(ctx, {
        resource: 'raccordement_courbe',
        key: 'raccordement_tc',
        detail: null,
        coordinates: { duree: MARQUEUR_DUREE_CLE },
        label: MARQUEUR_DUREE_LABEL,
      })
      if (marqueur) {
        facts.push({
          ...marqueur,
          detailLabel: libelleCleObligatoire('raccordement_courbe', 'duree', MARQUEUR_DUREE_CLE),
          comparison: null,
          comparisonBasis: 'territory-median',
          reason: marqueur.value === null ? celluleStatusReason(ligne.statuts[focalPos] ?? 'not_available') : null,
        })
      }
    } catch {
      // Une grille sans t0090 laisse le marqueur absent (jamais un marqueur à zéro).
    }
  }
  const factsTerritoire: TerritoryFacts = {
    territory: identiteTerritoire(referenceV2, cible),
    theme: 'mobilite',
    mobility: {
      indicators: facts,
      namedTrajectoryReferences: [],
      ...(failures.length > 0 ? { resourceFailures: failures } : {}),
      selectedTrajectoryComparison,
      trajectoryContract,
      comparisonStatistic: resolution.comparaison !== null ? 'moyenne_poolee' : 'median',
    },
  }
  return { facts: factsTerritoire, resolution, cible, focalPos }
}
