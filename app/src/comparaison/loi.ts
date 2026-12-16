import { porteValeur, type CelluleStatus } from '@/payload/celluleStatus'

/**
 * The one "has a value" predicate of the law (owner decision 2026-12-09): the
 * Statut de Cellule carries a value and the slot's number is finite.
 */
function aValeur(statut: CelluleStatus, nombre: number | null): nombre is number {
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
export function valeursDesComposantes(composantes: ComposantesAlignees): ValeursAlignees {
  verifierAlignement([composantes.numerateurs, composantes.denominateurs, composantes.statuts])
  return {
    valeurs: composantes.numerateurs.map((numerateur, index) => {
      const composante = composanteAValeur(numerateur, composantes.denominateurs[index] ?? null)
      return composante !== null && aValeur(composantes.statuts[index], composante.numerateur)
        ? composante.numerateur / composante.denominateur
        : null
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

function verifierGroupe(groupe: Groupe, taille: number): void {
  const vus = new Set<number>()
  for (const index of groupe) {
    if (!Number.isInteger(index) || index < 0 || index >= taille) {
      throw new RangeError(`Index de groupe hors bornes : ${index}`)
    }
    if (vus.has(index)) throw new RangeError(`Index de groupe répété : ${index}`)
    vus.add(index)
  }
}

/**
 * Moyenne poolée (ADR-0053 decision 2): Σ numérateurs / Σ dénominateurs over the
 * group's eligible members. The group is one territory, so it is transitive.
 * The division happens once, on the sums, never per member.
 */
export function moyennePoolee(composantes: ComposantesAlignees, groupe: Groupe): StatistiqueGroupe {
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
  const valeur = sommeNumerateurs / sommeDenominateurs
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
  const retenues: number[] = []
  const parMembre = groupe.map((index) => {
    const valeur = valeurs.valeurs[index]
    if (!aValeur(valeurs.statuts[index], valeur)) return null
    retenues.push(valeur)
    return valeur
  })
  const ordonnees = [...retenues].sort((a, b) => b - a)
  const parValeur = new Map<number, { position: number; exAequo: number }>()
  ordonnees.forEach((valeur, index) => {
    const existant = parValeur.get(valeur)
    if (existant) existant.exAequo += 1
    else parValeur.set(valeur, { position: index + 1, exAequo: 1 })
  })
  return {
    // A fresh object per member: tied members never share one mutable record.
    rangs: parMembre.map((valeur) => valeur === null
      ? { position: null, exAequo: null }
      : { ...parValeur.get(valeur)! }),
    eligibles: retenues.length,
    manquants: groupe.length - retenues.length,
  }
}
