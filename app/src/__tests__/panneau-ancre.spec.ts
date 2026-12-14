/**
 * Géométrie d'ancrage des panneaux de la boîte à outils (#1391 retour) :
 * à droite du déclencheur, bascule sinon, toujours dans le viewport.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PanneauAncre from '@/atelier/PanneauAncre.vue'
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

  it('après un défilement qui pousse l’ancre vers le bas, le panneau bascule au-dessus et reste entièrement visible', () => {
    // Ancre presque au ras du bas du viewport (390 × 1100), panneau de 320 × 420.
    const pos = positionPanneau({ left: 8, right: 382, top: 1050, bottom: 1082 }, 320, 420, 390, 1100)
    expect(pos.top).toBe(622) // 1050 - 420 - 8 : au-dessus de l'ancre
    expect(pos.top + 420).toBeLessThanOrEqual(1088)
    expect(pos.left + 320).toBeLessThanOrEqual(378)
  })
})

function monterPanneau(rectInitial: { left: number; right: number; top: number; bottom: number }) {
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 1100, configurable: true })
  const ancre = document.createElement('button')
  document.body.appendChild(ancre)
  const rect = { current: rectInitial }
  ancre.getBoundingClientRect = () => ({
    left: rect.current.left, right: rect.current.right, top: rect.current.top, bottom: rect.current.bottom,
    width: rect.current.right - rect.current.left, height: rect.current.bottom - rect.current.top, x: rect.current.left, y: rect.current.top, toJSON: () => ({}),
  }) as DOMRect
  const wrapper = mount(PanneauAncre, {
    props: { ouvert: true, ancre },
    slots: { default: '<div>table des couleurs</div>' },
    attachTo: document.body,
  })
  const panneau = document.querySelector('.panneau-ancre') as HTMLElement
  Object.defineProperty(panneau, 'offsetWidth', { value: 320, configurable: true })
  Object.defineProperty(panneau, 'offsetHeight', { value: 420, configurable: true })
  return { wrapper, ancre, panneau, rect }
}

const flushRaf = () => new Promise((resolve) => setTimeout(resolve, 60))

describe('PanneauAncre — défilement (#1452 revue)', () => {
  it('un défilement extérieur replace le panneau (borné au viewport) sans jamais le fermer', async () => {
    const { wrapper, panneau, rect } = monterPanneau({ left: 8, right: 382, top: 980, bottom: 1012 })
    await flushRaf()
    const topAvant = panneau.style.top
    // La page défile : l'ancre est poussée tout en bas du viewport.
    rect.current = { left: 8, right: 382, top: 1050, bottom: 1082 }
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(wrapper.emitted('fermer')).toBeUndefined()
    expect(panneau.style.top).not.toBe(topAvant)
    const top = Number.parseFloat(panneau.style.top)
    const left = Number.parseFloat(panneau.style.left)
    expect(top).toBeGreaterThanOrEqual(12)
    expect(top + 420).toBeLessThanOrEqual(1100 - 12)
    expect(left).toBeGreaterThanOrEqual(12)
    expect(left + 320).toBeLessThanOrEqual(390 - 12)
    wrapper.unmount()
  })

  it('ancre détachée pendant l’ouverture : le panneau se referme au lieu de sauter en haut à gauche (#1452 revue)', async () => {
    const { wrapper, panneau, ancre } = monterPanneau({ left: 8, right: 382, top: 200, bottom: 232 })
    await flushRaf()
    const topAvant = panneau.style.top
    const leftAvant = panneau.style.left
    ancre.remove()
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(wrapper.emitted('fermer')).toHaveLength(1)
    // Aucun saut orphelin vers (0,0) : la position n'a pas été réécrite.
    expect(panneau.style.top).toBe(topAvant)
    expect(panneau.style.left).toBe(leftAvant)
    // Et pas de rafale : un second défilement n'émet pas une seconde fois.
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(wrapper.emitted('fermer')).toHaveLength(1)
    wrapper.unmount()
  })

  it('un défilement interne du panneau ne le touche pas; Échap le referme toujours', async () => {
    const { wrapper, panneau } = monterPanneau({ left: 8, right: 382, top: 200, bottom: 232 })
    await flushRaf()
    const topAvant = panneau.style.top
    panneau.dispatchEvent(new Event('scroll', { bubbles: true }))
    await flushRaf()
    expect(wrapper.emitted('fermer')).toBeUndefined()
    expect(panneau.style.top).toBe(topAvant)
    panneau.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushRaf()
    expect(wrapper.emitted('fermer')).toHaveLength(1)
    wrapper.unmount()
  })
})
