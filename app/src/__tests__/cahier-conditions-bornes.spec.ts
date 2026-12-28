/**
 * La conversion bornes ↔ seuil partagée par les deux éditeurs de conditions
 * (Filtre de population et Règle de Page — décision propriétaire
 * 2026-12-28, revue round 7) : une poignée laissée au bout de l'étendue
 * observée ne pose pas de borne de ce côté-là. Cas calculés à la main.
 */
import { describe, expect, it } from 'vitest'

import { bornesDepuisCondition, conditionDepuisBornes, pasGlissiere } from '../cahier/conditions/bornes'

const ETENDUE = { minimum: 5_000, maximum: 30_000 }

describe('conditions — conversion bornes vers seuil', () => {
  it('minimum seul bougé (maximum au bout de l’étendue) → au-moins', () => {
    expect(conditionDepuisBornes(10_000, 30_000, ETENDUE)).toEqual({ kind: 'au-moins', valeur: 10_000 })
  })

  it('maximum seul bougé (minimum au bout de l’étendue) → au-plus', () => {
    expect(conditionDepuisBornes(5_000, 25_000, ETENDUE)).toEqual({ kind: 'au-plus', valeur: 25_000 })
  })

  it('les deux bornes bougées → entre, bornes incluses', () => {
    expect(conditionDepuisBornes(10_000, 25_000, ETENDUE)).toEqual({ kind: 'entre', minimum: 10_000, maximum: 25_000 })
  })

  it('les deux poignées aux extrémités → libre (aucune borne)', () => {
    expect(conditionDepuisBornes(5_000, 30_000, ETENDUE)).toEqual({ kind: 'libre' })
  })

  it('bornes tapées égales aux extrémités de l’étendue = pas de borne de ce côté-là', () => {
    // Valeur tapée exactement au maximum observé : pas de borne haute.
    expect(conditionDepuisBornes(10_000, 30_000, ETENDUE)).toEqual({ kind: 'au-moins', valeur: 10_000 })
    expect(conditionDepuisBornes(5_000, 25_000, ETENDUE)).toEqual({ kind: 'au-plus', valeur: 25_000 })
  })

  it('maximum sous le minimum : borné au minimum posé (comportement historique des glissières)', () => {
    expect(conditionDepuisBornes(20_000, 10_000, ETENDUE)).toEqual({ kind: 'entre', minimum: 20_000, maximum: 20_000 })
  })

  it('étendue flottante : une borne à moins d’un demi-pas de glissière de l’extrémité vaut « au bout »', () => {
    // Pas de glissière partagé : (max − min) / 100, tolérance = un demi-pas.
    const etendue = { minimum: 0.07, maximum: 10.13 }
    const pas = pasGlissiere(etendue)
    expect(pas).toBeCloseTo((10.13 - 0.07) / 100)
    const demi = pas / 2
    // À l’intérieur de la tolérance des deux côtés : libre.
    expect(conditionDepuisBornes(0.07 + demi * 0.9, 10.13 - demi * 0.9, etendue)).toEqual({ kind: 'libre' })
    // Un seul côté à l’intérieur de la tolérance : seuil simple de l’autre borne.
    expect(conditionDepuisBornes(0.07 + demi * 0.9, 5, etendue)).toEqual({ kind: 'au-plus', valeur: 5 })
    expect(conditionDepuisBornes(5, 10.13 - demi * 0.9, etendue)).toEqual({ kind: 'au-moins', valeur: 5 })
    // Au-delà de la tolérance des deux côtés : entre (pas d’égalité flottante requise).
    expect(conditionDepuisBornes(0.07 + demi * 1.1, 10.13 - demi * 1.1, etendue))
      .toEqual({ kind: 'entre', minimum: 0.07 + demi * 1.1, maximum: 10.13 - demi * 1.1 })
  })
})

describe('conditions — conversion seuil vers bornes (lecture)', () => {
  it('au-moins : minimum posé, maximum au bout de l’étendue', () => {
    expect(bornesDepuisCondition({ kind: 'au-moins', valeur: 20_000 }, false, ETENDUE))
      .toEqual({ minimum: 20_000, maximum: 30_000 })
  })

  it('au-plus : maximum posé, minimum au bout de l’étendue', () => {
    expect(bornesDepuisCondition({ kind: 'au-plus', valeur: 20_000 }, false, ETENDUE))
      .toEqual({ minimum: 5_000, maximum: 20_000 })
  })

  it('entre : les deux bornes posées', () => {
    expect(bornesDepuisCondition({ kind: 'entre', minimum: 10_000, maximum: 25_000 }, false, ETENDUE))
      .toEqual({ minimum: 10_000, maximum: 25_000 })
  })

  it('libre : l’étendue entière ; sans étendue, au-moins retombe sur sa valeur', () => {
    expect(bornesDepuisCondition({ kind: 'au-moins', valeur: 0 }, true, ETENDUE)).toEqual(ETENDUE)
    expect(bornesDepuisCondition({ kind: 'au-moins', valeur: 7_000 }, false, null))
      .toEqual({ minimum: 7_000, maximum: 7_000 })
    expect(bornesDepuisCondition({ kind: 'au-moins', valeur: 0 }, true, null)).toBeNull()
  })

  it('dans : l’étendue entière (aucune borne numérique)', () => {
    expect(bornesDepuisCondition({ kind: 'dans', valeurs: ['1'] }, false, ETENDUE)).toEqual(ETENDUE)
  })
})
