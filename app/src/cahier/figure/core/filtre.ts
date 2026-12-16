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
import { moyennePoolee } from '@/comparaison/loi'
import { developperMembresNiveau } from '@/fiche/comparisonContext'
import { valeurAffichage } from '@/payload/selectors'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import {
  FIGURE_FILTRE_ABSENT_SENTENCE, FIGURE_FILTRE_BARRES_SANS_EFFET_TEXT, FIGURE_FILTRE_COURBE_SANS_EFFET_TEXT,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL, FIGURE_REASON_ABSENT, FIGURE_REASON_FILTRE_AUCUN_MEMBRE,
  FIGURE_REASON_FILTRE_NON_CALCULABLE, FIGURE_REASON_PUBLICATION, figureFiltreRetenusLabel,
} from '../../content'
import { VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference } from '../referencesCouleur'
import type { FigureDiscoveryResource } from '../discovery'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import { idBarre, sousBarres } from '../types'
import { resolveCohortValue, type CohortIndexMap } from './cohortes'
import type { FigureModel } from './types'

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
  /** Condition numérique fraîche, sans borne encore posée : inerte (neutre), jamais verbalisée. */
  libre?: boolean
}

export interface FiltreGroupe {
  kind: 'groupe'
  operateur: 'et' | 'ou'
  enfants: FiltreExpression[]
  neg?: boolean
}

export type FiltreExpression = FiltrePredicat | FiltreGroupe

/* ---------------------------------------------- stockage dans la spec (#1089 revue) */

/** Une condition nommée par sa lettre : source + condition, sans arbre. */
export interface FiltreConditionEntree {
  source: FiltreSource
  condition: FiltreCondition
  /** Numérique fraîche sans borne posée : inerte (« neutre »), hors expression automatique et verbalisation. */
  libre?: boolean
}

/**
 * Le filtre tel que la spec le stocke (#1089 revue) : les conditions par
 * lettre, le texte d'expression TAPÉ VERBATIM par l'auteur, et le drapeau
 * `auto` (vrai tant que l'auteur n'a rien tapé : l'expression suit alors
 * « A ET B ET C… »). L'arbre n'existe qu'au moment de l'évaluation, produit
 * par `resoudreFiltre` — jamais stocké.
 */
export interface FiltreSpecData {
  conditions: Record<string, FiltreConditionEntree>
  expression: string
  auto: boolean
}

export interface ErreurExpressionFiltre {
  message: string
  /** Indice (0-based) dans le texte tapé où le problème se situe. */
  position: number
}

export type ResultatParserFiltre =
  | { ok: true; arbre: FiltreExpression }
  | { ok: false; erreur: ErreurExpressionFiltre }

/** L'expression automatique : les lettres actives dans l'ordre, jointes par ET (les libres en sont absentes). */
export function expressionAutomatique(conditions: Record<string, FiltreConditionEntree>): string {
  return Object.keys(conditions)
    .filter((lettre) => !conditions[lettre]!.libre)
    .sort()
    .map((lettre) => lettre.toUpperCase())
    .join(' ET ')
}

interface JetouExpression {
  type: 'lettre' | 'et' | 'ou' | 'non' | 'paren-ouvrante' | 'paren-fermante'
  lettre?: string
  position: number
}

class InterruptionParseur extends Error {
  constructor(public readonly erreur: ErreurExpressionFiltre) { super(erreur.message) }
}

function erreurParseur(message: string, position: number): never {
  throw new InterruptionParseur({ message, position })
}

/**
 * Le parseur d'expression du filtre (#1089 revue) : lettres de conditions,
 * parenthèses, et les opérateurs ET/AND, OU/OR, NON/NOT indifféremment en
 * français ou en anglais, toute casse. Précedence NON > ET > OU. Chaque
 * refus est positionné dans le texte tapé : parenthèse en trop ou manquante,
 * lettre inconnue, condition inutilisée, expression vide, opérateur final.
 */
export function parserExpressionFiltre(
  texte: string,
  conditions: Record<string, FiltreConditionEntree>,
): ResultatParserFiltre {
  if (!texte.trim()) {
    return { ok: false, erreur: { message: 'Expression vide : écrivez au moins une lettre de condition.', position: 0 } }
  }
  try {
    const jetons: JetouExpression[] = []
    let i = 0
    while (i < texte.length) {
      const caractere = texte.charAt(i)
      if (/\s/.test(caractere)) { i += 1; continue }
      if (caractere === '(') { jetons.push({ type: 'paren-ouvrante', position: i }); i += 1; continue }
      if (caractere === ')') { jetons.push({ type: 'paren-fermante', position: i }); i += 1; continue }
      const mot = /^[A-Za-zÀ-ÿ]+/.exec(texte.slice(i))?.[0]
      if (!mot) erreurParseur(`Caractère inattendu « ${caractere} » : seuls des lettres, des parenthèses et ET, OU, NON sont possibles.`, i)
      const motMaj = mot.toUpperCase()
      if (motMaj === 'ET' || motMaj === 'AND') jetons.push({ type: 'et', position: i })
      else if (motMaj === 'OU' || motMaj === 'OR') jetons.push({ type: 'ou', position: i })
      else if (motMaj === 'NON' || motMaj === 'NOT') jetons.push({ type: 'non', position: i })
      else if (mot.length === 1) jetons.push({ type: 'lettre', lettre: motMaj, position: i })
      else erreurParseur(`Mot « ${mot} » inconnu : écrivez ET, OU, NON ou une lettre de condition.`, i)
      i += mot.length
    }

    let index = 0
    const utilisees = new Set<string>()
    const actuel = (): JetouExpression | undefined => jetons[index]

    // Borne de profondeur (#1089 revue S3) : au-delà, refus positionné — jamais
    // d'erreur de pile (RangeError) sur un texte tapé hostile ou maladroit.
    const PROFONDEUR_MAX_EXPRESSION = 100
    let profondeur = 0
    const aprofondir = (position: number): void => {
      profondeur += 1
      if (profondeur > PROFONDEUR_MAX_EXPRESSION) {
        erreurParseur('Expression trop imbriquée : simplifiez les parenthèses et les négations.', position)
      }
    }
    const retrecir = (): void => { profondeur -= 1 }

    const nie = (expr: FiltreExpression): FiltreExpression => {
      const copie = { ...expr }
      if (copie.neg) delete copie.neg
      else copie.neg = true
      return copie
    }

    function parseOu(positionFin: number): FiltreExpression {
      const enfants = [parseEt(positionFin)]
      while (actuel()?.type === 'ou') {
        const operateur = jetons[index++]!
        enfants.push(parseEt(operateur.position))
      }
      return enfants.length === 1 ? enfants[0]! : { kind: 'groupe', operateur: 'ou', enfants }
    }
    function parseEt(positionFin: number): FiltreExpression {
      const enfants = [parseNon(positionFin)]
      while (actuel()?.type === 'et') {
        const operateur = jetons[index++]!
        enfants.push(parseNon(operateur.position))
      }
      return enfants.length === 1 ? enfants[0]! : { kind: 'groupe', operateur: 'et', enfants }
    }
    function parseNon(positionFin: number): FiltreExpression {
      const jeton = actuel()
      if (jeton?.type === 'non') {
        index += 1
        aprofondir(jeton.position)
        const interne = parseNon(jeton.position)
        retrecir()
        return nie(interne)
      }
      return parsePrimaire(positionFin)
    }
    function parsePrimaire(positionFin: number): FiltreExpression {
      const jeton = actuel()
      if (!jeton) erreurParseur('Expression incomplète : un opérateur attend une condition derrière lui.', positionFin)
      if (jeton.type === 'paren-ouvrante') {
        index += 1
        if (actuel()?.type === 'paren-fermante') {
          erreurParseur('Parenthèses vides : écrivez une condition entre elles.', actuel()!.position)
        }
        aprofondir(jeton.position)
        const interne = parseOu(jeton.position)
        retrecir()
        if (actuel()?.type !== 'paren-fermante') {
          erreurParseur('Parenthèse manquante : celle-ci n’est jamais fermée.', jeton.position)
        }
        index += 1
        return interne
      }
      if (jeton.type === 'paren-fermante') erreurParseur('Parenthèse fermante en trop.', jeton.position)
      if (jeton.type === 'lettre') {
        const lettre = jeton.lettre!
        const entree = conditions[lettre]
        if (!entree) erreurParseur(`Condition ${lettre} inconnue : elle n’est pas dans la liste des conditions.`, jeton.position)
        utilisees.add(lettre)
        index += 1
        return {
          kind: 'predicat', source: entree.source, condition: entree.condition,
          ...(entree.libre ? { libre: true } : {}),
        }
      }
      return erreurParseur('Un opérateur ne peut pas commencer une condition.', jeton.position)
    }

    const arbre = parseOu(0)
    const reste = actuel()
    if (reste) {
      if (reste.type === 'paren-fermante') erreurParseur('Parenthèse fermante en trop.', reste.position)
      erreurParseur('Opérateur manquant entre deux conditions.', reste.position)
    }
    const inutilisees = Object.keys(conditions)
      .filter((lettre) => !conditions[lettre]!.libre)
      .map((lettre) => lettre.toUpperCase())
      .filter((lettre) => !utilisees.has(lettre))
      .sort()
    if (inutilisees.length) {
      // La lettre manquante se pointe en fin du texte tapé (#1089 revue nits) :
      // c'est là qu'elle s'ajoute — jamais une position 0 arbitraire.
      erreurParseur(`Condition${inutilisees.length > 1 ? 's' : ''} inutilisée${inutilisees.length > 1 ? 's' : ''} dans l’expression : ${inutilisees.join(', ')}.`, texte.length)
    }
    return { ok: true, arbre }
  } catch (e) {
    if (e instanceof InterruptionParseur) return { ok: false, erreur: e.erreur }
    throw e
  }
}

/**
 * Résout le stockage de la spec en arbre évaluable : en mode auto,
 * l'expression suit les conditions ; tapée une fois (`auto: false`), le
 * texte verbatim fait foi. Aucune condition = aucun filtre, aucune erreur.
 */
export function resoudreFiltre(
  filtre: FiltreSpecData | null | undefined,
): { arbre: FiltreExpression | null; erreur: ErreurExpressionFiltre | null } {
  if (!filtre || !Object.keys(filtre.conditions ?? {}).some((lettre) => !filtre.conditions[lettre]!.libre)) {
    return { arbre: null, erreur: null }
  }
  const texte = filtre.auto ? expressionAutomatique(filtre.conditions) : (filtre.expression ?? '')
  const resolu = parserExpressionFiltre(texte, filtre.conditions)
  return resolu.ok ? { arbre: resolu.arbre, erreur: null } : { arbre: null, erreur: resolu.erreur }
}

/**
 * Le cumul des filtres de Barres (#1453) : l'effectif d'un segment est le
 * filtre de figure ET le filtre de sa sous-barre, combinés sous UN groupe « et »
 * synthétique — puis évalués par le même moteur Kleene/neutre qu'un arbre
 * unique. Aucun second évaluateur, aucune sémantique de remplacement : un
 * inconnu dans une couche rend le ET inconnu (exclu des retenus), un prédicat
 * sans effet pour la cible y vaut « neutre » chez son parent comme toujours.
 * Une couche absente, vide ou entièrement libre ne change rien à l'autre.
 */
export function combinerFiltresEt(
  arbreFigure: FiltreExpression | null | undefined,
  arbreBarre: FiltreExpression | null | undefined,
): FiltreExpression | null {
  const figure = arbreFigure && !filtreVide(arbreFigure) ? arbreFigure : null
  const barre = arbreBarre && !filtreVide(arbreBarre) ? arbreBarre : null
  if (!figure) return barre
  if (!barre) return figure
  return { kind: 'groupe', operateur: 'et', enfants: [figure, barre] }
}

/** Les prédicats des conditions stockées, dans l'ordre des lettres — jamais conditionnés par la validité de l'expression. */
export function predicatsSpecFiltre(filtre: FiltreSpecData | null | undefined): FiltrePredicat[] {
  if (!filtre) return []
  return Object.keys(filtre.conditions).sort()
    .map((lettre) => {
      const entree = filtre.conditions[lettre]!
      return {
        kind: 'predicat' as const, source: entree.source, condition: entree.condition,
        ...(entree.libre ? { libre: true } : {}),
      }
    })
}

/** Rang des niveaux dans la chaîne territoriale : commune ⊂ EPCI ⊂ département ⊂ région. */
export function rangNiveau(niveau: FigureLevel): number { return TYPES_TERRITOIRE.indexOf(niveau) }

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

/**
 * Quatrième état d'évaluation pour une cible donnée : « neutre » quand un
 * prédicat est sans effet pour cette cible (revue #1089 item 3). Le neutre ne
 * décide rien chez son parent — vrai-neutre dans un ET, faux-neutre dans un
 * OU — et NOT du neutre reste neutre. Contrairement à un élagage, l'arbre
 * complet est évalué : aucune valeur de vérité ne change.
 */
export type ValeurFiltreCible = ValeurTriFiltre | 'neutre'

export function evaluerFiltreNeutre(
  expr: FiltreExpression,
  resoudre: (predicat: FiltrePredicat) => ValeurFiltreCible,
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

/** Une condition « dans » sans aucune valeur choisie : inerte comme une libre (#1089 revue S6). */
function predicatDansVide(predicat: FiltrePredicat): boolean {
  return predicat.condition.kind === 'dans' && predicat.condition.valeurs.length === 0
}

/** Vrai quand l'arbre ne porte aucun prédicat actif (libres et « dans » vides compris) : absent = aucun filtre. */
export function filtreVide(expr: FiltreExpression | null | undefined): boolean {
  if (!expr) return true
  if (expr.kind === 'predicat') return expr.libre === true || predicatDansVide(expr)
  return expr.enfants.every((enfant) => filtreVide(enfant))
}

/** Tous les prédicats dans l'ordre de l'arbre. */
export function predicatsFiltre(expr: FiltreExpression | null | undefined): FiltrePredicat[] {
  if (!expr) return []
  if (expr.kind === 'predicat') return [expr]
  return expr.enfants.flatMap((enfant) => predicatsFiltre(enfant))
}

/** Les Cellules des conditions Cellule, une fois chacune (le plan de lecture les joint). */
export function cellulesFiltre(filtre: FiltreSpecData | null | undefined): FigureCell[] {
  const seen = new Set<string>()
  const out: FigureCell[] = []
  for (const predicat of predicatsSpecFiltre(filtre)) {
    if (predicat.source.kind !== 'cellule') continue
    const key = cellKey(predicat.source.cellule)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(predicat.source.cellule)
  }
  return out
}

/** Les lectures (Cellule, niveau) des conditions, sans doublon — lues même si l'expression est invalide. */
export function lecturesFiltre(filtre: FiltreSpecData | null | undefined): Array<{ cell: FigureCell; level: FigureLevel }> {
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const predicat of predicatsSpecFiltre(filtre)) {
    if (predicat.source.kind !== 'cellule') continue
    const key = `${cellKey(predicat.source.cellule)}|${predicat.source.niveau}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ cell: predicat.source.cellule, level: predicat.source.niveau })
  }
  return out
}

/** Les niveaux de conditions plus fins que la cible : les niveaux candidats d'un recalcul. */
export function niveauxMembresFiltre(filtre: FiltreSpecData | null | undefined, niveauCible: FigureLevel): FigureLevel[] {
  const niveaux = new Set<FigureLevel>()
  for (const predicat of predicatsSpecFiltre(filtre)) {
    if (rangNiveau(predicat.source.niveau) < rangNiveau(niveauCible)) niveaux.add(predicat.source.niveau)
  }
  return [...niveaux]
}

/* ------------------------------------------------------------ effets */

export type EffetFiltre = 'inclusion' | 'membres' | 'aucun'

/**
 * L'effet dérivé d'un prédicat pour une cible à `niveauCible` (revue #1089) :
 * plus fin que la cible = restriction des membres ; même niveau = inclusion
 * des lignes au Nuage, valeur propre intacte aux Barres ; plus grossier que
 * la cible = les unités sont jugées sur leur ancêtre unique au niveau mesuré
 * au Nuage (`contrepartieAuNiveau`, neutre quand il est introuvable), sans
 * effet aux Barres (membres seulement, jamais l'inverse).
 */
export function effetPredicatFiltre(
  predicat: FiltrePredicat,
  niveauCible: FigureLevel,
  mode: 'nuage' | 'barres' | 'courbe',
): EffetFiltre {
  const rang = rangNiveau(predicat.source.niveau)
  const cible = rangNiveau(niveauCible)
  if (rang < cible) return 'membres'
  if (rang === cible) return mode === 'nuage' ? 'inclusion' : 'aucun'
  return mode === 'nuage' ? 'inclusion' : 'aucun'
}

/* ------------------------------------------------------------ contexte territorial */

export interface ContexteFiltre {
  reference: readonly Territoire[]
  cohorts: CohortIndexMap
  discovery: readonly FigureDiscoveryResource[]
  /**
   * Le territoire focal du Cahier (#1463) : la catégorie relative d'un
   * prédicat se résout sur LUI (même résolveur du registre que les candidats).
   * Absent ou sans catégorie résolue ⇒ la part relative est Inconnu.
   */
  territoireFocal?: Territoire | null
}

/**
 * Index territorial construit UNE fois par référence (revue #1089 item 2) :
 * identités par type, chaînes d'ancêtres mémoïsées, expansions mémoïsées.
 * La chaîne suit les champs du territoire — commune → EPCI → département →
 * région quand la ligne département pointe sa région, et la région unique de
 * la référence quand il n'y en a qu'une (l'invariant produit actuel). Jamais
 * la première région de la liste rattachée à tous : sans lien porté par les
 * données, aucun ancêtre région n'est inventé.
 */
interface IndexTerritoiresFiltre {
  parTypeId: ReadonlyMap<string, Territoire>
  regions: readonly Territoire[]
  chaines: Map<string, Territoire[]>
  descendants: Map<string, Territoire[]>
}

const indexParReference = new WeakMap<readonly Territoire[], IndexTerritoiresFiltre>()

function indexDe(reference: readonly Territoire[]): IndexTerritoiresFiltre {
  const existant = indexParReference.get(reference)
  if (existant) return existant
  const index: IndexTerritoiresFiltre = {
    parTypeId: new Map(reference.map((t) => [`${t.type}:${t.territoire}`, t])),
    regions: reference.filter((t) => t.type === 'region'),
    chaines: new Map(),
    descendants: new Map(),
  }
  indexParReference.set(reference, index)
  return index
}

function chaineDe(territoire: Territoire, index: IndexTerritoiresFiltre): Territoire[] {
  const cle = `${territoire.type}:${territoire.territoire}`
  const memo = index.chaines.get(cle)
  if (memo) return memo
  const chaine: Territoire[] = [territoire]
  const ajoute = (type: string, id: string | null | undefined): Territoire | null => {
    if (!id) return null
    const trouve = index.parTypeId.get(`${type}:${id}`)
    if (trouve && !chaine.includes(trouve)) chaine.push(trouve)
    return trouve ?? null
  }
  const regionViaDepartement = (departement: Territoire | null): void => {
    if (departement && departement.departement && departement.departement !== departement.territoire) {
      ajoute('region', departement.departement)
    }
  }
  if (territoire.type === 'commune') {
    ajoute('epci', territoire.epci)
    regionViaDepartement(ajoute('departement', territoire.departement))
  } else if (territoire.type === 'epci') {
    regionViaDepartement(ajoute('departement', territoire.departement))
  } else if (territoire.type === 'departement') {
    regionViaDepartement(territoire)
  }
  if (!chaine.some((t) => t.type === 'region') && index.regions.length === 1) {
    chaine.push(index.regions[0]!)
  }
  index.chaines.set(cle, chaine)
  return chaine
}

/** L'ancêtre (ou soi-même) d'un candidat au niveau demandé, ou null — voir `contrepartieAuNiveau`. */
export function ancetreAuNiveau(candidat: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire | null {
  return contrepartieAuNiveau(candidat, niveau, reference)
}

function regionUniqueDeDepartement(
  departement: Territoire | null,
  index: IndexTerritoiresFiltre,
): Territoire | null {
  if (!departement) return null
  if (departement.departement && departement.departement !== departement.territoire) {
    const liee = index.parTypeId.get(`region:${departement.departement}`)
    if (liee) return liee
  }
  return index.regions.length === 1 ? index.regions[0]! : null
}

/**
 * L'UNIQUE résolution de relation du filtre (#1089 revue) : la contrepartie
 * d'un territoire au niveau mesuré, construite depuis l'index de la
 * référence — champs `epci`/`departement` des territoires, expansion
 * partagée `developperMembresNiveau` (via `descendantsAuNiveau`) pour les
 * portées. Même niveau = soi-même. Plus grossier = l'ancêtre unique porté
 * par les champs ; un EPCI à cheval sur plusieurs départements n'a pas
 * d'ancêtre département unique (mais peut garder une région unique quand
 * ses départements y pointent tous). Région : lien département → région
 * réel, ou l'unique région de la référence — jamais la première d'une
 * liste multi-régions. Plus fin que le territoire = pas d'ancêtre (les
 * membres relèvent du chemin d'expansion, pas d'ici). Introuvable ou
 * ambigu = null : l'appelant rend le prédicat `neutre` pour cette unité.
 */
export function contrepartieAuNiveau(
  territoire: Territoire,
  niveauMesure: FigureLevel,
  reference: readonly Territoire[],
): Territoire | null {
  const index = indexDe(reference)
  if (niveauMesure === territoire.type) {
    return index.parTypeId.get(`${territoire.type}:${territoire.territoire}`) ?? territoire
  }
  if (rangNiveau(niveauMesure) < rangNiveau(territoire.type as FigureLevel)) return null
  if (territoire.type === 'epci' && (niveauMesure === 'departement' || niveauMesure === 'region')) {
    const departements = new Set<string>()
    for (const commune of descendantsAuNiveau(territoire, 'commune', reference)) {
      if (commune.departement) departements.add(commune.departement)
    }
    if (departements.size > 1) {
      if (niveauMesure === 'departement') return null
      const regions = new Set<string>()
      for (const id of departements) {
        const region = regionUniqueDeDepartement(index.parTypeId.get(`departement:${id}`) ?? null, index)
        if (!region) return null
        regions.add(region.territoire)
      }
      return regions.size === 1 ? index.parTypeId.get(`region:${[...regions][0]!}`) ?? null : null
    }
    if (departements.size === 1 && niveauMesure === 'departement') {
      return index.parTypeId.get(`departement:${[...departements][0]!}`) ?? null
    }
  }
  const candidats = chaineDe(territoire, index).filter((t) => t.type === niveauMesure)
  const uniques = new Map(candidats.map((t) => [t.territoire, t]))
  return uniques.size === 1 ? [...uniques.values()][0]! : null
}

/**
 * Les territoires au niveau demandé qui appartiennent à la cible. Hors région,
 * l'expansion partagée de la fiche (`developperMembresNiveau`) fait foi — pas
 * de seconde implémentation. Pour une cible région, son cas spécial (« tous
 * les candidats ») suppose la référence mono-région et réattacherait la
 * première région à tous : l'appartenance suit alors la chaîne portée par les
 * données (département → région, repli mono-région ci-dessus).
 */
export function descendantsAuNiveau(cible: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire[] {
  const index = indexDe(reference)
  const cle = `${cible.type}:${cible.territoire}|${niveau}`
  const memo = index.descendants.get(cle)
  if (memo) return memo
  let out: Territoire[]
  if (cible.type === 'region') {
    out = reference.filter((t) =>
      t.type === niveau && chaineDe(t, index).some((a) => a.type === 'region' && a.territoire === cible.territoire))
  } else {
    const ids = new Set(developperMembresNiveau(
      [{ territory_type: cible.type, territory_id: cible.territoire }], reference, niveau,
    ).map((membre) => membre.territory_id))
    out = reference.filter((t) => t.type === niveau && ids.has(t.territoire))
  }
  index.descendants.set(cle, out)
  return out
}

function resoudrePredicatSurTerritoire(
  predicat: FiltrePredicat,
  territoire: Territoire,
  ctx: ContexteFiltre,
  parId: ReadonlyMap<string, Territoire>,
  /** Catégories focales relatives déjà résolues, par attribut (#1463) : résolues UNE fois par analyse/compte. */
  cacheRelatif?: Map<string, string | null>,
): ValeurTriFiltre {
  const { source, condition } = predicat
  if (source.kind === 'reference') {
    const attribut = attributReference(source.attribut)
    if (!attribut) return 'inconnu'
    const categorie = attribut.resolve(territoire, parId)
    if (!categorie) return 'inconnu'
    if (condition.kind !== 'dans' || !condition.valeurs.includes(VALEUR_RELATIVE_TERRITOIRE)) {
      return conditionTriFiltre(condition, categorie.key)
    }
    // Prédicat relatif (#1463) : un fixe qui matche passe toujours ; sinon la
    // part relative compare à la catégorie du territoire focal — focal absent
    // ou sans catégorie résolue ⇒ Inconnu, jamais Non.
    if (condition.valeurs.some((v) => v !== VALEUR_RELATIVE_TERRITOIRE && v === categorie.key)) return 'oui'
    const focal = ctx.territoireFocal
    if (!focal) return 'inconnu'
    let cleFocale = cacheRelatif?.get(attribut.key)
    if (cleFocale === undefined) {
      cleFocale = attribut.resolve(focal, parId)?.key ?? null
      cacheRelatif?.set(attribut.key, cleFocale)
    }
    if (cleFocale === null) return 'inconnu'
    return cleFocale === categorie.key ? 'oui' : 'non'
  }
  const lecture = resolveCohortValue(source.cellule, source.niveau, territoire.territoire, ctx.cohorts)
  if (lecture.value === null) return 'inconnu'
  const ressource = resourceForCell(ctx.discovery, source.cellule.resource)
  const valeur = valeurAffichage(lecture.value, celluleUnit(ressource, source.cellule))
  return conditionTriFiltre(condition, valeur)
}

/**
 * Le compte retenu d'UNE condition seule (#1089 retour 5), au niveau mesuré,
 * sur les candidats fournis : la MÊME résolution de prédicat que la figure
 * (`resoudrePredicatSurTerritoire`), jamais un second compteur. Une condition
 * libre (inerte) ne retient rien à dire : null.
 */
export function compterRetenusCondition(
  entree: FiltreConditionEntree,
  candidats: readonly Territoire[],
  ctx: ContexteFiltre,
): { retenus: number; total: number } | null {
  const predicat: FiltrePredicat = { kind: 'predicat', source: entree.source, condition: entree.condition }
  if (entree.libre || predicatDansVide(predicat)) return null
  const parId = indexDe(ctx.reference).parTypeId
  const cacheRelatif = new Map<string, string | null>()
  let retenus = 0
  for (const candidat of candidats) {
    if (resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId, cacheRelatif) === 'oui') retenus += 1
  }
  return { retenus, total: candidats.length }
}

export interface AnalyseFiltreCible {
  /** `aucun` : arbre absent, vide ou sans effet pour cette cible (valeurs publiées intactes). */
  effet: EffetFiltre
  /**
   * L'arbre évalué pour cette cible (complet, jamais élagué — les prédicats
   * sans effet y valent « neutre ») ; null quand l'effet est `aucun`.
   */
  exprElaguee: FiltreExpression | null
  /** Niveau des candidats membres ; null quand aucun effet. */
  niveauCandidats: FigureLevel | null
  candidats: readonly Territoire[]
  /** Les candidats dont l'évaluation est définitivement vraie. */
  passants: readonly Territoire[]
  /**
   * Nuage seulement : la ligne est hors population (cachée, jamais comptée
   * non tracée) — décidé par la MÊME évaluation que les passants : aucun
   * candidat définitivement Oui. Règle d'essai : Non comme Inconnu excluent
   * au sommet (NOT Inconnu = Inconnu n'inclut jamais) ; seule l'incomputabilité
   * du RECALCUL (passants présents) laisse une absence honnête.
   */
  exclus: boolean
}

/**
 * Analyse le filtre pour une cible (ligne de Nuage ou territoire d'un segment
 * de Barres) : l'arbre complet est évalué par candidat (niveau membre le plus
 * fin parmi les prédicats applicables), les prédicats sans effet pour la
 * cible valant « neutre » chez leur parent — jamais supprimés.
 */
export function analyserFiltrePourCible(
  filtre: FiltreExpression | null | undefined,
  cible: Territoire,
  mode: 'nuage' | 'barres' | 'courbe',
  ctx: ContexteFiltre,
): AnalyseFiltreCible {
  const aucun: AnalyseFiltreCible = { effet: 'aucun', exprElaguee: null, niveauCandidats: null, candidats: [], passants: [], exclus: false }
  if (!filtre || filtreVide(filtre)) return aucun
  const niveauCible = cible.type as FigureLevel
  const applicable = (predicat: FiltrePredicat) =>
    !predicat.libre && !predicatDansVide(predicat) && effetPredicatFiltre(predicat, niveauCible, mode) !== 'aucun'
  const feuillesApplicables = predicatsFiltre(filtre).filter(applicable)
  if (feuillesApplicables.length === 0) return aucun

  const aMembres = feuillesApplicables.some((p) => rangNiveau(p.source.niveau) < rangNiveau(niveauCible))
  const niveauCandidats = aMembres
    ? feuillesApplicables.map((p) => p.source.niveau).sort((x, y) => rangNiveau(x) - rangNiveau(y))[0]!
    : niveauCible
  const candidats = aMembres ? descendantsAuNiveau(cible, niveauCandidats, ctx.reference) : [cible]
  // Index territorial mémoïsé par référence (#1089 revue S4) : jamais reconstruit par cible.
  const parId = indexDe(ctx.reference).parTypeId
  // Catégories focales des prédicats relatifs (#1463) : résolues une fois par attribut pour toute l'analyse.
  const cacheRelatif = new Map<string, string | null>()
  const resoudrePour = (candidat: Territoire) => (predicat: FiltrePredicat): ValeurFiltreCible => {
    if (!applicable(predicat) || predicat.libre) return 'neutre'
    const niveau = predicat.source.niveau
    if (niveau === candidat.type) return resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId, cacheRelatif)
    if (rangNiveau(niveau) > rangNiveau(candidat.type as FigureLevel)) {
      // Unité sous le niveau mesuré : jugée sur son ancêtre unique, neutre sinon.
      const contrepartie = contrepartieAuNiveau(candidat, niveau, ctx.reference)
      return contrepartie ? resoudrePredicatSurTerritoire(predicat, contrepartie, ctx, parId, cacheRelatif) : 'neutre'
    }
    return 'inconnu'
  }
  const evaluations = candidats.map((candidat) => evaluerFiltreNeutre(filtre, resoudrePour(candidat)))
  // Tout neutre = aucune relation résolue pour cette cible : sans effet, jamais une exclusion.
  if (evaluations.length && evaluations.every((evaluation) => evaluation === 'neutre')) return aucun
  const passants = candidats.filter((_, index) => evaluations[index] === 'oui')
  const exclus = mode === 'nuage'
    && evaluations.length > 0
    && evaluations.every((evaluation) => evaluation === 'non' || evaluation === 'inconnu')
  return {
    effet: aMembres ? 'membres' : 'inclusion',
    exprElaguee: filtre,
    niveauCandidats,
    candidats,
    passants,
    exclus,
  }
}

/**
 * Les membres d'un générateur (#1487) : les descendants du territoire source
 * au niveau explicite demandé, dont l'évaluation du filtre effectif est
 * définitivement Oui ou Neutre — un Inconnu ou un Non n'est jamais retenu.
 * Même résolution de prédicat que `analyserFiltrePourCible` : même niveau sur
 * le candidat, plus grossier sur son ancêtre unique (`contrepartieAuNiveau`,
 * neutre quand il est introuvable). Un prédicat plus fin que le membre n'a
 * aucun effet d'appartenance (sa valeur sera recalculée sur ses sous-membres
 * par la loi existante). Les prédicats relatifs se résolvent sur le territoire
 * focal du contexte (Cahier).
 */
export function membresAuNiveau(
  filtre: FiltreExpression | null | undefined,
  cible: Territoire,
  niveau: FigureLevel,
  ctx: ContexteFiltre,
): { candidats: Territoire[]; passants: Territoire[] } {
  const candidats = descendantsAuNiveau(cible, niveau, ctx.reference)
  if (!filtre || filtreVide(filtre)) return { candidats, passants: candidats }
  const parId = indexDe(ctx.reference).parTypeId
  const cacheRelatif = new Map<string, string | null>()
  const applicable = (predicat: FiltrePredicat) => !predicat.libre && !predicatDansVide(predicat)
  const resoudrePour = (candidat: Territoire) => (predicat: FiltrePredicat): ValeurFiltreCible => {
    if (!applicable(predicat)) return 'neutre'
    const niveauPredicat = predicat.source.niveau
    if (niveauPredicat === candidat.type) {
      return resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId, cacheRelatif)
    }
    if (rangNiveau(niveauPredicat) > rangNiveau(candidat.type as FigureLevel)) {
      const ancetre = contrepartieAuNiveau(candidat, niveauPredicat, ctx.reference)
      return ancetre
        ? resoudrePredicatSurTerritoire(predicat, ancetre, ctx, parId, cacheRelatif)
        : 'neutre'
    }
    // Plus fin que le membre : aucun effet d'appartenance, jamais une exclusion.
    return 'neutre'
  }
  const passants = candidats.filter((candidat) => {
    const evaluation = evaluerFiltreNeutre(filtre, resoudrePour(candidat))
    return evaluation === 'oui' || evaluation === 'neutre'
  })
  return { candidats, passants }
}

/**
 * Recalcule la valeur d'une Cellule sur les membres passants — décision
 * propriétaire (#1089 revue §1) : UNIQUEMENT par la Moyenne poolée de la loi
 * partagée, depuis les composantes servies. Si un passant MESURÉ ne les porte
 * pas, l'agrégat est ABSENT avec la raison honnête — jamais une moyenne
 * devinée, jamais la valeur publiée en repli ; un passant supprimé ou non
 * disponible est inéligible et écarté par la loi (S5).
 */
export function recalculerValeurSurPassants(
  cell: FigureCell,
  analyse: AnalyseFiltreCible,
  ctx: ContexteFiltre,
): { valeur: number | null; raison: string | null; eligibles: number } {
  if (!analyse.niveauCandidats || analyse.passants.length === 0) {
    return { valeur: null, raison: FIGURE_REASON_FILTRE_AUCUN_MEMBRE, eligibles: 0 }
  }
  const niveau = analyse.niveauCandidats
  const cohort = ctx.cohorts.get(`${cellKey(cell)}|${niveau}`)
  if (!cohort) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason, eligibles: 0 }
  }
  if (cohort.availability.status !== 'available') {
    // La Cellule n'est pas publiée au niveau membre (ou sa forme n'y est pas
    // prise en charge) : il n'y a rien à calculer du tout — la raison honnête
    // est celle de la lecture, jamais « non calculable pour un sous-ensemble ».
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason, eligibles: 0 }
  }
  // Aligné sur la loi (#1089 revue S5) : seuls les passants MESURÉS doivent
  // porter leurs composantes ; un passant supprimé ou non disponible est
  // simplement inéligible — la poolée l'écarte, il ne voide pas l'agrégat.
  const toutesComposantes = analyse.passants.every((passant) => {
    const ligne = cohort.rows.get(passant.territoire)
    if ((ligne?.status ?? 'not_available') !== 'measured') return true
    return typeof ligne?.numerateur === 'number' && Number.isFinite(ligne.numerateur)
      && typeof ligne?.denominateur === 'number' && Number.isFinite(ligne.denominateur)
  })
  if (!toutesComposantes) {
    return { valeur: null, raison: FIGURE_REASON_FILTRE_NON_CALCULABLE, eligibles: 0 }
  }
  const groupe: number[] = []
  const numerateurs: (number | null)[] = []
  const denominateurs: (number | null)[] = []
  const statutsLus: Array<'measured' | 'suppressed' | 'not_available' | 'unsupported' | 'not_published'> = []
  const indicesPassants = new Set(analyse.passants.map((t) => t.territoire))
  analyse.candidats.forEach((candidat, index) => {
    const ligne = cohort.rows.get(candidat.territoire)
    statutsLus.push(ligne?.status ?? 'not_available')
    numerateurs.push(typeof ligne?.numerateur === 'number' ? ligne.numerateur : null)
    denominateurs.push(typeof ligne?.denominateur === 'number' ? ligne.denominateur : null)
    if (indicesPassants.has(candidat.territoire)) groupe.push(index)
  })
  const statistique = moyennePoolee({ numerateurs, denominateurs, statuts: statutsLus }, groupe)
  if (statistique.valeur === null) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason ?? FIGURE_REASON_ABSENT, eligibles: statistique.eligibles }
  }
  return { valeur: statistique.valeur, raison: null, eligibles: statistique.eligibles }
}

/**
 * Le texte d'aperçu du panneau Filtre, dans le contexte de l'auteur : le
 * compte RETENU (points dessinés au Nuage, membres passants aux Barres —
 * jamais les éligibles au recalcul) au nom du niveau, puis, quand la valeur
 * recalée est absente faute de composantes servies, l'absence en phrase
 * séparée sur sa propre ligne. Aucun tiret de jonction.
 */
function raisonExclusionFiltre(raison: string | null): raison is string {
  return raison === FIGURE_REASON_FILTRE_AUCUN_MEMBRE || raison === FIGURE_REASON_FILTRE_NON_CALCULABLE
}

/**
 * Repli honnête quand aucun segment/point ne porte de compte membres (#1488) :
 * un générateur déployé dont tous les membres sont exclus n'a plus de membre
 * à porter les champs, mais son compte global est un effet réel ; une raison
 * d'exclusion de filtre est aussi un effet réel. Jamais « sans effet » alors
 * qu'un membre a été filtré ou qu'un segment a été exclu.
 */
function resumeEffetSansParties(modele: FigureModel, raisons: ReadonlySet<string>): string | null {
  const info = modele.filterInfo!
  if (info.total > 0) {
    return figureFiltreRetenusLabel(info.retenues, info.total, info.memberLevel ?? modele.level)
  }
  if (raisons.size) return [...raisons].join(' ; ')
  return null
}

export function texteAppercuFiltre(modele: FigureModel | null): string | null {
  if (modele?.filterInfo?.erreur) return modele.filterInfo.erreur
  if (!modele?.filterInfo?.verbalisation) return null
  if (modele.courbe) {
    const parties: string[] = []
    const raisonsExclusion = new Set<string>()
    let absent = false
    for (const serie of modele.courbe.series) {
      for (const point of serie.points) {
        if (raisonExclusionFiltre(point.reason)) raisonsExclusion.add(point.reason)
        if (point.membresRetenus === undefined) continue
        if ((point.membresTotal ?? 0) === 0) continue
        parties.push(figureFiltreRetenusLabel(
          point.membresRetenus, point.membresTotal ?? 0, point.memberLevel ?? 'commune',
        ))
        if (point.reason === FIGURE_REASON_FILTRE_NON_CALCULABLE
          || point.reason === FIGURE_REASON_PUBLICATION) absent = true
      }
    }
    if (!parties.length) {
      return resumeEffetSansParties(modele, raisonsExclusion) ?? FIGURE_FILTRE_COURBE_SANS_EFFET_TEXT
    }
    const texte = [...new Set(parties)].join(' · ')
    return absent ? `${texte}.\n${FIGURE_FILTRE_ABSENT_SENTENCE}` : texte
  }
  if (modele.bars) {
    const parties: string[] = []
    const raisonsExclusion = new Set<string>()
    let absent = false
    for (const barre of modele.bars.bars) {
      for (const segment of barre.segments) {
        if (raisonExclusionFiltre(segment.reason)) raisonsExclusion.add(segment.reason)
        if (segment.membresRetenus === undefined) continue
        // Compte 0/0 = placeholder d'une erreur locale de créneau (#1453 revue) :
        // jamais « 0 retenue sur 0 » dans l'aperçu — sa raison reste au segment.
        if ((segment.membresTotal ?? 0) === 0) continue
        parties.push(figureFiltreRetenusLabel(
          segment.membresRetenus, segment.membresTotal ?? 0, segment.memberLevel ?? 'commune',
        ))
        if (segment.reason === FIGURE_REASON_FILTRE_NON_CALCULABLE
          || segment.reason === FIGURE_REASON_PUBLICATION) absent = true
      }
    }
    // Aucun segment en effet membres (#1089 revue S6) : le filtre ne change
    // aucune valeur de barre — dit en toutes lettres, jamais un blanc.
    if (!parties.length) {
      return resumeEffetSansParties(modele, raisonsExclusion) ?? FIGURE_FILTRE_BARRES_SANS_EFFET_TEXT
    }
    const texte = [...new Set(parties)].join(' · ')
    return absent ? `${texte}.\n${FIGURE_FILTRE_ABSENT_SENTENCE}` : texte
  }
  const base = figureFiltreRetenusLabel(modele.filterInfo.retenues, modele.filterInfo.total, modele.level)
  const absent = modele.nonTracees.rows.some((ligne) =>
    ligne.reasons.some((raison) => raison.includes(FIGURE_REASON_FILTRE_NON_CALCULABLE)
      || raison === FIGURE_REASON_PUBLICATION))
  return absent ? `${base}.\n${FIGURE_FILTRE_ABSENT_SENTENCE}` : base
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
    // Repli générique honnête (revue item 6) : jamais le code brut dans le texte lecteur.
    const nom = attribut?.label ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
    if (condition.kind !== 'dans') return nom
    const parCle = new Map<string, string>()
    if (attribut) {
      for (const categorie of categoriesReference(attribut, ctx.reference, source.niveau)) parCle.set(categorie.key, categorie.label)
    }
    const labels = condition.valeurs.map((cle) =>
      cle === VALEUR_RELATIVE_TERRITOIRE
        // Prédicat relatif (#1463) : son libellé en toutes lettres, jamais le sentinelle ;
        // fragment minuscule quand il est joint aux autres catégories.
        ? minuscule(attribut?.libelleRelatif ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL)
        : parCle.get(cle) ?? ctx.reference.find((t) => t.territoire === cle)?.nom ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL)
    // Relatif seul : le libellé relatif EST le fragment (« Même EPCI que le territoire »),
    // sans répéter le nom de l'attribut devant.
    if (condition.valeurs.length === 1 && condition.valeurs[0] === VALEUR_RELATIVE_TERRITOIRE) {
      return minuscule(attribut?.libelleRelatif ?? labels[0]!)
    }
    // Fragments en minuscule ; le sous-titre capitalise son seul début de phrase.
    if (attribut?.categoriesSeules) return minuscule(labels.join(' ou '))
    return minuscule(`${nom} : ${labels.join(' ou ')}`)
  }
  const ressource = resourceForCell(ctx.discovery, source.cellule.resource)
  const nom = celluleTexte(ressource, source.cellule) || ressource?.label?.trim() || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  if (predicat.libre) return minuscule(nom)
  const unite = celluleUnit(ressource, source.cellule)
  const suffixe = unite ? ` ${unite}` : ''
  switch (condition.kind) {
    case 'au-moins': return `${minuscule(nom)} ≥ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'au-plus': return `${minuscule(nom)} ≤ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'entre': return `${minuscule(nom)} entre ${nombreTexte(condition.minimum)} et ${nombreTexte(condition.maximum)}${suffixe}`
    case 'dans': return `${minuscule(nom)} : ${FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL}`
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

/** La ligne pleine d'une condition pour l'auteur : son libellé, sans lettre. */
export function libelleConditionFiltre(
  entree: FiltreConditionEntree,
  ctx: ContexteVerbalisationFiltre,
): string {
  return libellePredicatFiltre(
    { kind: 'predicat', source: entree.source, condition: entree.condition, ...(entree.libre ? { libre: true } : {}) },
    ctx,
  )
}

/**
 * La verbalisation fidèle du filtre stocké pour le sous-titre auto : les
 * lettres sont remplacées par le libellé de leur condition, les opérateurs
 * toujours verbalés en français (« et » / « ou », « hors … » pour NON),
 * quelle que soit la langue tapée. Null sans filtre valide.
 * Aucun compte ici : il serait faux dans le contexte d'un autre lecteur.
 */
export function verbaliserFiltre(
  filtre: FiltreSpecData | null | undefined,
  ctx: ContexteVerbalisationFiltre,
): string | null {
  const { arbre, erreur } = resoudreFiltre(filtre)
  if (erreur || !arbre || filtreVide(arbre)) return null
  const texte = verbaliserNoeud(arbre, false, ctx)
  if (!texte) return null
  // Seul le début de phrase est capitalisé ; les fragments restent minuscules.
  return texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1)
}

/**
 * Le sous-titre résolu d'une Figure filtrée : un sous-titre écrit par l'auteur
 * gagne toujours sur la verbalisation ; sinon l'auto porte la verbalisation du
 * filtre. La VISIBILITÉ suit toujours et partout `display.subtitle` (#1089
 * revue, lien dur) : l'ajout d'un filtre active le drapeau au commit
 * (`avecSousTitreActiveSiFiltreAjoute`), l'auteur peut ensuite l'éteindre.
 */
export function resolutionSousTitreFiltre(
  spec: CahierFigureSpec,
  ctx: ContexteVerbalisationFiltre,
  /** Noms rendus des sous-barres Barres par id de barre (#1453 revue) : leur libellé écrit prime toujours. */
  libellesBarres?: ReadonlyMap<string, string>,
): { texte: string | null; visible: boolean } {
  const visible = spec.display.subtitle === true
  const ecrit = spec.texts.subtitle?.trim()
  if (ecrit) return { texte: ecrit, visible }
  const parties: string[] = []
  const verbalisationFigure = verbaliserFiltre(spec.filtre, ctx)
  if (verbalisationFigure) parties.push(verbalisationFigure)
  // Filtres de sous-barres (#1453 revue) : « <libellé de la barre> : <verbalisation> »,
  // dans l'ordre écrit des barres, joints à la figure par « · ».
  if (spec.bars) {
    // Filtres par SEGMENT (#1488) : « <libellé de la barre> : <verbalisation> »,
    // dans l'ordre écrit des barres puis de leurs segments, joints à la figure
    // par « · ». Plusieurs segments filtrés d'une même barre restent distincts.
    sousBarres(spec.bars).forEach((sous) => {
      const barre = sous.barre
      const verbalisations = barre.segments
        .map((segment) => ({ segment, verbalisation: verbaliserFiltre(segment.filtre, ctx) }))
        .filter((entree): entree is { segment: typeof barre.segments[number]; verbalisation: string } => entree.verbalisation !== null)
      if (!verbalisations.length) return
      const premiereCellule = barre.segments[0]?.cell
      const libelleAuto = premiereCellule
        ? celluleTexte(resourceForCell(ctx.discovery, premiereCellule.resource), premiereCellule)
            || resourceForCell(ctx.discovery, premiereCellule.resource)?.label?.trim()
        : ''
      const barId = idBarre(barre, sous.indexPlat)
      const libelle = libellesBarres?.get(barId)?.trim()
        || spec.bars?.labels?.[barId]?.trim()
        || libelleAuto?.trim()
        || `Barre ${sous.indexPlat + 1}`
      if (barre.segments.length === 1) {
        parties.push(`${libelle} : ${verbalisations[0]!.verbalisation}`)
        return
      }
      for (const { segment, verbalisation } of verbalisations) {
        const cellule = segment.cell
        const libelleCellule = celluleTexte(resourceForCell(ctx.discovery, cellule.resource), cellule)
          || resourceForCell(ctx.discovery, cellule.resource)?.label?.trim()
          || ''
        parties.push(libelleCellule
          ? `${libelle} — ${libelleCellule} : ${verbalisation}`
          : `${libelle} : ${verbalisation}`)
      }
    })
  }
  return { texte: parties.length ? parties.join(' · ') : null, visible }
}

/** Un filtre est actif s'il se résout en un arbre non vide, sans erreur d'expression. */
export function filtreActif(filtre: FiltreSpecData | null | undefined): boolean {
  if (!filtre) return false
  const { arbre, erreur } = resoudreFiltre(filtre)
  return !erreur && arbre !== null && !filtreVide(arbre)
}

/** Un filtre actif quelque part sur la spec : figure, ou l'un de ses segments de Barres (#1488). */
export function specAvecFiltreActif(
  spec: CahierFigureSpec | null | undefined,
): boolean {
  if (!spec) return false
  if (filtreActif(spec.filtre)) return true
  return spec.bars
    ? sousBarres(spec.bars).some((sous) => sous.barre.segments.some((segment) => filtreActif(segment.filtre)))
    : false
}

/**
 * Activation du sous-titre à l'ajout d'un filtre (#1089 revue, lien dur) —
 * transition pure appliquée au commit du dialogue : avant inactif → après
 * actif passe `display.subtitle` à `true` ; filtre déjà actif = le drapeau de
 * l'auteur est respecté tel quel (son OFF reste OFF) ; filtre retiré =
 * drapeau inchangé. « Actif » vaut pour la figure ET les créneaux (#1453).
 */
export function avecSousTitreActiveSiFiltreAjoute(
  avant: CahierFigureSpec | null | undefined,
  apres: CahierFigureSpec,
): CahierFigureSpec {
  if (specAvecFiltreActif(avant) || !specAvecFiltreActif(apres)) return apres
  if (apres.display.subtitle === true) return apres
  return { ...apres, display: { ...apres.display, subtitle: true } }
}
