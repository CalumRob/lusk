import { Node } from '@tiptap/pm/model'
import type { ContexteFiltre } from '@/cahier/regles/registreConditions'
import type { Territoire } from '@/payload/types'
import { choixEnAttente, indexBrancheChoisie } from '@/cahier/regles/projectionChoix'
import type { CahierNode } from '@/cahier/document'

export interface ChoixEvaluation {
  indexChoisie: number | null
  enAttente: boolean
}

type CacheEntree = { territoire: Territoire | null | undefined; cohorts: unknown; clesEnVol: ReadonlySet<string> | undefined; value: ChoixEvaluation }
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

/** Évaluation d'un Choix (UNE FOIS par état) — mêmes fonctions que la projection. */
export function evaluationChoix(
  choixNode: Node | CahierNode,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): ChoixEvaluation {
  const prev = cache.get(choixNode)
  if (prev && prev.territoire === territoire && prev.cohorts === ctx.cohorts && prev.clesEnVol === clesEnVol) return prev.value
  const json = asJson(choixNode)
  const value: ChoixEvaluation = {
    enAttente: choixEnAttente(json, ctx, clesEnVol),
    indexChoisie: indexBrancheChoisie(json, territoire, ctx, clesEnVol),
  }
  cache.set(choixNode, { territoire, cohorts: ctx.cohorts, clesEnVol, value })
  return value
}
