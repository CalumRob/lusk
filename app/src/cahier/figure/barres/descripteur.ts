import { changerBarres } from './brouillon'
import type { DescripteurMarque } from '../operations/descripteurMarque'

/** Descripteur de la marque bar (Barres). */
export const descripteurBarres: DescripteurMarque = {
  mark: 'bar',
  repereDe(spec, axe) {
    return spec.bars?.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    if (!spec.bars) return spec
    return { ...spec, bars: changerBarres(spec.bars, { reperes: { [axe]: repere } }) }
  },
  natureCouleur: 'toujours-categorielle',
  legendeDepuisModelePropre: true,
}
