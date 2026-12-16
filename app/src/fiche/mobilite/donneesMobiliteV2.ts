/**
 * Le Cahier Mobilité (pages 2 et 3) : déclarations de Cellules et présentation.
 *
 * Les lectures passent toutes par l'acquisition partagée (`@/cellules`) : ce
 * module ne lit plus la couche v2, ne cherche plus de lignes et ne recalcule
 * ni statistique de groupe ni rang. Il déclare les Cellules de chaque figure
 * (ressource, coordonnées complètes, niveau, portée), puis transforme les
 * cohortes admises en faits de présentation (libellés, unité, direction,
 * prose, contrat de trajectoire).
 */
import {
  acquireCelluleRefs,
  cleDemandeCellule,
  type AdmittedCohort,
  type CelluleLevel,
  type CelluleRefRead,
  type CelluleScope,
} from '@/cellules'
import {
  catalogue as lireCatalogue,
  cleTerritoire,
  reference as lireReference,
  TYPES_TERRITOIRE,
  type Catalogue,
  type Descripteur,
  type MembreReference,
  type Reference,
  type TypeTerritoire,
} from '@/donnees'
import { positionOfficielleDuGroupe } from '@/comparaison/loi'
import { comparerCohorte, kindStatistiqueCohorte, type KindStatistiqueCohorte } from '@/comparaison/comparaisonCohorte'
import { celluleStatusReason } from '@/payload/celluleStatus'
import { libelleCleV2, libelleRessourceV2 } from '@/contenu/libellesV2'
import { THEMES_METHODES, type DirectionRang } from '@/methodes/indicateurs'
import { provenancesDepuisCohorte } from '@/fiche/content/sourcesV2'
import type {
  ComparisonReference,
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
  readonly groupe: readonly number[]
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
  let groupe: number[] | null = null
  if (scope !== null && resolution.contexte !== null) {
    if (membres === undefined) {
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

type PageMobilite = 'partage' | 'transit'

interface DefinitionFact {
  readonly resource: string
  readonly key: string
  readonly detail: string | null
  readonly coordinates: Readonly<Record<string, string>>
  readonly page: PageMobilite
  readonly detailLabel?: string
  readonly label?: string
  readonly axisValue?: number
  readonly axisName?: string
  readonly axisKey?: string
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
      resource: 'voitures_menage', key: 'voitures_menage', detail: cle, page: 'partage',
      coordinates: { voitures: cle }, axisName: 'voitures', axisKey: cle,
    })),
    {
      resource: 'surface_reseaux_routiers', key: 'surface_reseaux_routiers', detail: null,
      page: 'partage', coordinates: {},
    },
    ...(['t', 'b', 'c'] as const).map((mode): DefinitionFact => ({
      resource: 'reseaux_par_habitant', key: 'reseaux_par_habitant', detail: `${mode}_km_1000`,
      page: 'partage', coordinates: { mode }, axisName: 'mode', axisKey: mode,
    })),
    ...(['t', 'b', 'c'] as const).map((mode): DefinitionFact => ({
      resource: 'reseaux', key: 'reseaux', detail: `${mode}_longueur`,
      page: 'partage', coordinates: { mode }, axisName: 'mode', axisKey: mode,
    })),
    ...(['protege', 'partage'] as const).map((mesure): DefinitionFact => ({
      resource: 'offre_cyclable_par_habitant', key: 'offre_cyclable', detail: `${mesure}_km_1000`,
      page: 'partage', coordinates: { mesure }, axisName: 'mesure', axisKey: mesure,
    })),
    ...(['protege', 'partage'] as const).map((mesure): DefinitionFact => ({
      resource: 'offre_cyclable', key: 'offre_cyclable', detail: `${mesure}_longueur`,
      page: 'partage', coordinates: { mesure }, axisName: 'mesure', axisKey: mesure,
    })),
    ...([
      ['places_stationnement_velo_1000', 'partage'],
      ['places_stationnement_voiture_1000', 'partage'],
      ['stationnement_velo_par_voiture', 'partage'],
      ['bornes_recharge', 'partage'],
      ['bornes_recharge_1000', 'partage'],
      ['stations_service', 'partage'],
      ['stations_service_1000', 'partage'],
      ['bornes_ev_par_station_service', 'partage'],
      ['offre_tc', 'transit'],
    ] as const).map(([id, page]): DefinitionFact => ({
      resource: id, key: id, detail: null, page, coordinates: {},
    })),
  ]
}

function definitionsCourbe(descripteur: Descripteur): DefinitionFact[] {
  const axe = descripteur.axes.find((candidat) => candidat.name === 'duree')
  if (!axe) throw new Error('La ressource raccordement_courbe ne déclare pas l’axe duree.')
  return axe.keys.map((cle): DefinitionFact => ({
    resource: 'raccordement_courbe', key: 'raccordement_courbe', detail: cle, page: 'transit',
    coordinates: { duree: cle },
    detailLabel: libelleCleObligatoire('raccordement_courbe', 'duree', cle),
    axisValue: minutesDepuisCleDuree(cle),
  }))
}

/* --------------------------------------------------------------- déclarations */

export interface DeclarationsMobiliteV2 {
  readonly partage: readonly CelluleRefRead[]
  readonly transit: readonly CelluleRefRead[]
}

export interface ContexteDeclarationMobilite {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly resolution: ResolutionMobiliteV2
  /** Niveau officiel du groupe quand le raccourci s'applique (EPCI, département, région). */
  readonly niveauOfficiel?: CelluleLevel | null
}

export function niveauOfficielDuGroupe(
  reference: Reference,
  comparaison: ComparaisonMobiliteV2 | null,
): CelluleLevel | null {
  if (!comparaison || comparaison.groupe.length === 0) return null
  const position = positionOfficielleDuGroupe(reference, comparaison.groupe)
  if (position === null) return null
  const membre = reference.membres[position]
  return membre ? membre.type as CelluleLevel : null
}

function declarationsPourDefinitions(
  definitions: readonly DefinitionFact[],
  niveau: CelluleLevel,
  niveauOfficiel: CelluleLevel | null,
): CelluleRefRead[] {
  const reads: CelluleRefRead[] = []
  const vus = new Set<string>()
  const ajouter = (definition: DefinitionFact, level: CelluleLevel): void => {
    const cell = { resource: definition.resource, coordinates: { ...definition.coordinates } }
    const scope: CelluleScope = { kind: 'niveau' }
    const key = cleDemandeCellule(cell, level, scope)
    if (vus.has(key)) return
    vus.add(key)
    reads.push({ cell, level, scope })
  }
  for (const definition of definitions) {
    ajouter(definition, niveau)
    if (niveauOfficiel && niveauOfficiel !== niveau) ajouter(definition, niveauOfficiel)
  }
  return reads
}

/**
 * Déclare les Cellules des pages 2 (`partage`) et 3 (`transit`) : niveau entier
 * du territoire focal, plus le niveau officiel du groupe comparé quand le
 * raccourci s'applique.
 */
export function declarationsMobiliteV2(contexte: ContexteDeclarationMobilite): DeclarationsMobiliteV2 {
  const cible = contexte.resolution.cible
  if (!cible) return { partage: [], transit: [] }
  const niveau = cible.type as CelluleLevel
  const niveauOfficiel = contexte.niveauOfficiel !== undefined
    ? contexte.niveauOfficiel
    : niveauOfficielDuGroupe(contexte.reference, contexte.resolution.comparaison)
  const definitions = definitionsSimples()
  const descripteurCourbe = contexte.catalogue.parId.get('raccordement_courbe')?.descripteur
  const courbe = descripteurCourbe ? definitionsCourbe(descripteurCourbe) : []
  const partage = definitions.filter((definition) => definition.page === 'partage')
  const transit = [...definitions.filter((definition) => definition.page === 'transit'), ...courbe]
  return {
    partage: declarationsPourDefinitions(partage, niveau, niveauOfficiel),
    transit: declarationsPourDefinitions(transit, niveau, niveauOfficiel),
  }
}

/* ---------------------------------------------------- construction des faits */

type IndicateursMethodesMobilite = Readonly<Record<string, { readonly direction?: DirectionRang }>>

function directionPour(cle: string): DirectionRang | null {
  const indicateurs = THEMES_METHODES.mobilite.indicateurs as unknown as IndicateursMethodesMobilite
  return indicateurs[cle]?.direction ?? null
}

const BASE_PAR_KIND: Readonly<Record<KindStatistiqueCohorte, NumericFact['comparisonBasis']>> = {
  moyenne_poolee: 'groupe-moyenne-poolee',
  somme: 'groupe-somme',
  minimum: 'groupe-minimum',
  maximum: 'groupe-maximum',
  moyenne_des_valeurs: 'groupe-moyenne-des-valeurs',
}

function identiteTerritoire(referenceV2: Reference, cible: MembreReference): TerritoryIdentity {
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

export interface OptionsConstructionMobiliteV2 {
  readonly reference: Reference
  readonly catalogue: Catalogue
  readonly resolution: ResolutionMobiliteV2
  readonly cohorts: readonly AdmittedCohort[]
}

function construireContratTrajectoire(descripteur: Descripteur): MobilityTrajectoryContract {
  const axe = descripteur.axes.find((candidat) => candidat.name === 'duree')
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

/**
 * Construit les faits de présentation des pages 2 et 3 depuis les cohortes
 * admises. Une cohorte absente ou indisponible laisse simplement le fait hors
 * de la liste, jamais un zéro inventé.
 */
export function construireTerritoireFactsV2(options: OptionsConstructionMobiliteV2): TerritoryFacts {
  const { reference, catalogue, resolution, cohorts } = options
  if (!resolution.cible) throw new Error('Territoire inconnu pour le Cahier Mobilité.')
  const typeCible = resolution.cible.type as TypeTerritoire
  const cible = reference.parCle.get(cleTerritoire(typeCible, resolution.cible.territoire))
  if (!cible) throw new Error(`Territoire absent de la référence v2 : ${resolution.cible.type}/${resolution.cible.territoire}.`)
  const focal = { type: cible.type as CelluleLevel, id: cible.id }
  const niveauOfficiel = niveauOfficielDuGroupe(reference, resolution.comparaison)
  const parCle = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const scopeNiveau: CelluleScope = { kind: 'niveau' }
  const cohortePour = (definition: Pick<DefinitionFact, 'resource' | 'coordinates'>, level: CelluleLevel): AdmittedCohort | null =>
    parCle.get(cleDemandeCellule({ resource: definition.resource, coordinates: { ...definition.coordinates } }, level, scopeNiveau)) ?? null
  const uniteDe = (id: string): string => catalogue.parId.get(id)?.descripteur.unit ?? ''

  const construireFact = (definition: DefinitionFact): NumericFact | null => {
    const cohorte = cohortePour(definition, focal.type)
    if (!cohorte || cohorte.availability.status !== 'available') return null
    const kind = kindStatistiqueCohorte(cohorte)
    if (kind === null) return null
    const direction = directionPour(definition.key)
    const groupe = resolution.comparaison?.groupe ?? null
    const comparaisonPossible = resolution.comparaison !== null && direction !== null && groupe !== null && groupe.length > 0
    const cohorteOfficielle = niveauOfficiel && niveauOfficiel !== focal.type
      ? cohortePour(definition, niveauOfficiel)
      : null
    const resultat = comparerCohorte({
      cohorte,
      ...(cohorteOfficielle ? { cohortesOfficielles: [cohorteOfficielle] } : {}),
      reference,
      groupe: comparaisonPossible ? groupe! : [],
      focal,
      ...(direction ? { direction } : {}),
    })
    const valeur = resultat.focal.value
    const lineage: FactProvenance[] = provenancesDepuisCohorte(resultat.focal.sources)
    const provenance = lineage[0] ?? null
    const referenceComparaison: ComparisonReference | null = comparaisonPossible
      && resultat.statistique
      && resultat.statistique.valeur !== null
      ? {
          kind: resultat.statistique.kind as StatistiqueReference,
          value: resultat.statistique.valeur,
          eligibleMembers: resultat.statistique.membresEligibles,
        }
      : null
    const comparison: FactComparison | null = comparaisonPossible && resultat.statistique
      ? {
          direction: direction!,
          scope: resolution.comparaison!.scope,
          rank: resultat.rang,
          reference: referenceComparaison,
        }
      : null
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
      unit: uniteDe(definition.resource),
      availability: valeur === null ? 'incomplete' : 'complete',
      provenance,
      sourceLineage: lineage,
      comparison,
      comparisonBasis: BASE_PAR_KIND[kind],
      reason: valeur === null ? celluleStatusReason(resultat.focal.status ?? 'not_available') : null,
    }
  }

  const definitions = definitionsSimples()
  const facts: NumericFact[] = definitions
    .map((definition) => construireFact(definition))
    .filter((fact): fact is NumericFact => fact !== null)

  let trajectoryContract: MobilityTrajectoryContract | null = null
  let selectedTrajectoryComparison: SelectedTrajectoryComparison | null = null
  const descripteurCourbe = catalogue.parId.get('raccordement_courbe')?.descripteur
  if (descripteurCourbe) {
    const definitionsDeCourbe = definitionsCourbe(descripteurCourbe)
    for (const definition of definitionsDeCourbe) {
      const fact = construireFact(definition)
      if (fact) facts.push(fact)
    }
    trajectoryContract = construireContratTrajectoire(descripteurCourbe)

    const groupe = resolution.comparaison?.groupe ?? null
    if (resolution.comparaison && groupe && groupe.length > 0) {
      const points: NumericFact[] = []
      let eligiblesMinimum = Number.POSITIVE_INFINITY
      const sourcesCourbe = new Map<string, FactProvenance>()
      for (const definition of definitionsDeCourbe) {
        const cohorte = cohortePour(definition, focal.type)
        if (!cohorte || cohorte.availability.status !== 'available') continue
        const cohorteOfficielle = niveauOfficiel && niveauOfficiel !== focal.type
          ? cohortePour(definition, niveauOfficiel)
          : null
        const resultat = comparerCohorte({
          cohorte,
          ...(cohorteOfficielle ? { cohortesOfficielles: [cohorteOfficielle] } : {}),
          reference,
          groupe,
          focal,
          direction: 'plus-est-mieux',
        })
        const statistique = resultat.statistique
        if (!statistique || statistique.valeur === null) continue
        eligiblesMinimum = Math.min(eligiblesMinimum, statistique.eligibles)
        const identiteProvenance = (source: FactProvenance): string =>
          [source.sourceId ?? '', source.version, source.referenceDate ?? '', source.publicationDate ?? ''].join('\u0000')
        const lineage = provenancesDepuisCohorte(cohorte.values.flatMap((value) => value.sources))
        const vues = new Set<string>()
        const uniqueLineage = lineage.filter((source) => {
          const key = identiteProvenance(source)
          if (vues.has(key)) return false
          vues.add(key)
          return true
        })
        for (const source of uniqueLineage) {
          const key = identiteProvenance(source)
          if (!sourcesCourbe.has(key)) sourcesCourbe.set(key, source)
        }
        points.push({
          key: 'raccordement_courbe',
          detail: definition.detail!,
          detailLabel: definition.detailLabel!,
          axisValue: definition.axisValue!,
          label: libelleRessourceObligatoire('raccordement_courbe'),
          value: statistique.valeur,
          unit: uniteDe('raccordement_courbe'),
          availability: 'complete',
          provenance: uniqueLineage[0] ?? null,
          sourceLineage: uniqueLineage,
          comparison: null,
          comparisonBasis: 'groupe-moyenne-des-valeurs',
          reason: null,
        })
      }
      if (points.length > 0) {
        selectedTrajectoryComparison = {
          statistic: 'mean',
          scope: resolution.comparaison.scope,
          selectedMemberCount: groupe.length,
          eligibleCount: Number.isFinite(eligiblesMinimum) ? eligiblesMinimum : 0,
          modelZeroReasonCounts: {},
          sourceLineage: [...sourcesCourbe.values()],
          points,
        }
      }
    }

    const axeCourbe = descripteurCourbe.axes.find((candidat) => candidat.name === 'duree')
    if (axeCourbe?.keys.includes(MARQUEUR_DUREE_CLE)) {
      const marqueur = construireFact({
        resource: 'raccordement_courbe', key: 'raccordement_tc', detail: null,
        coordinates: { duree: MARQUEUR_DUREE_CLE }, page: 'transit',
        label: MARQUEUR_DUREE_LABEL,
        detailLabel: libelleCleObligatoire('raccordement_courbe', 'duree', MARQUEUR_DUREE_CLE),
      })
      if (marqueur) {
        facts.push({
          ...marqueur,
          comparison: null,
          comparisonBasis: 'territory-median',
          reason: marqueur.value === null
            ? celluleStatusReason(parCle.get(cleDemandeCellule(
              { resource: 'raccordement_courbe', coordinates: { duree: MARQUEUR_DUREE_CLE } },
              focal.type,
              scopeNiveau,
            ))?.values.find((value) => value.type === focal.type && value.territory === focal.id)?.status ?? 'not_available')
            : null,
        })
      }
    }
  }

  const factsTerritoire: TerritoryFacts = {
    territory: identiteTerritoire(reference, cible),
    theme: 'mobilite',
    mobility: {
      indicators: facts,
      namedTrajectoryReferences: [],
      selectedTrajectoryComparison,
      trajectoryContract,
      comparisonStatistic: resolution.comparaison !== null ? 'moyenne_poolee' : 'median',
    },
  }
  return factsTerritoire
}

export interface OptionsAcquisitionMobiliteV2 {
  readonly type: string
  readonly id: string
  readonly demandeComparaison?: unknown
  readonly reference?: Reference
  readonly catalogue?: Catalogue
}

export interface ResultatAcquisitionMobiliteV2 {
  readonly facts: TerritoryFacts
  readonly resolution: ResolutionMobiliteV2
  readonly cible: MembreReference
  readonly focalPos: number
  readonly cohorts: readonly AdmittedCohort[]
}

/**
 * Acquiert toutes les Cellules des pages 2 et 3 (usage de vérification et
 * raccourci serveur). La page Territoire, elle, déclare et acquiert la page
 * visible d'abord puis précharge le reste (#1544).
 */
export async function acquerirMobiliteV2(
  options: OptionsAcquisitionMobiliteV2,
): Promise<ResultatAcquisitionMobiliteV2> {
  const [referenceV2, catalogueV2] = await Promise.all([
    options.reference ? Promise.resolve(options.reference) : lireReference(),
    options.catalogue ? Promise.resolve(options.catalogue) : lireCatalogue(),
  ])
  const resolution = resoudreMobiliteV2(referenceV2, options.type, options.id, options.demandeComparaison)
  if (!resolution.cible) throw new Error(`Territoire inconnu : ${options.type}/${options.id}.`)
  const cible = referenceV2.parCle.get(cleTerritoire(resolution.cible.type as TypeTerritoire, resolution.cible.territoire))
  if (!cible) throw new Error(`Territoire absent de la référence v2 : ${options.type}/${options.id}.`)
  const focalPos = referenceV2.positionParCle.get(cleTerritoire(cible.type, cible.id))!
  const declarations = declarationsMobiliteV2({ reference: referenceV2, catalogue: catalogueV2, resolution })
  const cohorts = await acquireCelluleRefs([...declarations.partage, ...declarations.transit])
  const facts = construireTerritoireFactsV2({ reference: referenceV2, catalogue: catalogueV2, resolution, cohorts })
  return { facts, resolution, cible, focalPos, cohorts }
}

export type { MobilityResourceFailure }
