import type { ExpressionKleene } from '@/comparaison/loi'
import type { Territoire } from '@/payload/types'

import type { CahierPage } from '../cahier'
import { evaluerRegle, resoudreRegle, type FeuilleExpressionRegle, type ResultatRegle } from './evaluer'
import { verbaliserCondition, type ContexteFiltre, type ContexteVerbalisationFiltre } from './registreConditions'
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

/** Vrai quand la Page disparaît pour ce territoire : Règle évaluée et non Oui. */
export function pageMasqueeParRegle(
  page: CahierPage,
  resultat: ResultatRegle | undefined,
): boolean {
  return Boolean(page.regle && resultat?.kind === 'evaluee' && !resultat.correspond)
}

/** Les Pages d'un Format pour ce territoire : celles dont la Règle est Oui (ou absente). */
export function pagesPourFormat(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
): CahierPage[] {
  if (!territoire) return [...pages]
  const resultats = evaluerReglesPages(pages, territoire, ctx)
  return pages.filter((page) => !pageMasqueeParRegle(page, resultats.get(page.id)))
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
