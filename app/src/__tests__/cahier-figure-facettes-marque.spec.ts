/**
 * Contrat de facettes par marque (ADR-0058 décision 5) : chaque Préréglage de
 * figure doit avoir une facette dans chaque registre. Le test échoue quand une
 * facette manque (une ligne retirée du registre = un échec, avec l'erreur nommée
 * du lookup qui lève).
 *
 * Structure volontairement simple (une liste de registres) : une nouvelle couche
 * ajoute une ligne.
 */
import { describe, expect, it } from 'vitest'

import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { REGISTRE_MARQUES, descripteurMarque } from '@/cahier/figure/operations/registreMarques'
import { REGISTRE_COMPOSITIONS, compositionMarque } from '@/cahier/figure/core/registreCompositions'
import { REGISTRE_PERSISTANCE_MARQUES, descripteurPersistance } from '@/cahier/figure/persistanceMarque'
import type { FigureMark } from '@/cahier/figure/types'

const REGISTRES = [
  { nom: 'édition', registre: REGISTRE_MARQUES as Record<string, unknown>, resoudre: (m: FigureMark) => descripteurMarque(m) },
  { nom: 'composition', registre: REGISTRE_COMPOSITIONS as Record<string, unknown>, resoudre: (m: FigureMark) => compositionMarque(m) },
  { nom: 'persistance', registre: REGISTRE_PERSISTANCE_MARQUES as Record<string, unknown>, resoudre: (m: FigureMark) => descripteurPersistance(m) },
] as const

describe('facettes par marque (contrat)', () => {
  it('chaque Préréglage déclare une marque connue', () => {
    for (const prereglage of FIGURE_PREREGLAGES) {
      expect(prereglage.mark, prereglage.id).toBeTruthy()
    }
  })

  for (const { nom, registre, resoudre } of REGISTRES) {
    it(`chaque mark de Préréglage a une facette ${nom}`, () => {
      for (const prereglage of FIGURE_PREREGLAGES) {
        expect(registre[prereglage.mark], `${nom} : ${prereglage.id} (${prereglage.mark})`).toBeDefined()
        expect(resoudre(prereglage.mark).mark).toBe(prereglage.mark)
      }
    })
  }
})
