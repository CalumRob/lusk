/**
 * #1609 — câblage Atelier : le dialogue Présentation applique en direct les
 * attributs de Mise en page et les réglages de Style de la Figure sélectionnée.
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
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture, type FakeFetchV2, type RessourceV2Fixture } from './helpers/v2ApiFixture'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

const aedarCell = {
  resource: 'aedar_part',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2' },
}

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
]

function figureSpec(): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
    encodings: {},
    display: {}, texts: {},
    bars: {
      bars: [{
        id: 'g1',
        barres: [{ id: 'b1', segments: [{ cell: aedarCell, territory: { kind: 'cahier' } }] }],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    },
  }
}

const textesFigure = (): CahierNode[] => [
  'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource',
].map((type) => ({ type, attrs: { auto: true } }))

function cahierAvecFigure(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION, id: 'cahier-presentation-1609', title: 'Cahier présentation',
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

describe('Atelier — Mise en page et Style appliqués en direct depuis le dialogue (#1609)', () => {
  it('Mise en page change la largeur ; Style change l’orientation ; chaque geste s’annule', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monterAtelier()
    await vi.waitFor(() => {
      expect(wrapper.findComponent(DocumentEditor).exists()).toBe(true)
    }, { timeout: 5000, interval: 20 })
    const vm = wrapper.findComponent(DocumentEditor).vm as any
    const ed = vm.editor
    let posFigure = -1
    ed.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === 'figure') posFigure = pos
      return true
    })
    expect(posFigure).toBeGreaterThanOrEqual(0)
    ed.chain().focus().setNodeSelection(posFigure).run()
    await settle(wrapper)

    await wrapper.find('[data-figure-presentation]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(true)
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')

    const figureCourante = () => {
      let trouve: any = null
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') trouve = node
        return true
      })
      return trouve
    }

    // Mise en page : 1/2 applique l'attribut de Figure en direct.
    await wrapper.find('[data-onglet="mise-en-page"]').trigger('click')
    await wrapper.find('[data-presentation-controle="mise-largeur"] [data-presentation-option="half"]').trigger('click')
    await settle(wrapper)
    expect(figureCourante().attrs.width).toBe('half')
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Normale · Gauche · Normal')
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-largeur')).toBe('half')

    // Style : orientation, largeur des barres, nom source et échelle 0–100 % (unité « % »).
    await wrapper.find('[data-onglet="style"]').trigger('click')
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Colonnes · Moyennes · Indicateur')
    await wrapper.find('[data-presentation-controle="style-orientation"] [data-presentation-option="lignes"]').trigger('click')
    await settle(wrapper)
    expect((figureCourante().attrs.spec as CahierFigureSpec).bars!.orientation).toBe('lignes')
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Lignes · Moyennes · Indicateur')

    await wrapper.find('[data-presentation-ligne="style-nom-source"]').trigger('click')
    await wrapper.find('[data-presentation-controle="style-nom-source"] [data-presentation-option="territoire"]').trigger('click')
    await settle(wrapper)
    expect((figureCourante().attrs.spec as CahierFigureSpec).bars!.nameSource).toBe('territoire')
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Lignes · Moyennes · Territoire')

    await wrapper.find('[data-presentation-ligne="style-echelle-pourcent"]').trigger('click')
    await wrapper.find('[data-presentation-controle="style-echelle-pourcent"] [data-presentation-option="echelle-pourcent"]').trigger('click')
    await settle(wrapper)
    expect((figureCourante().attrs.spec as CahierFigureSpec).bars!.percentScale).toBe(true)
    expect(wrapper.find('[data-presentation-apercu] .cahier-barres').attributes('data-echelle-pourcent')).toBe('')
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Échelle 100 %')

    // Chaque geste est un pas d'historique.
    ed.commands.undo()
    await settle(wrapper)
    expect((figureCourante().attrs.spec as CahierFigureSpec).bars!.percentScale).toBe(false)
    ed.commands.undo()
    await settle(wrapper)
    expect((figureCourante().attrs.spec as CahierFigureSpec).bars!.nameSource).toBe('cellule')
    ed.commands.undo()
    await settle(wrapper)
    expect((figureCourante().attrs.spec as CahierFigureSpec).bars!.orientation).toBe('colonnes')
    ed.commands.undo()
    await settle(wrapper)
    expect(figureCourante().attrs.width).toBe('full')
  })
})
