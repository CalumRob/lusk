import { FIGURE_ANNEAU_VIDE_TEXT, figureLegendeNonDisponibleLabel } from '@/cahier/content'
import { estChoixSourceCouleur } from '../core/source'
import { displayedByDefault } from '../types'
import type { DescripteurMarque } from '../operations/descripteurMarque'
import { anneauVide } from './brouillon'

/** Descripteur de la marque arc (Anneau) : sa part `anneau`, sa légende propre. */
export const descripteurAnneau: DescripteurMarque = {
  mark: 'arc',
  panel: 'anneau',
  aTerritoire: true,
  // Anneau (#1666) : ni Axes ni Ligne de repère ni Style (aucun axe, aucun réglage propre).
  sections: ['toile', 'filtre', 'territoire', 'colour', 'elements', 'mise-en-page'],
  brouillonVide(prereglage, level) {
    return {
      prereglage: prereglage.id,
      mark: 'arc',
      rows: { kind: 'level', level },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: displayedByDefault(),
      texts: {},
      anneau: anneauVide(),
    }
  },
  estComplet(spec, _options) {
    return (spec.anneau?.groupes.some((groupe) => groupe.rings.some((anneau) => anneau.parts.length > 0)) ?? false)
  },
  raisonVide(spec) {
    return (spec.anneau?.groupes.some((groupe) => groupe.rings.some((anneau) => anneau.parts.length > 0)) ?? false)
      ? null
      : FIGURE_ANNEAU_VIDE_TEXT
  },
  raisonRessourceIneligible() {
    return null
  },
  repereDe() {
    return undefined
  },
  definirRepere(spec) {
    return spec
  },
  natureCouleur: 'variable',
  legendeDepuisModelePropre: true,
  legendeDocument(spec, model) {
    if (!spec.anneau || !model.anneau) return null
    const source = spec.encodings.colour
    return {
      sourceCouleur: estChoixSourceCouleur(source) ? source.par : undefined,
      entrees: model.anneau.legend.map((entree) => ({
        key: entree.key,
        categoryKey: entree.categoryKey,
        label: entree.missing ? figureLegendeNonDisponibleLabel(entree.label) : entree.label,
      })),
    }
  },
  categoriesModele(spec, model) {
    if (!spec.anneau) return null
    const entries = model?.anneau?.legend ?? []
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
