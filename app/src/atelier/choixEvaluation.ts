import type { ContexteFiltre } from '@/cahier/regles/registreConditions'
import type { Territoire } from '@/payload/types'
import { choixEnAttente, indexBrancheChoisie } from '@/cahier/regles/projectionChoix'
import type { CahierNode } from '@/cahier/document'

export const CHOIX_EVAL_KEY = 'cahierChoixEvaluation'

export interface ChoixEvaluation {
  indexChoisie: number | null
  enAttente: boolean
}

type CacheEntree = { territoire: Territoire | null | undefined; cohorts: unknown; clesEnVol: ReadonlySet<string> | undefined; value: ChoixEvaluation }
const cache = new WeakMap<object, CacheEntree>()

/** Évaluation d'un Choix (UNE FOIS par état) — mêmes fonctions que la projection. */
export function evaluationChoix(
  choixNode: CahierNode | object,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol?: ReadonlySet<string>,
): ChoixEvaluation {
  const obj = choixNode as object
  const prev = cache.get(obj)
  if (prev && prev.territoire === territoire && prev.cohorts === ctx.cohorts && prev.clesEnVol === clesEnVol) return prev.value
  const value: ChoixEvaluation = {
    enAttente: choixEnAttente(choixNode as CahierNode, ctx, clesEnVol),
    indexChoisie: indexBrancheChoisie(choixNode as CahierNode, territoire, ctx, clesEnVol),
  }
  cache.set(obj, { territoire, cohorts: ctx.cohorts, clesEnVol, value })
  return value
}
