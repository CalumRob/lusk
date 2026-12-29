import type { AdmittedCohort } from '@/atelier/types'
import type { ExpressionKleene } from '@/comparaison/loi'
import type { Territoire } from '@/payload/types'

import type { CahierPage } from '../cahier'
import { indexCohorts } from '../figure/core/cohortes'
import type { FigureDiscoveryResource } from '../figure/discovery'
import { evaluerRegle, resoudreRegle, type FeuilleExpressionRegle, type ResultatRegle } from './evaluer'
import {
  cellulesLuesConditions, conditionDependDeLaReference, verbaliserCondition,
  type ContexteFiltre, type ContexteVerbalisationFiltre,
} from './registreConditions'
import type { FigureCell, FigureLevel } from '../figure/types'
import type { RegleSpecData } from './types'

export type { ResultatRegle }

/**
 * La visibilité des Pages par leur Règle de Page (#1631, ADR-0059 §6–8) :
 * l'UNIQUE projection consommée par le sommaire, la pagination, l'Aperçu,
 * chaque Format (Cahier publié) et le plan de lecture PDF. Aucun consommateur
 * ne réévalue une Règle par son compte — tous passent par `evaluerRegle`
 * (#1630) via ce module. Sans territoire : résultat distinct
 * `sans-territoire`, jamais masqué. Sans Règle : jamais masqué.
 */

/**
 * L'UNIQUE construction du contexte d'évaluation des Règles (revue #1636) :
 * référence territoriale, cohortes indexées une fois, découverte et
 * territoire focal. L'Atelier, le panneau et le Cahier publié le consomment
 * tel quel — jamais une seconde copie de cette forme.
 */
export function contexteEvaluationRegles(entree: {
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  territoire?: Territoire | null
}): ContexteFiltre {
  return {
    reference: entree.reference,
    cohorts: indexCohorts(entree.cohorts),
    discovery: entree.discovery,
    territoireFocal: entree.territoire ?? undefined,
  }
}

/** Le résultat d'évaluation de chaque Page qui porte une Règle, par id de Page. */
export function evaluerReglesPages(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
): Map<string, ResultatRegle> {
  const resultats = new Map<string, ResultatRegle>()
  for (const page of pages) {
    if (page.regle) resultats.set(page.id, evaluerRegle(page.regle, territoire ?? null, ctx))
  }
  return resultats
}

/**
 * Les faits réglés dont dépend une Règle de Page (#1653, ADR-0060 décision 8) :
 * la référence territoriale est réglée (lue ou en échec) quand une Condition
 * en dépend, et chaque Cellule des Conditions est réglée (lue ou en échec).
 * L'Évaluation du Cahier fournit ce prédicat depuis son état par fait — une
 * seule définition de « en attente », jamais un jeu de clés en vol recopié.
 */
export interface FaitsRegles {
  referenceReglee: boolean
  celluleReglee: (cell: FigureCell, level: FigureLevel) => boolean
}

/**
 * Vrai tant qu'un fait nécessaire à la Règle n'est ni lu ni en échec : avant
 * même le début des lectures (plan pas encore dérivé), pendant le vol, et
 * tant que la référence attendue par une Condition Attribut/Valeur n'est pas
 * arrivée (#1645). Une lecture en échec est réglée : la Page est alors
 * évaluée (Inconnu faute de donnée ⇒ absente, seul Oui la garde).
 */
export function pageRegleEnAttente(page: CahierPage, faits: FaitsRegles): boolean {
  if (!page.regle) return false
  const dependDeReference = Object.values(page.regle.conditions)
    .some((entree) => conditionDependDeLaReference(entree.condition))
  if (dependDeReference && !faits.referenceReglee) return true
  return cellulesLuesConditions(page.regle.conditions)
    .some(({ cell, level }) => !faits.celluleReglee(cell, level))
}

/**
 * Vrai quand la Page disparaît pour ce territoire : Règle réglée et non Oui.
 * En attente, elle garde sa place — le sommaire et la pagination ne la
 * retirent jamais puis ne la réaffichent jamais.
 */
export function pageMasqueeParRegle(
  page: CahierPage,
  resultat: ResultatRegle | undefined,
  enAttente = false,
): boolean {
  if (enAttente) return false
  return Boolean(page.regle && resultat?.kind === 'evaluee' && !resultat.correspond)
}

/** Les identifiants des Pages masquées : une seule évaluation, attente comprise. */
export function pagesMasqueesParRegle(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  estEnAttente?: (page: CahierPage) => boolean,
): Set<string> {
  if (!territoire) return new Set()
  const resultats = evaluerReglesPages(pages, territoire, ctx)
  return new Set(
    pages.filter((page) => pageMasqueeParRegle(page, resultats.get(page.id), estEnAttente?.(page) ?? false)).map((page) => page.id),
  )
}

/** Les Pages d'un Format pour ce territoire : celles dont la Règle est Oui (ou absente, ou encore en attente). */
export function pagesPourFormat(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  estEnAttente?: (page: CahierPage) => boolean,
): CahierPage[] {
  if (!territoire) return [...pages]
  const masquees = pagesMasqueesParRegle(pages, territoire, ctx, estEnAttente)
  return pages.filter((page) => !masquees.has(page.id))
}

/* ---------------------------------------------------------- verbalisation */

function verbaliserNoeudRegle(
  expr: ExpressionKleene<FeuilleExpressionRegle>,
  regle: RegleSpecData,
  ctx: ContexteVerbalisationFiltre,
  imbrique: boolean,
): string {
  if (expr.kind === 'predicat') {
    const entree = regle.conditions[expr.lettre]
    const nom = entree?.nom?.trim()
    const texte = nom || (entree ? verbaliserCondition(entree.condition, ctx) : '') || expr.lettre
    return expr.neg ? `hors ${texte}` : texte
  }
  const jonction = expr.operateur === 'et' ? ' et ' : ' ou '
  const interne = expr.enfants
    .map((enfant) => verbaliserNoeudRegle(enfant, regle, ctx, true))
    .filter(Boolean)
    .join(jonction)
  if (expr.neg) return `hors (${interne})`
  return imbrique && expr.enfants.length > 1 ? `(${interne})` : interne
}

/**
 * La Règle verbalisée pour l'auteur sous le titre de la Page (« Modifier ») :
 * les lettres deviennent le nom de la Condition ou sa verbalisation du
 * registre, les opérateurs sont toujours dits en français. Texte vide quand
 * l'arbre n'existe pas (Règle vide ou expression illisible — le panneau dit
 * l'erreur, jamais un second texte inventé ici).
 */
export function verbaliserRegle(
  regle: RegleSpecData,
  ctx: ContexteVerbalisationFiltre,
): string {
  const { arbre } = resoudreRegle(regle)
  if (!arbre) return ''
  const texte = verbaliserNoeudRegle(arbre, regle, ctx, false)
  if (!texte) return ''
  return texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1)
}

/** Les lettres définies que l'expression effective n'utilise pas, dans l'ordre. */
export function lettresInutiliseesRegle(regle: RegleSpecData): string[] {
  const { arbre } = resoudreRegle(regle)
  if (!arbre) return []
  const utilisees = new Set<string>()
  const parcours = (expr: ExpressionKleene<FeuilleExpressionRegle>): void => {
    if (expr.kind === 'predicat') utilisees.add(expr.lettre)
    else expr.enfants.forEach(parcours)
  }
  parcours(arbre)
  return Object.keys(regle.conditions ?? {}).sort().filter((lettre) => !utilisees.has(lettre))
}
