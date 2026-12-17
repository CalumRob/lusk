import {
  cleTerritoire,
  TYPES_TERRITOIRE,
  type Descripteur,
  type GenreNombre,
  type LectureCellule,
  type LigneRessource,
  type MembreReference,
  type Reference,
  type RessourceLue,
  type TypeTerritoire,
} from '@/donnees'
import unitesV2 from '@/contenu/unites-v2.json'
import { porteValeur, type CelluleStatus } from '@/payload/celluleStatus'

/**
 * The one "has a value" predicate of the law (owner decision 2026-12-09): the
 * Statut de Cellule carries a value and the slot's number is finite.
 */
export function aValeur(statut: CelluleStatus, nombre: number | null): nombre is number {
  return porteValeur(statut) && typeof nombre === 'number' && Number.isFinite(nombre)
}

/* ------------------------------------------- filtre de population : noyau Kleene */

/**
 * The three-valued logic of a Filtre de population (CONTEXT.md): Oui / Non /
 * Inconnu. A missing predicate value is Inconnu; NOT Inconnu = Inconnu; an ET
 * requires every child definitely true; an OU needs one definitely true. The
 * core is generic over the predicate node so the Cahier's filter and the v2
 * law share this ONE implementation.
 */
export type ValeurTriFiltre = 'oui' | 'non' | 'inconnu'

/** Fourth evaluation state for a given target: a predicate with no effect is neutral in its parent. */
export type ValeurFiltreCible = ValeurTriFiltre | 'neutre'

export type FiltreCondition =
  | { kind: 'dans'; valeurs: string[] }
  | { kind: 'au-moins'; valeur: number }
  | { kind: 'au-plus'; valeur: number }
  | { kind: 'entre'; minimum: number; maximum: number }

export interface PredicatKleeneBase {
  readonly kind: 'predicat'
  readonly neg?: boolean
}

export interface GroupeKleene<P extends PredicatKleeneBase> {
  readonly kind: 'groupe'
  readonly operateur: 'et' | 'ou'
  readonly enfants: readonly ExpressionKleene<P>[]
  readonly neg?: boolean
}

export type ExpressionKleene<P extends PredicatKleeneBase> = P | GroupeKleene<P>

function nieTri(tri: ValeurTriFiltre): ValeurTriFiltre {
  return tri === 'oui' ? 'non' : tri === 'non' ? 'oui' : 'inconnu'
}

/**
 * Évalue l'arbre en logique de Kleene. `resoudre` donne le tri d'un prédicat
 * AVANT sa négation propre ; la condition fait déjà partie de cette lecture.
 */
export function evaluerFiltre<P extends PredicatKleeneBase>(
  expr: ExpressionKleene<P>,
  resoudre: (predicat: P) => ValeurTriFiltre,
): ValeurTriFiltre {
  let base: ValeurTriFiltre
  if (expr.kind === 'predicat') {
    base = resoudre(expr)
  } else if (expr.enfants.length === 0) {
    base = 'inconnu'
  } else {
    const tris = expr.enfants.map((enfant) => evaluerFiltre(enfant, resoudre))
    base = expr.operateur === 'et'
      ? (tris.includes('non') ? 'non' : tris.includes('inconnu') ? 'inconnu' : 'oui')
      : (tris.includes('oui') ? 'oui' : tris.includes('inconnu') ? 'inconnu' : 'non')
  }
  return expr.neg ? nieTri(base) : base
}

/**
 * Évalue l'arbre en logique de Kleene avec l'état neutre : un prédicat sans
 * effet pour la cible ne décide rien chez son parent — vrai-neutre dans un ET,
 * faux-neutre dans un OU — et NOT du neutre reste neutre.
 */
export function evaluerFiltreNeutre<P extends PredicatKleeneBase>(
  expr: ExpressionKleene<P>,
  resoudre: (predicat: P) => ValeurFiltreCible,
): ValeurFiltreCible {
  let base: ValeurFiltreCible
  if (expr.kind === 'predicat') {
    base = resoudre(expr)
  } else {
    const tris = expr.enfants
      .map((enfant) => evaluerFiltreNeutre(enfant, resoudre))
      .filter((tri): tri is ValeurTriFiltre => tri !== 'neutre')
    base = tris.length === 0
      ? 'neutre'
      : expr.operateur === 'et'
        ? (tris.includes('non') ? 'non' : tris.includes('inconnu') ? 'inconnu' : 'oui')
        : (tris.includes('oui') ? 'oui' : tris.includes('inconnu') ? 'inconnu' : 'non')
  }
  return expr.neg ? (base === 'neutre' ? 'neutre' : nieTri(base)) : base
}

/** Le tri d'une condition sur une observation résolue ; absent ou inattendu = Inconnu. */
export function conditionTriFiltre(condition: FiltreCondition, observe: unknown): ValeurTriFiltre {
  if (observe === null || observe === undefined) return 'inconnu'
  if (condition.kind === 'dans') {
    if (typeof observe !== 'string') return 'inconnu'
    return condition.valeurs.includes(observe) ? 'oui' : 'non'
  }
  if (typeof observe !== 'number' || !Number.isFinite(observe)) return 'inconnu'
  switch (condition.kind) {
    case 'au-moins': return observe >= condition.valeur ? 'oui' : 'non'
    case 'au-plus': return observe <= condition.valeur ? 'oui' : 'non'
    case 'entre': return observe >= condition.minimum && observe <= condition.maximum ? 'oui' : 'non'
  }
}

/** Loud refusals of the one law: no default scale, no default Combinaison. */
export type CodeErreurLoi = 'unite_inconnue' | 'combinaison_absente' | 'combinaison_invalide'

export class ErreurLoi extends Error {
  readonly code: CodeErreurLoi

  constructor(code: CodeErreurLoi, message: string) {
    super(message)
    this.name = 'ErreurLoi'
    this.code = code
  }
}

/**
 * The closed unit -> scale table lives in ONE app content data file
 * (`app/src/contenu/unites-v2.json`), read by this module and by R
 * `publication_v2.R publish` (`pipeline/R/unites_v2.R`). Scale lives in the
 * unit text, never in a separate field; an unknown unit is refused by
 * `echelleUnite`, never treated as scale 1.
 */
export const ECHELLES_UNITES: Readonly<Record<string, number>> = Object.freeze({ ...unitesV2 })

/** The one scale reader of the law: published unit text -> closed-list multiplier. */
export function echelleUnite(unite: string): number {
  const echelle = Object.prototype.hasOwnProperty.call(ECHELLES_UNITES, unite)
    ? ECHELLES_UNITES[unite]
    : undefined
  if (echelle === undefined) {
    throw new ErreurLoi('unite_inconnue', `Unité inconnue : « ${unite} » (aucune échelle déclarée).`)
  }
  return echelle
}

/**
 * The numeric rule of a composable slot: both components finite, the
 * denominator strictly positive and the ratio finite. Returns the two numbers,
 * or null. Shared by `valeurComposante` and by every group statistic.
 */
function composanteAValeur(numerateur: number | null, denominateur: number | null):
  { readonly numerateur: number; readonly denominateur: number } | null {
  if (typeof numerateur !== 'number' || !Number.isFinite(numerateur)) return null
  if (typeof denominateur !== 'number' || !Number.isFinite(denominateur) || denominateur <= 0) return null
  return Number.isFinite(numerateur / denominateur) ? { numerateur, denominateur } : null
}

/** API v2 aligned arrays of a composable Indicateur: Composantes + one Statut per slot. */
export interface ComposantesAlignees {
  readonly numerateurs: readonly (number | null)[]
  readonly denominateurs: readonly (number | null)[]
  readonly statuts: readonly CelluleStatus[]
}

/** API v2 aligned arrays of a non-composable Indicateur: values + one Statut per slot. */
export interface ValeursAlignees {
  readonly valeurs: readonly (number | null)[]
  readonly statuts: readonly CelluleStatus[]
}

/**
 * A comparison group: indices into the aligned arrays of ONE resource row.
 * The arrays are aligned to the order of the one Référence territoriale vivante,
 * so a group (an EPCI's communes, a density class, the Atelier's selection) is a
 * set of positions in that order. Indices must be distinct integers in bounds.
 */
export type Groupe = readonly number[]

/**
 * The value of one composable target: numérateur / dénominateur, or null when
 * the ratio is not an honest number (non-finite input, or dénominateur ≤ 0).
 * A per-member division; the Moyenne poolée never divides per member.
 */
export function valeurComposante(numerateur: number | null, denominateur: number | null): number | null {
  const composante = composanteAValeur(numerateur, denominateur)
  return composante === null ? null : composante.numerateur / composante.denominateur
}

/**
 * The aligned per-target values of one composable row, with the row's statuses:
 * a slot gets a value only under the one value rule (value-bearing Statut,
 * finite components, positive denominator, finite ratio), null otherwise.
 * `rangs(valeursDesComposantes(row), groupe)` ranks a composable Indicateur.
 */
export function valeursDesComposantes(
  composantes: ComposantesAlignees,
  echelle = 1,
): ValeursAlignees {
  verifierAlignement([composantes.numerateurs, composantes.denominateurs, composantes.statuts])
  return {
    valeurs: composantes.numerateurs.map((numerateur, index) => {
      const composante = composanteAValeur(numerateur, composantes.denominateurs[index] ?? null)
      if (composante === null || !aValeur(composantes.statuts[index], composante.numerateur)) return null
      const valeur = (composante.numerateur / composante.denominateur) * echelle
      return Number.isFinite(valeur) ? valeur : null
    }),
    statuts: composantes.statuts,
  }
}

/** Why a group statistic has no value. */
export type RaisonSansValeur =
  /** No member entered the statistic (empty group, or every member without a value). */
  | 'aucune-valeur'
  /** The sums or the ratio overflowed to ±Infinity / NaN. */
  | 'valeur-non-finie'

/** The group read as one territory: its statistic and its member counts. */
export interface StatistiqueGroupe {
  /** The group's statistic; null when no honest value exists (see `raison`). */
  readonly valeur: number | null
  /** Members that entered the statistic. */
  readonly eligibles: number
  /** Members left out: no value-bearing status, or a non-finite / non-positive component. */
  readonly manquants: number
  /** Why `valeur` is null; null when it is computed. `eligibles + manquants === groupe.length`. */
  readonly raison: RaisonSansValeur | null
}

function verifierAlignement(colonnes: readonly { readonly length: number }[]): void {
  const longueur = colonnes[0].length
  if (colonnes.some((colonne) => colonne.length !== longueur)) {
    throw new RangeError('Les tableaux alignés n’ont pas la même longueur.')
  }
}

const groupesValides = new WeakMap<Groupe, number>()

function verifierGroupe(groupe: Groupe, taille: number): void {
  // A group is validated once per array and size (#1561): comparison and rank
  // calls reuse the same group across every figure of a render.
  if (groupesValides.get(groupe) === taille) return
  const vus = new Set<number>()
  for (const index of groupe) {
    if (!Number.isInteger(index) || index < 0 || index >= taille) {
      throw new RangeError(`Index de groupe hors bornes : ${index}`)
    }
    if (vus.has(index)) throw new RangeError(`Index de groupe répété : ${index}`)
    vus.add(index)
  }
  groupesValides.set(groupe, taille)
}

/**
 * The closed list of non-composable Combinaisons (CONTEXT.md « Combinaison »,
 * Forme commune § La Combinaison): how a value resource combines over a
 * Cohorte. `somme`, `minimum` and `maximum` are exact; `moyenne_des_valeurs`
 * is the declared approximation.
 */
export const COMBINAISONS_VALEUR = ['somme', 'minimum', 'maximum', 'moyenne_des_valeurs'] as const
export type CombinaisonValeur = (typeof COMBINAISONS_VALEUR)[number]

export function estCombinaisonValeur(valeur: unknown): valeur is CombinaisonValeur {
  return typeof valeur === 'string' && (COMBINAISONS_VALEUR as readonly string[]).includes(valeur)
}

/** The kind (Q5) a Combinaison yields: exact except the declared mean fallback. */
export function genreDeCombinaison(combinaison: CombinaisonValeur): GenreNombre {
  return combinaison === 'moyenne_des_valeurs' ? 'groupe_approche' : 'groupe_exact'
}

/**
 * Read the Combinaison declared by a value resource for one row. The field is
 * a single term or a map covering exactly one declared axis' keys (resolved by
 * the row's coordinate). Missing or invalid is refused loudly — no default.
 */
export function combinaisonLigne(
  descripteur: Descripteur,
  coordonnees: Readonly<Record<string, string>> = {},
): CombinaisonValeur {
  const declare = descripteur['combinaison']
  if (declare === undefined || declare === null) {
    throw new ErreurLoi(
      'combinaison_absente',
      `La ressource ${descripteur.resource_id} ne déclare aucune combinaison.`,
    )
  }
  if (typeof declare === 'string') {
    if (!estCombinaisonValeur(declare)) {
      throw new ErreurLoi(
        'combinaison_invalide',
        `Combinaison inconnue pour ${descripteur.resource_id} : « ${declare} ».`,
      )
    }
    return declare
  }
  if (typeof declare !== 'object' || Array.isArray(declare)) {
    throw new ErreurLoi(
      'combinaison_invalide',
      `Combinaison invalide pour ${descripteur.resource_id} : terme ou carte attendue.`,
    )
  }
  const carte = declare as Record<string, unknown>
  const clesCarte = Object.keys(carte)
  if (clesCarte.length === 0) {
    throw new ErreurLoi('combinaison_invalide', `Carte de combinaison vide pour ${descripteur.resource_id}.`)
  }
  for (const terme of Object.values(carte)) {
    if (!estCombinaisonValeur(terme)) {
      throw new ErreurLoi(
        'combinaison_invalide',
        `Combinaison inconnue pour ${descripteur.resource_id} : « ${String(terme)} ».`,
      )
    }
  }
  const axesCorrespondants = descripteur.axes.filter((axe) =>
    axe.keys.length === clesCarte.length &&
    axe.keys.every((cle) => Object.prototype.hasOwnProperty.call(carte, cle)))
  if (axesCorrespondants.length !== 1) {
    throw new ErreurLoi(
      'combinaison_invalide',
      `La carte de combinaison de ${descripteur.resource_id} ne couvre pas exactement les clés d’un axe.`,
    )
  }
  const axe = axesCorrespondants[0]!
  const cle = coordonnees[axe.name]
  if (typeof cle !== 'string' || !Object.prototype.hasOwnProperty.call(carte, cle)) {
    throw new ErreurLoi(
      'combinaison_invalide',
      `La ligne de ${descripteur.resource_id} ne porte pas la clé ${axe.name} de sa carte de combinaison.`,
    )
  }
  return carte[cle] as CombinaisonValeur
}

/**
 * The exact/approximate Combinaison of a value resource over a group. Missing
 * members never enter as zero; the counts report eligible vs missing members.
 * `combinaison` is computed on the stored values, then `echelle` is applied
 * once to the result (displayed value = stored value × unit scale).
 */
export function combinerValeurs(
  valeurs: ValeursAlignees,
  groupe: Groupe,
  combinaison: CombinaisonValeur,
  echelle = 1,
): StatistiqueGroupe {
  verifierAlignement([valeurs.valeurs, valeurs.statuts])
  verifierGroupe(groupe, valeurs.valeurs.length)
  if (!estCombinaisonValeur(combinaison)) {
    throw new ErreurLoi('combinaison_invalide', `Combinaison inconnue : « ${String(combinaison)} ».`)
  }
  if (combinaison === 'moyenne_des_valeurs') {
    const moyenne = moyenneDesValeurs(valeurs, groupe)
    if (moyenne.valeur === null) return moyenne
    const valeur = moyenne.valeur * echelle
    if (!Number.isFinite(valeur)) {
      return { ...moyenne, valeur: null, raison: 'valeur-non-finie' }
    }
    return { ...moyenne, valeur }
  }

  const retenues: number[] = []
  for (const index of groupe) {
    const valeur = valeurs.valeurs[index]
    if (!aValeur(valeurs.statuts[index], valeur)) continue
    retenues.push(valeur)
  }
  const eligibles = retenues.length
  const manquants = groupe.length - eligibles
  if (eligibles === 0) return { valeur: null, eligibles, manquants, raison: 'aucune-valeur' }

  let resultat: number
  if (combinaison === 'somme') {
    resultat = 0
    for (const valeur of retenues) resultat += valeur
    if (!Number.isFinite(resultat)) {
      return { valeur: null, eligibles, manquants, raison: 'valeur-non-finie' }
    }
  } else {
    resultat = retenues[0]!
    for (const valeur of retenues) {
      resultat = combinaison === 'minimum' ? Math.min(resultat, valeur) : Math.max(resultat, valeur)
    }
  }
  const valeur = resultat * echelle
  if (!Number.isFinite(valeur)) {
    return { valeur: null, eligibles, manquants, raison: 'valeur-non-finie' }
  }
  return { valeur, eligibles, manquants, raison: null }
}

/** One result of the law on the v2 layer: statistic + the kind of its number (Q5). */
export interface ResultatLoi extends StatistiqueGroupe {
  /** `propre` for a territory's own published value; exact/approximate group otherwise. */
  readonly genre: GenreNombre
}

function ligneDe(ressource: RessourceLue, ligneIndex: number): LigneRessource {
  const ligne = ressource.lignes[ligneIndex]
  if (ligne === undefined) {
    throw new RangeError(`Ligne ${ligneIndex} absente de la ressource ${ressource.id}.`)
  }
  return ligne
}

function echelleDeLaLigne(ressource: RessourceLue): number {
  return echelleUnite(ressource.descripteur.unit)
}

function resultatPropreDepuisLigne(ligne: LigneRessource, position: number, echelle: number): ResultatLoi {
  if (!Number.isInteger(position) || position < 0 || position >= ligne.statuts.length) {
    throw new RangeError(`Position ${position} hors bornes de la ligne (${ligne.statuts.length} cibles).`)
  }
  const statut = ligne.statuts[position]!
  if (!porteValeur(statut)) {
    return { valeur: null, genre: 'propre', eligibles: 0, manquants: 1, raison: 'aucune-valeur' }
  }
  if (ligne.type === 'valeur') {
    const brute = ligne.valeurs[position] ?? null
    if (!aValeur(statut, brute)) {
      return { valeur: null, genre: 'propre', eligibles: 0, manquants: 1, raison: 'aucune-valeur' }
    }
    const valeur = brute * echelle
    if (!Number.isFinite(valeur)) {
      return { valeur: null, genre: 'propre', eligibles: 1, manquants: 0, raison: 'valeur-non-finie' }
    }
    return { valeur, genre: 'propre', eligibles: 1, manquants: 0, raison: null }
  }
  const composante = composanteAValeur(ligne.numerateurs[position] ?? null, ligne.denominateurs[position] ?? null)
  if (composante === null) {
    return { valeur: null, genre: 'propre', eligibles: 0, manquants: 1, raison: 'aucune-valeur' }
  }
  const ratio = composante.numerateur / composante.denominateur
  const valeur = ratio * echelle
  if (!Number.isFinite(valeur)) {
    return { valeur: null, genre: 'propre', eligibles: 1, manquants: 0, raison: 'valeur-non-finie' }
  }
  return { valeur, genre: 'propre', eligibles: 1, manquants: 0, raison: null }
}

/**
 * A territory's own published value (genre `propre`): a composable slot is its
 * scaled ratio, a value slot its scaled stored value. Used by official levels
 * and by screens reading a territory's own cell.
 */
export function lireValeurPropre(
  ressource: RessourceLue,
  ligneIndex: number,
  position: number,
): ResultatLoi {
  const ligne = ligneDe(ressource, ligneIndex)
  return resultatPropreDepuisLigne(ligne, position, echelleDeLaLigne(ressource))
}

/**
 * The aligned per-target values of one v2 resource row, with the resource's
 * unit scale applied (composable ratio × scale, value slot × scale). Feeds
 * `rangs` and later screens.
 */
export function valeursLigne(ressource: RessourceLue, ligneIndex: number): ValeursAlignees {
  const ligne = ligneDe(ressource, ligneIndex)
  const echelle = echelleUnite(ressource.descripteur.unit)
  if (ligne.type === 'valeur') {
    return {
      valeurs: ligne.valeurs.map((brute, index) => {
        if (!aValeur(ligne.statuts[index], brute)) return null
        const valeur = brute * echelle
        return Number.isFinite(valeur) ? valeur : null
      }),
      statuts: ligne.statuts,
    }
  }
  return valeursDesComposantes(
    { numerateurs: ligne.numerateurs, denominateurs: ligne.denominateurs, statuts: ligne.statuts },
    echelle,
  )
}

/**
 * The positions of a group that carry an honest value in one row — the same
 * eligibility predicate as `statistiqueGroupeRessource` / `rangsLigne`, for the
 * one consumer that compares member populations across rows (the compared
 * protected/shared partition). Never a second eligibility rule.
 */
export function positionsEligiblesGroupe(
  ressource: RessourceLue,
  ligneIndex: number,
  groupe: Groupe,
): readonly number[] {
  const ligne = ligneDe(ressource, ligneIndex)
  const taille = ligne.statuts.length
  verifierGroupe(groupe, taille)
  const retenues: number[] = []
  for (const position of groupe) {
    const resultat = resultatPropreDepuisLigne(ligne, position, echelleDeLaLigne(ressource))
    if (resultat.valeur !== null) retenues.push(position)
  }
  return retenues
}

/** Competition ranks of a v2 resource row over a group; direction is not applied. */
export function rangsLigne(ressource: RessourceLue, ligneIndex: number, groupe: Groupe): ClassementGroupe {
  return rangs(valeursLigne(ressource, ligneIndex), groupe)
}

interface IndexOfficiels {
  /** Canonical commune-index key -> reference position of the official territory. */
  readonly parCommunes: ReadonlyMap<string, number>
}

const indexOfficielsParReference = new WeakMap<Reference, IndexOfficiels>()

const clesIndicesGroupeMemoisees = new WeakMap<Groupe, string>()

const cleIndicesGroupe = (groupe: Groupe): string => {
  const existante = clesIndicesGroupeMemoisees.get(groupe)
  if (existante !== undefined) return existante
  const cle = [...groupe].sort((a, b) => a - b).join(',')
  clesIndicesGroupeMemoisees.set(groupe, cle)
  return cle
}

function indexOfficiels(reference: Reference): IndexOfficiels {
  const existant = indexOfficielsParReference.get(reference)
  if (existant) return existant
  const communes = reference.membres
    .map((membre, position) => ({ membre, position }))
    .filter(({ membre }) => membre.type === 'commune')
  const nombreRegions = reference.membres.filter((membre) => membre.type === 'region').length
  const parCommunes = new Map<string, number>()
  const ajouter = (positions: number[], positionOfficielle: number): void => {
    if (positions.length === 0) return
    const cle = cleIndicesGroupe(positions)
    if (!parCommunes.has(cle)) parCommunes.set(cle, positionOfficielle)
  }
  reference.membres.forEach((membre, position) => {
    if (membre.type === 'epci') {
      ajouter(
        communes.filter(({ membre: commune }) => commune.epciId === membre.id).map(({ position: p }) => p),
        position,
      )
    } else if (membre.type === 'departement') {
      ajouter(
        communes.filter(({ membre: commune }) => commune.departementId === membre.id).map(({ position: p }) => p),
        position,
      )
    } else if (membre.type === 'region' && nombreRegions === 1) {
      ajouter(communes.map(({ position: p }) => p), position)
    }
  })
  const index: IndexOfficiels = { parCommunes }
  indexOfficielsParReference.set(reference, index)
  return index
}

/**
 * The official-level shortcut (owner 2026-12-10): a group equal to an EPCI,
 * a département or a région — or that official territory itself — reads its
 * own published value, never a pooled one. Returns the official reference
 * position, or null for an ordinary cohort.
 */
export function positionOfficielleDuGroupe(reference: Reference, groupe: Groupe): number | null {
  if (groupe.length === 0) return null
  if (groupe.length === 1) {
    const membre = reference.membres[groupe[0]!]
    if (membre !== undefined && (membre.type === 'epci' || membre.type === 'departement' || membre.type === 'region')) {
      return groupe[0]!
    }
  }
  if (!groupe.every((index) => reference.membres[index]?.type === 'commune')) return null
  return indexOfficiels(reference).parCommunes.get(cleIndicesGroupe(groupe)) ?? null
}

export interface OptionsStatistiqueGroupe {
  /** The session reference: enables the official-level shortcut for matching groups. */
  readonly reference?: Reference
  /** Explicit reference position of the official territory whose own value is read. */
  readonly officiel?: number
}

/**
 * The group statistic of a v2 resource row:
 * - official level (or a group equal to an EPCI / département / région) reads
 *   its published cell, genre `propre`;
 * - composable -> Moyenne poolée × unit scale, genre `groupe_exact`;
 * - value -> its producer-declared Combinaison (exact, or the mean fallback
 *   `groupe_approche`); a value resource without Combinaison is refused loudly.
 * Missing members are counted, never treated as zero.
 */
export function statistiqueGroupeRessource(
  ressource: RessourceLue,
  ligneIndex: number,
  groupe: Groupe,
  options: OptionsStatistiqueGroupe = {},
): ResultatLoi {
  const ligne = ligneDe(ressource, ligneIndex)
  const taille = ligne.statuts.length
  verifierGroupe(groupe, taille)
  if (options.reference !== undefined) {
    if (options.reference.membres.length !== taille) {
      throw new RangeError(
        `La ligne ${ligneIndex} de ${ressource.id} porte ${taille} cibles, la référence ${options.reference.membres.length}.`,
      )
    }
    verifierGroupe(groupe, options.reference.membres.length)
  }
  const echelle = echelleDeLaLigne(ressource)

  // Official levels read their own published value FIRST: no Combinaison is
  // needed to read a territory's own cell (an absent or invalid one must not
  // prevent that reading).
  let positionOfficielle: number | null = null
  if (options.officiel !== undefined) {
    if (!Number.isInteger(options.officiel) || options.officiel < 0 || options.officiel >= taille) {
      throw new RangeError(`Position officielle ${options.officiel} hors bornes de la ligne (${taille} cibles).`)
    }
    positionOfficielle = options.officiel
  } else if (options.reference !== undefined) {
    positionOfficielle = positionOfficielleDuGroupe(options.reference, groupe)
  }
  if (positionOfficielle !== null) return resultatPropreDepuisLigne(ligne, positionOfficielle, echelle)

  if (ligne.type === 'composantes') {
    const statistique = moyennePoolee(
      { numerateurs: ligne.numerateurs, denominateurs: ligne.denominateurs, statuts: ligne.statuts },
      groupe,
      echelle,
    )
    return { ...statistique, genre: 'groupe_exact' }
  }
  const combinaison = combinaisonLigne(ressource.descripteur, ligne.coordonnees)
  const statistique = combinerValeurs(
    { valeurs: ligne.valeurs, statuts: ligne.statuts },
    groupe,
    combinaison,
    echelle,
  )
  return { ...statistique, genre: genreDeCombinaison(combinaison) }
}

/* --------------------------------------- Cohortes et Filtre de population (v2) */

/** A published Cellule identity on the v2 layer: resource id + all its declared coordinates. */
export interface CelluleRessource {
  readonly resource: string
  readonly coordinates: Readonly<Record<string, string>>
}

export type SourcePredicatPopulation =
  | { readonly kind: 'cellule'; readonly cellule: CelluleRessource; readonly niveau: TypeTerritoire }
  | { readonly kind: 'reference'; readonly attribut: string; readonly niveau: TypeTerritoire }

/** One predicate of a Filtre de population on the v2 reference and published resources. */
export interface PredicatPopulation extends PredicatKleeneBase {
  readonly source: SourcePredicatPopulation
  readonly condition: FiltreCondition
  readonly neg?: boolean
  readonly libre?: boolean
}

/** A Filtre de population expression evaluated by the shared Kleene core. */
export type FiltrePopulation = ExpressionKleene<PredicatPopulation>

export type AttributAppartenance = 'departement' | 'epci' | 'aav' | 'uu' | 'bv' | 'ze'
export type AttributCategorie =
  | 'classe-densite'
  | 'littoral'
  | 'categorie-aav'
  | 'categorie-uu'
  | 'categorie-bv'
export type AttributReferenceV2 = AttributAppartenance | AttributCategorie

export interface CritereAppartenance {
  readonly kind: 'appartenance'
  readonly attribut: AttributAppartenance
  readonly valeurs: readonly string[]
}

export interface CritereCategorie {
  readonly kind: 'categorie'
  readonly attribut: AttributCategorie
  readonly valeurs: readonly string[]
}

export type CritereReference = CritereAppartenance | CritereCategorie

/**
 * A Cohorte (CONTEXT.md): a group of territories of one level composed by the
 * law — selected through the reference (Appartenance / Catégorie territoriale,
 * incl. AAV/UU/BV) and/or a Filtre de population. An official territory is
 * never a Cohorte: its own published value is read.
 */
export interface Cohorte {
  /** Level of the member territories (e.g. `commune`). */
  readonly niveau: TypeTerritoire
  /** Reference criteria, all of which must hold (AND). */
  readonly criteres?: readonly CritereReference[]
  /** Filtre de population (Kleene), ANDed with the reference criteria when present. */
  readonly filtre?: FiltrePopulation | null
}

export interface ContexteCohorte {
  readonly reference: Reference
  /** Published resources available for Cellule predicates in a Filtre de population. */
  readonly ressources?: ReadonlyMap<string, RessourceLue>
}

function valeurAttributReference(membre: MembreReference, attribut: string): string | null {
  switch (attribut) {
    case 'departement': return membre.departementId
    case 'epci': return membre.epciId
    case 'aav': return membre.aavId
    case 'uu': return membre.uuId
    case 'bv': return membre.bvId
    case 'ze': return membre.zeId
    case 'classe-densite': return membre.classeDensiteCode
    case 'littoral': return membre.littoralCode
    case 'categorie-aav': return membre.aavCategorieCode
    case 'categorie-uu': return membre.uuCategorieCode
    case 'categorie-bv': return membre.bvCategorieCode
    default: return null
  }
}

const rangNiveauV2 = (niveau: TypeTerritoire): number => TYPES_TERRITOIRE.indexOf(niveau)

function regionUnique(reference: Reference): MembreReference | null {
  const regions = reference.membres.filter((membre) => membre.type === 'region')
  return regions.length === 1 ? regions[0]! : null
}

/** Unique ancestor (or self) of a v2 member at a coarser level, or null. */
function contrepartieReference(
  reference: Reference,
  candidat: MembreReference,
  niveau: TypeTerritoire,
): MembreReference | null {
  if (candidat.type === niveau) return candidat
  const parCle = (type: TypeTerritoire, id: string | null): MembreReference | null =>
    id === null ? null : reference.parCle.get(cleTerritoire(type, id)) ?? null
  if (candidat.type === 'commune') {
    switch (niveau) {
      case 'epci': return parCle('epci', candidat.epciId)
      case 'departement': return parCle('departement', candidat.departementId)
      case 'aav': return parCle('aav', candidat.aavId)
      case 'uu': return parCle('uu', candidat.uuId)
      case 'bv': return parCle('bv', candidat.bvId)
      case 'region': return regionUnique(reference)
      default: return null
    }
  }
  if (candidat.type === 'epci') {
    if (niveau === 'departement') return parCle('departement', candidat.departementId)
    if (niveau === 'region') return regionUnique(reference)
    return null
  }
  if (candidat.type === 'departement' && niveau === 'region') return regionUnique(reference)
  return null
}

function trouverLigneIndex(ressource: RessourceLue, coordinates: Readonly<Record<string, string>>): number {
  const cles = Object.keys(coordinates)
  return ressource.lignes.findIndex((ligne) => {
    const clesLigne = Object.keys(ligne.coordonnees)
    return clesLigne.length === cles.length &&
      cles.every((cle) => ligne.coordonnees[cle] === coordinates[cle])
  })
}

function nombreDeLaLecture(lecture: LectureCellule, echelle: number): number | null {
  if (!porteValeur(lecture.statut)) return null
  if (lecture.composable) {
    const composante = composanteAValeur(lecture.numerateur, lecture.denominateur)
    if (composante === null) return null
    const valeur = (composante.numerateur / composante.denominateur) * echelle
    return Number.isFinite(valeur) ? valeur : null
  }
  const brute = lecture.valeur
  if (typeof brute !== 'number' || !Number.isFinite(brute)) return null
  const valeur = brute * echelle
  return Number.isFinite(valeur) ? valeur : null
}

function resoudrePredicatSurMembre(
  predicat: PredicatPopulation,
  membre: MembreReference,
  contexte: ContexteCohorte,
): ValeurTriFiltre {
  if (predicat.source.kind === 'reference') {
    const valeur = valeurAttributReference(membre, predicat.source.attribut)
    if (valeur === null) return 'inconnu'
    return conditionTriFiltre(predicat.condition, valeur)
  }
  const { cellule } = predicat.source
  const ressource = contexte.ressources?.get(cellule.resource)
  if (!ressource) return 'inconnu'
  const ligneIndex = trouverLigneIndex(ressource, cellule.coordinates)
  if (ligneIndex < 0) return 'inconnu'
  const position = contexte.reference.positionParCle.get(cleTerritoire(membre.type, membre.id))
  if (position === undefined) return 'inconnu'
  const lecture = ressource.lecture(ligneIndex, position)
  const echelle = echelleUnite(ressource.descripteur.unit)
  const observe = nombreDeLaLecture(lecture, echelle)
  if (observe === null) return 'inconnu'
  return conditionTriFiltre(predicat.condition, observe)
}

function resoudrePredicatPourCandidat(
  predicat: PredicatPopulation,
  candidat: MembreReference,
  contexte: ContexteCohorte,
): ValeurFiltreCible {
  if (predicat.libre) return 'neutre'
  const niveauPredicat = predicat.source.niveau
  if (niveauPredicat === candidat.type) {
    return resoudrePredicatSurMembre(predicat, candidat, contexte)
  }
  if (rangNiveauV2(niveauPredicat) > rangNiveauV2(candidat.type)) {
    // The candidate sits below the measured level: judged on its unique ancestor, neutral if none.
    const ancetre = contrepartieReference(contexte.reference, candidat, niveauPredicat)
    return ancetre ? resoudrePredicatSurMembre(predicat, ancetre, contexte) : 'neutre'
  }
  // A predicate finer than the member has no membership effect (its value is for figures, not cohorts).
  return 'neutre'
}

function critereVersPredicat(critere: CritereReference, niveau: TypeTerritoire): PredicatPopulation {
  return {
    kind: 'predicat',
    source: { kind: 'reference', attribut: critere.attribut, niveau },
    condition: { kind: 'dans', valeurs: [...critere.valeurs] },
  }
}

function expressionDeLaCohorte(cohorte: Cohorte): FiltrePopulation | null {
  const parties: FiltrePopulation[] = (cohorte.criteres ?? []).map((critere) =>
    critereVersPredicat(critere, cohorte.niveau))
  if (cohorte.filtre) parties.push(cohorte.filtre)
  if (parties.length === 0) return null
  if (parties.length === 1) return parties[0]!
  return { kind: 'groupe', operateur: 'et', enfants: parties }
}

/**
 * Resolve a Cohorte to the reference positions of its members, in reference
 * order. Reference membership/category criteria and a Filtre de population are
 * ANDed and evaluated by the ONE Kleene implementation; only a definite Oui
 * (or a neutral predicate with no membership effect) is retained — Inconnu is
 * never retained.
 */
export function resoudreCohorte(cohorte: Cohorte, contexte: ContexteCohorte): Groupe {
  const expression = expressionDeLaCohorte(cohorte)
  const groupe: number[] = []
  contexte.reference.membres.forEach((membre, position) => {
    if (membre.type !== cohorte.niveau) return
    if (expression === null) {
      groupe.push(position)
      return
    }
    const evaluation = evaluerFiltreNeutre<PredicatPopulation>(
      expression,
      (predicat) => resoudrePredicatPourCandidat(predicat, membre, contexte),
    )
    if (evaluation === 'oui' || evaluation === 'neutre') groupe.push(position)
  })
  return groupe
}

/**
 * The group statistic of a Cohorte on a v2 resource row: resolves the members
 * (reference criteria and/or Filtre de population), then applies the one law —
 * official-level shortcut, Moyenne poolée × unit scale or declared Combinaison.
 */
export function statistiqueCohorteRessource(
  ressource: RessourceLue,
  ligneIndex: number,
  cohorte: Cohorte,
  contexte: ContexteCohorte,
): ResultatLoi {
  const groupe = resoudreCohorte(cohorte, contexte)
  return statistiqueGroupeRessource(ressource, ligneIndex, groupe, { reference: contexte.reference })
}

/* ------------------------------------------- Cellules acquises en cohortes */

/** One member's value in an acquired Cellule (values and status already read by the law). */
export interface ValeurCohorteLoi {
  readonly type: string
  readonly territory: string
  readonly value: number | null
  readonly status: CelluleStatus
  readonly numerateur?: number
  readonly denominateur?: number
}

/** An acquired Cellule at one level, read as a Cohorte row by the law. */
export interface CohorteAlignee {
  readonly level: TypeTerritoire
  readonly values: readonly ValeurCohorteLoi[]
  /** Unit scale for a composable row (Moyenne poolée); value rows are already scaled. */
  readonly echelle?: number
}

/** A comparison cohorte row with the statistic its producer declares. */
export interface CohorteLoi extends CohorteAlignee {
  readonly kind: 'moyenne_poolee' | CombinaisonValeur
}

interface VueCohorteMemoisee {
  readonly valeurs: (number | null)[]
  readonly numerateurs: (number | null)[]
  readonly denominateurs: (number | null)[]
  readonly statuts: readonly CelluleStatus[]
}

const vuesCohortesMemoisees = new WeakMap<readonly ValeurCohorteLoi[], VueCohorteMemoisee>()
const indexParCleCohortes = new WeakMap<readonly ValeurCohorteLoi[], ReadonlyMap<string, number>>()

/** Deterministic per-cellule projections, derived once per acquired cohort array. */
function vueCohorte(values: readonly ValeurCohorteLoi[]): VueCohorteMemoisee {
  const existante = vuesCohortesMemoisees.get(values)
  if (existante) return existante
  const vue: VueCohorteMemoisee = {
    valeurs: values.map((value) => (aValeur(value.status, value.value) ? value.value : null)),
    numerateurs: values.map((value) => value.numerateur ?? null),
    denominateurs: values.map((value) => value.denominateur ?? null),
    statuts: values.map((value) => value.status),
  }
  vuesCohortesMemoisees.set(values, vue)
  return vue
}

function indexParCleCohorte(values: readonly ValeurCohorteLoi[]): ReadonlyMap<string, number> {
  const existant = indexParCleCohortes.get(values)
  if (existant) return existant
  const index = new Map<string, number>()
  values.forEach((value, position) => index.set(`${value.type}:${value.territory}`, position))
  indexParCleCohortes.set(values, index)
  return index
}

interface IndexNiveauReference {
  readonly count: number
  readonly parPosition: Int32Array
  readonly premierId: string
  readonly dernierId: string
}

const indexNiveauxParReference = new WeakMap<Reference, Map<TypeTerritoire, IndexNiveauReference>>()

/** Reference position -> index among the level's members, in reference order. */
function indexNiveau(reference: Reference, level: TypeTerritoire): IndexNiveauReference {
  let parNiveau = indexNiveauxParReference.get(reference)
  if (parNiveau === undefined) {
    parNiveau = new Map()
    indexNiveauxParReference.set(reference, parNiveau)
  }
  const existant = parNiveau.get(level)
  if (existant) return existant
  const parPosition = new Int32Array(reference.membres.length)
  parPosition.fill(-1)
  let count = 0
  let premierId = ''
  let dernierId = ''
  reference.membres.forEach((membre, position) => {
    if (membre.type !== level) return
    if (count === 0) premierId = membre.id
    dernierId = membre.id
    parPosition[position] = count
    count += 1
  })
  const index: IndexNiveauReference = { count, parPosition, premierId, dernierId }
  parNiveau.set(level, index)
  return index
}

/** Result of the one law for a group over acquired cohortes. */
export interface ResultatStatistiqueCohortes {
  readonly kind: 'moyenne_poolee' | CombinaisonValeur
  readonly valeur: number | null
  readonly eligibles: number
  readonly membresEligibles: readonly string[]
  readonly officiel: boolean
  readonly genre: GenreNombre
  readonly raison: RaisonSansValeur | null
  /** Indices in `cohorte.values` of the group members present in this row. */
  readonly indicesGroupe: readonly number[]
}

/**
 * The group statistic of acquired cohortes: the SAME one law as
 * `statistiqueGroupeRessource` — an official territory (or a group equal to an
 * EPCI / département / région) reads its own published Cellule, genre `propre`,
 * never suppressed by the group's eligibility; otherwise Moyenne poolée × unit
 * scale or the declared Combinaison. Eligibility is the one `aValeur`
 * predicate: a member enters with a value-bearing status and a finite value.
 */
export function statistiqueCohortes(
  cohorte: CohorteLoi,
  cohortesOfficielles: readonly CohorteAlignee[],
  reference: Reference,
  groupe: Groupe,
): ResultatStatistiqueCohortes {
  const values = cohorte.values
  const niveau = indexNiveau(reference, cohorte.level)
  const aligneNiveau = values.length === niveau.count && niveau.count > 0
    && (niveau.count === 1 || (values[0]!.territory === niveau.premierId
      && values[values.length - 1]!.territory === niveau.dernierId))
  const indexDe = (position: number, membre: MembreReference): number | undefined => {
    if (aligneNiveau) {
      const index = niveau.parPosition[position] ?? -1
      return index >= 0 ? index : undefined
    }
    return indexParCleCohorte(values).get(`${membre.type}:${membre.id}`)
  }
  const indicesGroupe: number[] = []
  const membresEligibles: string[] = []
  for (const position of groupe) {
    const membre = reference.membres[position]
    if (!membre) {
      throw new RangeError(`Position de groupe hors référence : ${position}.`)
    }
    const index = indexDe(position, membre)
    if (index === undefined) continue
    indicesGroupe.push(index)
    const value = values[index]!
    if (aValeur(value.status, value.value)) membresEligibles.push(membre.id)
  }
  const eligibles = membresEligibles.length

  const positionOfficielle = positionOfficielleDuGroupe(reference, groupe)
  if (positionOfficielle !== null) {
    const membreOfficiel = reference.membres[positionOfficielle]!
    const cohorteOfficielle = [cohorte, ...cohortesOfficielles]
      .find((candidate) => candidate.level === membreOfficiel.type)
    const valeurOfficielle = cohorteOfficielle?.values
      .find((value) => value.type === membreOfficiel.type && value.territory === membreOfficiel.id) ?? null
    const servie = valeurOfficielle !== null && aValeur(valeurOfficielle.status, valeurOfficielle.value)
    return {
      kind: cohorte.kind,
      valeur: servie ? valeurOfficielle.value : null,
      eligibles,
      membresEligibles,
      officiel: true,
      genre: 'propre',
      raison: servie ? null : 'aucune-valeur',
      indicesGroupe,
    }
  }

  const vue = vueCohorte(values)
  let statistique: StatistiqueGroupe
  let genre: GenreNombre
  if (cohorte.kind === 'moyenne_poolee') {
    statistique = moyennePoolee(
      {
        numerateurs: vue.numerateurs,
        denominateurs: vue.denominateurs,
        statuts: vue.statuts,
      },
      indicesGroupe,
      cohorte.echelle ?? 1,
    )
    genre = 'groupe_exact'
  } else {
    statistique = combinerValeurs(
      {
        valeurs: vue.valeurs,
        statuts: vue.statuts,
      },
      indicesGroupe,
      cohorte.kind,
      1,
    )
    genre = genreDeCombinaison(cohorte.kind)
  }
  return {
    kind: cohorte.kind,
    valeur: statistique.valeur,
    eligibles,
    membresEligibles,
    officiel: false,
    genre,
    raison: statistique.raison,
    indicesGroupe,
  }
}

/**
 * Moyenne poolée (ADR-0053 decision 2): Σ numérateurs / Σ dénominateurs over the
 * group's eligible members. The group is one territory, so it is transitive.
 * The division happens once, on the sums, never per member. `echelle` applies
 * the unit multiplier to that one ratio (default 1 keeps existing callers).
 */
export function moyennePoolee(
  composantes: ComposantesAlignees,
  groupe: Groupe,
  echelle = 1,
): StatistiqueGroupe {
  verifierAlignement([composantes.numerateurs, composantes.denominateurs, composantes.statuts])
  verifierGroupe(groupe, composantes.numerateurs.length)
  let sommeNumerateurs = 0
  let sommeDenominateurs = 0
  let eligibles = 0
  for (const index of groupe) {
    const composante = composanteAValeur(composantes.numerateurs[index], composantes.denominateurs[index])
    if (composante === null || !aValeur(composantes.statuts[index], composante.numerateur)) continue
    sommeNumerateurs += composante.numerateur
    sommeDenominateurs += composante.denominateur
    eligibles += 1
  }
  const manquants = groupe.length - eligibles
  if (eligibles === 0) return { valeur: null, eligibles, manquants, raison: 'aucune-valeur' }
  // Every eligible denominator is > 0, but a sum can still overflow: report it, never divide Infinity.
  if (!Number.isFinite(sommeNumerateurs) || !Number.isFinite(sommeDenominateurs)) {
    return { valeur: null, eligibles, manquants, raison: 'valeur-non-finie' }
  }
  const ratio = sommeNumerateurs / sommeDenominateurs
  if (!Number.isFinite(ratio)) return { valeur: null, eligibles, manquants, raison: 'valeur-non-finie' }
  const valeur = ratio * echelle
  if (!Number.isFinite(valeur)) return { valeur: null, eligibles, manquants, raison: 'valeur-non-finie' }
  return { valeur, eligibles, manquants, raison: null }
}

/**
 * Moyenne des valeurs (ADR-0053 decision 2): the plain mean of the members'
 * values, each member once. Not transitive, still a reading.
 */
export function moyenneDesValeurs(valeurs: ValeursAlignees, groupe: Groupe): StatistiqueGroupe {
  verifierAlignement([valeurs.valeurs, valeurs.statuts])
  verifierGroupe(groupe, valeurs.valeurs.length)
  let somme = 0
  let eligibles = 0
  for (const index of groupe) {
    const valeur = valeurs.valeurs[index]
    if (!aValeur(valeurs.statuts[index], valeur)) continue
    somme += valeur
    eligibles += 1
  }
  const manquants = groupe.length - eligibles
  if (eligibles === 0) return { valeur: null, eligibles, manquants, raison: 'aucune-valeur' }
  // An overflowing sum is reported, never averaged into a finite-looking number.
  const moyenne = somme / eligibles
  if (!Number.isFinite(moyenne)) return { valeur: null, eligibles, manquants, raison: 'valeur-non-finie' }
  return { valeur: moyenne, eligibles, manquants, raison: null }
}

/** One member's place in the group. */
export interface RangMembre {
  /** 1 = highest value, competition ties (1, 1, 3); null when the member has no value. */
  readonly position: number | null
  /** Members sharing this position, itself included (the served `rank_ties`); null without a rank. */
  readonly exAequo: number | null
}

/** The ranks of a group; direction is presentation and is NOT applied here. */
export interface ClassementGroupe {
  /** One entry per member of the group, in the group's order. */
  readonly rangs: readonly RangMembre[]
  /** Size of the ranked population (`rank_size`): members with a value. */
  readonly eligibles: number
  /** Members of the group without a rank. */
  readonly manquants: number
}

/**
 * Competition ranks within the group: 1 = highest value, ties share the rank
 * and the next rank skips (1, 1, 3), with the tie count. Direction ("higher is
 * better") is app presentation and is not an input of the law.
 */
export function rangs(valeurs: ValeursAlignees, groupe: Groupe): ClassementGroupe {
  verifierAlignement([valeurs.valeurs, valeurs.statuts])
  verifierGroupe(groupe, valeurs.valeurs.length)
  const parValeurMembre: (number | null)[] = new Array(groupe.length)
  const frequences = new Map<number, number>()
  let eligibles = 0
  for (let i = 0; i < groupe.length; i += 1) {
    const index = groupe[i]!
    const valeur = valeurs.valeurs[index]
    if (!aValeur(valeurs.statuts[index], valeur)) {
      parValeurMembre[i] = null
      continue
    }
    parValeurMembre[i] = valeur
    frequences.set(valeur, (frequences.get(valeur) ?? 0) + 1)
    eligibles += 1
  }
  const uniques = [...frequences.keys()].sort((a, b) => b - a)
  const parValeur = new Map<number, { position: number; exAequo: number }>()
  let position = 1
  for (const valeur of uniques) {
    const exAequo = frequences.get(valeur)!
    parValeur.set(valeur, { position, exAequo })
    position += exAequo
  }
  return {
    // A fresh object per member: tied members never share one mutable record.
    rangs: parValeurMembre.map((valeur) => valeur === null
      ? { position: null, exAequo: null }
      : { ...parValeur.get(valeur)! }),
    eligibles,
    manquants: groupe.length - eligibles,
  }
}

/**
 * Rangs de compétition d'un seul membre d'un groupe (même loi que `rangs` :
 * 1 = valeur la plus haute, ex æquo comptés) sans classer tous les membres :
 * le focal d'un groupe de 1 200 communes ne paie ni tri ni objet par membre.
 */
export function rangMembre(
  valeurs: ValeursAlignees,
  groupe: Groupe,
  indexMembre: number,
): { position: number; exAequo: number; eligibles: number } | null {
  verifierAlignement([valeurs.valeurs, valeurs.statuts])
  verifierGroupe(groupe, valeurs.valeurs.length)
  const focal = valeurs.valeurs[indexMembre]
  if (!aValeur(valeurs.statuts[indexMembre], focal)) return null
  let meilleurs = 0
  let egaux = 0
  let eligibles = 0
  for (const index of groupe) {
    const valeur = valeurs.valeurs[index]
    if (!aValeur(valeurs.statuts[index], valeur)) continue
    eligibles += 1
    if (valeur > focal) meilleurs += 1
    else if (valeur === focal) egaux += 1
  }
  return { position: meilleurs + 1, exAequo: egaux, eligibles }
}
