/**
 * Le filtre de population d'une Figure (#1089, essai propriétaire) : le moteur
 * partagé des Figures (types de l'arbre sérialisé, évaluation à trois valeurs,
 * verbalisation, effets par niveau). Nuage et Barres déclarent chacun comment
 * cet arbre s'applique ; aucune règle propre à un type ne vit ici au-delà de
 * cette mécanique commune.
 *
 * Trois valeurs par territoire : Oui / Non / Inconnu. Une valeur de prédicat
 * absente (Cellule non publiée à ce niveau, Statut sans valeur, ligne absente)
 * est Inconnu. Logique de Kleene : NOT Inconnu = Inconnu, un ET exige chaque
 * enfant définitivement vrai, un OU passe sur un seul vrai définitif. Seul un
 * Oui au sommet inclut ; Non ≠ Inconnu à l'intérieur de l'arbre.
 *
 * Les agrégats filtrés se recalculent sur les membres passants par la loi
 * partagée ADR-0053 (`comparaison/loi.ts`) — jamais une seconde implémentation,
 * jamais un repli sur l'agrégat publié non filtré.
 */

import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import { moyenneDesValeurs, moyennePoolee, type Groupe } from '@/comparaison/loi'
import { valeurAffichage } from '@/payload/selectors'
import type { Territoire } from '@/payload/types'

import {
  FIGURE_FILTRE_EFFET_AUCUN_LABEL, FIGURE_FILTRE_EFFET_INCLUSION_LABEL, FIGURE_FILTRE_EFFET_MEMBRES_LABEL,
  FIGURE_REASON_ABSENT, FIGURE_REASON_FILTRE_AUCUN_MEMBRE,
} from '../../content'
import { attributReference, categoriesReference, indexReference } from '../referencesCouleur'
import type { FigureDiscoveryResource } from '../discovery'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import { resolveCohortValue, type CohortIndexMap } from './cohortes'

/* ------------------------------------------------------------ types */

export type ValeurTriFiltre = 'oui' | 'non' | 'inconnu'

export type FiltreCondition =
  | { kind: 'dans'; valeurs: string[] }
  | { kind: 'au-moins'; valeur: number }
  | { kind: 'au-plus'; valeur: number }
  | { kind: 'entre'; minimum: number; maximum: number }

export type FiltreSource =
  | { kind: 'cellule'; cellule: FigureCell; niveau: FigureLevel }
  | { kind: 'reference'; attribut: string; niveau: FigureLevel }

export interface FiltrePredicat {
  kind: 'predicat'
  source: FiltreSource
  condition: FiltreCondition
  /** « ne pas » : la négation survit dans l'arbre sérialisé. */
  neg?: boolean
}

export interface FiltreGroupe {
  kind: 'groupe'
  operateur: 'et' | 'ou'
  enfants: FiltreExpression[]
  neg?: boolean
}

export type FiltreExpression = FiltrePredicat | FiltreGroupe

/** Rang des niveaux dans la chaîne territoriale : commune ⊂ EPCI ⊂ département ⊂ région. */
const RANG_NIVEAU: Record<FigureLevel, number> = { commune: 0, epci: 1, departement: 2, region: 3 }
export function rangNiveau(niveau: FigureLevel): number { return RANG_NIVEAU[niveau] }

/* ------------------------------------------------------------ évaluation pure */

function nieTri(tri: ValeurTriFiltre): ValeurTriFiltre {
  return tri === 'oui' ? 'non' : tri === 'non' ? 'oui' : 'inconnu'
}

/**
 * Évalue l'arbre en logique de Kleene. `resoudre` donne le tri d'un prédicat
 * AVANT sa négation propre ; la condition fait déjà partie de cette lecture.
 */
export function evaluerFiltre(
  expr: FiltreExpression,
  resoudre: (predicat: FiltrePredicat) => ValeurTriFiltre,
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

/** Vrai quand l'arbre ne porte aucun prédicat : absent = aucun filtre. */
export function filtreVide(expr: FiltreExpression | null | undefined): boolean {
  if (!expr) return true
  if (expr.kind === 'predicat') return false
  return expr.enfants.every((enfant) => filtreVide(enfant))
}

/** Tous les prédicats dans l'ordre de l'arbre. */
export function predicatsFiltre(expr: FiltreExpression | null | undefined): FiltrePredicat[] {
  if (!expr) return []
  if (expr.kind === 'predicat') return [expr]
  return expr.enfants.flatMap((enfant) => predicatsFiltre(enfant))
}

/** Les Cellules des prédicats Cellule, une fois chacune (le plan de lecture les joint). */
export function cellulesFiltre(expr: FiltreExpression | null | undefined): FigureCell[] {
  const seen = new Set<string>()
  const out: FigureCell[] = []
  for (const predicat of predicatsFiltre(expr)) {
    if (predicat.source.kind !== 'cellule') continue
    const key = cellKey(predicat.source.cellule)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(predicat.source.cellule)
  }
  return out
}

/** Les lectures (Cellule, niveau) des prédicats, sans doublon. */
export function lecturesFiltre(expr: FiltreExpression | null | undefined): Array<{ cell: FigureCell; level: FigureLevel }> {
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const predicat of predicatsFiltre(expr)) {
    if (predicat.source.kind !== 'cellule') continue
    const key = `${cellKey(predicat.source.cellule)}|${predicat.source.niveau}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ cell: predicat.source.cellule, level: predicat.source.niveau })
  }
  return out
}

/** Les niveaux de prédicats plus fins que la cible : les niveaux candidats d'un recalcul. */
export function niveauxMembresFiltre(expr: FiltreExpression | null | undefined, niveauCible: FigureLevel): FigureLevel[] {
  const niveaux = new Set<FigureLevel>()
  for (const predicat of predicatsFiltre(expr)) {
    if (rangNiveau(predicat.source.niveau) < rangNiveau(niveauCible)) niveaux.add(predicat.source.niveau)
  }
  return [...niveaux]
}

/* ------------------------------------------------------------ effets */

export type EffetFiltre = 'inclusion' | 'membres' | 'aucun'

/**
 * L'effet dérivé d'un prédicat pour une cible à `niveauCible` : même niveau =
 * inclusion des lignes (Nuage) ou valeur propre intacte (Barres, sans effet) ;
 * plus fin = restriction des membres ; plus grossier que les lignes = sans
 * effet (la cascade descendante est différée, jamais silencieuse).
 */
export function effetPredicatFiltre(
  predicat: FiltrePredicat,
  niveauCible: FigureLevel,
  mode: 'nuage' | 'barres',
): EffetFiltre {
  const rang = rangNiveau(predicat.source.niveau)
  const cible = rangNiveau(niveauCible)
  if (rang > cible) return 'aucun'
  if (rang === cible) return mode === 'barres' ? 'aucun' : 'inclusion'
  return 'membres'
}

export function libelleEffetFiltre(effet: EffetFiltre): string {
  if (effet === 'inclusion') return FIGURE_FILTRE_EFFET_INCLUSION_LABEL
  if (effet === 'membres') return FIGURE_FILTRE_EFFET_MEMBRES_LABEL
  return FIGURE_FILTRE_EFFET_AUCUN_LABEL
}

/* ------------------------------------------------------------ contexte territorial */

export interface ContexteFiltre {
  reference: readonly Territoire[]
  cohorts: CohortIndexMap
  discovery: readonly FigureDiscoveryResource[]
}

function chaineAncetres(territoire: Territoire, reference: readonly Territoire[]): Territoire[] {
  const parId = new Map(reference.map((t) => [`${t.type}:${t.territoire}`, t]))
  const chaine: Territoire[] = [territoire]
  const region = reference.find((t) => t.type === 'region')
  const ajoute = (type: string, id: string | null | undefined) => {
    if (!id) return
    const trouve = parId.get(`${type}:${id}`)
    if (trouve && !chaine.includes(trouve)) chaine.push(trouve)
  }
  if (territoire.type === 'commune') {
    ajoute('epci', territoire.epci)
    ajoute('departement', territoire.departement)
  } else if (territoire.type === 'epci') {
    ajoute('departement', territoire.departement)
  }
  if (territoire.type !== 'region' && region && !chaine.includes(region)) chaine.push(region)
  return chaine
}

/** L'ancêtre (ou soi-même) d'un candidat au niveau demandé, ou null. */
export function ancetreAuNiveau(candidat: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire | null {
  return chaineAncetres(candidat, reference).find((t) => t.type === niveau) ?? null
}

/** Les territoires au niveau demandé qui appartiennent à la cible (sa chaîne les contient). */
export function descendantsAuNiveau(cible: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire[] {
  return reference.filter((t) =>
    t.type === niveau && chaineAncetres(t, reference).some((a) => a.type === cible.type && a.territoire === cible.territoire))
}

function resoudrePredicatSurTerritoire(
  predicat: FiltrePredicat,
  territoire: Territoire,
  ctx: ContexteFiltre,
  parId: ReadonlyMap<string, Territoire>,
): ValeurTriFiltre {
  const { source, condition } = predicat
  if (source.kind === 'reference') {
    const attribut = attributReference(source.attribut)
    if (!attribut) return 'inconnu'
    const categorie = attribut.resolve(territoire, parId)
    if (!categorie) return 'inconnu'
    return conditionTriFiltre(condition, categorie.key)
  }
  const lecture = resolveCohortValue(source.cellule, source.niveau, territoire.territoire, ctx.cohorts)
  if (lecture.value === null) return 'inconnu'
  const ressource = resourceForCell(ctx.discovery, source.cellule.resource)
  const valeur = valeurAffichage(lecture.value, celluleUnit(ressource, source.cellule))
  return conditionTriFiltre(condition, valeur)
}

/** Retire les prédicats sans effet pour cette cible ; un groupe vidé disparaît (neutre). */
function elaguer(expr: FiltreExpression, garder: (predicat: FiltrePredicat) => boolean): FiltreExpression | null {
  if (expr.kind === 'predicat') return garder(expr) ? expr : null
  const enfants = expr.enfants.map((enfant) => elaguer(enfant, garder)).filter((e): e is FiltreExpression => e !== null)
  if (!enfants.length) return null
  return { ...expr, enfants }
}

export interface AnalyseFiltreCible {
  /** `aucun` : arbre absent, vide ou sans effet pour cette cible (valeurs publiées intactes). */
  effet: EffetFiltre
  exprElaguee: FiltreExpression | null
  /** Niveau des candidats membres ; null quand aucun effet. */
  niveauCandidats: FigureLevel | null
  candidats: readonly Territoire[]
  /** Les candidats dont l'arbre élagué est définitivement vrai. */
  passants: readonly Territoire[]
  /**
   * Nuage seulement : la ligne est hors population (cachée, jamais comptée
   * non tracée). Un arbre à portée membre sans aucun passant computably
   * reste une absence honnête, pas une exclusion.
   */
  exclus: boolean
}

/**
 * Analyse le filtre pour une cible (ligne de Nuage ou territoire d'un segment
 * de Barres) : élagage des prédicats sans effet pour elle, candidats au niveau
 * membre le plus fin survivant, passants en vrai définitif.
 */
export function analyserFiltrePourCible(
  filtre: FiltreExpression | null | undefined,
  cible: Territoire,
  mode: 'nuage' | 'barres',
  ctx: ContexteFiltre,
): AnalyseFiltreCible {
  const aucun: AnalyseFiltreCible = { effet: 'aucun', exprElaguee: null, niveauCandidats: null, candidats: [], passants: [], exclus: false }
  if (!filtre || filtreVide(filtre)) return aucun
  const niveauCible = cible.type as FigureLevel
  const exprElaguee = elaguer(filtre, (predicat) =>
    mode === 'barres'
      ? rangNiveau(predicat.source.niveau) < rangNiveau(niveauCible)
      : rangNiveau(predicat.source.niveau) <= rangNiveau(niveauCible))
  if (!exprElaguee) return aucun

  const feuilles = predicatsFiltre(exprElaguee)
  const aMembres = feuilles.some((p) => rangNiveau(p.source.niveau) < rangNiveau(niveauCible))
  const niveauCandidats = aMembres
    ? feuilles.map((p) => p.source.niveau).sort((x, y) => rangNiveau(x) - rangNiveau(y))[0]!
    : niveauCible
  const candidats = aMembres ? descendantsAuNiveau(cible, niveauCandidats, ctx.reference) : [cible]
  const parId = indexReference(ctx.reference)
  const resoudrePour = (candidat: Territoire) => (predicat: FiltrePredicat): ValeurTriFiltre => {
    const niveau = predicat.source.niveau
    if (niveau === candidat.type) return resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId)
    if (rangNiveau(niveau) > rangNiveau(candidat.type as FigureLevel)) {
      const ancetre = ancetreAuNiveau(candidat, niveau, ctx.reference)
      return ancetre ? resoudrePredicatSurTerritoire(predicat, ancetre, ctx, parId) : 'inconnu'
    }
    return 'inconnu'
  }
  const passants = candidats.filter((candidat) => evaluerFiltre(exprElaguee, resoudrePour(candidat)) === 'oui')
  let exclus = false
  if (mode === 'nuage' && passants.length === 0) {
    // Optimiste : chaque prédicat membre vaudrait Oui. Si même ainsi l'arbre
    // n'est pas définitivement vrai, la ligne est hors population ; sinon ses
    // membres sont simplement incomputables ou tous rejetés en portée membre.
    const optimiste = evaluerFiltre(exprElaguee, (predicat) =>
      rangNiveau(predicat.source.niveau) < rangNiveau(niveauCible)
        ? 'oui'
        : resoudrePredicatSurTerritoire(predicat, cible, ctx, parId))
    exclus = optimiste !== 'oui'
  }
  return {
    effet: aMembres ? 'membres' : mode === 'barres' ? 'aucun' : 'inclusion',
    exprElaguee,
    niveauCandidats,
    candidats,
    passants,
    exclus,
  }
}

/**
 * Recalcule la valeur d'une Cellule sur les membres passants, par la loi
 * partagée : Moyenne poolée quand les lignes portent leurs composantes,
 * sinon Moyenne des valeurs sur les valeurs des membres. Null (avec raison)
 * quand les lectures requises manquent — jamais la valeur publiée en repli.
 */
export function recalculerValeurSurPassants(
  cell: FigureCell,
  analyse: AnalyseFiltreCible,
  ctx: ContexteFiltre,
): { valeur: number | null; raison: string | null } {
  if (!analyse.niveauCandidats || analyse.passants.length === 0) {
    return { valeur: null, raison: FIGURE_REASON_FILTRE_AUCUN_MEMBRE }
  }
  const niveau = analyse.niveauCandidats
  const cohort = ctx.cohorts.get(`${cellKey(cell)}|${niveau}`)
  if (!cohort) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason }
  }
  const groupe: Groupe = []
  const valeurs: (number | null)[] = []
  const numerateurs: (number | null)[] = []
  const denominateurs: (number | null)[] = []
  const statutsLus: Array<'measured' | 'suppressed' | 'not_available' | 'unsupported' | 'not_published'> = []
  const indicesPassants = new Set(analyse.passants.map((t) => t.territoire))
  analyse.candidats.forEach((candidat, index) => {
    const ligne = cohort.rows.get(candidat.territoire)
    valeurs.push(ligne?.value ?? null)
    statutsLus.push(ligne?.status ?? 'not_available')
    numerateurs.push(typeof ligne?.numerateur === 'number' ? ligne.numerateur : null)
    denominateurs.push(typeof ligne?.denominateur === 'number' ? ligne.denominateur : null)
    if (indicesPassants.has(candidat.territoire)) groupe.push(index)
  })
  const toutesComposantes = analyse.passants.every((passant) => {
    const ligne = cohort.rows.get(passant.territoire)
    return typeof ligne?.numerateur === 'number' && typeof ligne?.denominateur === 'number'
  })
  const statistique = toutesComposantes
    ? moyennePoolee({ numerateurs, denominateurs, statuts: statutsLus }, groupe)
    : moyenneDesValeurs({ valeurs, statuts: statutsLus }, groupe)
  if (statistique.valeur === null) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason ?? FIGURE_REASON_ABSENT }
  }
  return { valeur: statistique.valeur, raison: null }
}

/* ------------------------------------------------------------ verbalisation */

export interface ContexteVerbalisationFiltre {
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
}

const FORMAT_NOMBRE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
function nombreTexte(valeur: number): string { return FORMAT_NOMBRE.format(valeur) }

function libellePredicatFiltre(predicat: FiltrePredicat, ctx: ContexteVerbalisationFiltre): string {
  const { source, condition } = predicat
  if (source.kind === 'reference') {
    const attribut = attributReference(source.attribut)
    const nom = attribut?.label ?? source.attribut
    if (condition.kind !== 'dans') return nom
    const parCle = new Map<string, string>()
    if (attribut) {
      for (const categorie of categoriesReference(attribut, ctx.reference, source.niveau)) parCle.set(categorie.key, categorie.label)
    }
    const labels = condition.valeurs.map((cle) =>
      parCle.get(cle) ?? ctx.reference.find((t) => t.territoire === cle)?.nom ?? cle)
    return `${nom} : ${labels.join(' ou ')}`
  }
  const ressource = resourceForCell(ctx.discovery, source.cellule.resource)
  const nom = celluleTexte(ressource, source.cellule) || ressource?.label || source.cellule.resource
  const unite = celluleUnit(ressource, source.cellule)
  const suffixe = unite ? ` ${unite}` : ''
  switch (condition.kind) {
    case 'au-moins': return `${minuscule(nom)} ≥ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'au-plus': return `${minuscule(nom)} ≤ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'entre': return `${minuscule(nom)} entre ${nombreTexte(condition.minimum)} et ${nombreTexte(condition.maximum)}${suffixe}`
    case 'dans': return `${nom} : ${condition.valeurs.join(' ou ')}`
  }
}

function minuscule(texte: string): string {
  if (!texte) return texte
  const deuxieme = texte.charAt(1)
  if (deuxieme && deuxieme === deuxieme.toLocaleUpperCase('fr-FR') && deuxieme !== deuxieme.toLocaleLowerCase('fr-FR')) return texte
  return texte.charAt(0).toLocaleLowerCase('fr-FR') + texte.slice(1)
}

function verbaliserNoeud(expr: FiltreExpression, imbrique: boolean, ctx: ContexteVerbalisationFiltre): string {
  if (expr.kind === 'predicat') {
    const texte = libellePredicatFiltre(expr, ctx)
    return expr.neg ? `hors ${texte}` : texte
  }
  const enfants = expr.enfants.filter((enfant) => !filtreVide(enfant))
  if (!enfants.length) return ''
  const jonction = expr.operateur === 'et' ? ' et ' : ' ou '
  const interne = enfants.map((enfant) => verbaliserNoeud(enfant, true, ctx)).filter(Boolean).join(jonction)
  if (expr.neg) return `hors (${interne})`
  return imbrique && enfants.length > 1 ? `(${interne})` : interne
}

/**
 * La verbalisation fidèle récursive du filtre pour le sous-titre auto :
 * « et » / « ou » entre enfants, parenthèses sur les groupes imbriqués,
 * « hors … » pour NOT. Null quand aucun filtre ne doit être décrit.
 * Aucun compte ici : il serait faux dans le contexte d'un autre lecteur.
 */
export function verbaliserFiltre(
  expr: FiltreExpression | null | undefined,
  ctx: ContexteVerbalisationFiltre,
): string | null {
  if (!expr || filtreVide(expr)) return null
  const texte = verbaliserNoeud(expr, false, ctx)
  return texte || null
}

/**
 * Le sous-titre résolu d'une Figure filtrée : un sous-titre écrit par l'auteur
 * gagne toujours (et reste régi par `display.subtitle`) ; sinon l'auto porte
 * la verbalisation du filtre, visible tant que le filtre existe.
 */
export function resolutionSousTitreFiltre(
  spec: CahierFigureSpec,
  ctx: ContexteVerbalisationFiltre,
): { texte: string | null; visible: boolean } {
  const ecrit = spec.texts.subtitle?.trim()
  if (ecrit) return { texte: ecrit, visible: spec.display.subtitle === true }
  const verbalisation = verbaliserFiltre(spec.filtre, ctx)
  if (verbalisation) return { texte: verbalisation, visible: true }
  return { texte: null, visible: spec.display.subtitle === true }
}
