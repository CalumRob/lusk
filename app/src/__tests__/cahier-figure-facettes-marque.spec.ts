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
import { descripteurMarque, descripteurMarqueOptionnel } from '@/cahier/figure/operations/registreMarques'
import { compositionMarque, compositionMarqueOptionnelle } from '@/cahier/figure/core/registreCompositions'
import { descripteurPersistance, descripteurPersistanceOptionnel } from '@/cahier/figure/persistanceMarque'
import type { FigureMark } from '@/cahier/figure/types'

/** Par couche : le lookup optionnel (production) et le lookup qui lève (contrat). */
const REGISTRES = [
  { nom: 'édition', optionnel: (m: FigureMark) => descripteurMarqueOptionnel(m), resoudre: (m: FigureMark) => descripteurMarque(m) },
  { nom: 'composition', optionnel: (m: FigureMark) => compositionMarqueOptionnelle(m), resoudre: (m: FigureMark) => compositionMarque(m) },
  { nom: 'persistance', optionnel: (m: FigureMark) => descripteurPersistanceOptionnel(m), resoudre: (m: FigureMark) => descripteurPersistance(m) },
] as const

describe('facettes par marque (contrat)', () => {
  it('chaque Préréglage déclare une marque connue', () => {
    for (const prereglage of FIGURE_PREREGLAGES) {
      expect(prereglage.mark, prereglage.id).toBeTruthy()
    }
  })

  for (const { nom, optionnel, resoudre } of REGISTRES) {
    it(`chaque mark de Préréglage a une facette ${nom}`, () => {
      for (const prereglage of FIGURE_PREREGLAGES) {
        expect(optionnel(prereglage.mark), `${nom} : ${prereglage.id} (${prereglage.mark})`).toBeDefined()
        expect(resoudre(prereglage.mark).mark).toBe(prereglage.mark)
      }
    })
  }
})
