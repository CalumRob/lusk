import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { cellKey, type CellRef } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import type { CahierDocument } from '@/cahier/document'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

const xCell: CellRef = { resource: 'x', coordinates: {} }
const yCell: CellRef = { resource: 'y', coordinates: {} }
const colourCell: CellRef = { resource: 'couleur', coordinates: {} }

function cohort(cell: CellRef, values: Record<string, number>): AdmittedCohort {
  const key = `${cellKey(cell)}|commune`
  return {
    key,
    cell,
    level: 'commune',
    availability: { status: 'available' },
    values: Object.entries(values).map(([territory, value]) => ({
      territory,
      type: 'commune',
      nom: territory,
      value,
      status: 'measured',
      sources: [],
    })),
  }
}

function figureSpec(): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: xCell, y: yCell, colour: colourCell },
    display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
    texts: {},
    colours: {
      scale: {
        preset: 'personnalise',
        mode: 'classes',
        classes: 5,
        colors: ['#ffffff', '#000000'],
      },
    },
  }
}

const figureTexts = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
  .map((type) => ({ type, attrs: { auto: true } }))

function document(): CahierDocument {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: { id: 'f1', spec: figureSpec() },
      content: figureTexts,
    }],
  }
}

const reference: Territoire[] = [
  { territoire: 'a', type: 'commune', nom: 'A', departement: null, epci: null },
  { territoire: 'b', type: 'commune', nom: 'B', departement: null, epci: null },
]

const ScatterStub = {
  name: 'CahierScatterCloud',
  props: ['points'],
  template: '<div class="scatter-stub" />',
}

describe('DocumentRenderer — échelles de couleur numériques (#1336)', () => {
  it('Aperçu applique la même couleur numérique aux points que la grammaire calcule', async () => {
    const cohorts = [
      cohort(xCell, { a: 0, b: 1 }),
      cohort(yCell, { a: 0, b: 1 }),
      cohort(colourCell, { a: 0, b: 100 }),
    ]
    const wrapper = mount(DocumentRenderer, {
      props: { document: document(), reference, cohorts, discovery: [], loading: false, erreur: null },
      global: { stubs: { CahierScatterCloud: ScatterStub } },
    })
    await wrapper.vm.$nextTick()

    const scatter = wrapper.findComponent(ScatterStub)
    expect(scatter.exists()).toBe(true)
    const points = scatter.props('points') as Array<{ key: string; fill?: string }>
    // En classes, chaque point porte la couleur de sa classe ; mélange OKLab (DESIGN.md §2).
    expect(points.map((point) => point.fill).sort()).toEqual(['#030303', '#dedede'])
  })
})

describe('DocumentRenderer — cohorte entière, aucun groupe de comparaison (#1465)', () => {
  it('un ancien contexte de comparaison ne restreint plus les lignes ; le focal reste surligné', async () => {
    const ref4: Territoire[] = [
      { territoire: 'a', type: 'commune', nom: 'A', departement: '22', epci: 'x' },
      { territoire: 'b', type: 'commune', nom: 'B', departement: '22', epci: 'x' },
      { territoire: 'c', type: 'commune', nom: 'C', departement: '29', epci: 'y' },
      { territoire: 'd', type: 'commune', nom: 'D', departement: '29', epci: 'y' },
    ] as Territoire[]
    const cohorts = [
      cohort(xCell, { a: 1, b: 2, c: 3, d: 4 }),
      cohort(yCell, { a: 1, b: 2, c: 3, d: 4 }),
      cohort(colourCell, { a: 1, b: 2, c: 3, d: 4 }),
    ]
    const wrapper = mount(DocumentRenderer, {
      props: {
        document: document(), reference: ref4, cohorts, discovery: [], loading: false, erreur: null,
        territoire: ref4[0]!,
        // Ancien contexte de page : l’EPCI x ne doit plus restreindre les lignes (#1465).
        comparaisonMembres: [{ territory_type: 'epci', territory_id: 'x' }],
      } as any,
      global: { stubs: { CahierScatterCloud: ScatterStub } },
    })
    await wrapper.vm.$nextTick()
    const scatter = wrapper.findComponent(ScatterStub)
    expect(scatter.exists()).toBe(true)
    const points = scatter.props('points') as Array<{ key: string; isFocal?: boolean }>
    expect(points.map((point) => point.key).sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(points.filter((point) => point.isFocal).map((point) => point.key)).toEqual(['a'])
  })
})
