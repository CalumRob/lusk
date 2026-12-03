/**
 * La copie des Figures parle aux lecteurs (#1306).
 *
 * Aucun vocabulaire interne ne doit atteindre l'écran : les lecteurs ne lisent
 * pas CONTEXT.md. Ce test parcourt toutes les chaînes exportées par la couche de
 * contenu des Figures (et les libellés des styles de figure) et refuse les
 * termes internes. Il vérifie aussi les tournures demandées par le propriétaire.
 */
import { describe, expect, it } from 'vitest'

import * as contenuFigure from '@/cahier/figure/content'
import * as prereglages from '@/cahier/figure/prereglages'

/** Les termes internes que le propriétaire a explicitement retirés (#1306). */
const VOCABULAIRE_INTERNE = /grammaire|pr[ée]r[ée]glage|marque|cellule|encodage/iu

function chaines(valeur: unknown, vues = new Set<unknown>()): string[] {
  if (typeof valeur === 'string') return [valeur]
  if (typeof valeur === 'function') return []
  if (valeur === null || typeof valeur !== 'object') return []
  if (vues.has(valeur)) return []
  vues.add(valeur)
  if (Array.isArray(valeur)) return valeur.flatMap((entree) => chaines(entree, vues))
  return Object.values(valeur).flatMap((entree) => chaines(entree, vues))
}

describe('copie des Figures — aucun vocabulaire interne', () => {
  it('n’expose aucun terme interne dans les chaînes de contenu', () => {
    const fautes = [...chaines(contenuFigure), ...chaines(prereglages)]
      .filter((texte) => VOCABULAIRE_INTERNE.test(texte))

    expect(fautes).toEqual([])
  })

  it('ne met aucun terme interne dans la description accessible du nuage', () => {
    expect(contenuFigure.figurePlotLabel(2, 'Titre')).not.toMatch(VOCABULAIRE_INTERNE)
  })

  it('nomme les styles de figure en lecteur, sans lien vers la grammaire', () => {
    expect(prereglages.FIGURE_PREREGLAGES).toHaveLength(1)
    const [nuage] = prereglages.FIGURE_PREREGLAGES
    expect(nuage!.label).toBe('Nuage de points')
    expect(nuage!.description).toBe('Comparer deux indicateurs : chaque territoire est un point.')
  })

  it('garde des libellés de commande lisibles, sans jargon', () => {
    expect(contenuFigure.FIGURE_CHOISIR_INDICATEURS_LABEL).toBe('Choisir les indicateurs')
    expect(contenuFigure.FIGURE_AUTRE_STYLE_LABEL).toBe('Choisir un autre style de figure')
    expect(contenuFigure.FIGURE_CELLULE_INVALIDE_NIVEAU_TEXT)
      .toBe('Cet indicateur n’est pas publié à ce niveau : il a été retiré.')
  })
})
