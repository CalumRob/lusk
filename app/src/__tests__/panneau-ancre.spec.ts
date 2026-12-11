/**
 * Géométrie d'ancrage des panneaux de la boîte à outils (#1391 retour) :
 * à droite du déclencheur, bascule sinon, toujours dans le viewport.
 */
import { describe, expect, it } from 'vitest'

import { positionPanneau } from '@/atelier/panneauAncrePosition'

describe('positionPanneau', () => {
  it('s’ouvre à droite du déclencheur, aligné sur son haut', () => {
    const pos = positionPanneau({ left: 16, right: 226, top: 300, bottom: 332 }, 300, 200, 1440, 1100)
    expect(pos).toEqual({ left: 234, top: 300 })
  })

  it('bascule à gauche du déclencheur quand la droite déborderait', () => {
    const pos = positionPanneau({ left: 1200, right: 1400, top: 100, bottom: 132 }, 300, 200, 1440, 1100)
    expect(pos.left).toBe(892)
    expect(pos.left + 300).toBeLessThanOrEqual(1428)
  })

  it('au téléphone (déclencheur pleine largeur) : borné au viewport, au-dessus si le bas déborde', () => {
    const pos = positionPanneau({ left: 8, right: 382, top: 980, bottom: 1012 }, 320, 420, 390, 1100)
    expect(pos.left).toBe(58) // 390 - 12 - 320
    expect(pos.top).toBe(552) // 980 - 420 - 8
    expect(pos.left).toBeGreaterThanOrEqual(12)
    expect(pos.top + 420).toBeLessThanOrEqual(1088)
  })

  it('borne toujours dans le viewport, même pour un panneau plus haut que l’écran utile', () => {
    const pos = positionPanneau({ left: 900, right: 1000, top: 900, bottom: 932 }, 300, 1200, 1024, 800)
    expect(pos.left).toBeGreaterThanOrEqual(12)
    expect(pos.top).toBe(12)
  })
})
