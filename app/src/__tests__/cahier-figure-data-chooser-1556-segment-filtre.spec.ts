import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import FiltreEditor from '@/cahier/figure/filtre/FiltreEditor.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { barresVides, ajouterBarre, segmentDe, assurerIdsBarres } from '@/cahier/figure/barres/brouillon'
import { idBarre, sousBarres, cleCibleSegment } from '@/cahier/figure/barres/types'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FiltreSpecData, FiltreConditionEntree } from '@/cahier/figure/core/filtre'

const mounted: Array<ReturnType<typeof mount>> = []

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.unstubAllGlobals()
})

const cell: FigureCell = { resource: 'densite', coordinates: {} }
const discovery = [
  { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km2', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} as Record<string, string> } },
] as unknown as FigureDiscoveryResource[]
const territoire = { territoire: 'FR', type: 'pays', nom: 'France', departement: null, epci: null }

function filtreInvalide(): FiltreSpecData {
  const node: FiltreConditionEntree = { source: { kind: 'cellule', cellule: cell, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } }
  return { conditions: { A: node }, expression: '(A', auto: false }
}

function specBarres(): CahierFigureSpec {
  const bars = assurerIdsBarres(ajouterBarre(barresVides(), segmentDe(cell)))
  return { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars }
}

function mountChooser(props: Record<string, unknown> = {}) {
  const w = mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      prereglages: FIGURE_PREREGLAGES,
      reference: [],
      territoire: territoire as never,
      ...props,
    },
    attachTo: document.body,
  })
  mounted.push(w)
  return w
}

async function cliquerPrereglage(wrapper: ReturnType<typeof mount>, label: string) {
  const btn = wrapper.findAll('button').find((b) => b.text().trim() === label)
  expect(btn, `préréglage ${label}`).toBeTruthy()
  await btn!.trigger('click')
}

describe('DataChooser #1556 - validité filtre segment appartient au panneau Barres', () => {
  it("un filtre de segment invalide en Barres ne bloque pas Valider après bascule vers Nuage", async () => {
    const w = mountChooser({ spec: specBarres() })

    // Ouvrir l'onglet Filtre
    const ongletFiltre = w.findAll('button').find((b) => b.text().includes('Filtre'))
    expect(ongletFiltre, 'onglet Filtre').toBeTruthy()
    await ongletFiltre!.trigger('click')

    // Passer en portée segment en sélectionnant le segment sur la toile
    const bars = specBarres().bars!
    const sous = sousBarres(bars)[0]!
    const barId = idBarre(sous.barre, sous.indexPlat)
    void cleCibleSegment(barId, 0)
    const chart = w.findComponent({ name: 'CahierBarChart' })
    if (chart.exists()) {
      chart.vm.$emit('select-segment', barId, 0)
      await w.vm.$nextTick()
    }

    // Injecter un filtre invalide via le FiltreEditor
    const editor = w.findComponent(FiltreEditor)
    expect(editor.exists()).toBe(true)
    editor.vm.$emit('update:modelValue', filtreInvalide())
    await w.vm.$nextTick()

    // Basculer vers Nuage
    await cliquerPrereglage(w, 'Nuage de points')

    // Valider ne doit pas être bloqué par le filtre de segment Barres
    const btnValider = w.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(btnValider, 'bouton Valider').toBeTruthy()
    expect(btnValider!.attributes('disabled')).toBeUndefined()

    await btnValider!.trigger('click')
    const saves = w.emitted('save')
    expect(saves).toBeTruthy()
    const saved = saves![0]![0] as CahierFigureSpec
    expect(saved.mark).toBe('point')
  })
})
