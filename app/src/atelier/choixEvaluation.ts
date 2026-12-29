import { Node } from '@tiptap/pm/model'
import type { ContexteFiltre } from '@/cahier/regles/registreConditions'
import type { Territoire } from '@/payload/types'
import { evaluerNoeudChoix } from '@/cahier/regles/projectionChoix'
import type { CahierNode } from '@/cahier/document'

export interface ChoixEvaluation {
  indexChoisie: number | null
  enAttente: boolean
}

type CacheEntree = {
  territoire: Territoire | null | undefined
  cohorts: ContexteFiltre['cohorts']
  discovery: ContexteFiltre['discovery']
  reference: ContexteFiltre['reference']
  clesEnVol: ReadonlySet<string> | undefined
  value: ChoixEvaluation
}
const cache = new WeakMap<object, CacheEntree>()
const jsonCache = new WeakMap<object, CahierNode>()

function estNoeudPm(n: Node | CahierNode): n is Node {
  return n instanceof Node
}

function asJson(node: Node | CahierNode): CahierNode {
  const cached = jsonCache.get(node)
  if (cached) return cached
  if (estNoeudPm(node)) {
    const json: CahierNode = node.toJSON()
    jsonCache.set(node, json)
    return json
  }
  return node
}

/**
 * Évaluation d’un Choix (UNE FOIS par état) — mêmes fonctions que la projection.
 * Le cache ne tient que si ses clés sont stables : l’index des cohortes est
 * désormais caché par identité de tableau (`indexCohorts`), la découverte et
 * la référence sont les tableaux de la vue (remplacés, jamais mutés), et les
 * clés en vol viennent d’un jeu stable côté appelant — chaque Branche d’un
 * même Choix, dans sa propre vue, retrouve donc l’entrée partagée au lieu de
 * reconstruire l’index et de réévaluer à chaque transaction (#1632 item 7).
 */
export function evaluationChoix(
  choixNode: Node | CahierNode,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): ChoixEvaluation {
  const prev = cache.get(choixNode)
  if (prev && prev.territoire === territoire && prev.cohorts === ctx.cohorts
    && prev.discovery === ctx.discovery && prev.reference === ctx.reference
    && prev.clesEnVol === clesEnVol) return prev.value
  const value: ChoixEvaluation = evaluerNoeudChoix(asJson(choixNode), territoire, ctx, clesEnVol)
  cache.set(choixNode, { territoire, cohorts: ctx.cohorts, discovery: ctx.discovery, reference: ctx.reference, clesEnVol, value })
  return value
}
