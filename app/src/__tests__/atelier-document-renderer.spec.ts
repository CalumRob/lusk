import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { cellKey, type CellRef } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { margesAlignementFigure, type CahierDocument } from '@/cahier/document'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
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
    display: { },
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
      props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: document(), reference, cohorts, discovery: [], loading: false, erreur: null },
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

describe('margesAlignementFigure — loi unique page/lecteur/toile (#1666 revue)', () => {
  it('la table des marges par alignement', () => {
    expect(margesAlignementFigure('left')).toEqual({ marginLeft: '0', marginRight: 'auto' })
    expect(margesAlignementFigure('center')).toEqual({ marginLeft: 'auto', marginRight: 'auto' })
    expect(margesAlignementFigure('right')).toEqual({ marginLeft: 'auto', marginRight: '0' })
  })

  it('le style rendu du lecteur reste octet pour octet celui d’avant la factorisation', async () => {
    const specStyle: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'x', coordinates: {} }, y: { resource: 'y', coordinates: {} } },
      display: {}, texts: {},
    }
    const referenceStyle: Territoire[] = [
      { territoire: 'a', type: 'commune', nom: 'A', departement: null, epci: null },
    ]
    const attendus: Record<string, string> = {
      left: 'max-width: 50%; margin-left: 0px; margin-right: auto; min-height: 520px; width: 100%; --cahier-figure-mark-color: var(--cahier-theme-strong); --figure-plot-height: 415px; --figure-axis-y-bottom: 27px;',
      center: 'max-width: 50%; margin-left: auto; margin-right: auto; min-height: 520px; width: 100%; --cahier-figure-mark-color: var(--cahier-theme-strong); --figure-plot-height: 415px; --figure-axis-y-bottom: 27px;',
      right: 'max-width: 50%; margin-left: auto; margin-right: 0px; min-height: 520px; width: 100%; --cahier-figure-mark-color: var(--cahier-theme-strong); --figure-plot-height: 415px; --figure-axis-y-bottom: 27px;',
    }
    for (const [align, styleAttendu] of Object.entries(attendus)) {
      const wrapper = mount(DocumentRenderer, {
        props: {
          conditionsDuCahier: LISTE_CONDITIONS_VIDE,
          document: {
            type: 'doc',
            content: [{
              type: 'figure',
              attrs: { id: 'f1', spec: specStyle, width: 'half', align, height: 'tall' },
              content: [{ type: 'figureTitle', attrs: { auto: true } }],
            }],
          } as any,
          reference: referenceStyle, cohorts: [], discovery: [], loading: false, erreur: null,
        },
      })
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-cahier-figure]').attributes('style'), align).toBe(styleAttendu)
      wrapper.unmount()
    }
  })
})
