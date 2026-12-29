import type { Node as PMNode } from '@tiptap/pm/model'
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

function asJson(node: CahierNode | object): CahierNode {
  const obj = node as object
  const cached = jsonCache.get(obj)
  if (cached) return cached
  const maybePm = node as { type?: unknown; toJSON?: () => unknown }
  if (maybePm && typeof maybePm.type === 'object' && typeof maybePm.toJSON === 'function') {
    const json = maybePm.toJSON() as CahierNode
    jsonCache.set(obj, json)
    return json
  }
  return node as CahierNode
}

/** Évaluation d'un Choix (UNE FOIS par état) — mêmes fonctions que la projection. */
export function evaluationChoix(
  choixNode: PMNode | CahierNode,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): ChoixEvaluation {
  const obj = choixNode as object
  const prev = cache.get(obj)
  if (prev && prev.territoire === territoire && prev.cohorts === ctx.cohorts && prev.clesEnVol === clesEnVol) return prev.value
  const json = asJson(choixNode)
  const value: ChoixEvaluation = {
    enAttente: choixEnAttente(json, ctx, clesEnVol),
    indexChoisie: indexBrancheChoisie(json, territoire, ctx, clesEnVol),
  }
  cache.set(obj, { territoire, cohorts: ctx.cohorts, clesEnVol, value })
  return value
}
