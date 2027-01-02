import { FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_COURBE_VIDE_TEXT } from '@/cahier/content'
import { changerCourbe, courbeVide, raisonCourbeIneligible } from './brouillon'
import { estChoixSourceCouleur } from '../core/source'
import { displayedByDefault } from '../types'
import type { DescripteurMarque } from '../operations/descripteurMarque'

/** Descripteur de la marque line (Courbe). */
export const descripteurCourbe: DescripteurMarque = {
  mark: 'line',
  panel: 'courbe',
  aTerritoire: true,
  sections: ['toile', 'filtre', 'territoire', 'colour', 'axes', 'repere', 'elements', 'mise-en-page', 'style'],
  brouillonVide(prereglage, level) {
    return {
      prereglage: prereglage.id,
      mark: 'line',
      rows: { kind: 'level', level },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: displayedByDefault(),
      texts: {},
      courbe: courbeVide(),
    }
  },
  estComplet(spec, _options) {
    return (spec.courbe?.series.length ?? 0) > 0
  },
  raisonVide(spec) {
    return (spec.courbe?.series.length ?? 0) === 0 ? FIGURE_COURBE_VIDE_TEXT : null
  },
  raisonRessourceIneligible(resource) {
    return raisonCourbeIneligible(resource)
  },
  repereDe(spec, axe) {
    return spec.courbe?.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    if (!spec.courbe) return spec
    return { ...spec, courbe: changerCourbe(spec.courbe, { reperes: { [axe]: repere } }) }
  },
  natureCouleur: 'variable',
  legendeDepuisModelePropre: true,
  legendeDocument(spec, model) {
    if (!spec.courbe || !model.courbe) return null
    const source = spec.encodings.colour
    return {
      sourceCouleur: estChoixSourceCouleur(source) ? source.par : undefined,
      entrees: model.courbe.legend.map((entree) => ({
        key: entree.key,
        categoryKey: entree.categoryKey,
        label: entree.missing ? `${entree.label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})` : entree.label,
      })),
    }
  },
  categoriesModele(spec, model) {
    if (!spec.courbe) return null
    const entries = model?.courbe?.legend ?? []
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
