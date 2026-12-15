/**
 * Dupliquer une figure (#1448) : copie profonde insérée juste après
 * l'original, qui devient la sélection — spec entière (encodages, couleurs,
 * repères, affichage, textes avec leurs drapeaux `auto`, toile de Barres et
 * filtre de population), identités régénérées comme à l'insertion, une seule
 * transaction pour annuler/rétablir, bouton seulement en édition d'une Figure.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => null,
  recolourFigure: () => null,
  cellulesLiees: () => [],
}))

import DocumentEditor from '../atelier/DocumentEditor.vue'
import EditorToolbar from '@/atelier/EditorToolbar.vue'
import { dupliquerFigureJson } from '../atelier/figureDuplication'
import { documentInvalidPath } from '@/cahier/document'

const cell = (resource: string) => ({ resource, coordinates: {} })

const filtre = {
  conditions: {
    A: { source: { kind: 'cellule' as const, cellule: cell('population'), niveau: 'commune' as const }, condition: { kind: 'au-moins' as const, valeur: 20_000 } },
    B: { source: { kind: 'reference' as const, attribut: 'classe-densite', niveau: 'commune' as const }, condition: { kind: 'dans' as const, valeurs: ['7', '1'] } },
  },
  expression: 'A ET B',
  auto: false,
}

const SPEC_NUAGE = {
  prereglage: 'nuage', mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: { x: cell('ind_x'), y: cell('ind_y'), size: cell('ind_size'), colour: cell('ind_colour') },
  display: { title: true, subtitle: true, axisTitles: false, legend: true, sources: false },
  texts: { title: 'Titre écrit', subtitle: 'Sous-titre écrit' },
  alignments: { title: 'centre' },
  colours: {
    mark: '#112233',
    categories: { 'Catégorie 1': '#445566' },
    scale: { preset: 'chaine', kind: 'sequentielle', mode: 'continu', classes: 5, colors: ['#111111', '#eeeeee'] },
  },
  reperes: {
    x: { value: 10, axis: 'x', label: 'Seuil X' },
    y: { cellule: cell('ind_y'), axis: 'y', label: 'Seuil Y' },
  },
  filtre,
}

const SPEC_BARRES = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  texts: { title: 'Barres écrites' },
  colours: { categories: { cle_alpha: '#aabbcc' } },
  bars: {
    bars: [
      {
        id: 'groupe-alpha',
        barres: [{
          id: 'barre-alpha',
          segments: [
            { cell: cell('population'), territory: { kind: 'cahier' } },
            { cell: cell('ind_x'), territory: { kind: 'fixed', type: 'region', id: '53' } },
          ],
        }],
      },
      {
        id: 'groupe-beta',
        barres: [{
          id: 'barre-beta',
          segments: [{ cell: cell('ind_y'), territory: { kind: 'cahier' } }],
        }],
      },
    ],
    orientation: 'lignes', sort: 'descendant', percentScale: true,
    nameSource: 'territoire', colourSource: 'cellule',
    labels: { 'barre-alpha': 'Nom écrit alpha' },
    barWidth: 'large',
    reperes: { x: { value: 42, axis: 'x', label: 'Repère barres' } },
  },
  filtre,
}

const SPEC_COURBE = {
  prereglage: 'courbe', mark: 'line',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  texts: { title: 'Courbe écrite' },
  colours: { categories: { cle_acces: '#aabbcc' } },
  courbe: {
    axe: 'horizon',
    series: [
      { id: 'serie-alpha', cell: cell('acces'), territory: { kind: 'cahier' }, demiTeinte: true },
      { id: 'serie-beta', cell: cell('acces'), territory: { kind: 'fixed', type: 'region', id: '53' } },
      { id: 'serie-pop', cell: cell('acces'), territory: { kind: 'population', level: 'epci' } },
    ],
    nameSource: 'cellule', colourSource: 'cellule',
    labels: { 'serie-alpha': 'Nom écrit alpha' },
    inclineLabels: true,
    reperes: { y: { value: 42, axis: 'y', label: 'Repère courbe' } },
  },
  filtre,
}

const textesRiches = () => [
  {
    type: 'figureTitle', attrs: { auto: false, textAlign: 'center' },
    content: [
      { type: 'text', text: 'Titre ', marks: [{ type: 'bold' }] },
      { type: 'text', text: 'écrit' },
    ],
  },
  { type: 'figureSubtitle', attrs: { auto: true }, content: [{ type: 'text', text: 'Sous-titre auto' }] },
  { type: 'figureAxisX', attrs: { auto: false }, content: [{ type: 'text', text: 'Mon axe X' }] },
  { type: 'figureAxisY', attrs: { auto: true } },
  {
    type: 'figureLegend', attrs: { auto: false },
    content: [
      { type: 'text', text: 'Légende écrite' },
      { type: 'figureLegendEntry', attrs: { key: 'cle_alpha', auto: false }, content: [{ type: 'text', text: 'Entrée écrite' }] },
    ],
  },
  { type: 'figureSource', attrs: { auto: true }, content: [{ type: 'text', text: 'Sources : X' }] },
]

const figure = (spec: unknown, id: string, extraAttrs: Record<string, unknown> = {}) => ({
  type: 'figure',
  attrs: { spec, width: 'two-thirds', align: 'center', height: 'tall', id, ...extraAttrs },
  content: textesRiches(),
})
const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
const dansTableau = (fig: unknown) => ({
  type: 'table',
  content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: {}, content: [fig] }] }],
})

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

const montages: Array<{ unmount: () => void }> = []
afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

async function monter(content: unknown[]) {
  const ctx = { reference: ref<any>([]), cohorts: ref<any[]>([]), discovery: ref<any>([]), loading: ref(false), erreur: ref<string | null>(null), editable: ref(true) }
  const doc = ref({ type: 'doc', content } as any)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
  montages.push(wrapper)
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  const figures = () => {
    const out: { node: any; pos: number }[] = []
    ed.state.doc.descendants((node: any, pos: number) => { if (node.type.name === 'figure') { out.push({ node, pos }); return false } return true })
    return out
  }
  const selectionner = (index: number) => ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, figures()[index]!.pos)))
  const dupliquer = () => vm.toolbarActions.duplicateFigure()
  return { wrapper, vm, ed, figures, selectionner, dupliquer, doc }
}

describe('Dupliquer une figure de Nuage (#1448)', () => {
  it('insère une copie profonde juste après l’original, qui devient la sélection', async () => {
    const { vm, ed, figures, selectionner, dupliquer, doc } = await monter([
      paragraphe('Avant'),
      figure(SPEC_NUAGE, 'fig-n'),
      paragraphe('Après'),
    ])
    const avant = JSON.parse(JSON.stringify(figures()[0]!.node.toJSON()))
    selectionner(0)
    dupliquer()
    await settle()

    expect(figures()).toHaveLength(2)
    // Immédiatement après l'original, avant le paragraphe suivant.
    expect((doc.value.content as any[]).map((n) => n.type)).toEqual(['paragraph', 'figure', 'figure', 'paragraph'])
    const [originale, copie] = figures()
    expect(originale!.node.attrs.id).toBe('fig-n')
    expect(typeof copie!.node.attrs.id).toBe('string')
    expect(copie!.node.attrs.id).not.toBe('fig-n')
    expect(copie!.node.attrs.id).toBeTruthy()

    // Spec profonde égale, aucun partage par référence.
    expect(copie!.node.attrs.spec).toEqual(originale!.node.attrs.spec)
    expect(copie!.node.attrs.spec).not.toBe(originale!.node.attrs.spec)
    expect(copie!.node.attrs.spec.filtre).not.toBe(originale!.node.attrs.spec.filtre)
    expect(copie!.node.attrs.spec.filtre.conditions.A).not.toBe(originale!.node.attrs.spec.filtre.conditions.A)
    expect(copie!.node.attrs.spec.encodings.x).not.toBe(originale!.node.attrs.spec.encodings.x)
    expect(copie!.node.attrs.spec.colours).not.toBe(originale!.node.attrs.spec.colours)
    expect(copie!.node.attrs.spec.reperes.x).not.toBe(originale!.node.attrs.spec.reperes.x)
    expect(copie!.node.attrs.spec.texts).not.toBe(originale!.node.attrs.spec.texts)
    expect(copie!.node.attrs.spec.filtre).toEqual(filtre)

    // Nœud entier égal à l'original, sauf l'id régénéré.
    const copieJson = JSON.parse(JSON.stringify(copie!.node.toJSON()))
    copieJson.attrs.id = 'fig-n'
    expect(copieJson).toEqual(avant)

    // Textes enfants recopiés, drapeaux `auto` intacts (rien n'est figé par l'insertion).
    const enfantsCopie = Array.from({ length: copie!.node.childCount }, (_v, i) => copie!.node.child(i))
    const autosCopie = enfantsCopie.map((enfant: any) => enfant.attrs.auto)
    expect(autosCopie).toEqual([false, true, false, true, false, true])
    expect(enfantsCopie[0]!.textContent).toBe('Titre écrit')
    expect(enfantsCopie[3]!.textContent).toBe('')

    // La copie est sélectionnée.
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.attrs.id).toBe(copie!.node.attrs.id)
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(vm.toolbarState.figureAttrs.id).toBe(copie!.node.attrs.id)

    // Le document émis reste conforme au schéma fermé.
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect((doc.value.content as any[])[2].attrs.spec.filtre).toEqual(filtre)
  })

  it('éditer la copie (filtre, encodage, texte) ne touche jamais l’original', async () => {
    const { vm, ed, figures, selectionner, dupliquer } = await monter([figure(SPEC_NUAGE, 'fig-n')])
    const avant = JSON.parse(JSON.stringify(figures()[0]!.node.toJSON()))
    selectionner(0)
    dupliquer()
    await settle()
    // La copie est sélectionnée : toutes les actions ci-dessous la visent.

    vm.toolbarActions.setFigureDisplay('legend', false)
    await settle()
    vm.toolbarActions.removeFigureFilter()
    await settle()
    vm.toolbarActions.removeFigureEncoding('size')
    await settle()
    vm.toolbarActions.setFigureMarkColor('#445566')
    await settle()

    // Édition du texte du titre de la copie.
    const copie = () => figures()[1]!
    const titre = copie().node.content.firstChild
    const posTexte = copie().pos + 2 + titre.content.size
    ed.view.dispatch(ed.state.tr.insertText(' modifié', posTexte, posTexte))
    await settle()

    expect(copie().node.attrs.spec.display.legend).toBe(false)
    expect(copie().node.attrs.spec.filtre).toBeUndefined()
    expect(copie().node.attrs.spec.encodings.size).toBeUndefined()
    expect(copie().node.attrs.spec.colours.mark).toBe('#445566')
    expect(copie().node.content.firstChild.textContent).toBe('Titre écrit modifié')

    // L'original est inchangé, au caractère près.
    expect(JSON.parse(JSON.stringify(figures()[0]!.node.toJSON()))).toEqual(avant)
    expect(figures()[0]!.node.attrs.spec.filtre).toEqual(filtre)
    expect(figures()[0]!.node.attrs.spec.encodings.size).toBeDefined()
  })

  it('un seul annuler retire la copie, rétablir la ramène avec le même id', async () => {
    const { ed, figures, selectionner, dupliquer } = await monter([figure(SPEC_NUAGE, 'fig-n')])
    selectionner(0)
    dupliquer()
    await settle()
    expect(figures()).toHaveLength(2)
    const idCopie = figures()[1]!.node.attrs.id

    ed.chain().focus().undo().run()
    await settle()
    expect(figures()).toHaveLength(1)
    expect(figures()[0]!.node.attrs.id).toBe('fig-n')
    expect(ed.can().redo()).toBe(true)

    ed.chain().focus().redo().run()
    await settle()
    expect(figures()).toHaveLength(2)
    expect(figures()[1]!.node.attrs.id).toBe(idCopie)
  })

  it('sans Figure sélectionnée, Dupliquer ne fait rien', async () => {
    const { vm, ed, figures, selectionner, dupliquer } = await monter([
      paragraphe('Avant'),
      figure(SPEC_NUAGE, 'fig-n'),
    ])
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1)))
    await settle()
    expect(vm.toolbarState.isFigure).toBe(false)
    dupliquer()
    await settle()
    expect(figures()).toHaveLength(1)

    selectionner(0)
    expect(vm.toolbarState.isFigure).toBe(true)
  })

  it('une Figure dans une cellule de Tableau se duplique dans la même cellule, juste après', async () => {
    const { ed, figures, selectionner, dupliquer, doc } = await monter([dansTableau(figure(SPEC_NUAGE, 'fig-cell'))])
    selectionner(0)
    dupliquer()
    await settle()
    expect(figures()).toHaveLength(2)
    const cellule = (doc.value.content as any[])[0].content[0].content[0]
    expect(cellule.content).toHaveLength(2)
    expect(cellule.content[0].attrs.id).toBe('fig-cell')
    expect(cellule.content[1].attrs.id).not.toBe('fig-cell')
    expect((ed.state.selection as NodeSelection).node.attrs.id).toBe(cellule.content[1].attrs.id)
  })

  it('le document dupliqué se recharge tel quel (filtre compris) dans un éditeur neuf', async () => {
    const premier = await monter([figure(SPEC_NUAGE, 'fig-n')])
    premier.selectionner(0)
    premier.dupliquer()
    await settle()
    const sauvegarde = JSON.parse(JSON.stringify(premier.doc.value))
    expect(documentInvalidPath(sauvegarde)).toBeNull()

    const second = await monter(sauvegarde.content)
    expect(second.figures()).toHaveLength(2)
    const [premiere, deuxieme] = second.figures()
    expect(premiere!.node.attrs.id).toBe('fig-n')
    expect(deuxieme!.node.attrs.id).not.toBe('fig-n')
    expect(premiere!.node.attrs.spec.filtre).toEqual(filtre)
    expect(deuxieme!.node.attrs.spec.filtre).toEqual(filtre)
  })
})

describe('Dupliquer une figure de Barres (#1448)', () => {
  it('copie la toile entière (barres, libellés, repère, options) sauf l’id de figure', async () => {
    const { figures, selectionner, dupliquer, doc } = await monter([figure(SPEC_BARRES, 'fig-b')])
    const avant = JSON.parse(JSON.stringify(figures()[0]!.node.toJSON()))
    selectionner(0)
    dupliquer()
    await settle()

    expect(figures()).toHaveLength(2)
    const [originale, copie] = figures()
    expect(copie!.node.attrs.id).not.toBe('fig-b')
    expect(originale!.node.attrs.spec).toEqual(SPEC_BARRES)
    expect(copie!.node.attrs.spec).toEqual(originale!.node.attrs.spec)
    expect(copie!.node.attrs.spec.bars).not.toBe(originale!.node.attrs.spec.bars)
    expect(copie!.node.attrs.spec.bars.bars[0].barres[0].segments[0]).not.toBe(originale!.node.attrs.spec.bars.bars[0].barres[0].segments[0])
    expect(copie!.node.attrs.spec.bars.labels).toEqual({ 'barre-alpha': 'Nom écrit alpha' })
    expect(copie!.node.attrs.spec.bars.labels).not.toBe(originale!.node.attrs.spec.bars.labels)
    expect(copie!.node.attrs.spec.bars.reperes.x).toEqual({ value: 42, axis: 'x', label: 'Repère barres' })
    expect(copie!.node.attrs.spec.bars.orientation).toBe('lignes')
    expect(copie!.node.attrs.spec.filtre).toEqual(filtre)

    const copieJson = JSON.parse(JSON.stringify(copie!.node.toJSON()))
    copieJson.attrs.id = 'fig-b'
    expect(copieJson).toEqual(avant)
    expect(documentInvalidPath(doc.value)).toBeNull()
  })

  it('un filtre de barre (#1453) est copié profondément, sans partage avec l’original', async () => {
    const specAvecFiltreBarre = {
      ...SPEC_BARRES,
      bars: {
        ...SPEC_BARRES.bars,
        bars: SPEC_BARRES.bars.bars.map((groupe, i) => (i === 0
          ? { ...groupe, barres: groupe.barres.map((barre) => ({ ...barre, filtre })) }
          : groupe)),
      },
    }
    const { figures, selectionner, dupliquer, doc } = await monter([figure(specAvecFiltreBarre, 'fig-b')])
    selectionner(0)
    dupliquer()
    await settle()

    expect(figures()).toHaveLength(2)
    const [originale, copie] = figures()
    const filtreOriginal = originale!.node.attrs.spec.bars.bars[0].barres[0].filtre
    const filtreCopie = copie!.node.attrs.spec.bars.bars[0].barres[0].filtre
    expect(filtreCopie).toEqual(filtre)
    expect(filtreCopie).not.toBe(filtreOriginal)
    expect(filtreCopie.conditions).not.toBe(filtreOriginal.conditions)
    expect(filtreCopie.conditions.A).not.toBe(filtreOriginal.conditions.A)
    expect(copie!.node.attrs.spec.bars.bars[1].barres[0].filtre).toBeUndefined()
    expect(documentInvalidPath(doc.value)).toBeNull()

    // Muter le filtre de barre de la copie ne fuit jamais dans l'original.
    filtreCopie.conditions.A.condition.valeur = 1
    expect(filtreOriginal.conditions.A.condition.valeur).toBe(20_000)
    expect(filtre.conditions.A!.condition).toMatchObject({ valeur: 20_000 })
  })

  it('changer les options de Barres de la copie ne touche pas l’original', async () => {
    const { vm, figures, selectionner, dupliquer } = await monter([figure(SPEC_BARRES, 'fig-b')])
    const avant = JSON.parse(JSON.stringify(figures()[0]!.node.toJSON()))
    selectionner(0)
    dupliquer()
    await settle()

    vm.toolbarActions.setFigureBars({ orientation: 'colonnes', sort: 'manuel' })
    await settle()

    expect(figures()[1]!.node.attrs.spec.bars.orientation).toBe('colonnes')
    expect(figures()[1]!.node.attrs.spec.bars.sort).toBe('manuel')
    expect(JSON.parse(JSON.stringify(figures()[0]!.node.toJSON()))).toEqual(avant)
    expect(figures()[0]!.node.attrs.spec.bars.orientation).toBe('lignes')
  })
})

describe('copie JSON d’une figure (#1448)', () => {
  it('clone profondément et régénère l’id de figure et tout id porté par un enfant', () => {
    const source: any = {
      type: 'figure',
      attrs: { spec: JSON.parse(JSON.stringify(SPEC_NUAGE)), id: 'fig-src' },
      content: [
        { type: 'figureTitle', attrs: { id: 'texte-1', auto: false }, content: [{ type: 'text', text: 'T' }] },
        {
          type: 'figureLegend', attrs: { auto: true },
          content: [{ type: 'figureLegendEntry', attrs: { key: 'cle_alpha', auto: false }, content: [{ type: 'text', text: 'E' }] }],
        },
      ],
    }
    const copie: any = dupliquerFigureJson(source)
    expect(copie.attrs.id).toBeTruthy()
    expect(copie.attrs.id).not.toBe('fig-src')
    expect(copie.content[0].attrs.id).toBeTruthy()
    expect(copie.content[0].attrs.id).not.toBe('texte-1')
    // La clé de légende est une donnée, pas une identité : inchangée.
    expect(copie.content[1].content[0].attrs.key).toBe('cle_alpha')
    expect(copie.attrs.spec).toEqual(SPEC_NUAGE)
    expect(copie.attrs.spec).not.toBe(source.attrs.spec)

    // Muter la copie ne fuit jamais dans la source.
    copie.attrs.spec.filtre.conditions.A.condition.valeur = 1
    copie.content[0].content[0].text = 'Modifié'
    expect(source.attrs.spec.filtre.conditions.A.condition.valeur).toBe(20_000)
    expect(source.content[0].content[0].text).toBe('T')
  })

  it('une figure sans id reçoit, comme à l’insertion, un id neuf', () => {
    const copie: any = dupliquerFigureJson({ type: 'figure', attrs: { spec: {} }, content: [] })
    expect(copie.attrs.id).toBeTruthy()
  })
})

describe('Dupliquer une figure Courbe (#1448, #1471)', () => {
  it('copie profondément séries, axe, noms écrits et repère ; le document reste conforme', async () => {
    const { vm, ed, figures, selectionner, dupliquer, doc } = await monter([figure(SPEC_COURBE, 'fig-c')])
    selectionner(0)
    dupliquer()
    await settle()

    expect(figures()).toHaveLength(2)
    const [originale, copie] = figures()
    const specCopie = copie!.node.attrs.spec
    expect(specCopie).toEqual(originale!.node.attrs.spec)
    expect(specCopie.courbe).not.toBe(originale!.node.attrs.spec.courbe)
    expect(specCopie.courbe.series).not.toBe(originale!.node.attrs.spec.courbe.series)
    expect(specCopie.courbe.series[0]).not.toBe(originale!.node.attrs.spec.courbe.series[0])
    expect(specCopie.courbe.labels).toEqual({ 'serie-alpha': 'Nom écrit alpha' })
    expect(specCopie.courbe.axe).toBe('horizon')
    expect(specCopie.courbe.inclineLabels).toBe(true)
    expect(specCopie.courbe.reperes.y).toEqual({ value: 42, axis: 'y', label: 'Repère courbe' })
    expect(specCopie.courbe.series[0]!.demiTeinte).toBe(true)
    expect(specCopie.courbe.series[2]).not.toBe(originale!.node.attrs.spec.courbe.series[2])
    expect(specCopie.courbe.series[2]!.territory).toEqual({ kind: 'population', level: 'epci' })
    expect(specCopie.filtre).toEqual(filtre)
    expect(specCopie.filtre).not.toBe(originale!.node.attrs.spec.filtre)

    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.attrs.id).toBe(copie!.node.attrs.id)
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(vm.toolbarState.figureAttrs.id).toBe(copie!.node.attrs.id)
    expect(documentInvalidPath(doc.value)).toBeNull()
  })

  it('éditer la copie d’une Courbe ne touche jamais l’original', async () => {
    const { vm, figures, selectionner, dupliquer } = await monter([figure(SPEC_COURBE, 'fig-c')])
    selectionner(0)
    dupliquer()
    await settle()
    vm.toolbarActions.setFigureCourbe({ nameSource: 'territoire' })
    await settle()
    vm.toolbarActions.setFigureDisplay('legend', false)
    await settle()
    expect(figures()[1]!.node.attrs.spec.courbe.nameSource).toBe('territoire')
    expect(figures()[1]!.node.attrs.spec.display.legend).toBe(false)
    expect(figures()[0]!.node.attrs.spec.courbe.nameSource).toBe('cellule')
    expect(figures()[0]!.node.attrs.spec.display.legend).toBe(true)
  })
})

describe('bouton « Dupliquer la figure » de la boîte à outils (#1448)', () => {
  const editorStub = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any
  const hotes: HTMLElement[] = []
  afterEach(() => { hotes.splice(0).forEach((h) => h.remove()) })

  function monterBarre(extra: Record<string, unknown>) {
    ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    const hote = document.createElement('div')
    document.body.appendChild(hote)
    hotes.push(hote)
    const wrapper = mount(EditorToolbar, {
      attachTo: hote,
      props: {
        editor: editorStub, inTable: false, canUndo: false, canRedo: false,
        isBold: false, isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
        figureDiscovery: [], figureReference: [],
        ...extra,
      },
    })
    montages.push(wrapper)
    return wrapper
  }

  it('absent sans Figure sélectionnée ; présent et actif avec une Figure, émet duplicateFigure', async () => {
    const sans = monterBarre({ isFigure: false, figureAttrs: null })
    expect(sans.find('[aria-label="Dupliquer la figure"]').exists()).toBe(false)

    const avec = monterBarre({ isFigure: true, figureAttrs: { spec: SPEC_NUAGE } })
    const bouton = avec.find('[aria-label="Dupliquer la figure"]')
    expect(bouton.exists()).toBe(true)
    expect(bouton.attributes('title')).toBe('Dupliquer la figure')
    expect(bouton.attributes('disabled')).toBeUndefined()
    // À côté de l'action « Supprimer la figure », dans l'en-tête de la Figure.
    const entete = avec.find('.ed-figure-head')
    expect(entete.exists()).toBe(true)
    expect(entete.find('[aria-label="Dupliquer la figure"]').exists()).toBe(true)
    expect(entete.find('[aria-label="Supprimer la figure"]').exists()).toBe(true)

    await bouton.trigger('click')
    expect(avec.emitted('duplicateFigure')).toHaveLength(1)
  })
})
