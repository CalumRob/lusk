import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * L'écrivain unique de figure synchronise les textes/entrées auto (ADR-0058, #1524).
 * Régression : un handler qui ne synchronisait pas avant (removeFigureEncoding)
 * doit laisser les textes auto cohérents avec le spec résultant.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { composeFigure } from '@/cahier/figure/grammar'
import { textesParDefautDeFigure } from '@/cahier/figure/defaultTexts'
import type { Territoire } from '@/payload/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22' },
] as Territoire[]

const discovery = [
  { resource_id: 'ind_x', label: 'Indicateur X', unit: '%', theme_id: 'economie', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'ind_y', label: 'Indicateur Y', unit: 'hab.', theme_id: 'demo', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
] as any

const cellX = { resource: 'ind_x', coordinates: {} }
const cellY = { resource: 'ind_y', coordinates: {} }

const montages: Array<{ unmount: () => void }> = []
afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

async function attendreTicks(): Promise<void> {
  for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
}

describe('écrivain unique — sync des textes auto', () => {
  it('removeFigureEncoding resynchronise les textes auto (axe Y devenu obsolète)', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: { x: cellX, y: cellY },
      display: displayedByDefault(),
      texts: {},
    }
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { id: 'fig-sync', spec, width: 'full', align: 'left', height: 'normal' },
        content: [
          { type: 'figureTitle', attrs: { auto: true }, content: [{ type: 'text', text: 'STALE TITLE' }] },
          { type: 'figureSubtitle', attrs: { auto: true } },
          { type: 'figureAxisX', attrs: { auto: true }, content: [{ type: 'text', text: 'STALE X' }] },
          { type: 'figureAxisY', attrs: { auto: true }, content: [{ type: 'text', text: 'STALE Y' }] },
          { type: 'figureLegend', attrs: { auto: true } },
          { type: 'figureSource', attrs: { auto: true } },
        ],
      }],
    }
    const ctx = {
      reference: ref<any>(reference),
      cohorts: ref<any[]>([]),
      discovery: ref<any>(discovery),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    const docRef = ref(doc as any)
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { docRef } },
      template: '<DocumentEditor ref="ed" :model-value="docRef" :editable="true" @update:modelValue="docRef = $event" />',
    })
    const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
    montages.push(wrapper)
    await attendreTicks()

    const edVm = wrapper.findComponent(DocumentEditor).vm as any
    const ed = edVm.editor
    let posFigure = -1
    ed.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === 'figure') posFigure = pos
      return true
    })
    expect(posFigure).toBeGreaterThanOrEqual(0)
    ed.chain().focus().setNodeSelection(posFigure).run()
    await flushPromises()

    // removeFigureEncoding ne synchronisait pas avant ce correctif.
    edVm.toolbarActions.removeFigureEncoding('y')
    await attendreTicks()

    let specApres: CahierFigureSpec | undefined
    let axeYTexte = ''
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'figure') specApres = node.attrs.spec as CahierFigureSpec
      if (node.type.name === 'figureAxisY') axeYTexte = node.textContent
      return true
    })

    expect(specApres?.encodings.y).toBeUndefined()
    // Le texte auto de l'axe Y doit avoir été resynchronisé (plus le stale).
    expect(axeYTexte).not.toBe('STALE Y')

    const model = composeFigure({ spec: resoudreSpecFigure(specApres!, LISTE_CONDITIONS_VIDE), reference, cohorts: [], discovery })
    const defauts = textesParDefautDeFigure(model, (model?.sources?.entries ?? []) as any, { loading: false, ecrit: {} })
    expect(axeYTexte).toBe((defauts as Record<string, string | undefined>).y ?? '')
  })
})
