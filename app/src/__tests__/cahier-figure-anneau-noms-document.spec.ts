import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * Anneaux : le nom d'un groupe est un texte du document de la Figure (#1600) —
 * conteneur `figureGroupNames` et un `figureGroupName` par groupe (`groupeId`,
 * `auto`), édité comme les autres textes de Figure (caret, sélection, undo
 * natifs), réconcilié depuis le modèle composé, affiché pareil en Modifier et
 * en Aperçu ; le champ « Nom du groupe » du dialogue lit et écrit ce même nœud.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'

import { extensionsCahier } from '@/atelier/editorSchema'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { parseCahier } from '@/cahier/cahier'
import { documentInvalidPath, type CahierDocument, type CahierNode } from '@/cahier/document'
import { figureTextContentFromSpec, upgradeV3FigureNodes } from '@/cahier/conversion'
import { composeFigure } from '@/cahier/figure/grammar'
import { figurePourPrereglage } from '@/cahier/figure/prereglages'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type {
  FigureAnneauGroupe, FigureAnneauPart, FigureAnneauRing, FigureAnneauSpec,
} from '@/cahier/figure/anneau/types'
import { ajouterAnneauParts, groupesAnneau } from '@/cahier/figure/anneau/brouillon'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const cellA = { resource: 'part_a', coordinates: { mode: 'a' } }
const cellB = { resource: 'part_b', coordinates: { mode: 'b' } }

const discovery = [
  {
    resource_id: 'part_a', label: 'Produit A', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'a', label: 'A', unit: '%' }] }], default_point: { mode: 'a' } },
  },
  {
    resource_id: 'part_b', label: 'Produit B', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'b', label: 'B', unit: '%' }] }], default_point: { mode: 'b' } },
  },
] as unknown as FigureDiscoveryResource[]

function cohorte(
  cell: { resource: string; coordinates: Record<string, string> },
  level: string,
  rows: Array<[string, number | null]>,
): AdmittedCohort {
  return {
    key: `${cell.resource}:${JSON.stringify(cell.coordinates)}|${level}`,
    cell,
    level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territoire, value]) => ({
      territory: territoire, type: level, nom: territoire, value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
    })),
  } as unknown as AdmittedCohort
}

const cohorts: AdmittedCohort[] = [
  cohorte(cellA, 'commune', [['22001', 50], ['22002', 30]]),
  cohorte(cellB, 'commune', [['22001', 50], ['22002', 70]]),
]

const cahier = atelierReferenceFixture.find((t) => t.territoire === '22001')!

function part(
  cell: FigureAnneauPart['cell'],
  territory: FigureAnneauPart['territory'] = { kind: 'cahier' },
): FigureAnneauPart {
  return { cell, territory }
}

function ring(
  id: string,
  parts: FigureAnneauPart[],
  tourComplet: FigureAnneauRing['tourComplet'] = { kind: 'somme' },
  label?: string,
): FigureAnneauRing {
  return { id, ...(label ? { label } : {}), parts, tourComplet }
}

function groupe(rings: FigureAnneauRing[], id?: string): FigureAnneauGroupe {
  return { ...(id ? { id } : {}), rings }
}

function specAnneau(anneau: Partial<FigureAnneauSpec> = {}, overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('anneau', 'commune')!,
    anneau: { groupes: [], echelle: 'chacun-le-sien', tri: 'manuel', ...anneau },
    ...overrides,
  }
}

function figDoc(spec: CahierFigureSpec, content: CahierNode[]): CahierDocument {
  return {
    type: 'doc',
    content: [{ type: 'figure', attrs: { spec, id: 'f1', width: 'full', height: 'normal' }, content }],
  } as CahierDocument
}

const TEXTES_SIX = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
  .map((type) => ({ type, attrs: { auto: true } })) as CahierNode[]

function conteneurNoms(
  entrees: Array<{ groupeId: string; texte?: string; auto?: boolean; gras?: boolean }>,
): CahierNode {
  return {
    type: 'figureGroupNames',
    content: entrees.map((entree) => ({
      type: 'figureGroupName',
      attrs: { groupeId: entree.groupeId, auto: entree.auto !== false },
      ...(entree.texte
        ? { content: [{ type: 'text', text: entree.texte, ...(entree.gras ? { marks: [{ type: 'bold' }] } : {}) }] }
        : {}),
    })) as CahierNode[],
  } as CahierNode
}

function figureDuDoc(ed: Editor): any {
  let trouve: any = null
  ed.state.doc.descendants((node) => { if (node.type.name === 'figure') trouve = node })
  return trouve
}

function nomsDuDoc(ed: Editor): Array<{ groupeId: string; texte: string; auto: boolean; gras: boolean }> {
  const figure = figureDuDoc(ed)
  let conteneur: any = null
  figure.forEach((child: any) => { if (child.type.name === 'figureGroupNames') conteneur = child })
  if (!conteneur) return []
  const out: Array<{ groupeId: string; texte: string; auto: boolean; gras: boolean }> = []
  conteneur.forEach((child: any) => {
    if (child.type.name !== 'figureGroupName') return
    let gras = false
    child.content.forEach((texte: any) => {
      if (texte.marks.some((m: any) => m.type.name === 'bold')) gras = true
    })
    out.push({
      groupeId: String(child.attrs.groupeId ?? ''),
      texte: child.textContent,
      auto: child.attrs.auto !== false,
      gras,
    })
  })
  return out
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((resolve) => setTimeout(resolve, 0)) }
}

async function monterEditeur(doc: CahierDocument, options: { loading?: boolean } = {}) {
  const ctx = {
    reference: ref(atelierReferenceFixture),
    cohorts: ref(cohorts),
    discovery: ref(discovery),
    loading: ref(options.loading ?? false),
    erreur: ref<string | null>(null),
    editable: ref(true),
  }
  const docRef = ref(JSON.parse(JSON.stringify(doc)) as CahierDocument)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc: docRef } },
    template: '<DocumentEditor :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, {
    global: { provide: { cahierFigureContext: ctx, cahierTerritoire: ref(cahier) }, stubs: { teleport: true } },
  })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor as Editor
  return { wrapper, docRef, vm, ed }
}

function selectionnerFigure(ed: Editor): number {
  let pos = -1
  ed.state.doc.descendants((node, p) => { if (node.type.name === 'figure' && pos < 0) pos = p })
  ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
  return pos
}

function positionNom(ed: Editor, groupeId: string): { pos: number; taille: number } {
  let pos = -1
  let taille = 0
  ed.state.doc.descendants((node, p) => {
    if (node.type.name === 'figureGroupName' && String(node.attrs.groupeId) === groupeId) {
      pos = p
      taille = node.content.size
    }
  })
  return { pos, taille }
}

describe('Noms de groupe Anneau — schéma, conversion et migration (#1600)', () => {
  it('figureTextContentFromSpec ajoute le conteneur et un nœud auto par groupe pour un Anneau seulement', () => {
    const spec = specAnneau({
      groupes: [
        groupe([ring('r1', [part(cellA)])], 'g1'),
        groupe([ring('r2', [part(cellB)])]), // sans id écrit : même id stable que le modèle
      ],
    })
    const nodes = figureTextContentFromSpec(spec) as any[]
    expect(nodes.map((n) => n.type)).toEqual([
      'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureGroupNames', 'figureLegend', 'figureSource',
    ])
    expect(nodes[4].content).toEqual([
      { type: 'figureGroupName', attrs: { groupeId: 'g1', auto: true } },
      { type: 'figureGroupName', attrs: { groupeId: 'groupe-2', auto: true } },
    ])
    expect(documentInvalidPath(figDoc(spec, nodes))).toBeNull()

    const nuage = { ...figurePourPrereglage('nuage', 'commune')!, texts: {} } as CahierFigureSpec
    expect((figureTextContentFromSpec(nuage) as any[]).map((n) => n.type)).toEqual(TEXTES_SIX.map((n) => n.type))
  })

  it('un Anneau sans conteneur de noms garde son contenu texte tel quel (#1607) ; un conteneur existant est réconcilié', () => {
    const spec = specAnneau({
      groupes: [
        groupe([ring('r1', [part(cellA)])], 'g1'),
        groupe([ring('r2', [part(cellB)])], 'g2'),
      ],
    })
    const ancien: CahierDocument = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec, id: 'f1' },
        content: [
          { type: 'figureTitle', attrs: { auto: false }, content: [{ type: 'text', text: 'Titre écrit' }] },
          { type: 'figureSubtitle', attrs: { auto: true } },
          { type: 'figureAxisX', attrs: { auto: true } },
          { type: 'figureAxisY', attrs: { auto: true } },
          { type: 'figureLegend', attrs: { auto: true } },
          { type: 'figureSource', attrs: { auto: true } },
        ],
      }],
    } as CahierDocument
    const migre = upgradeV3FigureNodes(ancien) as any
    const content = migre.content[0].content
    // Le conteneur absent reste absent : aucune présence n'est inventée (#1607).
    expect(content.map((n: any) => n.type)).toEqual([
      'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource',
    ])
    expect(content[0].content[0].text).toBe('Titre écrit')
    expect(documentInvalidPath(migre)).toBeNull()

    // Un conteneur existant est réconcilié avec les groupes de la spec.
    const avecConteneur = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Écrit', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ])
    const migreConteneur = upgradeV3FigureNodes(avecConteneur) as any
    const conteneur = migreConteneur.content[0].content.find((n: any) => n.type === 'figureGroupNames')
    expect(conteneur.content.map((n: any) => [n.attrs.groupeId, n.attrs.auto])).toEqual([
      ['g1', false], ['g2', true],
    ])
    expect(documentInvalidPath(migreConteneur)).toBeNull()

    const nuage = { ...figurePourPrereglage('nuage', 'commune')!, texts: {} } as CahierFigureSpec
    const ancienNuage = figDoc(nuage, TEXTES_SIX)
    const migreNuage = upgradeV3FigureNodes(ancienNuage) as any
    expect(migreNuage.content[0].content).toHaveLength(6)
    expect(migreNuage.content[0].content.some((n: any) => n.type === 'figureGroupNames')).toBe(false)
  })

  it('un ancien libelle écrit dans la spec migre vers un nœud écrit et la spec le perd', () => {
    const base = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1')] })
    const legacy: CahierFigureSpec = {
      ...base,
      anneau: { ...base.anneau!, groupes: [{ ...base.anneau!.groupes[0]!, libelle: 'Ancien nom' }] },
    }
    const migre = upgradeV3FigureNodes(figDoc(legacy, TEXTES_SIX)) as any
    const figure = migre.content[0]
    expect(figure.attrs.spec.anneau.groupes[0].libelle).toBeUndefined()
    expect(JSON.stringify(figure.attrs.spec).includes('libelle')).toBe(false)
    const conteneur = figure.content.find((n: any) => n.type === 'figureGroupNames')
    expect(conteneur.content[0]).toEqual({
      type: 'figureGroupName',
      attrs: { groupeId: 'g1', auto: false },
      content: [{ type: 'text', text: 'Ancien nom' }],
    })
    expect(documentInvalidPath(migre)).toBeNull()

    // Un contenu vide est une Figure nue (#1607) : sans libellé legacy il reste
    // vide, avec un libellé legacy le conteneur est créé pour migrer le nom.
    const vide = upgradeV3FigureNodes(figDoc(specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1')] }), [])) as any
    expect(vide.content[0].content).toEqual([])
    expect(documentInvalidPath(vide)).toBeNull()
    const videMigre = upgradeV3FigureNodes(figDoc(legacy, [])) as any
    const conteneurVide = videMigre.content[0].content.find((n: any) => n.type === 'figureGroupNames')
    expect(conteneurVide.content[0].attrs).toEqual({ groupeId: 'g1', auto: false })
    expect(conteneurVide.content[0].content).toEqual([{ type: 'text', text: 'Ancien nom' }])
    expect(documentInvalidPath(videMigre)).toBeNull()
  })

  it('valide la forme du conteneur et des noms (groupeId unique et non vide, auto booléen, ordre des textes)', () => {
    const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)])], 'g1')] })
    const avec = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Mon groupe', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ])
    expect(documentInvalidPath(avec)).toBeNull()
    // L'ancienne forme sans conteneur reste valide.
    expect(documentInvalidPath(figDoc(spec, TEXTES_SIX))).toBeNull()

    const mauvaisOrdre = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      ...TEXTES_SIX.slice(4),
      conteneurNoms([{ groupeId: 'g1' }]),
    ])
    expect(documentInvalidPath(mauvaisOrdre)).not.toBeNull()

    const doublon = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1' }, { groupeId: 'g1' }]),
      ...TEXTES_SIX.slice(4),
    ])
    expect(documentInvalidPath(doublon)).toContain('groupeId')

    const vide = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: '   ' }]),
      ...TEXTES_SIX.slice(4),
    ])
    expect(documentInvalidPath(vide)).toContain('groupeId')

    const autoInvalide: any = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      { type: 'figureGroupNames', content: [{ type: 'figureGroupName', attrs: { groupeId: 'g1', auto: 'oui' } }] },
      ...TEXTES_SIX.slice(4),
    ])
    expect(documentInvalidPath(autoInvalide)).toContain('auto')
  })
})

describe('Noms de groupe Anneau — figureTextAuto (#1600)', () => {
  const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)])], 'g1')] })

  function documentAvecNom() {
    return figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Nom automatique', auto: true }]),
      ...TEXTES_SIX.slice(4),
    ])
  }

  function posNom(ed: Editor): { pos: number; taille: number } {
    let pos = -1; let taille = 15
    ed.state.doc.descendants((node, p) => {
      if (node.type.name === 'figureGroupName') { pos = p; taille = node.content.size }
    })
    return { pos, taille }
  }

  it('une édition utilisateur passe auto à false ; une synchro de données ne fige rien', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: documentAvecNom() as any })
    try {
      const { pos, taille } = posNom(editor)
      // Synchro de données : le texte change, auto reste vrai.
      const trSync = editor.state.tr.insertText('Nom synchro', pos + 1, pos + 1 + taille)
      trSync.setMeta('cahierFigureAutoSync', true)
      editor.view.dispatch(trSync)
      let nom = (editor.getJSON().content as any[])[0].content[4].content[0]
      expect(nom.content[0].text).toBe('Nom synchro')
      expect(nom.attrs.auto).toBe(true)

      // Édition utilisateur : auto passe à faux.
      const apres = posNom(editor)
      editor.view.dispatch(editor.state.tr.insertText('Nom écrit', apres.pos + 1, apres.pos + 1 + apres.taille))
      nom = (editor.getJSON().content as any[])[0].content[4].content[0]
      expect(nom.content[0].text).toBe('Nom écrit')
      expect(nom.attrs.auto).toBe(false)
    } finally {
      editor.destroy()
    }
  })

  it('un gras posé sur le nom le fige aussi (auto: false)', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: documentAvecNom() as any })
    try {
      const { pos, taille } = posNom(editor)
      editor.commands.setTextSelection({ from: pos + 1, to: pos + 1 + taille })
      editor.commands.toggleBold()
      const nom = (editor.getJSON().content as any[])[0].content[4].content[0]
      expect(nom.attrs.auto).toBe(false)
    } finally {
      editor.destroy()
    }
  })
})

describe('Noms de groupe Anneau — sync du document avec le modèle (#1600)', () => {
  const spec = specAnneau({
    groupes: [
      groupe([ring('r1', [part(cellA)])], 'g1'),
      groupe([ring('r2', [part(cellB)], { kind: 'somme' }, 'Deuxième')], 'g2'),
      groupe([ring('r3', [part(cellA)], { kind: 'somme' }, 'Troisième')], 'g3'),
    ],
  })
  const model = composeFigure({ spec: resoudreSpecFigure(spec, LISTE_CONDITIONS_VIDE), reference: atelierReferenceFixture, cohorts, discovery, cahierTerritory: cahier })
  const nomsModele = model.anneau!.groupes.map((g) => g.name)

  it('un document Anneau sans conteneur ne gagne aucun nom : le conteneur absent reste absent (#1607)', async () => {
    const { wrapper, ed } = await monterEditeur(figDoc(spec, TEXTES_SIX))
    try {
      expect(nomsDuDoc(ed)).toEqual([])
      expect(nomsModele).toEqual([expect.any(String), 'Deuxième', 'Troisième'])
    } finally { wrapper.unmount() }
  })

  it('conserve un nœud écrit et son formatage, met à jour les auto, ajoute le groupe neuf, retire l’orphelin et garde l’ordre', async () => {
    const doc = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([
        { groupeId: 'g2', texte: 'STALE', auto: true },
        { groupeId: 'orphelin', texte: 'Orphelin', auto: false },
        { groupeId: 'g1', texte: 'Écrit sur la page', auto: false, gras: true },
      ]),
      ...TEXTES_SIX.slice(4),
    ])
    const { wrapper, ed } = await monterEditeur(doc)
    try {
      const noms = nomsDuDoc(ed)
      expect(noms.map((n) => n.groupeId)).toEqual(['g1', 'g2', 'g3'])
      expect(noms[0]).toEqual({ groupeId: 'g1', texte: 'Écrit sur la page', auto: false, gras: true })
      expect(noms[1]).toEqual({ groupeId: 'g2', texte: 'Deuxième', auto: true, gras: false })
      expect(noms[2]).toEqual({ groupeId: 'g3', texte: 'Troisième', auto: true, gras: false })
    } finally { wrapper.unmount() }
  })

  it('un document monté directement avec un ancien libelle de spec le migre en nœud écrit et nettoie la spec', async () => {
    const base = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1')] })
    const legacy: CahierFigureSpec = {
      ...base,
      anneau: { ...base.anneau!, groupes: [{ ...base.anneau!.groupes[0]!, libelle: 'Ancien nom' }] },
    }
    const { wrapper, ed } = await monterEditeur(figDoc(legacy, TEXTES_SIX))
    try {
      expect(nomsDuDoc(ed)).toEqual([{ groupeId: 'g1', texte: 'Ancien nom', auto: false, gras: false }])
      expect((figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau!.groupes[0]!.libelle).toBeUndefined()
      expect(JSON.stringify((figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau).includes('libelle')).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('un nœud écrit vidé reste vide (pas de résurrection par le modèle)', async () => {
    const doc = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([
        { groupeId: 'g1', auto: false },
        { groupeId: 'g2', texte: 'Deuxième', auto: true },
        { groupeId: 'g3', texte: 'Troisième', auto: true },
      ]),
      ...TEXTES_SIX.slice(4),
    ])
    const { wrapper, ed } = await monterEditeur(doc)
    try {
      const noms = nomsDuDoc(ed)
      expect(noms[0]).toEqual({ groupeId: 'g1', texte: '', auto: false, gras: false })
      expect(noms[1]!.texte).toBe('Deuxième')
    } finally { wrapper.unmount() }
  })
})

describe('Noms de groupe Anneau — édition native du document, undo et rechargement (#1600)', () => {
  const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1')] })

  function docInitial() {
    return figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Nom auto', auto: true }]),
      ...TEXTES_SIX.slice(4),
    ])
  }

  it('frapper dans le nom met à jour le document (auto: false), l’undo revient, et le rechargement garde le nom écrit', async () => {
    const { wrapper, docRef, ed } = await monterEditeur(docInitial())
    try {
      // Le nom est un vrai paragraphe éditable du document, pas un overlay.
      const label = wrapper.find('[data-figure-group-name="g1"]')
      expect(label.exists()).toBe(true)
      expect(label.element.tagName).toBe('P')
      expect(label.classes()).toContain('cahier-figure-group-name')
      expect(label.classes()).toContain('cahier-figure-tick-label')
      expect(wrapper.find('[data-edition-nom]').exists()).toBe(false)
      expect(wrapper.find('[data-figure-text="figureGroupNames"]').exists()).toBe(true)
      // Un appui sur le nom n'est pas avalé par la capture de sélection de la Figure.
      const appui = new MouseEvent('mousedown', { bubbles: false, cancelable: true, button: 0 })
      label.element.dispatchEvent(appui)
      expect(appui.defaultPrevented).toBe(false)

      const { pos, taille } = positionNom(ed, 'g1')
      ed.view.dispatch(ed.state.tr.insertText('Mon nom écrit', pos + 1, pos + 1 + taille))
      await settle()
      expect(nomsDuDoc(ed)).toEqual([{ groupeId: 'g1', texte: 'Mon nom écrit', auto: false, gras: false }])
      expect((docRef.value.content![0]!.content as any[])[4].content[0].content[0].text).toBe('Mon nom écrit')
      // Le nœud est la seule source : la spec stockée ne porte aucun libellé de groupe.
      expect((figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau!.groupes[0]!.libelle).toBeUndefined()
      expect(JSON.stringify((figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau).includes('libelle')).toBe(false)

      // Annuler rend le texte et l'état automatique de départ ; rétablir refait l'écrit.
      ed.commands.undo()
      await settle()
      expect(nomsDuDoc(ed)[0]).toEqual({ groupeId: 'g1', texte: 'Nom auto', auto: true, gras: false })
      ed.commands.redo()
      await settle()
      expect(nomsDuDoc(ed)[0]).toEqual({ groupeId: 'g1', texte: 'Mon nom écrit', auto: false, gras: false })
      ed.commands.undo()
      await settle()
      expect(nomsDuDoc(ed)[0]).toEqual({ groupeId: 'g1', texte: 'Nom auto', auto: true, gras: false })

      // Refaire l'écriture, puis recharger par le parseur du cahier.
      const apresUndo = positionNom(ed, 'g1')
      ed.view.dispatch(ed.state.tr.insertText('Nom publié', apresUndo.pos + 1, apresUndo.pos + 1 + apresUndo.taille))
      await settle()
      const parse = parseCahier({ schemaVersion: 3, id: 'c1', title: 'Cahier', pages: [{ id: 'p1', title: 'Page', document: docRef.value }] })
      expect(parse.ok).toBe(true)
      if (!parse.ok) return
      const recharge = parse.cahier.pages[0]!.document
      expect(documentInvalidPath(recharge)).toBeNull()
      const deuxieme = await monterEditeur(recharge)
      try {
        expect(nomsDuDoc(deuxieme.ed)).toEqual([{ groupeId: 'g1', texte: 'Nom publié', auto: false, gras: false }])
      } finally { deuxieme.wrapper.unmount() }
      // Aperçu et Modifier relus s'accordent sur le nom publié.
      const apercu = mount(DocumentRenderer, {
        props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: recharge, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
      })
      try {
        expect(apercu.find('[data-figure-group-name="g1"]').text()).toBe('Nom publié')
      } finally { apercu.unmount() }
    } finally { wrapper.unmount() }
  })

  it('tout effacer laisse un nœud écrit vide (auto: false), jamais ressuscité', async () => {
    const { wrapper, ed } = await monterEditeur(docInitial())
    try {
      const { pos, taille } = positionNom(ed, 'g1')
      ed.view.dispatch(ed.state.tr.delete(pos + 1, pos + 1 + taille))
      await settle()
      expect(nomsDuDoc(ed)[0]).toEqual({ groupeId: 'g1', texte: '', auto: false, gras: false })
    } finally { wrapper.unmount() }
  })
})

describe('Noms de groupe Anneau — bascule de marque et documents non-Anneau (#1600)', () => {
  const specArc = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1')] })
  const specBarres = figurePourPrereglage('barres', 'commune')!

  function docArcAvecNom(): CahierDocument {
    return figDoc(specArc, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Nom écrit', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ])
  }

  function typesEnfantsFigure(ed: Editor): string[] {
    const figure = figureDuDoc(ed)
    const types: string[] = []
    figure.forEach((child: any) => types.push(child.type.name))
    return types
  }

  it('passer Anneau à Barres retire le conteneur (Modifier) et ne rend aucun nom (Aperçu) ; revenir à Anneau ne l’invente pas, l’ajout explicite le recrée (#1607)', async () => {
    const { wrapper, docRef, vm, ed } = await monterEditeur(docArcAvecNom())
    try {
      selectionnerFigure(ed)
      await settle()
      vm.toolbarActions.applyFigureSpec(specBarres)
      await settle()
      expect(typesEnfantsFigure(ed)).not.toContain('figureGroupNames')
      expect(JSON.stringify(figureDuDoc(ed).toJSON()).includes('figureGroupName')).toBe(false)
      expect(wrapper.find('[data-figure-text="figureGroupNames"]').exists()).toBe(false)

      const apercu = mount(DocumentRenderer, {
        props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: docRef.value, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
      })
      try {
        expect(apercu.find('[data-figure-text="figureGroupNames"]').exists()).toBe(false)
        expect(apercu.find('[data-figure-group-name]').exists()).toBe(false)
        expect(apercu.text()).not.toContain('Nom écrit')
      } finally { apercu.unmount() }

      // Retour à l'Anneau : le conteneur absent reste absent (aucun nœud créé).
      selectionnerFigure(ed)
      await settle()
      vm.toolbarActions.applyFigureSpec(specArc)
      await settle()
      expect(typesEnfantsFigure(ed)).not.toContain('figureGroupNames')
      expect(nomsDuDoc(ed)).toEqual([])

      // Ajout explicite de l'élément « Noms de groupe » : recréé avec un nœud auto par groupe.
      selectionnerFigure(ed)
      await settle()
      vm.toolbarActions.addFigureTextElement('figureGroupNames')
      await settle()
      expect(typesEnfantsFigure(ed)).toContain('figureGroupNames')
      expect(nomsDuDoc(ed)).toEqual([{ groupeId: 'g1', texte: 'Nom auto', auto: true, gras: false }])
      const apercuRetour = mount(DocumentRenderer, {
        props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: docRef.value, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
      })
      try {
        expect(apercuRetour.find('[data-figure-group-name="g1"]').text()).toBe('Nom auto')
      } finally { apercuRetour.unmount() }
    } finally { wrapper.unmount() }
  })

  it('un vieux conteneur sur une Figure non-Anneau est ignoré par l’Aperçu, retiré par le sync et par la migration', async () => {
    const stale = figDoc(specBarres, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Reste', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ])
    const apercu = mount(DocumentRenderer, {
      props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: stale, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
    })
    try {
      expect(apercu.find('[data-figure-text="figureGroupNames"]').exists()).toBe(false)
      expect(apercu.find('[data-figure-group-name]').exists()).toBe(false)
      expect(apercu.text()).not.toContain('Reste')
    } finally { apercu.unmount() }

    const { wrapper, ed } = await monterEditeur(stale)
    try {
      expect(typesEnfantsFigure(ed)).not.toContain('figureGroupNames')
      expect(wrapper.find('[data-figure-group-name]').exists()).toBe(false)
    } finally { wrapper.unmount() }

    const migre = upgradeV3FigureNodes(stale) as any
    expect(migre.content[0].content).toHaveLength(6)
    expect(migre.content[0].content.some((n: any) => n.type === 'figureGroupNames')).toBe(false)
    expect(documentInvalidPath(migre)).toBeNull()
  })

  it('un Anneau sans aucun groupe retire aussi un conteneur résiduel (Modifier) et l’Aperçu ne rend rien', async () => {
    const specVide = specAnneau({ groupes: [] })
    const stale = figDoc(specVide, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Reste', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ])
    const apercu = mount(DocumentRenderer, {
      props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: stale, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
    })
    try {
      expect(apercu.find('[data-figure-group-name]').exists()).toBe(false)
      expect(apercu.text()).not.toContain('Reste')
    } finally { apercu.unmount() }
    const { wrapper, ed } = await monterEditeur(stale)
    try {
      expect(typesEnfantsFigure(ed)).not.toContain('figureGroupNames')
    } finally { wrapper.unmount() }
  })
})

describe('Noms de groupe Anneau — Aperçu et Modifier rendent le même bloc aligné (#1600)', () => {
  const spec = specAnneau({
    groupes: [
      groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1'),
      groupe([ring('r2', [part(cellB)], { kind: 'somme' }, 'Deuxième')], 'g2'),
    ],
  })

  function monterApercu(doc: CahierDocument) {
    return mount(DocumentRenderer, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        document: doc,
        reference: atelierReferenceFixture,
        cohorts,
        discovery,
        territoire: cahier,
      },
    })
  }

  it('mêmes nœuds, mêmes classes et mêmes noms dans les deux rendus ; le graphique n’en dessine aucun', async () => {
    const doc = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([
        { groupeId: 'g1', texte: 'Nom écrit', auto: false },
        { groupeId: 'g2', texte: 'Deuxième', auto: true },
      ]),
      ...TEXTES_SIX.slice(4),
    ])
    const apercu = monterApercu(doc)
    const editeur = await monterEditeur(doc)
    try {
      const dansApercu = apercu.find('[data-figure-text="figureGroupNames"]')
      const dansEditeur = editeur.wrapper.find('[data-figure-text="figureGroupNames"]')
      expect(dansApercu.exists()).toBe(true)
      expect(dansEditeur.exists()).toBe(true)
      expect(dansApercu.classes()).toContain('cahier-figure-group-names')
      expect(dansEditeur.classes()).toContain('cahier-figure-group-names')
      expect(dansApercu.classes()).toContain('cahier-grille-groupes')
      expect(dansEditeur.classes()).toContain('cahier-grille-groupes')
      expect(apercu.find('.cahier-donut__plots').classes()).toContain('cahier-grille-groupes')
      expect(editeur.wrapper.find('.cahier-donut__plots').classes()).toContain('cahier-grille-groupes')
      const lireLabels = (racine: typeof apercu | typeof editeur.wrapper) => racine.findAll('[data-figure-group-name]').map((n) => ({
        groupeId: n.attributes('data-figure-group-name'),
        texte: n.text(),
        auto: n.attributes('data-auto'),
        classes: n.classes().slice().sort(),
      }))
      expect(lireLabels(apercu)).toEqual(lireLabels(editeur.wrapper))
      expect(lireLabels(apercu)).toEqual([
        { groupeId: 'g1', texte: 'Nom écrit', auto: 'false', classes: ['cahier-figure-group-name', 'cahier-figure-tick-label'] },
        { groupeId: 'g2', texte: 'Deuxième', auto: 'true', classes: ['cahier-figure-group-name', 'cahier-figure-tick-label'] },
      ])
      // Le dessin ne porte plus le nom du groupe.
      expect(apercu.find('[data-donut-groupe-nom]').exists()).toBe(false)
      expect(editeur.wrapper.find('[data-donut-groupe-nom]').exists()).toBe(false)
      expect(apercu.find('.cahier-donut').findAll('p')).toHaveLength(0)
      expect(editeur.wrapper.find('.cahier-donut').findAll('p')).toHaveLength(0)
    } finally {
      apercu.unmount()
      editeur.wrapper.unmount()
    }
  })

  it('Aperçu : aucun nom sans conteneur ; un nœud auto vide prend le modèle ; un nœud écrit vide reste vide', () => {
    const sansConteneur = monterApercu(figDoc(spec, TEXTES_SIX))
    try {
      // Le conteneur absent reste absent : les noms de groupe voyagent avec lui (#1607).
      expect(sansConteneur.findAll('[data-figure-group-name]')).toHaveLength(0)
      expect(sansConteneur.find('[data-figure-text="figureGroupNames"]').exists()).toBe(false)
    } finally { sansConteneur.unmount() }

    const avec = monterApercu(figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([
        { groupeId: 'g1', auto: true },
        { groupeId: 'g2', auto: false },
      ]),
      ...TEXTES_SIX.slice(4),
    ]))
    try {
      expect(avec.find('[data-figure-group-name="g1"]').text()).toBe('Nom auto')
      expect(avec.find('[data-figure-group-name="g2"]').text()).toBe('')
    } finally { avec.unmount() }

    // Un groupe sans nœud dans un conteneur existant retombe sur le nom du modèle.
    const incomplet = monterApercu(figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Écrit', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ]))
    try {
      expect(incomplet.findAll('[data-figure-group-name]').map((n) => n.text())).toEqual(['Écrit', 'Deuxième'])
    } finally { incomplet.unmount() }
  })

  it('un ancien libelle de spec sans conteneur ne s’affiche pas ; la migration l’écrit dans le nœud (#1607)', () => {
    const base = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1')] })
    const legacy: CahierFigureSpec = {
      ...base,
      anneau: { ...base.anneau!, groupes: [{ ...base.anneau!.groupes[0]!, libelle: 'Ancien nom' }] },
    }
    const brut = monterApercu(figDoc(legacy, TEXTES_SIX))
    try {
      expect(brut.findAll('[data-figure-group-name]')).toHaveLength(0)
    } finally { brut.unmount() }
    const migre = upgradeV3FigureNodes(figDoc(legacy, TEXTES_SIX))
    const avec = monterApercu(migre)
    try {
      expect(avec.find('[data-figure-group-name="g1"]').text()).toBe('Ancien nom')
    } finally { avec.unmount() }
  })

  it('document désordonné avec orphelin : Aperçu et Modifier appliquent la même réconciliation déterministe', async () => {
    const doc = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([
        { groupeId: 'g2', texte: 'Écrit g2', auto: false },
        { groupeId: 'orphelin', texte: 'Orphelin', auto: false },
        { groupeId: 'g1', texte: 'Écrit g1', auto: false },
      ]),
      ...TEXTES_SIX.slice(4),
    ])
    const apercu = monterApercu(doc)
    const editeur = await monterEditeur(doc)
    try {
      const labelsApercu = () => apercu.findAll('[data-figure-group-name]').map((n) => n.text())
      const labelsEditeur = () => editeur.wrapper.findAll('[data-figure-group-name]').map((n) => n.text())
      expect(labelsApercu()).toEqual(['Écrit g1', 'Écrit g2'])
      expect(labelsEditeur()).toEqual(labelsApercu())
    } finally {
      apercu.unmount()
      editeur.wrapper.unmount()
    }
  })

  it('sans conteneur, Aperçu et Modifier ne rendent aucun nom ; recréé, les deux retrouvent les noms auto (#1607)', async () => {
    const docSansConteneur = figDoc(spec, TEXTES_SIX)
    const apercu = monterApercu(docSansConteneur)
    const editeur = await monterEditeur(docSansConteneur)
    try {
      expect(apercu.findAll('[data-figure-group-name]')).toHaveLength(0)
      expect(editeur.wrapper.findAll('[data-figure-group-name]')).toHaveLength(0)

      selectionnerFigure(editeur.ed)
      editeur.vm.toolbarActions.addFigureTextElement('figureGroupNames')
      await settle()
      expect(editeur.wrapper.findAll('[data-figure-group-name]').map((n) => n.text())).toEqual(['Nom auto', 'Deuxième'])
      const recree = monterApercu(editeur.docRef.value)
      try {
        expect(recree.findAll('[data-figure-group-name]').map((n) => n.text())).toEqual(['Nom auto', 'Deuxième'])
      } finally { recree.unmount() }
    } finally {
      apercu.unmount()
      editeur.wrapper.unmount()
    }
  })

  it('la rangée des noms est sous le graphique et partage la grille de colonnes des anneaux (une seule définition)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const docCss = readFileSync(join(process.cwd(), 'src/atelier/cahierDoc.css'), 'utf8')
    const grilleCss = readFileSync(join(process.cwd(), 'src/cahier/figure/marks/grilleGroupes.css'), 'utf8')
    const donutSource = readFileSync(join(process.cwd(), 'src/cahier/figure/marks/CahierDonutChart.vue'), 'utf8')
    expect(docCss).toMatch(/"chart"\s+"groupnames"\s+"axisx"/)
    expect(docCss).toMatch(/\.cahier-figure-group-names\s*\{[^}]*grid-area:\s*groupnames/s)
    // La grille de colonnes (11rem, gap, colonne unique ≤760 px) n'existe qu'une
    // fois, dans le fichier partagé, et porte la même classe sur les plots et les noms.
    expect(docCss).not.toContain('repeat(auto-fit')
    expect(docCss).not.toContain('minmax(min(11rem')
    expect(grilleCss).toMatch(/\.cahier-grille-groupes\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\(11rem,\s*100%\),\s*1fr\)\)/s)
    expect(grilleCss).toMatch(/\.cahier-grille-groupes\s*\{[^}]*gap:\s*var\(--figure-gap-groupes,\s*var\(--space-4\)\)/s)
    expect(grilleCss).toMatch(/@media \(max-width: 760px\)\s*\{\s*\.cahier-grille-groupes\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/)
    expect(donutSource).toContain('class="cahier-donut__plots cahier-grille-groupes"')
    expect(donutSource).toContain("import './grilleGroupes.css'")
  })
})

describe('Noms de groupe Anneau — le champ « Nom du groupe » et le nœud du document (#1600)', () => {
  const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom automatique')], 'g1')] })

  async function monterToileAnneau(anneauSpec: FigureAnneauSpec, specComplete: CahierFigureSpec) {
    const { default: AnneauCanvas } = await import('@/cahier/figure/anneau/AnneauCanvas.vue')
    const modele = composeFigure({ spec: resoudreSpecFigure(specComplete, LISTE_CONDITIONS_VIDE), reference: atelierReferenceFixture, cohorts, discovery, cahierTerritory: cahier }).anneau ?? null
    const w = mount(AnneauCanvas, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        spec: anneauSpec,
        modele,
        reference: atelierReferenceFixture,
        cahier,
        discovery,
        cible: { kind: 'groupe', groupeId: 'g1' },
      },
    })
    return { w, modele }
  }

  it('un nom écrit sur la page est ce que le champ du dialogue montre ; changer le champ et valider met à jour le nœud ; vider redevient automatique', async () => {
    // 1. Nom écrit sur la page : la spec stockée ne porte aucun libellé de groupe.
    const docPage = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Nom de la page', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ])
    const { wrapper, docRef, vm, ed } = await monterEditeur(docPage)
    try {
      expect((figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau!.groupes[0]!.libelle).toBeUndefined()
      selectionnerFigure(ed)
      await settle()
      // Le dialogue reçoit une spec dérivée dont le libellé suit le nœud du document.
      const derive = vm.toolbarState.figureSpec as CahierFigureSpec
      expect(derive.anneau!.groupes[0]!.libelle).toBe('Nom de la page')
      const toile = await monterToileAnneau(derive.anneau!, derive)
      try {
        expect((toile.w.find('[data-libelle-groupe-anneau]').element as HTMLInputElement).value).toBe('Nom de la page')
      } finally { toile.w.unmount() }

      // 2. Le champ change et le dialogue valide : le nœud du document suit,
      // la spec stockée reste sans libellé (le document est la seule source).
      const toile2 = await monterToileAnneau(derive.anneau!, derive)
      try {
        const champ = toile2.w.find('[data-libelle-groupe-anneau]')
        await champ.setValue('Mon créneau')
        await champ.trigger('change')
        const anneauModifie = toile2.w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
        vm.toolbarActions.applyFigureSpec({ ...derive, anneau: anneauModifie })
        await settle()
      } finally { toile2.w.unmount() }
      expect(nomsDuDoc(ed)).toEqual([{ groupeId: 'g1', texte: 'Mon créneau', auto: false, gras: false }])
      expect((figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau!.groupes[0]!.libelle).toBeUndefined()
      expect('libelle' in (figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau!.groupes[0]!).toBe(false)
      // Aperçu et Modifier affichent le même nom écrit.
      const apercu = mount(DocumentRenderer, {
        props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: docRef.value, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
      })
      try {
        expect(apercu.find('[data-figure-group-name="g1"]').text()).toBe('Mon créneau')
      } finally { apercu.unmount() }

      // Le dialogue rouvert montre le nom écrit.
      selectionnerFigure(ed)
      await settle()
      const deriveApres = vm.toolbarState.figureSpec as CahierFigureSpec
      expect(deriveApres.anneau!.groupes[0]!.libelle).toBe('Mon créneau')
      const toile3 = await monterToileAnneau(deriveApres.anneau!, deriveApres)
      try {
        expect((toile3.w.find('[data-libelle-groupe-anneau]').element as HTMLInputElement).value).toBe('Mon créneau')

        // 3. Champ vidé + Valider : le nœud redevient automatique et le modèle le nomme.
        const champ3 = toile3.w.find('[data-libelle-groupe-anneau]')
        await champ3.setValue('')
        await champ3.trigger('change')
        const anneauVide = toile3.w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
        vm.toolbarActions.applyFigureSpec({ ...deriveApres, anneau: anneauVide })
        await settle()
      } finally { toile3.w.unmount() }

      const noms = nomsDuDoc(ed)
      expect(noms[0]).toEqual({ groupeId: 'g1', texte: 'Nom automatique', auto: true, gras: false })
      expect((figureDuDoc(ed).attrs.spec as CahierFigureSpec).anneau!.groupes[0]!.libelle).toBeUndefined()
    } finally { wrapper.unmount() }
  })

  it('un groupe ajouté au dialogue avec un « Nom du groupe » tapé garde ce nom écrit : Valider, rechargement, Aperçu, Modifier', async () => {
    const docInitial = figDoc(spec, [
      ...TEXTES_SIX.slice(0, 4),
      conteneurNoms([{ groupeId: 'g1', texte: 'Nom écrit', auto: false }]),
      ...TEXTES_SIX.slice(4),
    ])
    const { wrapper, docRef, vm, ed } = await monterEditeur(docInitial)
    try {
      selectionnerFigure(ed)
      await settle()
      // Le dialogue ajoute un groupe (cible « nouvelle ») puis tape son « Nom du groupe ».
      const derive = vm.toolbarState.figureSpec as CahierFigureSpec
      const anneauAvecNouveau = ajouterAnneauParts(
        derive.anneau!, { kind: 'nouvelle' }, [part(cellB)], discovery as any,
      )
      const nouveauGroupe = groupesAnneau(anneauAvecNouveau).find((g) => g.id !== 'g1')!
      expect(nouveauGroupe).toBeTruthy()
      const specBrouillon: CahierFigureSpec = { ...derive, anneau: anneauAvecNouveau }
      const toile = await monterToileAnneau(specBrouillon.anneau!, specBrouillon)
      try {
        const champ = toile.w.find(`[data-groupe-anneau="${nouveauGroupe.id}"] [data-libelle-groupe-anneau]`)
        expect(champ.exists()).toBe(true)
        await champ.setValue('Mon groupe neuf')
        await champ.trigger('change')
        const anneauModifie = toile.w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
        vm.toolbarActions.applyFigureSpec({ ...derive, anneau: anneauModifie })
        await settle()
      } finally { toile.w.unmount() }

      // Le nœud écrit du nouveau groupe porte le nom tapé ; l'ancien nom écrit reste.
      expect(nomsDuDoc(ed).map((n) => [n.groupeId, n.texte, n.auto])).toEqual([
        ['g1', 'Nom écrit', false],
        [nouveauGroupe.id, 'Mon groupe neuf', false],
      ])
      const specStockee = figureDuDoc(ed).attrs.spec as CahierFigureSpec
      expect(specStockee.anneau!.groupes[0]!.libelle).toBeUndefined()
      expect(JSON.stringify(specStockee.anneau).includes('libelle')).toBe(false)

      // Modifier affiche le nom tapé comme texte du document, l'Aperçu aussi.
      expect(wrapper.find(`[data-figure-group-name="${nouveauGroupe.id}"]`).text()).toBe('Mon groupe neuf')
      const apercu = mount(DocumentRenderer, {
        props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: docRef.value, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
      })
      try {
        expect(apercu.find('[data-figure-group-name="g1"]').text()).toBe('Nom écrit')
        expect(apercu.find(`[data-figure-group-name="${nouveauGroupe.id}"]`).text()).toBe('Mon groupe neuf')
      } finally { apercu.unmount() }

      // Rechargement par le parseur du cahier : le nom tapé survit, et le
      // dialogue rouvert le montre dans le champ du groupe neuf.
      const parse = parseCahier({ schemaVersion: 3, id: 'c1', title: 'Cahier', pages: [{ id: 'p1', title: 'Page', document: docRef.value }] })
      expect(parse.ok).toBe(true)
      if (!parse.ok) return
      const recharge = parse.cahier.pages[0]!.document
      expect(documentInvalidPath(recharge)).toBeNull()
      const deuxieme = await monterEditeur(recharge)
      try {
        expect(nomsDuDoc(deuxieme.ed).map((n) => [n.groupeId, n.texte, n.auto])).toEqual([
          ['g1', 'Nom écrit', false],
          [nouveauGroupe.id, 'Mon groupe neuf', false],
        ])
        selectionnerFigure(deuxieme.ed)
        await settle()
        const deriveRecharge = deuxieme.vm.toolbarState.figureSpec as CahierFigureSpec
        expect(deriveRecharge.anneau!.groupes[nouveauGroupe.index]!.libelle).toBe('Mon groupe neuf')
      } finally { deuxieme.wrapper.unmount() }
    } finally { wrapper.unmount() }
  })

  it('ancien document Anneau sans conteneur : le nom tapé pour un groupe neuf crée le conteneur et son nœud écrit', async () => {
    const base = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Nom auto')], 'g1')] })
    const legacy: CahierFigureSpec = {
      ...base,
      anneau: { ...base.anneau!, groupes: [{ ...base.anneau!.groupes[0]!, libelle: 'Ancien nom' }] },
    }
    // Contexte encore en chargement : la synchro de montage n'a pas créé le
    // conteneur, on est exactement dans le cas d'un ancien document lisible.
    const { wrapper, docRef, vm, ed } = await monterEditeur(figDoc(legacy, TEXTES_SIX), { loading: true })
    try {
      selectionnerFigure(ed)
      await settle()
      let enTeteConteneur = false
      figureDuDoc(ed).forEach((child: any) => { if (child.type.name === 'figureGroupNames') enTeteConteneur = true })
      expect(enTeteConteneur).toBe(false)

      const derive = vm.toolbarState.figureSpec as CahierFigureSpec
      expect(derive.anneau!.groupes[0]!.libelle).toBe('Ancien nom')
      const anneauAvecNouveau = ajouterAnneauParts(
        derive.anneau!, { kind: 'nouvelle' }, [part(cellB)], discovery as any,
      )
      const nouveauGroupe = groupesAnneau(anneauAvecNouveau).find((g) => g.id !== 'g1')!
      const specBrouillon: CahierFigureSpec = { ...derive, anneau: anneauAvecNouveau }
      const toile = await monterToileAnneau(specBrouillon.anneau!, specBrouillon)
      try {
        const champ = toile.w.find(`[data-groupe-anneau="${nouveauGroupe.id}"] [data-libelle-groupe-anneau]`)
        await champ.setValue('Nom tapé neuf')
        await champ.trigger('change')
        const anneauModifie = toile.w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
        vm.toolbarActions.applyFigureSpec({ ...derive, anneau: anneauModifie })
        await settle()
      } finally { toile.w.unmount() }

      // Le « Valider » crée le conteneur et les deux nœuds écrits (ancien nom
      // migré + nom tapé), et la spec perd ses libellés.
      expect(nomsDuDoc(ed).map((n) => [n.groupeId, n.texte, n.auto])).toEqual([
        ['g1', 'Ancien nom', false],
        [nouveauGroupe.id, 'Nom tapé neuf', false],
      ])
      const specStockee = figureDuDoc(ed).attrs.spec as CahierFigureSpec
      expect(JSON.stringify(specStockee.anneau).includes('libelle')).toBe(false)

      const apercu = mount(DocumentRenderer, {
        props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: docRef.value, reference: atelierReferenceFixture, cohorts, discovery, territoire: cahier },
      })
      try {
        expect(apercu.find('[data-figure-group-name="g1"]').text()).toBe('Ancien nom')
        expect(apercu.find(`[data-figure-group-name="${nouveauGroupe.id}"]`).text()).toBe('Nom tapé neuf')
      } finally { apercu.unmount() }

      // Rechargement normal : la synchro complète conserve les noms écrits.
      const recharge = await monterEditeur(docRef.value)
      try {
        expect(nomsDuDoc(recharge.ed).map((n) => [n.groupeId, n.texte, n.auto])).toEqual([
          ['g1', 'Ancien nom', false],
          [nouveauGroupe.id, 'Nom tapé neuf', false],
        ])
      } finally { recharge.wrapper.unmount() }
    } finally { wrapper.unmount() }
  })
})
