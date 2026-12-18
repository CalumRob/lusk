/**
 * Les options de Courbe de la boîte à outils (#1471) : la part Courbe dans la
 * section Données (un « Modifier » vers le dialogue, jamais des rangées
 * d'encodages), ses sources de nom et de couleur, ses étiquettes inclinées, et
 * le repère de l'unique axe de mesure.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'

const HORIZONS = [
  { value: '5', label: '5 min', unit: 'minutes' },
  { value: '15', label: '15 min', unit: 'minutes' },
]

const discovery = [
  {
    resource_id: 'acces_equipements', label: 'Accès aux équipements', unit: '%',
    cellule: {
      coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }],
      default_point: { horizon: '15' },
    },
  },
] as any

const cell = { resource: 'acces_equipements', coordinates: {} }

function specCourbe(courbe: Partial<NonNullable<CahierFigureSpec['courbe']>> = {}): CahierFigureSpec {
  return {
    prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {},
    display: displayedByDefault(), texts: {},
    courbe: {
      ...courbeVide(),
      axe: 'horizon',
      series: [{ id: 'serie-a', cell, territory: { kind: 'cahier' } }],
      ...courbe,
    },
  }
}

const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any

const hotes: HTMLElement[] = []
const montages: Array<{ unmount: () => void }> = []
function monter(spec: CahierFigureSpec, extra: Record<string, unknown> = {}) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(EditorToolbar, {
    attachTo: hote,
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false, isItalic: false,
      isUnderline: false, isBullet: false, isOrdered: false, isFigure: true,
      figureAttrs: { spec }, figureDiscovery: discovery,
      ...extra,
    },
  })
  montages.push(wrapper)
  return wrapper
}

afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
})
beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

async function ouvrirSection(w: ReturnType<typeof monter>, nom: string): Promise<void> {
  const bouton = w.findAll('button.ed-btn--section').find((b) => b.text().includes(nom))
  if (bouton) await bouton.trigger('click')
}

describe('EditorToolbar — Figure Courbe (#1471)', () => {
  it('la section Données ouvre le dialogue par le bouton de figure, jamais des rangées d’encodages (#1578)', async () => {
    const w = monter(specCourbe())
    await ouvrirSection(w, 'Données')
    expect(w.find('[data-courbe-modifier]').exists()).toBe(false)
    expect(w.find('[data-barres-modifier]').exists()).toBe(false)
    expect(w.text()).not.toContain('X :')
    const boutonFigure = w.find('[data-figure-bouton]')
    expect(boutonFigure.attributes('title')).toBe('Modifier la figure')
    expect(boutonFigure.attributes('aria-label')).toBe('Modifier la figure')
    await boutonFigure.trigger('click')
    expect(w.emitted('editFigure')).toHaveLength(1)
  })

  it('nom et couleur des séries basculent par un seul changement de la part Courbe', async () => {
    const w = monter(specCourbe())
    await ouvrirSection(w, 'Courbes')
    expect(w.find('[data-section-courbe]').exists()).toBe(true)
    expect(w.find('[data-section-courbe] .ed-btn--section').text()).toContain('Courbes')
    expect(w.find('[data-section-courbe]').text()).toContain('Nom des séries')
    // #1539: sélecteur de source couleur retiré (Couleur = onglet du dialogue).
    expect(w.find('[data-section-courbe] [data-couleur-source="territoire"]').exists()).toBe(false)
    await w.find('[data-section-courbe] [data-nom-source="territoire"]').trigger('click')
    expect(w.emitted('setFigureCourbe')!.at(-1)![0]).toEqual({ nameSource: 'territoire' })
    await w.find('[data-section-courbe] [data-etiquettes-inclinees]').trigger('click')
    expect(w.emitted('setFigureCourbe')!.at(-1)![0]).toEqual({ inclineLabels: true })
  })

  it('« Points » est éteint par défaut et bascule par setFigureDisplay', async () => {
    const w = monter(specCourbe())
    await ouvrirSection(w, 'Afficher')
    const bouton = w.find('[data-afficher="points"]')
    expect(bouton.exists()).toBe(true)
    expect(bouton.attributes('aria-pressed')).toBe('false')
    await bouton.trigger('click')
    expect(w.emitted('setFigureDisplay')).toEqual([['points', true]])

    const allume = specCourbe()
    allume.display = { ...allume.display, points: true }
    const w2 = monter(allume)
    await ouvrirSection(w2, 'Afficher')
    expect(w2.find('[data-afficher="points"]').attributes('aria-pressed')).toBe('true')
  })

  it('le repère n’offre que l’axe de mesure, et sa ligne naît dans l’étendue de la Courbe', async () => {
    const w = monter(specCourbe(), { figureCourbeAxis: { minimum: 0, maximum: 80 } })
    await ouvrirSection(w, 'Ligne de repère')
    expect(document.querySelector('[data-repere-bascule="y"]')).toBeTruthy()
    expect(document.querySelector('[data-repere-bascule="x"]')).toBeNull()
    await w.find('[data-repere-bascule="y"]').trigger('click')
    const change = w.emitted('setFigureCourbe')!.at(-1)![0] as { reperes: { y: { value: number; axis: string } } }
    expect(change.reperes.y.axis).toBe('y')
    expect(change.reperes.y.value).toBe(40)
  })
})
