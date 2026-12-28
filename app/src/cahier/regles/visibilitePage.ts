import type { AdmittedCohort } from '@/atelier/types'
import type { ExpressionKleene } from '@/comparaison/loi'
import type { Territoire } from '@/payload/types'

import type { CahierPage } from '../cahier'
import { cleIndexCohorte, indexCohorts } from '../figure/core/cohortes'
import type { FigureDiscoveryResource } from '../figure/discovery'
import { evaluerRegle, resoudreRegle, type FeuilleExpressionRegle, type ResultatRegle } from './evaluer'
import {
  cellulesLuesConditions, verbaliserCondition, type ContexteFiltre, type ContexteVerbalisationFiltre,
} from './registreConditions'
import { projeterDocumentChoix } from './projectionChoix'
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
 * Vrai quand une lecture des Conditions de la Page est EN VOL (décision
 * revue round 3) : l'évaluation vaudrait Inconnu faute de lecture, jamais un
 * Non — la projection ne traite jamais une Page en attente comme absente
 * (sinon le sommaire/la pagination la retireraient puis la réafficheraient,
 * numéros à l'appui, quand la lecture arrive).
 *
 * « En attente » = lecture en vol SEULEMENT. Une lecture terminée — réussie
 * ou en échec, donnée ou non — n'est plus en attente : la Page est évaluée
 * (Inconnu faute de donnée ⇒ absente, seul Oui la garde), et l'échec repart
 * à la tentative de chargement suivante (rien n'est enregistré comme fait).
 * Sans ensemble de lectures en vol fourni, repli prudent historique : une
 * Cellule pas encore acquise vaut attente (les surfaces réelles passent
 * toujours leur ensemble en vol). Les clés de cet ensemble sont au format
 * de l'index des cohortes, produits par `cleIndexCohorte` — jamais à la main.
 */
export function pageRegleEnAttente(
  page: CahierPage,
  ctx: ContexteFiltre,
  clesEnVol?: ReadonlySet<string>,
): boolean {
  if (!page.regle) return false
  const necessaires = cellulesLuesConditions(page.regle.conditions)
    .map(({ cell, level }) => cleIndexCohorte(cell, level))
  if (!necessaires.length) return false
  if (clesEnVol) return necessaires.some((cle) => clesEnVol.has(cle) && !ctx.cohorts.has(cle))
  return necessaires.some((cle) => !ctx.cohorts.has(cle))
}

/**
 * Vrai quand la Page disparaît pour ce territoire : Règle évaluée et non Oui,
 * et lecture des Conditions plus en vol (voir `pageRegleEnAttente`). Sans
 * contexte fourni (tests purs sur un résultat déjà calculé), le verdict du
 * résultat fait foi.
 */
export function pageMasqueeParRegle(
  page: CahierPage,
  resultat: ResultatRegle | undefined,
  ctx?: ContexteFiltre,
  clesEnVol?: ReadonlySet<string>,
): boolean {
  if (ctx && pageRegleEnAttente(page, ctx, clesEnVol)) return false
  return Boolean(page.regle && resultat?.kind === 'evaluee' && !resultat.correspond)
}

/** Les identifiants des Pages masquées : une seule évaluation, attente de lecture comprise. */
export function pagesMasqueesParRegle(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol?: ReadonlySet<string>,
): Set<string> {
  if (!territoire) return new Set()
  const resultats = evaluerReglesPages(pages, territoire, ctx)
  return new Set(
    pages.filter((page) => pageMasqueeParRegle(page, resultats.get(page.id), ctx, clesEnVol)).map((page) => page.id),
  )
}

/** Les Pages d'un Format pour ce territoire : celles dont la Règle est Oui (ou absente, ou encore en lecture). */
/**
 * La projection de Format : Pages dont la Règle est Oui (ou absente, ou en
 * lecture), avec chaque Choix remplacé par la branche retenue. UNE fonction,
 * utilisée par sommaire/pagination/Aperçu/publié/export (#1632).
 */
export function pagesPourFormat(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol?: ReadonlySet<string>,
): CahierPage[] {
  const masquees = territoire ? pagesMasqueesParRegle(pages, territoire, ctx, clesEnVol) : null
  const visibles = masquees ? pages.filter((page) => !masquees.has(page.id)) : [...pages]
  return visibles.map((page) => ({
    ...page,
    document: projeterDocumentChoix(page.document, territoire ?? null, ctx, clesEnVol),
  }))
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
