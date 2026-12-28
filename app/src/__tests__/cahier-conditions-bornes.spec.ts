/**
 * La conversion bornes ↔ seuil partagée par les deux éditeurs de conditions
 * (Filtre de population et Règle de Page — décisions propriétaire 2026-12-28,
 * revues rounds 7–9) : une poignée laissée au bout de l'étendue observée ne
 * pose pas de borne de ce côté-là, et l'état d'édition est UNE forme pour les
 * deux éditeurs — `{ condition, libre? }`, celle que le Filtre stocke déjà.
 * Cas calculés à la main.
 */
import { describe, expect, it } from 'vitest'

import { bornesDepuisCondition, conditionDepuisBornes, etatLibre, pasGlissiere } from '../cahier/conditions/bornes'

const ETENDUE = { minimum: 5_000, maximum: 30_000 }

describe('conditions — conversion bornes vers seuil', () => {
  it('minimum seul bougé (maximum au bout de l’étendue) → au-moins, pas libre', () => {
    expect(conditionDepuisBornes(10_000, 30_000, ETENDUE))
      .toEqual({ condition: { kind: 'au-moins', valeur: 10_000 } })
  })

  it('maximum seul bougé (minimum au bout de l’étendue) → au-plus, pas libre', () => {
    expect(conditionDepuisBornes(5_000, 25_000, ETENDUE))
      .toEqual({ condition: { kind: 'au-plus', valeur: 25_000 } })
  })

  it('les deux bornes bougées → entre, bornes incluses, pas libre', () => {
    expect(conditionDepuisBornes(10_000, 25_000, ETENDUE))
      .toEqual({ condition: { kind: 'entre', minimum: 10_000, maximum: 25_000 } })
  })

  it('les deux poignées aux extrémités → libre — le placeholder du Filtre ne naît que dans le helper', () => {
    expect(conditionDepuisBornes(5_000, 30_000, ETENDUE)).toEqual(etatLibre())
    expect(etatLibre()).toEqual({ condition: { kind: 'au-moins', valeur: 0 }, libre: true })
  })

  it('bornes tapées égales aux extrémités de l’étendue = pas de borne de ce côté-là', () => {
    expect(conditionDepuisBornes(10_000, 30_000, ETENDUE))
      .toEqual({ condition: { kind: 'au-moins', valeur: 10_000 } })
    expect(conditionDepuisBornes(5_000, 25_000, ETENDUE))
      .toEqual({ condition: { kind: 'au-plus', valeur: 25_000 } })
  })

  it('maximum sous le minimum : borné au minimum posé (comportement historique des glissières)', () => {
    expect(conditionDepuisBornes(20_000, 10_000, ETENDUE))
      .toEqual({ condition: { kind: 'entre', minimum: 20_000, maximum: 20_000 } })
  })

  it('étendue flottante : une borne à moins d’un demi-pas de glissière de l’extrémité vaut « au bout »', () => {
    const etendue = { minimum: 0.07, maximum: 10.13 }
    const pas = pasGlissiere(etendue)
    expect(pas).toBeCloseTo((10.13 - 0.07) / 100)
    const demi = pas / 2
    expect(conditionDepuisBornes(0.07 + demi * 0.9, 10.13 - demi * 0.9, etendue)).toEqual(etatLibre())
    expect(conditionDepuisBornes(0.07 + demi * 0.9, 5, etendue))
      .toEqual({ condition: { kind: 'au-plus', valeur: 5 } })
    expect(conditionDepuisBornes(5, 10.13 - demi * 0.9, etendue))
      .toEqual({ condition: { kind: 'au-moins', valeur: 5 } })
    expect(conditionDepuisBornes(0.07 + demi * 1.1, 10.13 - demi * 1.1, etendue))
      .toEqual({ condition: { kind: 'entre', minimum: 0.07 + demi * 1.1, maximum: 10.13 - demi * 1.1 } })
  })
})

describe('conditions — conversion seuil vers bornes (lecture)', () => {
  it('au-moins : minimum posé, maximum au bout de l’étendue', () => {
    expect(bornesDepuisCondition({ condition: { kind: 'au-moins', valeur: 20_000 } }, ETENDUE))
      .toEqual({ minimum: 20_000, maximum: 30_000 })
  })

  it('au-plus : maximum posé, minimum au bout de l’étendue', () => {
    expect(bornesDepuisCondition({ condition: { kind: 'au-plus', valeur: 20_000 } }, ETENDUE))
      .toEqual({ minimum: 5_000, maximum: 20_000 })
  })

  it('entre : les deux bornes posées', () => {
    expect(bornesDepuisCondition({ condition: { kind: 'entre', minimum: 10_000, maximum: 25_000 } }, ETENDUE))
      .toEqual({ minimum: 10_000, maximum: 25_000 })
  })

  it('libre (forme d’édition du Filtre) : l’étendue entière ; sans étendue, au-moins retombe sur sa valeur', () => {
    expect(bornesDepuisCondition(etatLibre(), ETENDUE)).toEqual(ETENDUE)
    expect(bornesDepuisCondition({ condition: { kind: 'au-moins', valeur: 7_000 } }, null))
      .toEqual({ minimum: 7_000, maximum: 7_000 })
    expect(bornesDepuisCondition(etatLibre(), null)).toBeNull()
    expect(bornesDepuisCondition(undefined, ETENDUE)).toEqual(ETENDUE)
  })

  it('dans : l’étendue entière (aucune borne numérique)', () => {
    expect(bornesDepuisCondition({ condition: { kind: 'dans', valeurs: ['1'] } }, ETENDUE)).toEqual(ETENDUE)
  })
})
