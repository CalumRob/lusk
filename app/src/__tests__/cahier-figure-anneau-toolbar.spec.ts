/**
 * La boîte à outils d'une Figure Anneau (#1575) : arc est une marque à toile,
 * comme Barres et Courbe — la section Données passe par le dialogue, et rien
 * des commandes propres au Nuage (X / Y / Taille / repère) n'apparaît.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import { anneauVide } from '@/cahier/figure/anneau/brouillon'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'

const cell = { resource: 'part_a', coordinates: {} }

function specAnneau(): CahierFigureSpec {
  return {
    prereglage: 'anneau', mark: 'arc', rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: displayedByDefault(), texts: {},
    anneau: {
      ...anneauVide(),
      groupes: [{ id: 'g1', rings: [{ id: 'r1', parts: [{ cell, territory: { kind: 'cahier' } }], tourComplet: { kind: 'somme' } }] }],
    },
  }
}

const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any

const hotes: HTMLElement[] = []
const montages: Array<{ unmount: () => void }> = []
function monter() {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(EditorToolbar, {
    attachTo: hote,
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false, isItalic: false,
      isUnderline: false, isBullet: false, isOrdered: false, isFigure: true,
      figureAttrs: { spec: specAnneau() }, figureDiscovery: [],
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

describe('EditorToolbar — Figure Anneau (#1575)', () => {
  it('Données : aucune rangée d’encodages Nuage (X / Y / Taille), le bouton de figure ouvre le dialogue', async () => {
    const w = monter()
    await ouvrirSection(w, 'Données')
    expect(w.text()).not.toContain('X :')
    expect(w.text()).not.toContain('Y :')
    expect(w.text()).not.toContain('Taille :')
    const boutonFigure = w.find('[data-figure-bouton]')
    expect(boutonFigure.exists()).toBe(true)
    expect(boutonFigure.attributes('title')).toBe('Modifier la figure')
  })

  it('aucun repère Nuage (X / Y) et aucune commande de couleur de marque Nuage', async () => {
    const w = monter()
    expect(w.find('[data-section-repere]').exists()).toBe(false)
    expect(document.querySelector('[data-repere-bascule]')).toBeNull()
    await ouvrirSection(w, 'Couleurs')
    // Une figure à toile montre l'échelle de couleur, jamais le sélecteur de couleur de marque du Nuage.
    expect(w.find('div.ed-group[aria-label="Couleur"]').exists()).toBe(false)
    expect(w.find('.ed-scale[aria-label="Échelle de couleur"]').exists()).toBe(true)
  })

  it('le Préréglage de la figure est nommé au pluriel : « Anneaux »', async () => {
    const w = monter()
    await ouvrirSection(w, 'Données')
    expect(w.find('.ed-figure-type').text()).toBe('Anneaux')
  })
})
