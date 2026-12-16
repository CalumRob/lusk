import { FIGURE_BARRES_NON_DISPONIBLE_LABEL } from '@/cahier/content'
import { barresVides, changerBarres } from './brouillon'
import type { DescripteurMarque } from '../operations/descripteurMarque'
import { displayedByDefault } from '../types'

/** Descripteur de la marque bar (Barres). */
export const descripteurBarres: DescripteurMarque = {
  mark: 'bar',
  panneau: 'barres',
  brouillonVide(prereglageId, level) {
    return {
      prereglage: prereglageId,
      mark: 'bar',
      rows: { kind: 'level', level },
      encodings: {},
      display: displayedByDefault(),
      texts: {},
      bars: barresVides(),
    }
  },
  estComplet(spec) {
    return (spec.bars?.bars.length ?? 0) > 0
  },
  repereDe(spec, axe) {
    return spec.bars?.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    if (!spec.bars) return spec
    return { ...spec, bars: changerBarres(spec.bars, { reperes: { [axe]: repere } }) }
  },
  natureCouleur: 'toujours-categorielle',
  legendeDepuisModelePropre: true,
  legendeDocument(spec, model) {
    if (!spec.bars || !model.bars) return null
    return {
      sourceCouleur: spec.bars.colourSource,
      entrees: model.bars.legend.map((entree) => ({
        key: entree.key,
        categoryKey: entree.categoryKey,
        label: entree.missing ? `${entree.label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})` : entree.label,
      })),
    }
  },
  categoriesModele(spec, model) {
    if (!spec.bars) return null
    const entries = model?.bars?.legend ?? []
    return entries.map((entree) => ({
      key: entree.key,
      categoryKey: entree.categoryKey,
      label: entree.label,
      color: entree.color,
      alpha: entree.alpha,
      missing: entree.missing,
    }))
  },
}
