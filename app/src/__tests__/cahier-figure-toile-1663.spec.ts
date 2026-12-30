/**
 * La toile de l'Éditeur de figure (#1663, absorbe la partie toile de #1667) :
 * UNE zone à gauche pour toutes les marques, toujours visible, rendant le
 * brouillon vivant à sa taille RÉELLE dans le Format courant (ADR-0062 §5),
 * réduite uniformément pour tenir — jamais reflowée à la colonne. Le sélecteur
 * de Format d'aperçu reste #1667.
 */
import { describe, expect, it } from 'vitest'

import { pourcentageLargeurFigure } from '@/cahier/document'
import { echellePourTenir, largeurColonneToileFigure, largeurReelleFigure } from '@/cahier/figure/dialogue/toile'

describe('largeurReelleFigure (#1667 absorbé dans #1663, revue round 6)', () => {
  it('la fraction de la colonne du Format courant (Web), sans réduction', () => {
    expect(largeurReelleFigure('full')).toBe(1010)
    expect(largeurReelleFigure('two-thirds')).toBe(674)
    expect(largeurReelleFigure('half')).toBe(505)
    expect(largeurReelleFigure('third')).toBe(337)
  })
})

describe('echellePourTenir (#1663 revue round 6)', () => {
  it('1 quand la taille réelle tient en largeur et en hauteur', () => {
    expect(echellePourTenir(1200, 800, 1010, 500)).toBe(1)
  })

  it('réduit par la largeur quand la colonne est plus étroite que la taille réelle', () => {
    expect(echellePourTenir(505, 800, 1010, 500)).toBe(0.5)
  })

  it('réduit par la hauteur quand le contenu dépasse la zone (téléphone épinglé)', () => {
    expect(echellePourTenir(1200, 250, 1010, 500)).toBe(0.5)
  })

  it('le facteur le plus contraignant des deux dimensions', () => {
    expect(echellePourTenir(800, 400, 1010, 500)).toBeCloseTo(0.7920792079207921, 10)
    expect(echellePourTenir(1200, 200, 1010, 500)).toBe(0.4)
  })

  it('ignore une dimension non mesurée (0, négative, NaN)', () => {
    expect(echellePourTenir(0, 800, 1010, 500)).toBe(1)
    expect(echellePourTenir(1200, 0, 1010, 500)).toBe(1)
    expect(echellePourTenir(Number.NaN, Number.NaN, 1010, 500)).toBe(1)
    expect(echellePourTenir(1200, 800, 0, 500)).toBe(1)
    expect(echellePourTenir(1200, 800, 1010, 0)).toBe(1)
  })
})

describe('largeurColonneToileFigure (#1663 revue round 9)', () => {
  it('la largeur réduite de la figure, plafonnée à la moitié du corps, minimum sensible', () => {
    expect(largeurColonneToileFigure(1400, 1010)).toBe(700)
    expect(largeurColonneToileFigure(1400, 505)).toBe(505)
    expect(largeurColonneToileFigure(1400, 100)).toBe(260)
    expect(largeurColonneToileFigure(400, 1010)).toBe(260)
  })

  it('0 quand le corps ou la figure n’est pas mesuré', () => {
    expect(largeurColonneToileFigure(0, 505)).toBe(0)
    expect(largeurColonneToileFigure(1400, 0)).toBe(0)
    expect(largeurColonneToileFigure(Number.NaN, 505)).toBe(0)
  })
})

describe('pourcentageLargeurFigure (#1663 revue round 6)', () => {
  it('les valeurs exactes d’avant le partage de la loi (la page ne dérive pas)', () => {
    expect(pourcentageLargeurFigure('full')).toBe('100%')
    expect(pourcentageLargeurFigure('two-thirds')).toBe('66.666%')
    expect(pourcentageLargeurFigure('half')).toBe('50%')
    expect(pourcentageLargeurFigure('third')).toBe('33%')
  })
})
