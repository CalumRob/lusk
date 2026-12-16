/**
 * La carte sur la couche de données v2 et la loi unique (#1506, #1366 Q7).
 *
 * Le lecteur choisit n'importe quelle ressource du catalogue, une clé pour
 * chaque axe déclaré (coordonnée, contrainte par `valid_combinations` quand le
 * descripteur en déclare), et un niveau parmi ceux que la ressource remplit
 * (communes, EPCI, départements — les géométries statiques de `/data/`).
 *
 * Chaque niveau est lu par la loi : `lireValeurPropre` applique l'échelle de
 * l'unité une seule fois (valeur stockée × échelle, ou ratio composable ×
 * échelle) ; `rangsLigne` donne le rang de compétition (1 = valeur la plus
 * haute, ex æquo). Un Statut de Cellule sans valeur (`suppressed`,
 * `not_available`, ...) reste un statut sans nombre : jamais un zéro.
 *
 * Les libellés des ressources, axes et clés viennent de la table unique via
 * la découverte de l'Atelier (`atelier/decouverteV2`, `contenu/libellesV2`) ;
 * la ligne de sources vient du formateur des sources de l'Atelier. Les
 * ressources AEDAR sont lues par type d'équipement (`?typequ=`) : seule la
 * clé choisie est demandée à la couche.
 */

import { ressource as chargerRessource } from '@/donnees'
import type {
  BlocCombinaisons,
  Catalogue,
  Descripteur,
  EntreeCatalogue,
  FiltreRessource,
  MembreReference,
  Reference,
  RessourceLue,
  TypeTerritoire,
} from '@/donnees'
import {
  aValeur,
  lireValeurPropre,
  rangsLigne,
  type ClassementGroupe,
  type RangMembre,
} from '@/comparaison/loi'
import { decouverteDepuisCatalogue } from '@/contenu/decouverteV2'
import { sentenceCaseLabel } from '@/contenu/libellesV2'
import { sourceLigne } from '@/cahier/figure/sources'

type SourceCarte = Parameters<typeof sourceLigne>[0]
import type { CelluleStatus } from '@/payload/celluleStatus'
import { NIVEAUX_MASQUE, type NiveauMasque } from '@/geo/types'
import { CARTE_DEFAUTS, type StatutSansValeurCarte } from './content/carteContent'
import { echelleChoroplethe, rampeDivergente } from './couleurs'
import { echelleValeurs, type Echelle } from './seuils'

/** Les niveaux de carte : les trois géométries publiées sous `/data/*.geojson`. */
export const NIVEAUX_CARTE: readonly NiveauMasque[] = NIVEAUX_MASQUE

export const TYPE_TERRITOIRE_NIVEAU: Readonly<Record<NiveauMasque, TypeTerritoire>> = Object.freeze({
  communes: 'commune',
  epcis: 'epci',
  departements: 'departement',
})

export interface CleAxeCarte {
  readonly cle: string
  readonly libelle: string
}

export interface AxeCarte {
  readonly nom: string
  readonly libelle: string
  readonly cles: readonly CleAxeCarte[]
}

/** Un modèle de ressource de la carte : libellés lecteur + faits du descripteur. */
export interface RessourceCarte {
  readonly id: string
  readonly libelle: string
  readonly unite: string
  readonly composable: boolean
  readonly axes: readonly AxeCarte[]
  readonly validCombinations: readonly BlocCombinaisons[] | null
  readonly sources: readonly SourceCarte[]
  /** Ligne de sources formatée par le formateur de l'Atelier (attribution si présente). */
  readonly sourcesLigne: string
  readonly descripteur: Descripteur
  readonly entree: EntreeCatalogue
}

/**
 * Tous les modèles de ressource offerts par la carte : la projection du
 * catalogue par la découverte de l'Atelier (table unique des libellés,
 * attributions du descripteur), avec les jalons du descripteur.
 */
export function modelesRessourcesCarte(catalogue: Catalogue): RessourceCarte[] {
  const decouverte = decouverteDepuisCatalogue(catalogue)
  const parId = new Map(decouverte.map((ressource) => [ressource.resource_id, ressource]))
  return catalogue.ressources.map((entree) => {
    const decouverteRessource = parId.get(entree.id) ?? decouverte.find((r) => r.resource_id === entree.id)
    const axes = (decouverteRessource?.cellule?.coordinates ?? []).map((coordinate) => ({
      nom: coordinate.name,
      libelle: sentenceCaseLabel(coordinate.label ?? ''),
      cles: coordinate.values.map((valeur) => ({
        cle: valeur.value,
        libelle: sentenceCaseLabel(valeur.label),
      })),
    }))
    const sources = decouverteRessource?.sourcesDeclarees ?? []
    const lignesSources = [...new Set(sources.map(sourceLigne).filter((ligne) => ligne.trim().length > 0))]
    return {
      id: entree.id,
      libelle: decouverteRessource?.label ?? '',
      unite: entree.descripteur.unit,
      composable: entree.descripteur.composable,
      axes,
      validCombinations: entree.descripteur.valid_combinations,
      sources,
      sourcesLigne: lignesSources.join(' · '),
      descripteur: entree.descripteur,
      entree,
    }
  })
}

/* --------------------------------------------------- coordonnées / combinaisons */

function clesDuBloc(bloc: BlocCombinaisons, axe: AxeCarte): readonly string[] {
  const declarees = bloc[axe.nom]
  return Array.isArray(declarees) ? declarees : axe.cles.map((cle) => cle.cle)
}

function blocAccepte(bloc: BlocCombinaisons, coordonnees: Readonly<Record<string, string>>): boolean {
  for (const [nom, cles] of Object.entries(bloc)) {
    const valeur = coordonnees[nom]
    if (valeur !== undefined && !cles.includes(valeur)) return false
  }
  return true
}

function blocAccepteSauf(
  bloc: BlocCombinaisons,
  coordonnees: Readonly<Record<string, string>>,
  sauf: string,
): boolean {
  for (const [nom, cles] of Object.entries(bloc)) {
    if (nom === sauf) continue
    const valeur = coordonnees[nom]
    if (valeur !== undefined && !cles.includes(valeur)) return false
  }
  return true
}

function cleAutorisee(bloc: BlocCombinaisons, nom: string, cle: string): boolean {
  const cles = bloc[nom]
  return !Array.isArray(cles) || cles.includes(cle)
}

/**
 * Les valeurs d'un axe encore permises par `valid_combinations` pour les
 * autres axes déjà choisis ; sans blocs déclarés, toutes les clés de l'axe.
 * L'ordre déclaré de l'axe est conservé.
 */
export function optionsAxeCarte(
  ressource: RessourceCarte,
  nomAxe: string,
  coordonnees: Readonly<Record<string, string>>,
): readonly CleAxeCarte[] {
  const axe = ressource.axes.find((candidat) => candidat.nom === nomAxe)
  if (!axe) return []
  const blocs = ressource.validCombinations
  if (!blocs || blocs.length === 0) return axe.cles
  const retenus = blocs.filter((bloc) => blocAccepteSauf(bloc, coordonnees, nomAxe))
  if (retenus.length === 0) return axe.cles
  const autorisees = new Set<string>()
  for (const bloc of retenus) {
    for (const cle of clesDuBloc(bloc, axe)) autorisees.add(cle)
  }
  const filtrees = axe.cles.filter((cle) => autorisees.has(cle.cle))
  return filtrees.length > 0 ? filtrees : axe.cles
}

/**
 * La coordonnée initiale d'une ressource : les clés préférées de l'app
 * content quand elles sont permises, sinon la première clé déclarée du bloc
 * de `valid_combinations` le plus favorable. Toujours une coordonnée valide.
 */
export function coordonneesInitiales(
  ressource: RessourceCarte,
  preferences: Readonly<Record<string, string>> = CARTE_DEFAUTS.preferencesCoordonnees,
): Record<string, string> {
  const coordonnees: Record<string, string> = {}
  if (ressource.axes.length === 0) return coordonnees
  const blocs = ressource.validCombinations
  let blocChoisi: BlocCombinaisons | null = null
  if (blocs && blocs.length > 0) {
    let meilleurScore = -1
    for (const bloc of blocs) {
      let score = 0
      for (const axe of ressource.axes) {
        const preferee = preferences[axe.nom]
        if (preferee && cleAutorisee(bloc, axe.nom, preferee)) score += 1
      }
      if (score > meilleurScore) {
        meilleurScore = score
        blocChoisi = bloc
      }
    }
  }
  for (const axe of ressource.axes) {
    const preferee = preferences[axe.nom]
    const autorisees = blocChoisi ? clesDuBloc(blocChoisi, axe) : axe.cles.map((cle) => cle.cle)
    if (preferee && autorisees.includes(preferee)) {
      coordonnees[axe.nom] = preferee
    } else {
      coordonnees[axe.nom] = axe.cles.find((cle) => autorisees.includes(cle.cle))?.cle
        ?? axe.cles[0]?.cle
        ?? ''
    }
  }
  return coordonnees
}

/**
 * Applique le choix d'une clé sur un axe et normalise les autres axes sur un
 * bloc de `valid_combinations` compatible, sans changer les autres clés déjà
 * permises. Sans blocs déclarés, la coordonnée est simplement mise à jour.
 */
export function appliquerChoixAxeCarte(
  ressource: RessourceCarte,
  coordonnees: Readonly<Record<string, string>>,
  nomAxe: string,
  cle: string,
  preferences: Readonly<Record<string, string>> = CARTE_DEFAUTS.preferencesCoordonnees,
): Record<string, string> {
  const suivant = { ...coordonnees, [nomAxe]: cle }
  const blocs = ressource.validCombinations
  if (!blocs || blocs.length === 0) return suivant
  if (blocs.some((bloc) => blocAccepte(bloc, suivant))) return suivant
  const candidats = blocs.filter((bloc) => cleAutorisee(bloc, nomAxe, cle))
  if (candidats.length === 0) return suivant
  let meilleur = candidats[0]!
  let meilleurScore = -1
  for (const bloc of candidats) {
    let score = 0
    for (const axe of ressource.axes) {
      if (axe.nom === nomAxe) continue
      const valeur = coordonnees[axe.nom]
      if (valeur !== undefined && cleAutorisee(bloc, axe.nom, valeur)) score += 1
    }
    if (score > meilleurScore) {
      meilleurScore = score
      meilleur = bloc
    }
  }
  const resultat: Record<string, string> = {}
  for (const axe of ressource.axes) {
    if (axe.nom === nomAxe) {
      resultat[axe.nom] = cle
      continue
    }
    const actuelle = coordonnees[axe.nom]
    const autorisees = clesDuBloc(meilleur, axe)
    if (actuelle !== undefined && cleAutorisee(meilleur, axe.nom, actuelle)) {
      resultat[axe.nom] = actuelle
      continue
    }
    const preferee = preferences[axe.nom]
    resultat[axe.nom] = preferee && autorisees.includes(preferee)
      ? preferee
      : (axe.cles.find((candidat) => autorisees.includes(candidat.cle))?.cle ?? axe.cles[0]?.cle ?? '')
  }
  return resultat
}

/** Une coordonnée couvre exactement les axes déclarés et un bloc valide. */
export function coordonneesValides(
  ressource: RessourceCarte,
  coordonnees: Readonly<Record<string, string>>,
): boolean {
  for (const axe of ressource.axes) {
    const valeur = coordonnees[axe.nom]
    if (typeof valeur !== 'string' || !axe.cles.some((cle) => cle.cle === valeur)) return false
  }
  if (Object.keys(coordonnees).length !== ressource.axes.length) return false
  const blocs = ressource.validCombinations
  if (!blocs || blocs.length === 0) return true
  return blocs.some((bloc) => blocAccepte(bloc, coordonnees))
}

/* --------------------------------------------------------------- acquisition */

export interface CelluleCarte {
  readonly territoire: string
  readonly nom: string
  /** Position dans la Référence territoriale vivante (tableaux alignés). */
  readonly position: number
  readonly statut: CelluleStatus
  /** Valeur à l'échelle de l'unité (loi), null quand le statut ne porte pas de valeur. */
  readonly valeur: number | null
}

export interface NiveauCarteLu {
  readonly niveau: NiveauMasque
  readonly type: TypeTerritoire
  readonly cellules: ReadonlyMap<string, CelluleCarte>
  readonly classement: ClassementGroupe
  /** Rangs de compétition de la loi par identifiant de territoire (mesurés seulement). */
  readonly rangs: ReadonlyMap<string, RangMembre>
  /** Vrai si au moins un territoire du niveau porte une valeur mesurée. */
  readonly remplies: boolean
}

export interface CarteAcquise {
  readonly ressource: RessourceCarte
  readonly coordonnees: Readonly<Record<string, string>>
  readonly ligneIndex: number
  readonly lignes: Readonly<Record<NiveauMasque, NiveauCarteLu>>
  /** Les niveaux de carte que la ressource remplit à cette coordonnée, dans l'ordre de la carte. */
  readonly niveauxRemplis: readonly NiveauMasque[]
  readonly unite: string
  readonly sourcesLigne: string
}

export interface OptionsAcquisitionCarte {
  readonly ressource: RessourceCarte
  readonly coordonnees: Readonly<Record<string, string>>
  readonly reference: Reference
}

function filtreDe(ressource: RessourceCarte, coordonnees: Readonly<Record<string, string>>): FiltreRessource | undefined {
  const aTypequ = ressource.descripteur.axes.some((axe) => axe.name === 'typequ')
  if (!aTypequ) return undefined
  const typequ = coordonnees.typequ
  if (typeof typequ !== 'string' || typequ.length === 0) {
    throw new Error('La ressource AEDAR exige une clé d’équipement pour être lue.')
  }
  return { typequ }
}

function trouverLigne(ressourceLue: RessourceLue, coordonnees: Readonly<Record<string, string>>): number {
  const axes = ressourceLue.descripteur.axes
  const index = ressourceLue.lignes.findIndex((ligne) =>
    axes.every((axe) => ligne.coordonnees[axe.name] === coordonnees[axe.name]))
  if (index < 0) {
    throw new Error('La coordonnée choisie n’est pas publiée pour cette donnée.')
  }
  return index
}

function positionsDuType(reference: Reference, type: TypeTerritoire): Array<{ membre: MembreReference; position: number }> {
  const positions: Array<{ membre: MembreReference; position: number }> = []
  reference.membres.forEach((membre, position) => {
    if (membre.type === type) positions.push({ membre, position })
  })
  return positions
}

function lireNiveau(
  ressourceLue: RessourceLue,
  ligneIndex: number,
  reference: Reference,
  niveau: NiveauMasque,
): NiveauCarteLu {
  const type = TYPE_TERRITOIRE_NIVEAU[niveau]
  const positions = positionsDuType(reference, type)
  const indexes = positions.map(({ position }) => position)
  const classement = rangsLigne(ressourceLue, ligneIndex, indexes)
  const cellules = new Map<string, CelluleCarte>()
  const rangs = new Map<string, RangMembre>()
  positions.forEach(({ membre, position }, rangIndex) => {
    const lecture = ressourceLue.lecture(ligneIndex, position)
    const resultat = lireValeurPropre(ressourceLue, ligneIndex, position)
    const valeur = aValeur(lecture.statut, resultat.valeur) ? resultat.valeur : null
    cellules.set(membre.id, {
      territoire: membre.id,
      nom: membre.nom,
      position,
      statut: lecture.statut,
      valeur,
    })
    const rang = classement.rangs[rangIndex]
    if (rang && rang.position !== null) rangs.set(membre.id, rang)
  })
  return {
    niveau,
    type,
    cellules,
    classement,
    rangs,
    remplies: positions.some(({ membre }) => {
      const cellule = cellules.get(membre.id)
      return cellule !== undefined && aValeur(cellule.statut, cellule.valeur)
    }),
  }
}

/**
 * L'acquisition réelle de la carte pour une ressource et une coordonnée :
 * une lecture par la couche v2 (filtrée `?typequ=` pour l'AEDAR), la valeur
 * de chaque territoire des trois niveaux par la loi, son statut, et les rangs
 * de compétition du niveau. Un niveau est « rempli » dès qu'un de ses
 * territoires est mesuré.
 */
export async function acquerirCarte(options: OptionsAcquisitionCarte): Promise<CarteAcquise> {
  const { ressource, coordonnees, reference } = options
  const filtre = filtreDe(ressource, coordonnees)
  const ressourceLue = filtre === undefined
    ? await chargerRessource(ressource.id)
    : await chargerRessource(ressource.id, filtre)
  const ligneIndex = trouverLigne(ressourceLue, coordonnees)
  const lignes = {
    communes: lireNiveau(ressourceLue, ligneIndex, reference, 'communes'),
    epcis: lireNiveau(ressourceLue, ligneIndex, reference, 'epcis'),
    departements: lireNiveau(ressourceLue, ligneIndex, reference, 'departements'),
  } as const
  return {
    ressource,
    coordonnees: { ...coordonnees },
    ligneIndex,
    lignes,
    niveauxRemplis: NIVEAUX_CARTE.filter((niveau) => lignes[niveau].remplies),
    unite: ressource.unite,
    sourcesLigne: ressource.sourcesLigne,
  }
}

/** Le rang de compétition de la loi pour un territoire d'un niveau lu. */
export interface RangCarte {
  readonly position: number
  readonly taille: number
  readonly exAequo: number
}

export function rangDansNiveau(niveauLu: NiveauCarteLu, territoireId: string): RangCarte | null {
  const rang = niveauLu.rangs.get(territoireId)
  if (!rang || rang.position === null || rang.exAequo === null) return null
  return { position: rang.position, taille: niveauLu.classement.eligibles, exAequo: rang.exAequo }
}

export function celluleDansNiveau(niveauLu: NiveauCarteLu, territoireId: string): CelluleCarte | null {
  return niveauLu.cellules.get(territoireId) ?? null
}

/**
 * Le statut sans valeur d'une cellule lue par la loi : un mesuré dont le
 * nombre n'est pas honnête (valeur nulle, p. ex. débordement) est un manque
 * lisible, jamais un blanc ni un zéro.
 */
export function valeurDeCellule(cellule: CelluleCarte): number | null {
  return aValeur(cellule.statut, cellule.valeur) ? cellule.valeur : null
}

export function statutSansValeurDeCellule(cellule: CelluleCarte): StatutSansValeurCarte | null {
  if (valeurDeCellule(cellule) !== null) return null
  if (cellule.statut === 'measured') return 'valeur_non_finie'
  return cellule.statut
}

/** Les statuts sans valeur présents dans un niveau, dans l'ordre de la carte. */
export function statutsSansValeurDuNiveau(niveauLu: NiveauCarteLu): StatutSansValeurCarte[] {
  const ordre: readonly StatutSansValeurCarte[] = [
    'suppressed', 'not_available', 'unsupported', 'not_published', 'valeur_non_finie',
  ]
  const presents = new Set<StatutSansValeurCarte>()
  for (const cellule of niveauLu.cellules.values()) {
    const statut = statutSansValeurDeCellule(cellule)
    if (statut !== null) presents.add(statut)
  }
  return ordre.filter((statut) => presents.has(statut))
}

/* ------------------------------------------------------------------- échelle */

export interface EchelleCarte extends Echelle {
  readonly couleurs: string[]
  readonly estDivergente: boolean
  /** La valeur unique quand toutes les valeurs mesurées sont égales (aucune borne). */
  readonly valeurUnique: number | null
}

/**
 * L'échelle de la coloration du niveau affiché : les mêmes règles pures que
 * la carte (`seuils.ts`, `couleurs.ts`), sur les valeurs déjà à l'échelle de
 * la loi, avec l'ancrage sobre de l'app content. Seuls les territoires
 * mesurés entrent dans l'échelle (un statut sans valeur n'est jamais un zéro).
 */
export function echelleCarte(
  carte: CarteAcquise,
  niveau: NiveauMasque,
  ancrage: string,
): EchelleCarte {
  const niveauLu = carte.lignes[niveau]
  const valeurs: number[] = []
  for (const cellule of niveauLu.cellules.values()) {
    const valeur = cellule.valeur
    if (aValeur(cellule.statut, valeur)) valeurs.push(valeur)
  }
  const echelle = echelleValeurs(valeurs)
  const couleurs = echelle.type === 'divergente'
    ? rampeDivergente(ancrage, echelle.seuils)
    : echelleChoroplethe(ancrage, Math.max(2, echelle.seuils.length + 1))
  const valeurUnique = valeurs.length > 0 && echelle.seuils.length === 0 &&
    valeurs.every((valeur) => valeur === valeurs[0])
    ? valeurs[0]!
    : null
  return { ...echelle, couleurs, estDivergente: echelle.type === 'divergente', valeurUnique }
}
