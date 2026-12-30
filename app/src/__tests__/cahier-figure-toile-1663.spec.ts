/**
 * La toile de l'Éditeur de figure (#1663 revue round 4, absorbe la partie toile
 * de #1667) : UNE zone à gauche pour toutes les marques, toujours visible,
 * rendant le brouillon vivant à sa largeur réelle du Format courant réduite
 * pour tenir dans la colonne. Le sélecteur de Format d'aperçu reste #1667.
 */
import { describe, expect, it } from 'vitest'

import { largeurToileFigure } from '@/cahier/figure/dialogue/toile'

describe('largeurToileFigure (#1667 absorbé dans #1663, revue round 5)', () => {
  it('la largeur réelle dans le Format courant (colonne Web 1200), réduite à la colonne disponible', () => {
    expect(largeurToileFigure(900, 'full')).toBe(900)
    expect(largeurToileFigure(2000, 'full')).toBe(1200)
    expect(largeurToileFigure(900, 'two-thirds')).toBe(800)
    expect(largeurToileFigure(900, 'half')).toBe(600)
    expect(largeurToileFigure(900, 'third')).toBe(400)
    expect(largeurToileFigure(320, 'full')).toBe(320)
    expect(largeurToileFigure(0, 'full')).toBe(0)
    expect(largeurToileFigure(Number.NaN, 'half')).toBe(0)
  })
})
