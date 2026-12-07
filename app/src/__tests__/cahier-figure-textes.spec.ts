import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

import { documentInvalidPath } from '../cahier/document'
import { figureTextContentFromSpec, upgradeV3FigureNodes } from '../cahier/conversion'
import { POLICES_DECLAREES } from '../cahier/fonts'

const FIGURE_SPEC = {
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  texts: {},
}

describe('figure textes dans le document (#1325)', () => {
  it('accepte une figure avec les 6 noeuds de texte', () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-1' },
        content: [
          { type: 'figureTitle', content: [{ type: 'text', text: 'Titre' }] },
          { type: 'figureSubtitle' },
          { type: 'figureAxisX' },
          { type: 'figureAxisY' },
          { type: 'figureLegend' },
          { type: 'figureSource', content: [{ type: 'text', text: 'Source' }] },
        ],
      }],
    }
    expect(documentInvalidPath(doc)).toBeNull()
  })

  it('refuse une figure dont le contenu texte est incomplet', () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, id: 'fig-1' },
        content: [{ type: 'figureTitle' }],
      }],
    }
    expect(documentInvalidPath(doc)).not.toBeNull()
  })

  it('convertit les textes du spec en noeuds de contenu', () => {
    const nodes = figureTextContentFromSpec({
      ...FIGURE_SPEC,
      texts: { title: 'Mon titre', subtitle: 'Sous', x: 'X', y: 'Y', legend: 'L', source: 'S' },
      alignments: { title: 'centre' },
    })
    expect(nodes.map((n) => n.type)).toEqual(['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource'])
    expect((nodes[0] as any).content[0].text).toBe('Mon titre')
    expect((nodes[0] as any).attrs?.textAlign).toBe('center')
    expect((nodes[5] as any).content[0].text).toBe('S')
  })

  it("ne dispatche aucune transaction quand une figure reçoit ses données (#1325)", async () => {
    const { EditorContent, useEditor } = await import('@tiptap/vue-3')
    const { mount } = await import('@vue/test-utils')
    const { defineComponent, h, nextTick, provide, ref, watch } = await import('vue')
    const { extensionsCahier } = await import('../atelier/editorSchema')
    const { cellKey } = await import('../atelier/state')

    const xCell = {
      resource: 'aedar_territorial_aggregate',
      coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' },
    }
    const yCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
    const discovery = [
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
    const source = { sourceId: 'bpe', name: 'BPE — INSEE', vintageId: '2026-v1', version: '2026' }
    const cohort = (cell: any, rows: Array<[string, number | null]>) => ({
      key: `${cellKey(cell)}|commune`,
      cell,
      level: 'commune',
      availability: { status: 'available' },
      values: rows.map(([territory, value]) => ({ territory, type: 'commune', nom: territory, value, status: 'measured', sources: [source] })),
    })
    const reference = [
      { territoire: '22001', type: 'commune', nom: 'Commune A' },
      { territoire: '22002', type: 'commune', nom: 'Commune B' },
    ]
    const cohorts = [
      cohort(xCell, [['22001', 12], ['22002', 21]]),
      cohort(yCell, [['22001', 5.1], ['22002', 6.2]]),
    ]

    const spec: any = { ...(await import('../cahier/figure/prereglages')).figurePourPrereglage('nuage', 'commune'), encodings: { x: xCell, y: yCell } }

    const context = {
      reference: ref<any[]>([]),
      cohorts: ref<any[]>([]),
      discovery: ref<any[]>([]),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    let editor: any = null
    const Harnais = defineComponent({
      setup() {
        provide('cahierFigureContext', context)
        const ed = useEditor({
          extensions: extensionsCahier(),
          content: { type: 'doc', content: [{ type: 'paragraph' }] },
        })
        watch(ed, (value) => { editor = value }, { immediate: true })
        return () => (ed.value ? h(EditorContent, { editor: ed.value }) : null)
      },
    })
    const wrapper = mount(Harnais, { attachTo: document.body })
    try {
      await nextTick(); await nextTick()
      expect(editor).not.toBeNull()
      let transactions = 0
      editor.on('transaction', () => { transactions += 1 })

      // Insertion, as « Insérer une figure » does: the id belongs to the insertion.
      editor.commands.insertContent({
        type: 'figure',
        attrs: { spec, id: 'fig-freeze', width: 'full', align: 'left', height: 'normal' },
        content: [
          { type: 'figureTitle', attrs: { textAlign: 'left' } },
          { type: 'figureSubtitle', attrs: { textAlign: 'left' } },
          { type: 'figureAxisX', attrs: { textAlign: 'left' } },
          { type: 'figureAxisY', attrs: { textAlign: 'left' } },
          { type: 'figureLegend', attrs: { textAlign: 'left' } },
          { type: 'figureSource', attrs: { textAlign: 'left' } },
        ],
      })
      await nextTick()
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(document.querySelector('[data-cahier-figure]')).not.toBeNull()

      // Data arrives after selection: the node view re-renders, nothing is written back.
      const settle = transactions
      context.reference.value = reference
      context.discovery.value = discovery
      context.cohorts.value = cohorts
      await nextTick()
      await new Promise((resolve) => setTimeout(resolve, 120))

      expect(transactions - settle).toBeLessThanOrEqual(1)
      expect(document.querySelector('figure')!.getAttribute('style')).toContain('--figure-ph-title')

      // Defaults live in the stylesheet, never in the document.
      const figure = (editor.getJSON().content as any[]).find((node) => node.type === 'figure')
      expect(figure).toBeTruthy()
      for (const text of figure.content) expect(text.content ?? []).toEqual([])
      expect(figure.attrs.id).toBe('fig-freeze')
    } finally {
      wrapper.unmount()
    }
  })

  it('upgrade une figure v3 sans contenu', () => {
    const doc = { type: 'doc', content: [{ type: 'figure', attrs: { spec: { ...FIGURE_SPEC, texts: { title: 'Ancien' } }, id: 'fig-1' } }] } as any
    const upgraded = upgradeV3FigureNodes(doc)
    const fig = (upgraded.content as any[])[0]
    expect(fig.content).toHaveLength(6)
    expect(fig.content[0].content[0].text).toBe('Ancien')
  })
})

describe('polices declarees (#1325)', () => {
  it('derive la liste des polices des tokens declares', () => {
    const tokens = fs.readFileSync(path.resolve(__dirname, '../styles/tokens.css'), 'utf8')
    expect(POLICES_DECLAREES.length).toBeGreaterThanOrEqual(3)
    for (const p of POLICES_DECLAREES) {
      expect(tokens).toContain(p.token)
      expect(p.cssValue).toContain(p.token)
      expect(p.label.length).toBeGreaterThan(0)
    }
    // The 3 fonts named by the issue
    expect(POLICES_DECLAREES.map((p) => p.label)).toEqual(['Mozilla Text', 'Fira Code', 'Mozilla Headline'])
  })
})
