import { describe, expect, it } from 'vitest'

import {
  cssString, RÔLE_PAR_NOEUD, textesParDefautDeFigure,
} from '../cahier/figure/defaultTexts'
import type { EtatTextesFigure } from '../cahier/figure/defaultTexts'
import type { FigureModel } from '../cahier/figure/grammar'
import { FIGURE_SANS_SOURCE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT } from '../cahier/content'
import type { CohortSource } from '../atelier/types'

const SOURCE: CohortSource = {
  sourceId: 'bpe', name: 'BPE — INSEE', vintageId: '2026-v1', version: '2026',
}

function modeleAvecSource(sources: readonly CohortSource[] = [SOURCE]): FigureModel {
  return {
    mark: 'point', level: 'commune',
    title: 'Structure par âge', titleGenerated: true, titleVisible: true,
    subtitle: null, subtitleVisible: false, titleAlign: 'gauche', subtitleAlign: 'gauche',
    axes: {
      x: { encoding: 'x', cell: undefined, title: 'Accès', defaultTitle: 'Accès', unit: '', visible: true, generated: false, minimum: 0, maximum: 1 },
      y: { encoding: 'y', cell: undefined, title: 'Âge', defaultTitle: 'Âge', unit: '%', visible: true, generated: false, minimum: 0, maximum: 1 },
    },
    points: [], nonTracees: { count: 0, rows: [] },
    legend: { visible: true, entries: [{ key: 'series', label: 'Communes', marker: 'dot' }] },
    sources: { visible: true, entries: sources },
    emptyText: null,
  } as FigureModel
}

/** Inverse de `cssString`, pour lire les valeurs posées par le node view. */
function decodeCss(value: string): string {
  const nu = value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value
  return nu.replace(/\\A /g, '\n').replace(/\\(["\\;{}<>])/g, '$1')
}

describe('textes par défaut de figure (#1328)', () => {
  it('opère en fonction pure, sans Vue ni Tiptap', () => {
    expect(RÔLE_PAR_NOEUD).toEqual({
      figureTitle: 'title', figureSubtitle: 'subtitle', figureAxisX: 'x',
      figureAxisY: 'y', figureLegend: 'legend', figureSource: 'source',
    })
    const chargement = textesParDefautDeFigure(null, [], { loading: true })
    expect(chargement).toEqual({
      figureTitle: '', figureSubtitle: '', figureAxisX: '', figureAxisY: '',
      figureLegend: '', figureSource: FIGURE_SOURCES_CHARGEMENT_TEXT,
    })
    const vide = textesParDefautDeFigure(modeleAvecSource([]), [], { loading: false })
    expect(vide.figureSource).toBe(FIGURE_SANS_SOURCE_TEXT)
    expect(vide.figureAxisY).toBe('Âge')

    const avecDonnees = textesParDefautDeFigure(modeleAvecSource(), [SOURCE], { loading: false })
    expect(avecDonnees).toEqual({
      figureTitle: 'Structure par âge', figureSubtitle: '', figureAxisX: 'Accès',
      figureAxisY: 'Âge', figureLegend: 'Communes', figureSource: 'BPE — INSEE 2026',
    })

    const ecrit: EtatTextesFigure = {
      loading: false, ecrit: { title: true, y: true, source: true },
    }
    const surcharge = textesParDefautDeFigure(modeleAvecSource(), [SOURCE], ecrit)
    expect(surcharge.figureTitle).toBe('')
    expect(surcharge.figureAxisY).toBe('')
    expect(surcharge.figureSource).toBe('')
    expect(surcharge.figureAxisX).toBe('Accès')
  })

  it('échappe toute chaîne de texte en CSS sans injection (#1328)', () => {
    const valeur = 'A "quote" \\ slash\n</style>;}'
    const css = cssString(valeur)
    expect(css.startsWith('"')).toBe(true)
    expect(css.endsWith('"')).toBe(true)
    expect(css).toContain('\\"quote\\"')
    expect(css).toContain('\\\\')
    expect(css).toContain('\\A ')
    expect(css).toContain('\\</style\\>')
    expect(css).toContain('\\;\\}')
    expect(css).not.toContain('</style>')
    expect(css).not.toContain(';}')
    expect(decodeCss(css)).toBe(valeur)
  })
})

// --- Parité Modifier / Aperçu ------------------------------------------------

const X_CELL = {
  resource: 'aedar_territorial_aggregate',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' },
}
const Y_CELL = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
const DISCOVERY = [
  {
    resource_id: 'aedar_territorial_aggregate', label: 'Accès aux équipements', unit: '',
    allowed_levels: ['commune'],
    cellule: {
      coordinates: [
        { name: 'typequ', values: [{ value: 'D265', label: 'Médecin généraliste' }] },
        { name: 'horizon', values: [{ value: '15', label: '15 min', unit: 'minutes' }] },
        { name: 'mode', values: [{ value: 'bike_lts2', label: 'Vélo LTS2' }] },
        { name: 'statistic', values: [{ value: 'share', label: 'Part' }] },
      ],
      valid_combinations: [{ typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' }],
    },
  },
  {
    resource_id: 'structure_age', label: 'Structure par âge', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [
        { name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: '%' }] },
        { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] },
      ],
      valid_combinations: [{ detail: '65-79', sex: 'F' }],
    },
  },
] as any[]
const REFERENCE = [
  { territoire: '22001', type: 'commune', nom: 'Commune A' },
  { territoire: '22002', type: 'commune', nom: 'Commune B' },
]
const { cellKey } = await import('../atelier/state')
const { figurePourPrereglage } = await import('../cahier/figure/prereglages')
const { extensionsCahier } = await import('../atelier/editorSchema')
const { EditorContent, useEditor } = await import('@tiptap/vue-3')
const { mount } = await import('@vue/test-utils')
const { defineComponent, h, nextTick, provide, ref, watch } = await import('vue')
const { default: DocumentRenderer } = await import('../atelier/DocumentRenderer.vue')

function cohortsAvecSources(sources: CohortSource[]) {
  const cohort = (cell: any, rows: Array<[string, number | null]>) => ({
    key: `${cellKey(cell)}|commune`,
    cell, level: 'commune', availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: 'commune', nom: territory, value, status: 'measured', sources,
    })),
  })
  return [cohort(X_CELL, [['22001', 12], ['22002', 21]]), cohort(Y_CELL, [['22001', 5.1], ['22002', 6.2]])]
}

function figureDocument() {
  const spec = {
    ...figurePourPrereglage('nuage', 'commune'),
    encodings: { x: X_CELL, y: Y_CELL },
    texts: {},
    display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  }
  const attrs = { spec, id: 'fig-parite', width: 'full', align: 'left', height: 'normal' }
  const content = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
    .map((type) => ({ type, attrs: { textAlign: 'left' } }))
  return { doc: { type: 'doc', content: [{ type: 'figure', attrs, content }] } as any }
}

interface ContexteFigure {
  reference: { value: any[] }
  cohorts: { value: any[] }
  discovery: { value: any[] }
  loading: { value: boolean }
  erreur: { value: string | null }
  editable: { value: boolean }
}

function contexteVide(): ContexteFigure {
  return {
    reference: ref<any[]>([]), cohorts: ref<any[]>([]), discovery: ref<any[]>([]),
    loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
  }
}

const VARS: Array<[string, string]> = [
  ['--figure-ph-title', 'figureTitle'],
  ['--figure-ph-subtitle', 'figureSubtitle'],
  ['--figure-ph-axis-x', 'figureAxisX'],
  ['--figure-ph-axis-y', 'figureAxisY'],
  ['--figure-ph-legend', 'figureLegend'],
  ['--figure-ph-source', 'figureSource'],
]

async function place(
  context: ContexteFigure,
  state: 'loading' | 'empty' | 'data',
  sources: readonly CohortSource[] = [SOURCE],
) {
  if (state === 'loading') {
    context.loading.value = true
  } else {
    context.reference.value = REFERENCE
    context.discovery.value = DISCOVERY
    context.cohorts.value = cohortsAvecSources(state === 'empty' ? [] : [...sources])
  }
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 60))
}

async function monteNodeView(doc: any, context: ContexteFigure) {
  let editor: any = null
  const Harnais = defineComponent({
    setup() {
      provide('cahierFigureContext', context)
      const ed = useEditor({ extensions: extensionsCahier(), content: { type: 'doc', content: [{ type: 'paragraph' }] } })
      watch(ed, (value) => { editor = value }, { immediate: true })
      return () => (ed.value ? h(EditorContent, { editor: ed.value }) : null)
    },
  })
  const wrapper = mount(Harnais, { attachTo: document.body })
  await nextTick(); await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 60))
  editor.commands.insertContent(doc.content[0])
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 60))
  return {
    wrapper,
    figure: () => wrapper.element.querySelector('[data-cahier-figure]') as HTMLElement | null,
  }
}

describe('parité des textes Modifier / Aperçu (#1328)', () => {
  for (const state of ['loading', 'empty', 'data'] as const) {
    it(`donne les mêmes défauts pour ${state}`, async () => {
      const { doc } = figureDocument()
      const ctx = contexteVide()
      const nodeView = await monteNodeView(doc, ctx)
      const rendu = mount(DocumentRenderer, {
        props: { document: doc, reference: [], cohorts: [], discovery: [], loading: false, erreur: null },
      })
      await place(ctx, state)
      // L'Aperçu lit le même contexte réactif.
      rendu.setProps({
        reference: ctx.reference.value as any, cohorts: ctx.cohorts.value as any, discovery: ctx.discovery.value as any,
        loading: ctx.loading.value,
      })
      await nextTick()

      const figure = nodeView.figure()!
      const style = figure.style
      const apercu = new Map(
        rendu.findAll('[data-figure-text]').map((el) => [el.attributes('data-figure-text'), el.attributes('data-placeholder') ?? '']),
      )
      for (const [variable, type] of VARS) {
        expect(decodeCss(style.getPropertyValue(variable)), `${state} — ${type}`).toBe(apercu.get(type))
      }
      rendu.unmount()
      nodeView.wrapper.unmount()
    })
  }

  it('rend les caractères spéciaux littéralement, sans casser le style ni injecter de CSS', async () => {
    const special = 'A "quote" \\ slash\n</style>;}'
    const source: CohortSource = { sourceId: 'special', name: special, version: 'v1' }
    const { doc } = figureDocument()
    const ctx = contexteVide()
    const nodeView = await monteNodeView(doc, ctx)
    const rendu = mount(DocumentRenderer, {
      props: { document: doc, reference: [], cohorts: [], discovery: [], loading: false, erreur: null },
    })
    await place(ctx, 'data', [source])
    rendu.setProps({
      reference: REFERENCE as any, cohorts: cohortsAvecSources([source]) as any, discovery: DISCOVERY as any, loading: false,
    })
    await nextTick()

    const attendu = `${special} v1`
    const figure = nodeView.figure()!
    const brut = figure.style.getPropertyValue('--figure-ph-source')
    expect(decodeCss(brut)).toBe(attendu)
    expect(figure.getAttribute('style')).not.toContain('</style>')
    expect(figure.getAttribute('style')).not.toContain(';}')
    expect(figure.style.getPropertyValue('max-width')).toBe('100%')

    const sourceNode = rendu.get('[data-figure-text="figureSource"]')
    expect(sourceNode.attributes('data-placeholder')).toBe(attendu)
    expect(sourceNode.text()).toBe(attendu)
    expect(sourceNode.html()).not.toContain('<style')
    expect(sourceNode.html()).toContain('&lt;/style&gt;')

    rendu.unmount()
    nodeView.wrapper.unmount()
  })
})
