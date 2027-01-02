/**
 * #1608, repointée en #1666 — câblage Atelier : la boîte à outils ouvre
 * l'Éditeur de figure sur la Figure sélectionnée (le dialogue « Présentation »
 * supprimé) ; le brouillon se committe au « Valider », s'annule proprement
 * (CahierDialog) et rend le focus au déclencheur.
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

describe('Atelier — Éditeur de figure depuis la boîte à outils (#1608, #1666)', () => {
  it('« Présentation » ouvre l’Éditeur sur la Figure sélectionnée, committe au Valider et ferme', async () => {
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
    expect(wrapper.find('.cahier-dialog__title').text()).toBe('Ajouter une figure')
    expect(wrapper.find('[data-onglet="type"]').text()).toContain('Nuage de points')
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('Éléments')
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')

    // La toile de l'Éditeur est là, avec la Figure du brouillon.
    expect(wrapper.find('.choix-donnees__canvas').exists()).toBe(true)

    const typesFigure = (): string[] => {
      let types: string[] = []
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') node.forEach((child: any) => types.push(child.type.name))
        return true
      })
      return types
    }
    expect(typesFigure()).toContain('figureTitle')

    // Ouverture de la section Éléments (le brouillon part fermé sur le premier tiroir).
    const enteteElements = wrapper.find('[data-onglet="elements"]')
    if (enteteElements.attributes('aria-expanded') !== 'true') await enteteElements.trigger('click')
    await settle(wrapper)

    // Bascule Titre : seul le brouillon change ; le document garde son titre.
    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('5 / 6 affichés')
    expect(typesFigure()).toContain('figureTitle')

    // « Valider » committe le brouillon dans le document et ferme le dialogue.
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(false)
    expect(typesFigure()).not.toContain('figureTitle')
    expect(document.activeElement).toBe(boutonElement)

    // « Annuler » jette le brouillon : rouvrir, rétablir le titre, annuler — le document garde l'absence.
    await wrapper.find('[data-figure-presentation]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(true)
    const entete2 = wrapper.find('[data-onglet="elements"]')
    if (entete2.attributes('aria-expanded') !== 'true') await entete2.trigger('click')
    await settle(wrapper)
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('5 / 6 affichés')
    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Annuler')!.trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(false)
    expect(typesFigure()).not.toContain('figureTitle')

    // Échap (cancel natif de CahierDialog) referme aussi et rend le focus.
    await wrapper.find('[data-figure-presentation]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(true)
    await wrapper.find('dialog.atelier-dialog-figure').trigger('cancel')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(false)
    expect(document.activeElement).toBe(boutonElement)
  })

  it('Couleurs : la section de l’Éditeur committe la couleur de la figure au Valider dans l’Atelier (#1610, #1666)', async () => {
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
    await wrapper.find('[data-onglet="colour"]').trigger('click')
    await settle(wrapper)
    expect(wrapper.find('[data-onglet="colour"]').text()).toContain('Couleurs')
    expect(wrapper.text()).toContain('Couleur de la figure — Par défaut')

    const hex = valeurAtome('mobilite', 'pale')!
    const bloc = wrapper.find('[data-couleurs-reglages="mark"]')
    const pastille = bloc.find(`[data-preset-color="${hex}"]`)
    expect(pastille.exists()).toBe(true)
    await pastille.trigger('click')
    await settle(wrapper)

    // Brouillon seul : le document ne porte pas encore la couleur.
    let specCourante: CahierFigureSpec | null = null
    const lireSpec = (): CahierFigureSpec | null => {
      specCourante = null
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') specCourante = node.attrs.spec
        return true
      })
      return specCourante as CahierFigureSpec | null
    }
    expect(lireSpec()!.colours?.mark).toBeUndefined()
    expect(wrapper.text()).toContain(`Couleur de la figure — ${hex.toUpperCase()}`)

    // « Valider » committe : le nœud de Figure du document et la Figure de l'éditeur portent la couleur.
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle(wrapper)
    expect(wrapper.find('dialog.atelier-dialog-figure').exists()).toBe(false)
    expect(lireSpec()!.colours?.mark).toBe(hex)
    expect(wrapper.find('.cahier-editor [data-cahier-figure]').attributes('style')).toContain(hex)

    // Une seule transaction : annuler revient à la couleur précédente.
    ed.commands.undo()
    await settle(wrapper)
    expect(lireSpec()!.colours?.mark).toBeUndefined()
    expect(wrapper.find('.cahier-editor [data-cahier-figure]').attributes('style')).not.toContain(hex)
  })
})
