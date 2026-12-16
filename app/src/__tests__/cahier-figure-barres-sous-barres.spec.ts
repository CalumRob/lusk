/**
 * Géométrie pure des sous-barres groupées (#1482) : rectangles dessinés,
 * zones de survol étendues et index pointé dérivés de la même disposition.
 */
import { describe, expect, it } from 'vitest'

import {
  dispositionSousBarres,
  epaisseurSousBarre,
  indexSousBarreDepuisPosition,
} from '@/cahier/figure/barres/geometrieSousBarres'

describe('géométrie des sous-barres groupées (#1482)', () => {
  it('centre le bloc de rectangles dans le créneau, avec l’épaisseur et les écarts historiques', () => {
    const disposition = dispositionSousBarres(200, 275, 3, 'moyenne', false)
    expect(disposition.epaisseur).toBeCloseTo(44 / 3, 9)
    const centres = disposition.sousBarres.map((sous) => sous.centre - 200)
    const pas = disposition.epaisseur + 4
    expect(centres[0]).toBeCloseTo(-pas, 9)
    expect(centres[1]).toBeCloseTo(0, 9)
    expect(centres[2]).toBeCloseTo(pas, 9)
    for (const sous of disposition.sousBarres) {
      expect(sous.fin - sous.debut).toBeCloseTo(disposition.epaisseur, 9)
      expect((sous.debut + sous.fin) / 2).toBeCloseTo(sous.centre, 9)
    }
  })

  it('étend les zones de survol aux bords du créneau, frontières aux milieux des écarts', () => {
    for (const n of [1, 2, 3, 4]) {
      for (const horizontale of [false, true]) {
        const disposition = dispositionSousBarres(200, 275, n, 'moyenne', horizontale)
        expect(disposition.sousBarres[0]!.debutZone).toBeCloseTo(200 - 275 / 2, 9)
        expect(disposition.sousBarres[n - 1]!.finZone).toBeCloseTo(200 + 275 / 2, 9)
        for (let k = 0; k < n - 1; k++) {
          const a = disposition.sousBarres[k]!
          const b = disposition.sousBarres[k + 1]!
          expect(a.finZone).toBeCloseTo((a.fin + b.debut) / 2, 9)
          expect(b.debutZone).toBeCloseTo(a.finZone, 9)
          expect(a.finZone).toBeGreaterThan(a.fin)
          expect(b.debutZone).toBeLessThan(b.debut)
        }
      }
    }
  })

  it('respecte la largeur demandée (fine/moyenne/large), l’orientation, et tient le groupe dans le créneau', () => {
    const creneau = 275
    expect(epaisseurSousBarre(creneau, 1, 'moyenne', false)).toBe(44)
    expect(epaisseurSousBarre(creneau, 1, 'moyenne', true)).toBe(26)
    expect(epaisseurSousBarre(creneau, 1, 'fine', false)).toBeCloseTo(44 * 0.55, 9)
    expect(epaisseurSousBarre(creneau, 1, 'large', false))
      .toBeCloseTo(Math.min(Math.max(8, creneau * 0.82), 44 * 1.6), 9)
    const n = 4
    const disposition = dispositionSousBarres(200, creneau, n, 'large', false)
    const bloc = disposition.sousBarres[n - 1]!.fin - disposition.sousBarres[0]!.debut
    expect(bloc).toBeLessThanOrEqual(creneau * 0.9 + 1e-9)
  })

  it('donne l’index de la sous-barre pointée à toute fraction de son rectangle, à tout n et toute largeur', () => {
    for (const horizontale of [false, true]) {
      for (const barWidth of ['fine', 'moyenne', 'large'] as const) {
        for (const n of [2, 3, 4]) {
          const disposition = dispositionSousBarres(200, 275, n, barWidth, horizontale)
          for (const sous of disposition.sousBarres) {
            for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
              const position = sous.debut + fraction * (sous.fin - sous.debut)
              expect(indexSousBarreDepuisPosition(position, disposition)).toBe(sous.index)
            }
          }
          // Bords du créneau : première et dernière sous-barre.
          expect(indexSousBarreDepuisPosition(200 - 137.5, disposition)).toBe(0)
          expect(indexSousBarreDepuisPosition(200 + 137.4, disposition)).toBe(n - 1)
        }
      }
    }
  })

  it('N sous-barres tiennent toujours dans leur créneau, même très nombreux, pour toute largeur et orientation', () => {
    for (const horizontale of [false, true]) {
      for (const barWidth of ['fine', 'moyenne', 'large'] as const) {
        for (const creneau of [275, 115, 40, 12]) {
          for (const n of [13, 43, 100]) {
            const centre = 100
            const disposition = dispositionSousBarres(centre, creneau, n, barWidth, horizontale)
            const debutCreneau = centre - creneau / 2
            const finCreneau = centre + creneau / 2
            expect(disposition.sousBarres).toHaveLength(n)
            expect(disposition.sousBarres[0]!.debut).toBeGreaterThanOrEqual(debutCreneau - 1e-9)
            expect(disposition.sousBarres[n - 1]!.fin).toBeLessThanOrEqual(finCreneau + 1e-9)
            expect(disposition.epaisseur).toBeGreaterThan(0)
            expect(disposition.sousBarres[0]!.debutZone).toBeCloseTo(debutCreneau, 9)
            expect(disposition.sousBarres[n - 1]!.finZone).toBeCloseTo(finCreneau, 9)
            for (let k = 0; k < n - 1; k++) {
              expect(disposition.sousBarres[k]!.finZone).toBeCloseTo(disposition.sousBarres[k + 1]!.debutZone, 9)
            }
          }
        }
      }
    }
  })

  it('réduit les écarts vers 0 avant d’amincir les barres, avec un plancher ~1px quand la place le permet', () => {
    const serre = dispositionSousBarres(200, 115, 43, 'moyenne', false)
    expect(serre.ecart).toBeGreaterThanOrEqual(0)
    expect(serre.ecart).toBeLessThan(4)
    expect(serre.epaisseur).toBeGreaterThanOrEqual(1 - 1e-9)
    expect(serre.sousBarres[42]!.fin - serre.sousBarres[0]!.debut).toBeLessThanOrEqual(115 + 1e-9)

    const minuscule = dispositionSousBarres(50, 30, 100, 'large', true)
    expect(minuscule.ecart).toBe(0)
    expect(minuscule.epaisseur).toBeLessThan(1)
    expect(minuscule.epaisseur).toBeGreaterThan(0)
    expect(minuscule.sousBarres[99]!.fin).toBeLessThanOrEqual(50 + 15 + 1e-9)
    expect(minuscule.sousBarres[0]!.debut).toBeGreaterThanOrEqual(50 - 15 - 1e-9)
  })

  it('garde le singleton sur tout le créneau et suit les milieux d’écart comme frontières', () => {
    const seul = dispositionSousBarres(200, 275, 1, 'moyenne', false)
    expect(seul.sousBarres).toHaveLength(1)
    expect(seul.sousBarres[0]!.debutZone).toBeCloseTo(200 - 137.5, 9)
    expect(seul.sousBarres[0]!.finZone).toBeCloseTo(200 + 137.5, 9)
    expect(indexSousBarreDepuisPosition(200 - 100, seul)).toBe(0)
    expect(indexSousBarreDepuisPosition(200 + 100, seul)).toBe(0)

    const trois = dispositionSousBarres(200, 275, 3, 'moyenne', false)
    for (let k = 0; k < 2; k++) {
      const frontiere = trois.sousBarres[k]!.finZone
      expect(indexSousBarreDepuisPosition(frontiere - 1e-6, trois)).toBe(k)
      expect(indexSousBarreDepuisPosition(frontiere + 1e-6, trois)).toBe(k + 1)
    }
  })
})
