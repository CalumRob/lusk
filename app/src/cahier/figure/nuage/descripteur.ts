import type { DescripteurMarque } from '../operations/descripteurMarque'
import type { FigureReperes } from '../types'

/** Descripteur de la marque point (Nuage). */
export const descripteurNuage: DescripteurMarque = {
  mark: 'point',
  repereDe(spec, axe) {
    return spec.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    const reperes: FigureReperes = { ...(spec.reperes ?? {}) }
    if (repere) reperes[axe] = repere
    else delete reperes[axe]
    const next = { ...spec }
    if (Object.keys(reperes).length) next.reperes = reperes
    else delete next.reperes
    return next
  },
  natureCouleur: 'variable',
  legendeDepuisModelePropre: false,
}
