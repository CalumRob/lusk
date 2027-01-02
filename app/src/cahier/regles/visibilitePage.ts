import type { AdmittedCohort } from '@/atelier/types'
import type { ExpressionKleene } from '@/comparaison/loi'
import type { Territoire } from '@/payload/types'

import type { CahierPage } from '../cahier'
import { indexCohorts } from '../figure/core/cohortes'
import type { FigureDiscoveryResource } from '../figure/discovery'
import { entreesReferenceesRegle, evaluerRegle, resoudreRegle, type FeuilleExpressionRegle, type ResultatRegle } from './evaluer'
import { lettresReferenceesExpression } from '../figure/core/filtreNotions'
import { indiceLettre, type ListeConditionsCahier } from '../conditions/listeCahier'
import {
  cellulesLuesConditions, conditionDependDeLaReference, verbaliserArbreLettres, verbaliserCondition,
  type ContexteFiltre, type ContexteVerbalisationFiltre,
} from './registreConditions'
import type { FigureCell, FigureLevel } from '../figure/types'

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
    // Null explicite préservé (revue 3) : sans territoire, un relatif est Inconnu.
    territoireFocal: entree.territoire ?? null,
  }
}

/** Le résultat d'évaluation de chaque Page qui porte une Règle, par id de Page. */
export function evaluerReglesPages(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
): Map<string, ResultatRegle> {
  const resultats = new Map<string, ResultatRegle>()
  for (const page of pages) {
    if (page.regle) resultats.set(page.id, evaluerRegle(page.regle, liste, territoire ?? null, ctx))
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
export function pageRegleEnAttente(page: CahierPage, faits: FaitsRegles, liste: ListeConditionsCahier): boolean {
  return regleEnAttente(page.regle, faits, liste)
}

/**
 * Vrai tant qu’un fait nécessaire à UNE expression de Règle (Page ou Modèle,
 * #1655) n’est ni lu ni en échec — la même loi pour les deux portées, jamais
 * une seconde définition de « en attente ».
 */
export function regleEnAttente(
  expression: string | null | undefined,
  faits: FaitsRegles,
  liste: ListeConditionsCahier,
): boolean {
  if (!expression?.trim()) return false
  const referencees = entreesReferenceesRegle(expression, liste)
  const dependDeReference = Object.values(referencees)
    .some((entree) => conditionDependDeLaReference(entree.condition))
  if (dependDeReference && !faits.referenceReglee) return true
  return cellulesLuesConditions(referencees, liste)
    .some(({ cell, level }) => !faits.celluleReglee(cell, level))
}

/** Vrai tant qu’un fait nécessaire à la Règle de Modèle n’est ni lu ni en échec (#1655). */
export function regleModeleEnAttente(
  expression: string | null | undefined,
  faits: FaitsRegles,
  liste: ListeConditionsCahier,
): boolean {
  return regleEnAttente(expression, faits, liste)
}

/**
 * La LOI unique « Règle non satisfaite » (#1655 revue) : expression présente,
 * faits réglés, résultat évalué et non Oui. En attente, rien n’est décidé —
 * la Page garde sa place (sommaire, pagination ne la retirent jamais puis
 * ne la réaffichent jamais) et le Modèle n’est pas déclaré inapplicable
 * (ADR-0060 §8).
 */
export function regleNonSatisfaite(
  expression: string | null | undefined,
  resultat: ResultatRegle | undefined,
  enAttente = false,
): boolean {
  if (enAttente) return false
  return Boolean(expression?.trim() && resultat?.kind === 'evaluee' && !resultat.correspond)
}

/** Vrai quand le Modèle ne s’applique pas au territoire (même loi que la Page). */
export function modeleNonAppliqueParRegle(
  expression: string | null | undefined,
  resultat: ResultatRegle | undefined,
  enAttente = false,
): boolean {
  return regleNonSatisfaite(expression, resultat, enAttente)
}

/** Vrai quand la Page disparaît pour ce territoire (même loi que le Modèle). */
export function pageMasqueeParRegle(
  page: CahierPage,
  resultat: ResultatRegle | undefined,
  enAttente = false,
): boolean {
  return regleNonSatisfaite(page.regle, resultat, enAttente)
}

/** Les identifiants des Pages masquées : une seule évaluation, attente comprise. */
export function pagesMasqueesParRegle(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  estEnAttente?: (page: CahierPage) => boolean,
): Set<string> {
  if (!territoire) return new Set()
  const resultats = evaluerReglesPages(pages, territoire, ctx, liste)
  return new Set(
    pages.filter((page) => pageMasqueeParRegle(page, resultats.get(page.id), estEnAttente?.(page) ?? false)).map((page) => page.id),
  )
}

/** Les Pages d'un Format pour ce territoire : celles dont la Règle est Oui (ou absente, ou encore en attente). */
export function pagesPourFormat(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  estEnAttente?: (page: CahierPage) => boolean,
): CahierPage[] {
  if (!territoire) return [...pages]
  const masquees = pagesMasqueesParRegle(pages, territoire, ctx, liste, estEnAttente)
  return pages.filter((page) => !masquees.has(page.id))
}

/* ---------------------------------------------------------- verbalisation */

/**
 * L'expression d'une Règle en LETTRES (« A et non B »), forme courte sous un
 * onglet inactif de Choix (#1657 revue r5) : même arbre résolu que la
 * verbalisation complète (`verbaliserRegle`), seules les feuilles restent des
 * lettres. Texte vide quand l'arbre n'existe pas (Règle vide ou expression
 * illisible), comme la verbalisation.
 */
export function lettreExpression(expression: string | null | undefined, liste: ListeConditionsCahier): string {
  const { arbre } = resoudreRegle(expression, liste)
  if (!arbre) return ''
  return verbaliserArbreLettres(arbre, (lettre) => lettre, false)
}

function verbaliserNoeudRegle(
  expr: ExpressionKleene<FeuilleExpressionRegle>,
  liste: ListeConditionsCahier,
  ctx: ContexteVerbalisationFiltre,
  imbrique: boolean,
): string {
  // L'unique marche d'arbre de lettres (partagée avec le « Parmi » d'un Rang,
  // #1656) : seule la feuille — lettre et nom — est propre à la Règle.
  return verbaliserArbreLettres(expr, (lettre) => {
    const entree = liste.entrees[lettre]
    const nom = entree?.nom?.trim()
    // Lettre et nom (#1654) : la phrase de l'auteur montre les deux quand
    // la Condition a un nom ; sans nom, sa verbalisation du registre.
    return nom
      ? `${lettre} · ${nom}`
      : (entree ? verbaliserCondition(entree.condition, ctx) : '') || lettre
  }, imbrique)
}

/**
 * La Règle verbalisée pour l'auteur sous le titre de la Page (« Modifier ») :
 * les lettres deviennent le nom de la Condition ou sa verbalisation du
 * registre, les opérateurs sont toujours dits en français. Texte vide quand
 * l'arbre n'existe pas (Règle vide ou expression illisible — le panneau dit
 * l'erreur, jamais un second texte inventé ici).
 */
export function verbaliserRegle(
  expression: string | null | undefined,
  liste: ListeConditionsCahier,
  ctx: ContexteVerbalisationFiltre,
): string {
  const { arbre } = resoudreRegle(expression, liste)
  if (!arbre) return ''
  const texte = verbaliserNoeudRegle(arbre, liste, ctx, false)
  if (!texte) return ''
  return texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1)
}

/** Les lettres de la liste que l'expression n'utilise pas, dans l'ordre permanent. */
export function lettresInutiliseesRegle(expression: string, liste: ListeConditionsCahier): string[] {
  const utilisees = new Set(lettresReferenceesExpression(expression))
  return Object.keys(liste.entrees)
    .sort((a, b) => indiceLettre(a) - indiceLettre(b))
    .filter((lettre) => !utilisees.has(lettre))
}
