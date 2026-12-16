/**
 * Contrat de facettes par marque (ADR-0058 décision 5) : chaque Préréglage de
 * figure doit avoir une facette dans chaque registre. Le test échoue quand une
 * facette manque (une ligne retirée du registre = un échec).
 *
 * Structure volontairement simple (une liste de registres) pour que les slices
 * parallèles (#1527 composition, #1529 persistance) fusionnent trivialement.
 */
import { describe, expect, it } from 'vitest'

import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { REGISTRE_MARQUES } from '@/cahier/figure/operations/registreMarques'
import { REGISTRE_PERSISTANCE_MARQUES, descripteurPersistance } from '@/cahier/figure/persistanceMarque'

const REGISTRES = [
  { nom: 'édition', registre: REGISTRE_MARQUES as Record<string, unknown> },
  { nom: 'persistance', registre: REGISTRE_PERSISTANCE_MARQUES as Record<string, unknown> },
] as const

describe('facettes par marque (contrat)', () => {
  it('chaque Préréglage déclare une marque connue', () => {
    for (const prereglage of FIGURE_PREREGLAGES) {
      expect(prereglage.mark, prereglage.id).toBeTruthy()
    }
  })

  for (const { nom, registre } of REGISTRES) {
    it(`chaque mark de Préréglage a une facette ${nom}`, () => {
      for (const prereglage of FIGURE_PREREGLAGES) {
        expect(registre[prereglage.mark], `${nom} : ${prereglage.id} (${prereglage.mark})`).toBeDefined()
      }
    })
  }

  it('le lookup throwing de persistance résout chaque mark de Préréglage', () => {
    for (const prereglage of FIGURE_PREREGLAGES) {
      expect(descripteurPersistance(prereglage.mark).mark).toBe(prereglage.mark)
    }
  })
})
