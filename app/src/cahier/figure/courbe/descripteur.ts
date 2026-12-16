import { changerCourbe } from './brouillon'
import type { DescripteurMarque } from '../operations/descripteurMarque'

/** Descripteur de la marque line (Courbe). */
export const descripteurCourbe: DescripteurMarque = {
  mark: 'line',
  repereDe(spec, axe) {
    return spec.courbe?.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    if (!spec.courbe) return spec
    return { ...spec, courbe: changerCourbe(spec.courbe, { reperes: { [axe]: repere } }) }
  },
  natureCouleur: 'toujours-categorielle',
  legendeDepuisModelePropre: true,
}
