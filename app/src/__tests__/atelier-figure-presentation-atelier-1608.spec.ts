/**
 * #1608 — câblage Atelier : la boîte à outils ouvre le dialogue Présentation
 * sur la Figure sélectionnée ; le dialogue applique en direct dans le
 * document et se ferme proprement (CahierDialog).
 */
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import DocumentEditor from '@/atelier/DocumentEditor.vue'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '@/cahier/cahier'
import type { CahierNode } from '@/cahier/document'
import { createDeviceCahierStore } from '@/cahier/deviceStore'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'
import { valeurAtome } from '@/couleurs/atomes'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture, type FakeFetchV2, type RessourceV2Fixture } from './helpers/v2ApiFixture'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

const aedarCell = {
  resource: 'aedar_part',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2' },
}
const structureCell = { resource: 'structure_age', coordinates: { tranche: '65_79', sexe: 'F' } }

const ressources: RessourceV2Fixture[] = [
  {
    id: 'aedar_part', unit: '%', refuseEntier: true, composable: true,
    axes: { typequ: ['D265'], horizon: ['15'], mode: ['bike_lts2'] },
    parNiveau: {
      commune: [
        ['22001', 0.12], ['22002', 0.21], ['29001', 0.07], ['29002', null],
      ],
    },
  },
  {
    id: 'structure_age', unit: '%', composable: true,
    axes: { tranche: ['65_79'], sexe: ['F'] },
    parNiveau: {
      commune: [
        ['22001', 0.051], ['22002', 0.062], ['29001', null], ['29002', null],
      ],
    },
  },
]

function figureSpec(): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: aedarCell, y: structureCell },
    display: { }, texts: {},
  }
}

const textesFigure = (): CahierNode[] => [
  'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource',
].map((type) => ({ type, attrs: { auto: true } }))

function cahierAvecFigure(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION, id: 'cahier-presentation', title: 'Cahier présentation',
    pages: [{
      id: 'page-figure', title: 'Une page',
      document: {
        type: 'doc',
        content: [{
          type: 'figure',
          attrs: { spec: figureSpec(), id: 'fig-a', width: 'full', align: 'left', height: 'normal' },
          content: textesFigure(),
        }],
      } as any,
    }],
  }
}

function fakeApi(): FakeFetchV2 {
  return creerApiV2Fixture({ reference: atelierReferenceFixture, ressources })
}

let wrappers: Array<{ unmount: () => void; element?: Element }> = []

beforeEach(() => {
  wrappers = []
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  ;(window as any).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  window.localStorage.clear()
})

afterEach(async () => {
  for (const w of wrappers.splice(0)) {
    try {
      w.unmount()
      w.element?.remove?.()
    } catch { /* déjà démonté */ }
  }
  await flushPromises()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

async function monterAtelier() {
  const cahier = cahierAvecFigure()
  createDeviceCahierStore(window.localStorage).save(cahier)
  const { encodeCahierFragment } = await import('@/cahier/fragment')
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier#' + encodeCahierFragment(cahier))
  await router.isReady()
  const Hote = defineComponent({ setup() { return () => h(AtelierView) } })
  const wrapper = mount(Hote, { global: { plugins: [router], stubs: { teleport: true } } })
  wrappers.push(wrapper)
  for (let i = 0; i < 10; i += 1) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 5))
    await wrapper.vm.$nextTick()
  }
  return wrapper
}

async function settle(wrapper: ReturnType<typeof mount>): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
    await wrapper.vm.$nextTick()
  }
}

describe('Atelier — dialogue Présentation depuis la boîte à outils (#1608)', () => {
  it('« Présentation » ouvre le dialogue sur la Figure sélectionnée, applique en direct et ferme', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monterAtelier()
    await vi.waitFor(() => {
      expect(wrapper.findComponent(DocumentEditor).exists()).toBe(true)
    }, { timeout: 5000, interval: 20 })
    // Sélectionne la Figure dans l'éditeur (comme un clic sur la Figure).
    const ed = (wrapper.findComponent(DocumentEditor).vm as any).editor
    let posFigure = -1
    ed.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === 'figure') posFigure = pos
      return true
    })
    expect(posFigure).toBeGreaterThanOrEqual(0)
    ed.chain().focus().setNodeSelection(posFigure).run()
    await settle(wrapper)

    const bouton = wrapper.find('[data-figure-presentation]')
    expect(bouton.exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Afficher les noms des barres')
    const boutonElement = bouton.element as HTMLElement
    document.body.appendChild(wrapper.element)
    boutonElement.focus()
    expect(document.activeElement).toBe(boutonElement)
    await bouton.trigger('click')
    await settle(wrapper)

    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(true)
    expect(wrapper.find('dialog.atelier-dialog-figure').attributes('open')).toBeDefined()
    expect(wrapper.find('.cahier-dialog__title').text()).toBe('Présentation')
    expect(wrapper.find('[data-presentation-type]').text()).toBe('Nuage')
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('Textes')
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('6 / 6 affichés')

    // L'aperçu vivant est le rendu partagé de la Figure.
    const apercu = wrapper.find('[data-presentation-apercu]')
    expect(apercu.find('[data-cahier-figure]').attributes('data-mark')).toBe('point')
    expect(apercu.find('[data-figure-text="figureTitle"]').exists()).toBe(true)

    // Bascule Titre : le document et l'aperçu changent en direct.
    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('5 / 6 affichés')
    expect(wrapper.find('[data-presentation-apercu] [data-figure-text="figureTitle"]').exists()).toBe(false)

    // « Fermer » referme le dialogue (CahierDialog) et rend le focus au déclencheur.
    await wrapper.find('[data-presentation-fermer]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(false)
    expect(wrapper.find('[data-presentation-apercu]').exists()).toBe(false)
    expect(document.activeElement).toBe(boutonElement)

    // Échap (cancel natif de CahierDialog) referme aussi et rend le focus.
    await wrapper.find('[data-figure-presentation]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(true)
    await wrapper.find('dialog.atelier-dialog-figure').trigger('cancel')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(false)
    expect(wrapper.find('[data-presentation-apercu]').exists()).toBe(false)
    expect(document.activeElement).toBe(boutonElement)
  })

  it('Couleurs : la dimension applique couleur du repère et teintes en direct dans l’Atelier (#1610)', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monterAtelier()
    await vi.waitFor(() => {
      expect(wrapper.findComponent(DocumentEditor).exists()).toBe(true)
    }, { timeout: 5000, interval: 20 })
    const ed = (wrapper.findComponent(DocumentEditor).vm as any).editor
    let posFigure = -1
    ed.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === 'figure') posFigure = pos
      return true
    })
    ed.chain().focus().setNodeSelection(posFigure).run()
    await settle(wrapper)

    await wrapper.find('[data-figure-presentation]').trigger('click')
    await settle(wrapper)
    await wrapper.find('[data-onglet="couleurs"]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain('Par défaut')
    await wrapper.find('[data-presentation-ligne="couleur-marque"]').trigger('click')
    await settle(wrapper)

    const hex = valeurAtome('mobilite', 'pale')!
    const pastille = wrapper.find(`[data-presentation-detail] [data-preset-color="${hex}"]`)
    expect(pastille.exists()).toBe(true)
    await pastille.trigger('click')
    await settle(wrapper)

    // Le nœud de Figure du document porte la couleur ; l'aperçu du dialogue et la Figure de l'éditeur la suivent.
    let specCourante: CahierFigureSpec | null = null
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'figure') specCourante = node.attrs.spec
      return true
    })
    expect(specCourante!.colours?.mark).toBe(hex)
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain(hex.toUpperCase())
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('style')).toContain(hex)
    expect(wrapper.find('.cahier-editor [data-cahier-figure]').attributes('style')).toContain(hex)

    // Une seule transaction : annuler revient à la couleur précédente.
    ed.commands.undo()
    await settle(wrapper)
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain('Par défaut')
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('style')).not.toContain(hex)
    expect(wrapper.find('.cahier-editor [data-cahier-figure]').attributes('style')).not.toContain(hex)
  })
})
