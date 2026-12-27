/**
 * Règles — noyau d'évaluation partagé et registre des Conditions (#1630,
 * ADR-0059 décisions 1–4) : une Règle (Conditions lettrées + une expression)
 * évaluée sur un territoire en Oui / Non / Inconnu, sur le MÊME noyau que le
 * Filtre de population (résolution de prédicat de `filtreNotions`, parseur
 * d'expression partagé, évaluateur de Kleene de `comparaison/loi`). Cas
 * calculés à la main pour chaque kind et chaque cas Inconnu.
 */
import { describe, expect, it } from 'vitest'

import { conditionTriFiltre } from '../cahier/figure/core/filtreNotions'

describe('règles — seuil strict du noyau partagé (« au-dessous », ADR-0059 décision 2)', () => {
  it('au-dessous : strictement inférieur = Oui, égal au seuil = Non, supérieur = Non, absent = Inconnu', () => {
    const cond = { kind: 'au-dessous', valeur: 5_000 } as const
    expect(conditionTriFiltre(cond, 4_999)).toBe('oui')
    expect(conditionTriFiltre(cond, 5_000)).toBe('non')
    expect(conditionTriFiltre(cond, 5_001)).toBe('non')
    expect(conditionTriFiltre(cond, null)).toBe('inconnu')
  })

  it('au-moins reste inclusif sur le même seuil (les deux bornes ne se confondent pas)', () => {
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 5_000 }, 5_000)).toBe('oui')
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 5_000 }, 4_999)).toBe('non')
  })
})
