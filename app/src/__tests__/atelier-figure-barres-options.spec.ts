import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'

/**
 * #1369 — une option de Barres (orientation, échelle, tri, repère, nom,
 * couleur) ou une édition « Modifier » recompose la Figure déjà montée : la
 * clé de recomposition de la vue de la Figure lit la part Barres.
 */

import DocumentEditor from '../atelier/DocumentEditor.vue'
import { cellKey } from '../atelier/state'
import { documentInvalidPath } from '@/cahier/document'
import { figureTextContentFromSpec } from '@/cahier/conversion'
import { figurePourPrereglage } from '@/cahier/figure/prereglages'

const cell = { resource: 'ra', coordinates: {} }
// #1539: couleur portée par encodings.colour (plus bars.colourSource).
const SPEC = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'level', level: 'commune' },
  encodings: { colour: { kind: 'source', par: 'cellule' } },
  display: { },
  texts: {},
  bars: {
    bars: [{ segments: [{ cell, territory: { kind: 'cahier' } }] }, { segments: [{ cell, territory: { kind: 'cahier' } }] }],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
  },
}
const textes = () => ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
  .map((type) => ({ type, attrs: { auto: true, textAlign: 'left' } }))

function entreesLegende(ed: any) {
  const entrees: Array<{ key: string; auto: boolean; texte: string; pos: number; node: any }> = []
  ed.state.doc.descendants((n: any, p: number) => {
    if (n.type.name === 'figureLegendEntry') {
      entrees.push({ key: String(n.attrs.key), auto: n.attrs.auto !== false, texte: n.textContent, pos: p, node: n })
    }
  })
  return entrees
}

const specTerritoires = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'level', level: 'commune' },
  // #1539: couleur par territoire via encodage partagé (anciennement bars.colourSource).
  encodings: { colour: { kind: 'source', par: 'territoire' } },
  display: { },
  texts: {},
  bars: {
    bars: [
      { segments: [{ cell: { resource: 'ra', coordinates: {} }, territory: { kind: 'fixed', type: 'region', id: '53' } }] },
      { segments: [{ cell: { resource: 'ra', coordinates: {} }, territory: { kind: 'fixed', type: 'commune', id: '35238' } }] },
    ],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
  },
}
const figureTerritoires = { type: 'figure', attrs: { spec: specTerritoires, width: 'full', align: 'left', height: 'normal', id: 'fig-t' }, content: textes() }
const figure = { type: 'figure', attrs: { spec: SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-o' }, content: textes() }
const specNuage = {
  prereglage: 'nuage', mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: { x: cell, y: cell },
  display: { },
  texts: {},
}
const figureNuage = { type: 'figure', attrs: { spec: specNuage, width: 'full', align: 'left', height: 'normal', id: 'fig-n' }, content: textes() }
const specNuageRef = { ...specNuage, encodings: { ...specNuage.encodings, colour: { kind: 'reference', attribute: 'littoral' } } }
const figureNuageRef = { type: 'figure', attrs: { spec: specNuageRef, width: 'full', align: 'left', height: 'normal', id: 'fig-nr' }, content: textes() }
const dansTableau = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: {}, content: [figure] }] }] }

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 30))
}

async function monter(content: unknown[], selectionnerFigure = true) {
  const cohorte = {
    key: `${cellKey({ resource: 'ra', coordinates: {} })}|commune`, cell: { resource: 'ra', coordinates: {} }, level: 'commune',
    availability: { status: 'available' },
    values: [{ territory: '35238', type: 'commune', nom: 'Rennes', value: 10, status: 'measured', sources: [] }],
  }
  const cohorteRegion = {
    key: `${cellKey({ resource: 'ra', coordinates: {} })}|region`, cell: { resource: 'ra', coordinates: {} }, level: 'region',
    availability: { status: 'available' },
    values: [{ territory: '53', type: 'region', nom: 'Bretagne', value: 5, status: 'measured', sources: [] }],
  }
  const ctx = {
    reference: ref<any>([
      { territoire: '35238', nom: 'Rennes', type: 'commune', departement: '35', epci: '200000001', littoral_code: 'C', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville' },
      { territoire: '53', nom: 'Bretagne', type: 'region', departement: null, epci: null },
      { territoire: '200000001', nom: 'Métropole test', type: 'epci', departement: '35', epci: null },
      { territoire: '35', nom: 'Ille-et-Vilaine', type: 'departement', departement: null, epci: null },
    ]),
    cohorts: ref<any[]>([cohorte, cohorteRegion]), discovery: ref<any>([{ resource_id: 'ra', label: 'Indicateur A' }]),
    loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
  }
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc: ref({ type: 'doc', content } as any) } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  let pos = -1
  ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'figure' && pos < 0) pos = p })
  if (selectionnerFigure && pos >= 0) ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
  // Le document émis au parent (attributs de session racine retirés, #1654) : c'est lui, le contrat stocké.
  const docEmis = () => (wrapper.vm as unknown as { doc: unknown }).doc
  return { wrapper, vm, ed, docEmis }
}

describe('la Figure de Barres montée se recompose quand ses options changent (#1369)', () => {
  it('Lignes / Colonnes, échelle 0–100 % : le dessin suit l\'option', async () => {
    const { wrapper, vm } = await monter([figure])
    expect(wrapper.find('.cahier-barres').attributes('data-orientation')).toBe('colonnes')
    vm.toolbarActions.setFigureBars({ orientation: 'lignes' })
    await settle()
    expect(wrapper.find('.cahier-barres').attributes('data-orientation')).toBe('lignes')
    vm.toolbarActions.setFigureBars({ percentScale: true })
    await settle()
    expect(wrapper.find('.cahier-barres').attributes('data-echelle-pourcent')).toBe('')
    wrapper.unmount()
  })

  it('« Noms des barres » (display.names) recompose la figure montée : les noms disparaissent puis reviennent (#1564)', async () => {
    const { wrapper, vm } = await monter([figure])
    expect(wrapper.findAll('.cahier-barres__nom')).toHaveLength(2)
    vm.toolbarActions.setFigureDisplay('names', false)
    await settle()
    expect(wrapper.findAll('.cahier-barres__nom')).toHaveLength(0)
    vm.toolbarActions.setFigureDisplay('names', true)
    await settle()
    expect(wrapper.findAll('.cahier-barres__nom')).toHaveLength(2)
    wrapper.unmount()
  })

  it('les repères du Nuage branchés sur la page se dessinent par axe, indépendamment (#1369 r15)', async () => {
    const { wrapper, vm } = await monter([figureNuage])
    expect(wrapper.find('[data-repere]').exists()).toBe(false)
    vm.toolbarActions.setFigureRepere('y', { value: 7, axis: 'y' })
    await settle()
    const repere = wrapper.find('[data-repere]')
    expect(repere.exists()).toBe(true)
    // Sans libellé écrit : la ligne seule, aucun texte (#1369).
    expect(repere.find('line').exists()).toBe(true)
    expect(repere.find('text').exists()).toBe(false)
    vm.toolbarActions.setFigureRepere('y', { value: 7, label: 'Seuil', axis: 'y' })
    await settle()
    expect(wrapper.find('[data-repere] text').text()).toBe('Seuil')
    // L'axe X en plus, simultanément ; éteindre Y laisse X.
    vm.toolbarActions.setFigureRepere('x', { value: 3, label: 'Seuil X', axis: 'x' })
    await settle()
    expect(wrapper.findAll('[data-repere]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Seuil X')
    vm.toolbarActions.setFigureRepere('y', null)
    await settle()
    const restants = wrapper.findAll('[data-repere]')
    expect(restants).toHaveLength(1)
    expect(restants[0].text()).toContain('Seuil X')
    vm.toolbarActions.setFigureRepere('x', null)
    await settle()
    expect(wrapper.find('[data-repere]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('Barres : changer d’orientation déplace le repère sur le nouvel axe de mesure, valeur et libellé gardés (#1369 r15)', async () => {
    const { wrapper, vm } = await monter([figure])
    vm.toolbarActions.setFigureBars({ reperes: { y: { value: 7, label: 'Cible', axis: 'y' } } })
    await settle()
    expect(wrapper.find('[data-repere] text').text()).toBe('Cible')
    vm.toolbarActions.setFigureBars({ orientation: 'lignes' })
    await settle()
    let trouve: any = null
    vm.editor.state.doc.descendants((n: any) => { if (n.type.name === 'figure') trouve = n.attrs.spec })
    expect(trouve.bars.reperes).toEqual({ x: { value: 7, label: 'Cible', axis: 'x' } })
    const ligne = wrapper.find('[data-repere] line')
    expect(ligne.attributes('x1')).toBe(ligne.attributes('x2'))
    expect(wrapper.find('[data-repere] text').text()).toBe('Cible')
    wrapper.unmount()
  })

  it('le titre de la légende de couleur suit la source quand il est auto, et survit édité (#1369 r17)', async () => {
    const { wrapper, vm } = await monter([figure])
    const titreLegende = () => {
      let titre = ''
      vm.editor.state.doc.descendants((n: any) => {
        if (n.type.name === 'figureLegend') {
          let vuEntree = false
          n.forEach((petit: any) => {
            if (petit.type.name === 'figureLegendEntry') vuEntree = true
            else if (!vuEntree && petit.type.name === 'text') titre += petit.text ?? ''
          })
        }
      })
      return titre.trim()
    }
    // Source Cellule par défaut (SPEC) : titre « Variable ».
    expect(titreLegende()).toBe('Variable')
    expect(entreesLegende(vm.editor).length).toBeGreaterThan(0)
    // Basculer la source met à jour le titre auto. #1539: via encodage couleur partagé.
    const specCourante = (): any => { let s: any; vm.editor.state.doc.descendants((n: any) => { if (n.type.name === 'figure') s = n.attrs.spec }); return s }
    vm.toolbarActions.applyFigureSpec({ ...specCourante(), encodings: { ...specCourante().encodings, colour: { kind: 'source', par: 'territoire' } } })
    await settle()
    expect(titreLegende()).toBe('Territoire')
    // Éditer le titre le fige (auto: false par le plugin), puis la source ne l'écrase plus.
    let posLegende = -1
    vm.editor.state.doc.descendants((n: any, p: number) => {
      if (n.type.name === 'figureLegend' && posLegende < 0) posLegende = p
    })
    vm.editor.view.dispatch(vm.editor.state.tr.insertText('Mes modes', posLegende + 1))
    await settle()
    expect(titreLegende()).toContain('Mes modes')
    vm.toolbarActions.applyFigureSpec({ ...specCourante(), encodings: { ...specCourante().encodings, colour: { kind: 'source', par: 'cellule' } } })
    await settle()
    expect(titreLegende()).toContain('Mes modes')
    expect(titreLegende()).not.toBe('Variable')
    wrapper.unmount()
  })

  it('Nuage en Couleur référence : palette et couleur personnalisée recolorent points et légende (#1369 r18)', async () => {
    const { wrapper, vm } = await monter([figureNuageRef])
    const remplissage = () => wrapper.find('.cahier-scatter-points circle').attributes('fill')
    const avant = remplissage()
    expect(avant).toBeTruthy()
    // Nuage inchangé : pas de titre de légende à entrées (le titre d'échelle vit
    // dans son propre nœud de légende, au-dessus de l'échelle).
    expect(wrapper.find('[data-figure-text="figureLegend"] .cahier-figure-legend-title').exists()).toBe(false)
    vm.toolbarActions.setFigureCategoryColor('C', '#123123')
    await settle()
    expect(remplissage()).toBe('#123123')
    vm.toolbarActions.setFigureColours({ scale: null, categories: { C: '#abcdef' } })
    await settle()
    expect(remplissage()).toBe('#abcdef')
    wrapper.unmount()
  })

  it('Barres : un repère variable appliqué par le sélecteur atterrit dans la part Barres et se dessine (#1369 r19)', async () => {
    const { wrapper, vm } = await monter([figure])
    const specDe = () => {
      let trouve: any = null
      vm.editor.state.doc.descendants((n: any) => { if (n.type.name === 'figure') trouve = n.attrs.spec })
      return trouve
    }
    // Chemin du dialogue « Choisir une variable… » : l'action du sélecteur.
    vm.toolbarActions.setFigureRepere('y', { cellule: cell, axis: 'y' })
    await settle()
    expect(specDe().reperes).toBeUndefined()
    expect(specDe().bars.reperes).toEqual({ y: { cellule: cell, axis: 'y' } })
    // Dessiné sur la valeur servie du territoire lié au Cahier (région par défaut ici : 5).
    expect(wrapper.find('[data-repere]').exists()).toBe(true)
    const ligneY = wrapper.find('[data-repere] line')
    expect(ligneY.attributes('y1')).toBe(ligneY.attributes('y2'))
    // Bascule d'orientation : la variable suit l'axe de mesure.
    vm.toolbarActions.setFigureBars({ orientation: 'lignes' })
    await settle()
    expect(specDe().bars.reperes).toEqual({ x: { cellule: cell, axis: 'x' } })
    const ligneX = wrapper.find('[data-repere] line')
    expect(ligneX.attributes('x1')).toBe(ligneX.attributes('x2'))
    // Retour en fixe par le même chemin d'action.
    vm.toolbarActions.setFigureRepere('x', { value: 3, axis: 'x' })
    await settle()
    expect(specDe().bars.reperes).toEqual({ x: { value: 3, axis: 'x' } })
    wrapper.unmount()
  })

  it('un « Valider » qui change la Couleur purge ses couleurs héritées ; la même Cellule les garde (#1369 r15)', async () => {
    const { wrapper, vm } = await monter([figureNuage])
    const specDe = () => {
      let trouve: any = null
      vm.editor.state.doc.descendants((n: any) => { if (n.type.name === 'figure') trouve = n.attrs.spec })
      return trouve
    }
    vm.toolbarActions.applyFigureSpec({ ...specNuage, colours: { categories: { A: '#111111' } } })
    await settle()
    expect(specDe().colours?.categories).toEqual({ A: '#111111' })
    // Même Cellule de Couleur révalidée : les catégories explicites survivent.
    vm.toolbarActions.applyFigureSpec({ ...specNuage, colours: { categories: { A: '#111111' } } })
    await settle()
    expect(specDe().colours?.categories).toEqual({ A: '#111111' })
    // Nouvelle variable de Couleur : les couleurs héritées sont purgées.
    vm.toolbarActions.applyFigureSpec({
      ...specNuage,
      encodings: { ...specNuage.encodings, colour: { resource: 'rb', coordinates: {} } },
      colours: { categories: { A: '#111111' } },
    })
    await settle()
    expect(specDe().colours).toBeUndefined()
    wrapper.unmount()
  })

  it('même dans une cellule de Tableau, un « Valider » de Modifier change le dessin', async () => {
    const { wrapper, vm } = await monter([dansTableau])
    expect(wrapper.find('td .cahier-barres').attributes('data-orientation')).toBe('colonnes')
    vm.toolbarActions.editFigure()
    vm.toolbarActions.applyFigureSpec({ ...SPEC, bars: { ...SPEC.bars, orientation: 'lignes' } })
    await settle()
    expect(wrapper.find('td .cahier-barres').attributes('data-orientation')).toBe('lignes')
    wrapper.unmount()
  })

  it('le nom d’une barre s’édite sur la figure de la page et s’écrit dans la spec (#1369 r7)', async () => {
    const { wrapper, vm } = await monter([figure])
    await wrapper.find('[data-nom-barre="barre-0"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Nom de la première barre')
    await champ.trigger('keydown', { key: 'Enter' })
    await settle()
    let labels: unknown
    vm.editor.state.doc.descendants((n: any) => {
      if (n.type.name === 'figure') labels = n.attrs.spec.axes?.x?.labelOverrides
    })
    expect(labels).toEqual({ 'barre-0': 'Nom de la première barre' })
    expect(wrapper.find('[data-nom-barre="barre-0"]').text()).toContain('Nom de la première barre')
    wrapper.unmount()
  })

  it('l’étiquette d’un créneau groupé s’édite sur la page (mousedown compris) et s’écrit dans la spec (#1452 revue)', async () => {
    const specGroupe = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { }, texts: {},
      bars: {
        bars: [{
          id: 'g1',
          barres: [
            { id: 'ba', segments: [{ cell, territory: { kind: 'fixed', type: 'commune', id: '35238' } }] },
            { id: 'bb', segments: [{ cell, territory: { kind: 'fixed', type: 'region', id: '53' } }] },
          ],
        }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    const figureGroupe = { type: 'figure', attrs: { spec: specGroupe, width: 'full', align: 'left', height: 'normal', id: 'fig-g' }, content: textes() }
    const { wrapper, vm } = await monter([figureGroupe as any])
    const libelleDe = () => {
      let libelle: unknown
      vm.editor.state.doc.descendants((n: any) => {
        if (n.type.name === 'figure') libelle = n.attrs.spec.axes?.x?.labelOverrides?.g1
      })
      return libelle
    }
    const titreFigure = () => {
      let titre = ''
      vm.editor.state.doc.descendants((n: any) => {
        if (n.type.name === 'figureTitle') titre = n.textContent
      })
      return titre.trim()
    }
    // Le mousedown réel du navigateur passe par shouldSelectFigure : l'étiquette de créneau y est exemptée.
    await wrapper.find('[data-nom-groupe="g1"]').trigger('mousedown')
    await wrapper.find('[data-nom-groupe="g1"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('  Mon créneau  ')
    await champ.trigger('keydown', { key: 'Enter' })
    await settle()
    expect(libelleDe()).toBe('Mon créneau')
    expect(wrapper.find('[data-nom-groupe="g1"]').text()).toContain('Mon créneau')
    // Vider le champ rend le nom automatique de la première sous-barre.
    await wrapper.find('[data-nom-groupe="g1"]').trigger('click')
    const champ2 = wrapper.find('[data-edition-nom]')
    await champ2.setValue('   ')
    await champ2.trigger('keydown', { key: 'Enter' })
    await settle()
    expect(libelleDe()).toBeUndefined()
    // La part commune (l'indicateur) monte au titre : le nom auto du créneau ne garde que son territoire (#1564).
    expect(titreFigure()).toBe('Indicateur A')
    expect(wrapper.find('[data-nom-groupe="g1"]').text()).toContain('Rennes')
    expect(wrapper.find('[data-nom-groupe="g1"]').text()).not.toContain('Indicateur A')
    wrapper.unmount()
  })

  it('la légende de la page rend les nœuds d’entrée : glyphe carré hors texte, texte du document (#1369)', async () => {
    const { wrapper } = await monter([figure])
    const legende = wrapper.find('[data-figure-text="figureLegend"]')
    expect(legende.exists()).toBe(true)
    const entreesDom = legende.findAll('.cahier-figure-legend-entry')
    expect(entreesDom).toHaveLength(1)
    // Le titre de la légende est un bloc partagé AVANT les entrées (comme le
    // titre de l'échelle du Nuage), pas à côté.
    const titreDom = legende.find('.cahier-figure-legend-title')
    expect(titreDom.exists()).toBe(true)
    expect(titreDom.text()).toBe('Variable')
    expect(legende.element.innerHTML.indexOf('cahier-figure-legend-title'))
      .toBeLessThan(legende.element.innerHTML.indexOf('cahier-figure-legend-entry'))
    const feuille = readFileSync(join(process.cwd(), 'src/atelier/cahierDoc.css'), 'utf8')
    expect(feuille).toContain('.cahier-figure-legend-title')
    expect(feuille).toMatch(/\.cahier-figure-legend-title[^{]*\{[^}]*display:\s*block/)
    expect(feuille).toMatch(/\.cahier-figure-legend-title[^{]*\{[^}]*flex:\s*0 0 100%/)
    expect(entreesDom[0]!.attributes('data-legend-key')).toBe(cellKey({ resource: 'ra', coordinates: {} }))
    const glyphe = entreesDom[0]!.find('.cahier-figure-legend-mark--square')
    expect(glyphe.exists()).toBe(true)
    expect(glyphe.attributes('contenteditable')).toBe('false')
    expect(entreesDom[0]!.find('.cahier-figure-legend-entry-text').text()).toBe('Indicateur A')
    expect(legende.text()).not.toContain('·')
    // Pas de pastille de légende ordinaire devant les entrées (#1369) : la
    // règle CSS `:has(.cahier-figure-legend-entry)` masque le ::before.
    expect(legende.element.matches(':has(.cahier-figure-legend-entry)')).toBe(true)
    // Sans titre d'axe des catégories, sa rangée vide est masquée (#1369) :
    // le nœud ne porte que le <br> de remplissage, ciblé par la règle CSS.
    const axeX = wrapper.find('[data-figure-text="figureAxisX"]')
    expect(axeX.exists()).toBe(true)
    expect(axeX.element.querySelector(':only-child')?.tagName).toBe('BR')
    wrapper.unmount()
  })

  it('la zone graphique est un objet non éditable : ni caret ni sélection de texte n’y naissent (#1452 revue)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    const zone = wrapper.find('.cahier-figure-chart-area')
    expect(zone.attributes('contenteditable')).toBe('false')
    expect(wrapper.find('.cahier-barres').attributes('contenteditable')).toBe('false')
    // Les textes restent les seuls lieux de caret de la Figure.
    expect(wrapper.find('.cahier-figure-texts').exists()).toBe(true)
    const source = readFileSync(join(process.cwd(), 'src/atelier/FigureNodeView.vue'), 'utf8')
    expect(source).toContain('class="cahier-figure-chart-area" contenteditable="false"')
    expect(source).toContain('.cahier-figure-chart-area { user-select: none; cursor: pointer; }')
    expect(source).toContain('.cahier-figure-chart-area :deep(svg) { user-select: none; }')
    // Un mousedown né sur une barre atteint ProseMirror (#1646) : son MouseDown
    // amorce le glisser du nœud draggable (mightDrag) au lieu d'une sélection de
    // texte née du canvas — aucun preventDefault ni arrêt de notre part ne doit
    // barrer ce chemin, et le pointerdown souris non plus (prévenu, il tuerait
    // le mousedown compatible dont ProseMirror a besoin).
    let vu = 0
    vm.editor.view.dom.addEventListener('mousedown', () => { vu += 1 })
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    barre.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))
    await settle()
    expect(vu).toBe(1)
    const pointeur = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
    barre.dispatchEvent(pointeur)
    expect(pointeur.defaultPrevented).toBe(false)
    expect(vm.editor.state.selection.node?.type.name).toBe('figure')
    wrapper.unmount()
  })

  it('un dragstart né dans la Figure (canvas, titre, marge) porte la Figure entière en move, jamais un texte seul (#1646)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    try {
      const figureEl = wrapper.find('[data-cahier-figure]').element as HTMLElement
      // La Figure entière est la poignée de Tiptap : sans elle, son stopEvent
      // prévenait le dragstart (cible = domaine) ou le laissait au navigateur
      // (cible intérieure), et ProseMirror ne sérialisait jamais le nœud.
      expect(figureEl.hasAttribute('data-drag-handle')).toBe(true)
      let posTitre = -1
      let tailleTitre = 0
      vm.editor.state.doc.descendants((n: PMNode, p: number) => {
        if (n.type.name === 'figureTitle' && posTitre < 0) { posTitre = p; tailleTitre = n.content.size }
      })
      expect(posTitre).toBeGreaterThan(-1)
      const cas: Array<[string, Element]> = [
        ['canvas', wrapper.find('[data-barre="0"]').element],
        ['titre', wrapper.find('[data-figure-text="figureTitle"]').element],
        ['marge (grille)', wrapper.find('.cahier-figure-grid').element],
      ]
      for (const [nom, cible] of cas) {
        // Sélection de texte dans le titre : sans conversion, un dragstart
        // parti du titre sérialiserait ce texte seul (copie au dépôt).
        vm.editor.commands.setTextSelection({ from: posTitre + 1, to: posTitre + 1 + tailleTitre })
        expect(vm.editor.state.selection.node).toBeUndefined()
        const donnees = new Map<string, string>()
        const stub = {
          types: [],
          files: [],
          effectAllowed: 'uninitialized',
          dropEffect: 'none',
          setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
          getData: (type: string) => donnees.get(type) ?? '',
          clearData: () => donnees.clear(),
          setDragImage: () => undefined,
        }
        cible.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))
        const evenement = new MouseEvent('dragstart', { bubbles: true, cancelable: true })
        Object.defineProperty(evenement, 'dataTransfer', { value: stub })
        cible.dispatchEvent(evenement)
        await settle()
        expect(vm.editor.state.selection.node?.type.name, nom).toBe('figure')
        const dragging = vm.editor.view.dragging
        expect(dragging?.move, nom).toBe(true)
        expect(dragging?.slice.openStart, nom).toBe(0)
        expect(dragging?.slice.openEnd, nom).toBe(0)
        expect(dragging?.slice.content.childCount, nom).toBe(1)
        expect(dragging?.slice.content.firstChild?.type.name, nom).toBe('figure')
        expect(donnees.get('text/html') ?? '', nom).toContain('data-cahier-figure')
      }
    } finally {
      wrapper.unmount()
    }
  })

  it('une presse née dans la marge de la Figure amorce le glisser de ProseMirror (#1646 revue)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    try {
      const figureEl = wrapper.find('[data-cahier-figure]').element as HTMLElement
      const grille = wrapper.find('.cahier-figure-grid').element as HTMLElement
      // La Figure a un contentDOM, donc ProseMirror ne pose jamais
      // contenteditable=false sur son domaine (prosemirror-view ~1240) :
      // marges et intervalles héritent l'éditable, et le stopEvent par défaut
      // de Tiptap avalait leur mousedown (target.isContentEditable). Le
      // stopEvent de la Figure (editorSchema) laisse passer cette presse.
      // Initiation, pas un dragstart synthétique : le mousedown de marge doit
      // traverser le stopEvent, ProseMirror crée son MouseDown et pose
      // draggable sur le domaine pour le dragstart du navigateur.
      grille.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))
      await settle()
      const mouseDown = vm.editor.view.input.mouseDown
      expect(mouseDown).not.toBeNull()
      expect(typeof mouseDown.mightDrag).toBe('object')
      expect(figureEl.draggable).toBe(true)
    } finally {
      wrapper.unmount()
    }
  })

  it('le dépôt du drag de Figure déplace le nœud (source retirée, une copie à la cible) et un undo restaure (#1646 revue)', async () => {
    const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
    const { wrapper, vm } = await monter([
      paragraphe('Avant la figure'),
      figureTerritoires,
      paragraphe('Cible apres'),
      paragraphe('Paragraphe final'),
    ])
    try {
      const avant = JSON.stringify(vm.editor.getJSON())
      const donnees = new Map<string, string>()
      const stub = {
        types: [],
        files: [],
        effectAllowed: 'uninitialized',
        dropEffect: 'none',
        setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
        getData: (type: string) => donnees.get(type) ?? '',
        clearData: () => donnees.clear(),
        setDragImage: () => undefined,
      }
      // Même fixation coordonnées → position (voir plus bas), dès l'appui :
      // happy-dom résoudrait (0,0) dans le paragraphe initial.
      const posFigure = vm.editor.state.selection.from
      let posStub = { pos: posFigure + 1, inside: posFigure, affinity: 0 }
      vm.editor.view.posAtCoords = () => posStub
      const barre = wrapper.find('[data-barre="0"]').element
      barre.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))
      const depart = new MouseEvent('dragstart', { bubbles: true, cancelable: true })
      Object.defineProperty(depart, 'dataTransfer', { value: stub })
      barre.dispatchEvent(depart)
      await settle()
      expect(vm.editor.view.dragging?.slice.content.firstChild?.type.name).toBe('figure')
      // happy-dom n'a ni caretRangeFromPoint ni layout : la correspondance
      // coordonnées → position du drop est prouvée par le harnais navigateur ;
      // ici on la fixe à la fin du dernier paragraphe pour tester la
      // transaction de dépôt elle-même.
      posStub = { pos: vm.editor.state.doc.content.size, inside: -1, affinity: 0 }
      const paragraphes = wrapper.findAll('.ProseMirror > p')
      const derniere = paragraphes[paragraphes.length - 1]!.element
      const depot = new MouseEvent('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(depot, 'dataTransfer', { value: stub })
      derniere.dispatchEvent(depot)
      await settle()
      const apresTypes = (vm.editor.getJSON().content ?? []).map((n: { type: string }) => n.type)
      // Déplacée, pas copiée : une seule Figure, après « Cible apres ».
      expect(apresTypes.filter((t: string) => t === 'figure')).toHaveLength(1)
      expect(apresTypes.indexOf('figure')).toBeGreaterThan(1)
      expect(JSON.stringify(vm.editor.getJSON())).not.toBe(avant)
      expect(vm.editor.commands.undo()).toBe(true)
      await settle()
      expect(JSON.stringify(vm.editor.getJSON())).toBe(avant)
    } finally {
      wrapper.unmount()
    }
  })

  it('un dragstart né dans le champ d’édition d’un nom de barre reste un drag de texte du champ, pas un drag de la Figure (#1646 revue)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    try {
      const avant = JSON.stringify(vm.editor.getJSON())
      // Ouvre la boîte d'édition en place du nom de la première barre.
      const etiquette = wrapper.find('[data-nom-barre]').element
      etiquette.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      await settle()
      const champ = wrapper.find('[data-edition-nom]')
      expect(champ.exists()).toBe(true)
      const donnees = new Map<string, string>()
      const stub = {
        types: [],
        files: [],
        effectAllowed: 'uninitialized',
        dropEffect: 'none',
        setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
        getData: (type: string) => donnees.get(type) ?? '',
        clearData: () => donnees.clear(),
        setDragImage: () => undefined,
      }
      // Le navigateur émet ce dragstart pour un texte sélectionné dans le champ :
      // le stopEvent de la Figure doit le laisser au champ (défaut Tiptap pour
      // les contrôles) — ProseMirror ne doit ni sérialiser la Figure ni poser
      // son view.dragging.
      const depart = new MouseEvent('dragstart', { bubbles: true, cancelable: true })
      Object.defineProperty(depart, 'dataTransfer', { value: stub })
      champ.element.dispatchEvent(depart)
      await settle()
      expect(vm.editor.view.dragging).toBeNull()
      expect(donnees.size).toBe(0)
      expect(stub.effectAllowed).toBe('uninitialized')
      expect(JSON.stringify(vm.editor.getJSON())).toBe(avant)
    } finally {
      wrapper.unmount()
    }
  })

  it('copier une Figure sélectionnée dont l’événement copie cible la marge sérialise la Figure (#1646 revue)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    try {
      // Comportement gardé du stopEvent de la Figure : copy/cut/paste hors
      // textes rendent false (le défaut Tiptap rendait true sur les marges,
      // héritières de l'éditable) pour qu'une copie de la Figure sélectionnée
      // aboutisse même quand l'événement cible la grille.
      expect(vm.editor.state.selection.node?.type.name).toBe('figure')
      const donnees = new Map<string, string>()
      const pressePapier = {
        types: [],
        files: [],
        clearData: () => donnees.clear(),
        setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
        getData: (type: string) => donnees.get(type) ?? '',
      }
      const evenement = new Event('copy', { bubbles: true, cancelable: true })
      Object.defineProperty(evenement, 'clipboardData', { value: pressePapier })
      wrapper.find('.cahier-figure-grid').element.dispatchEvent(evenement)
      await settle()
      expect(evenement.defaultPrevented).toBe(true)
      expect(donnees.get('text/html') ?? '').toContain('data-cahier-figure')
      expect(donnees.get('text/plain') ?? '').toContain('Rennes')
    } finally {
      wrapper.unmount()
    }
  })

  it('un dragstart du champ d’édition ne détourne ni la sélection de texte ailleurs ni le dragstart de Tiptap (#1646 revue 3)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    try {
      // Sélection de texte dans le titre — la Figure n'est PAS sélectionnée :
      // le onDragStart de Tiptap (écouteur bulle du domaine, poignée sur tout
      // le domaine) ne doit ni poser sa NodeSelection ni saisir une image de
      // la Figure pour un drag né dans le champ.
      let posTitre = -1
      let tailleTitre = 0
      vm.editor.state.doc.descendants((n: PMNode, p: number) => {
        if (n.type.name === 'figureTitle' && posTitre < 0) { posTitre = p; tailleTitre = n.content.size }
      })
      expect(posTitre).toBeGreaterThan(-1)
      vm.editor.commands.setTextSelection({ from: posTitre + 1, to: posTitre + 1 + tailleTitre })
      const selectionAvant = { from: vm.editor.state.selection.from, to: vm.editor.state.selection.to }
      expect(vm.editor.state.selection.node).toBeUndefined()
      const avant = JSON.stringify(vm.editor.getJSON())
      const etiquette = wrapper.find('[data-nom-barre]').element
      etiquette.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      await settle()
      const champ = wrapper.find('[data-edition-nom]')
      expect(champ.exists()).toBe(true)
      // Le clic d'ouverture peut avoir replacé la sélection PM : on repose la
      // sélection de texte, état précis du geste avant l'appui dans le champ.
      vm.editor.commands.setTextSelection({ from: posTitre + 1, to: posTitre + 1 + tailleTitre })
      const donnees = new Map<string, string>()
      let imagesGlissees = 0
      const stub = {
        types: [],
        files: [],
        effectAllowed: 'uninitialized',
        dropEffect: 'none',
        setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
        getData: (type: string) => donnees.get(type) ?? '',
        clearData: () => donnees.clear(),
        setDragImage: () => { imagesGlissees += 1 },
      }
      const depart = new MouseEvent('dragstart', { bubbles: true, cancelable: true })
      Object.defineProperty(depart, 'dataTransfer', { value: stub })
      champ.element.dispatchEvent(depart)
      await settle()
      expect(vm.editor.view.dragging).toBeNull()
      expect(imagesGlissees).toBe(0)
      expect(donnees.size).toBe(0)
      expect(vm.editor.state.selection.node).toBeUndefined()
      expect({ from: vm.editor.state.selection.from, to: vm.editor.state.selection.to }).toEqual(selectionAvant)
      expect(JSON.stringify(vm.editor.getJSON())).toBe(avant)
    } finally {
      wrapper.unmount()
    }
  })

  it('un dépôt dont le dragging PM a été perdu retombe sur une copie valide de la Figure (sémantique PM), jamais un crash (#1646)', async () => {
    const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
    const { wrapper, vm } = await monter([
      paragraphe('Avant la figure'),
      figureTerritoires,
      paragraphe('Cible apres'),
      paragraphe('Paragraphe final'),
    ])
    try {
      const avant = JSON.stringify(vm.editor.getJSON())
      const donnees = new Map<string, string>()
      const stub = {
        types: [],
        files: [],
        effectAllowed: 'uninitialized',
        dropEffect: 'none',
        setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
        getData: (type: string) => donnees.get(type) ?? '',
        clearData: () => donnees.clear(),
        setDragImage: () => undefined,
      }
      const posFigure = vm.editor.state.selection.from
      let posStub = { pos: posFigure + 1, inside: posFigure, affinity: 0 }
      vm.editor.view.posAtCoords = () => posStub
      const barre = wrapper.find('[data-barre="0"]').element
      barre.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))
      const depart = new MouseEvent('dragstart', { bubbles: true, cancelable: true })
      Object.defineProperty(depart, 'dataTransfer', { value: stub })
      barre.dispatchEvent(depart)
      await settle()
      expect(vm.editor.view.dragging?.slice.content.firstChild?.type.name).toBe('figure')
      // Condition du trace Firefox : le dragging PM est perdu avant le drop.
      // handleDrop retombe alors sur le HTML sérialisé : ce doit être une
      // copie VALIDE de la Figure (sémantique propre de PM hors dragging),
      // jamais une spec invalide ni un crash.
      vm.editor.view.dragging = null
      posStub = { pos: vm.editor.state.doc.content.size, inside: -1, affinity: 0 }
      const paragraphes = wrapper.findAll('.ProseMirror > p')
      const derniere = paragraphes[paragraphes.length - 1]!.element
      const depot = new MouseEvent('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(depot, 'dataTransfer', { value: stub })
      derniere.dispatchEvent(depot)
      await settle()
      const figures = (vm.editor.getJSON().content ?? []).filter((n: { type: string }) => n.type === 'figure')
      expect(figures).toHaveLength(2)
      expect((figures[1].attrs as { spec: unknown }).spec).toEqual(specTerritoires)
      expect(JSON.stringify(vm.editor.getJSON())).not.toContain('[object Object]')
      expect(vm.editor.commands.undo()).toBe(true)
      await settle()
      expect(JSON.stringify(vm.editor.getJSON())).toBe(avant)
    } finally {
      wrapper.unmount()
    }
  })

  it('copier-coller chaque espèce de Figure (textes formatés) la reconstruit à l’identique via le presse-papiers réel, document valide (#1646 revue 6)', async () => {
    const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
    const formate = (fig: unknown) => {
      const clone = JSON.parse(JSON.stringify(fig)) as { content: Array<{ type: string; attrs: Record<string, unknown>; content?: unknown }> }
      const titre = clone.content.find((n) => n.type === 'figureTitle')!
      titre.attrs = { auto: false, textAlign: 'center' }
      titre.content = [{
        type: 'text', text: 'Titre formaté',
        marks: [
          { type: 'bold' },
          { type: 'textStyle', attrs: { color: 'rgb(255, 0, 0)', fontSize: '20px', fontFamily: 'Manrope' } },
          { type: 'highlight', attrs: { color: '#ff0' } },
        ],
      }]
      return clone
    }
    const specCourbe = {
      prereglage: 'courbe', mark: 'line',
      rows: { kind: 'level', level: 'commune' },
      encodings: {}, display: { points: true, names: true }, texts: {},
      courbe: { series: [{ id: 'serie-a', cell: { resource: 'ra', coordinates: {} }, territory: { kind: 'cahier' } }], axe: 'horizon', nameSource: 'cellule' },
    }
    const figureCourbe = { type: 'figure', attrs: { spec: specCourbe, width: 'full', align: 'left', height: 'normal', id: 'fig-courbe' }, content: textes() }
    const specAnneau = {
      ...figurePourPrereglage('anneau', 'commune')!,
      anneau: {
        groupes: [{ id: 'g1', rings: [{ id: 'r1', parts: [{ cell: { resource: 'ra', coordinates: {} }, territory: { kind: 'cahier' } }], tourComplet: { kind: 'somme' } }] }],
        echelle: 'chacun-le-sien', tri: 'manuel',
      },
    }
    const figureAnneau = { type: 'figure', attrs: { spec: specAnneau, width: 'full', align: 'left', height: 'normal', id: 'fig-anneau' }, content: figureTextContentFromSpec(specAnneau) }
    const cas: Array<[string, unknown]> = [
      ['barres', formate(figure)],
      ['nuage', formate(figureNuage)],
      ['courbe', formate(figureCourbe)],
      ['anneau', formate(figureAnneau)],
    ]
    const sansAuto = (n: unknown): unknown => {
      if (Array.isArray(n)) return n.map(sansAuto)
      if (n !== null && typeof n === 'object') {
        return Object.fromEntries(Object.entries(n).filter(([k]) => k !== 'auto').map(([k, v]) => [k, sansAuto(v)]))
      }
      return n
    }
    for (const [nom, fig] of cas) {
      const { wrapper, vm, docEmis } = await monter([paragraphe('Avant'), fig, paragraphe('Apres')])
      try {
        const figuresAvant = (vm.editor.getJSON().content ?? []).filter((n: { type: string }) => n.type === 'figure')
        expect(figuresAvant, nom).toHaveLength(1)
        expect(documentInvalidPath(docEmis()), nom).toBeNull()
        // Copie réelle : le handler copy de PM sérialise la sélection (Figure).
        const donnees = new Map<string, string>()
        const pressePapierCopie = {
          types: [],
          files: [],
          clearData: () => donnees.clear(),
          setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
          getData: (type: string) => donnees.get(type) ?? '',
        }
        const evCopie = new Event('copy', { bubbles: true, cancelable: true })
        Object.defineProperty(evCopie, 'clipboardData', { value: pressePapierCopie })
        vm.editor.view.dom.dispatchEvent(evCopie)
        await settle()
        const html = donnees.get('text/html') ?? ''
        expect(html, nom).toContain('data-cahier-figure')
        expect(html, nom).not.toContain('[object Object]')
        // Collage réel en fin de document, à travers transformPastedHTML.
        vm.editor.commands.setTextSelection(vm.editor.state.doc.content.size)
        const pressePapierColle = {
          types: [],
          files: [],
          clearData: () => undefined,
          setData: () => undefined,
          getData: (type: string) => (type === 'text/html' ? html : donnees.get(type) ?? ''),
        }
        const evColle = new Event('paste', { bubbles: true, cancelable: true })
        Object.defineProperty(evColle, 'clipboardData', { value: pressePapierColle })
        vm.editor.view.dom.dispatchEvent(evColle)
        await settle()
        const figuresApres = (vm.editor.getJSON().content ?? []).filter((n: { type: string }) => n.type === 'figure')
        expect(figuresApres, nom).toHaveLength(2)
        // Identité de la Figure (spec, attributs, textes, formatage) ; les
        // drapeaux auto sont l'état de l'éditeur, basculés par l'insertion.
        expect(sansAuto(figuresApres[1]), nom).toEqual(sansAuto(figuresAvant[0]))
        expect(documentInvalidPath(docEmis()), nom).toBeNull()
      } finally {
        wrapper.unmount()
      }
    }
  })

  it('coller un HTML de Figure à spec corrompue dégrade en textes, sans Figure ni crash (#1646)', async () => {
    const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
    const { wrapper, vm } = await monter([paragraphe('Avant'), figureTerritoires, paragraphe('Apres')])
    try {
      vm.editor.commands.setTextSelection(vm.editor.state.doc.content.size)
      const htmlCorrompu = '<figure data-cahier-figure="" spec="[object Object]" width="full" align="left" height="normal" id="fig-x"><p data-figure-text="figureTitle" data-auto="true">Titre copie</p></figure>'
      const pressePapier = {
        types: [],
        files: [],
        clearData: () => undefined,
        setData: () => undefined,
        getData: (type: string) => (type === 'text/html' ? htmlCorrompu : ''),
      }
      const evColle = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(evColle, 'clipboardData', { value: pressePapier })
      vm.editor.view.dom.dispatchEvent(evColle)
      await settle()
      const figures = (vm.editor.getJSON().content ?? []).filter((n: { type: string }) => n.type === 'figure')
      expect(figures).toHaveLength(1)
      expect(JSON.stringify(vm.editor.getJSON())).toContain('Titre copie')
    } finally {
      wrapper.unmount()
    }
  })

  it('coller un corpus HTML hostile/étranger laisse un document que documentInvalidPath accepte (#1646 revue 6)', async () => {
    const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
    const { wrapper, vm, docEmis } = await monter([paragraphe('Avant')], false)
    try {
      vm.editor.commands.setTextSelection(vm.editor.state.doc.content.size)
      const corpus = [
        '<p class="MsoNormal" style="text-align:start;margin:0cm">Word <b>gras</b> <span style="color:#FF0000;font-size:22pt;font-family:Calibri">rouge</span></p>',
        '<h5>Petit titre</h5>',
        '<p style="text-align:banana">Alignement hors vocabulaire</p>',
        '<table><tbody><tr><td style="padding:13px;background-color:notacolor;border-width:9px;vertical-align:banana" colspan="x" data-colwidth="garbage">Cellule</td></tr></tbody></table>',
        '<figure data-cahier-figure="" spec="{&quot;mark&quot;:&quot;line&quot;}" width="banana" id="fig-z"><p data-figure-text="figureTitle">Titre corrompu</p></figure>',
        '<figure data-cahier-image="" width="huge"><img src="x" alt="x"></figure>',
        '<p><a href="https://example.com">Lien</a> <mark style="background-color:rgb(0,255,0)">surligné</mark></p>',
        '<ul><li>Item</li></ul>',
        '<script>alert(1)</script>',
      ].join('')
      const pressePapier = {
        types: [],
        files: [],
        clearData: () => undefined,
        setData: () => undefined,
        getData: (type: string) => (type === 'text/html' ? corpus : ''),
      }
      const evColle = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(evColle, 'clipboardData', { value: pressePapier })
      vm.editor.view.dom.dispatchEvent(evColle)
      await settle()
      expect(documentInvalidPath(docEmis())).toBeNull()
      expect(JSON.stringify(vm.editor.getJSON())).not.toContain('alert(1)')
    } finally {
      wrapper.unmount()
    }
  })

  it('la largeur d’image se relit depuis data-largeur au round-trip et retombe au défaut hors vocabulaire (#1646 revue 7)', async () => {
    const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
    const image = { type: 'image', attrs: { src: 'x.png', alt: 'a', width: 'half' } }
    const { wrapper, vm, docEmis } = await monter([paragraphe('Avant'), image, paragraphe('Apres')], false)
    try {
      const coller = async (html: string) => {
        vm.editor.commands.setTextSelection(vm.editor.state.doc.content.size)
        const pressePapier = {
          types: [],
          files: [],
          clearData: () => undefined,
          setData: () => undefined,
          getData: (type: string) => (type === 'text/html' ? html : ''),
        }
        const evColle = new Event('paste', { bubbles: true, cancelable: true })
        Object.defineProperty(evColle, 'clipboardData', { value: pressePapier })
        vm.editor.view.dom.dispatchEvent(evColle)
        await settle()
      }
      // Copie réelle de l'image sélectionnée : le HTML sérialisé porte data-largeur.
      let posImage = -1
      vm.editor.state.doc.descendants((n: PMNode, p: number) => { if (n.type.name === 'image' && posImage < 0) posImage = p })
      expect(posImage).toBeGreaterThan(-1)
      vm.editor.commands.setNodeSelection(posImage)
      const donnees = new Map<string, string>()
      const pressePapierCopie = {
        types: [],
        files: [],
        clearData: () => donnees.clear(),
        setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
        getData: (type: string) => donnees.get(type) ?? '',
      }
      const evCopie = new Event('copy', { bubbles: true, cancelable: true })
      Object.defineProperty(evCopie, 'clipboardData', { value: pressePapierCopie })
      vm.editor.view.dom.dispatchEvent(evCopie)
      await settle()
      const html = donnees.get('text/html') ?? ''
      expect(html).toContain('data-largeur="half"')
      await coller(html)
      const images = () => (vm.editor.getJSON().content ?? []).filter((n: { type: string }) => n.type === 'image')
      expect(images()).toHaveLength(2)
      expect((images()[1].attrs as { width: string }).width).toBe('half')
      // Largeur hors vocabulaire (étrangère) : défaut, document toujours valide.
      await coller('<figure data-cahier-image="" width="huge" data-largeur="huge"><div class="cahier-image__stub">Image à choisir</div></figure>')
      const apres = images()
      expect(apres).toHaveLength(3)
      expect((apres[2].attrs as { width: string }).width).toBe('full')
      expect(documentInvalidPath(docEmis())).toBeNull()
    } finally {
      wrapper.unmount()
    }
  })

  it('le JSON de spec survit aux caractères à échapper (guillemets, <, &, non-ASCII) au round-trip presse-papiers (#1646 revue 6)', async () => {
    const titrePiegee = 'Il dit "bonjour" <b> & café — 100 %'
    const figPiege = JSON.parse(JSON.stringify(figureTerritoires)) as { attrs: { spec: { texts: Record<string, string> }; width: string; align: string; height: string; id: string }; content: Array<{ type: string; attrs: Record<string, unknown>; content?: unknown }> }
    figPiege.attrs.spec.texts = { title: titrePiegee }
    const titre = figPiege.content.find((n) => n.type === 'figureTitle')!
    titre.attrs = { auto: false, textAlign: 'left' }
    titre.content = [{ type: 'text', text: titrePiegee }]
    const paragraphe = (texte: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texte }] })
    const { wrapper, vm, docEmis } = await monter([paragraphe('Avant'), figPiege, paragraphe('Apres')])
    try {
      const donnees = new Map<string, string>()
      const pressePapierCopie = {
        types: [],
        files: [],
        clearData: () => donnees.clear(),
        setData: (type: string, valeur: string) => { donnees.set(type, valeur) },
        getData: (type: string) => donnees.get(type) ?? '',
      }
      const evCopie = new Event('copy', { bubbles: true, cancelable: true })
      Object.defineProperty(evCopie, 'clipboardData', { value: pressePapierCopie })
      vm.editor.view.dom.dispatchEvent(evCopie)
      await settle()
      const html = donnees.get('text/html') ?? ''
      vm.editor.commands.setTextSelection(vm.editor.state.doc.content.size)
      const pressePapierColle = {
        types: [],
        files: [],
        clearData: () => undefined,
        setData: () => undefined,
        getData: (type: string) => (type === 'text/html' ? html : donnees.get(type) ?? ''),
      }
      const evColle = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(evColle, 'clipboardData', { value: pressePapierColle })
      vm.editor.view.dom.dispatchEvent(evColle)
      await settle()
      const figures = (vm.editor.getJSON().content ?? []).filter((n: { type: string }) => n.type === 'figure')
      expect(figures).toHaveLength(2)
      expect((figures[1].attrs as { spec: { texts: Record<string, string> } }).spec.texts.title).toBe(titrePiegee)
      expect(JSON.stringify(vm.editor.getJSON())).toContain('café')
      expect(documentInvalidPath(docEmis())).toBeNull()
    } finally {
      wrapper.unmount()
    }
  })

  it('plain + teinté de la même variable : deux nœuds de légende, l’entrée éditée héritée survit une seule fois (#1452 revue)', async () => {
    const ck = cellKey(cell)
    const specTeinte = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { }, texts: {},
      bars: {
        bars: [{
          id: 'g1',
          barres: [
            { id: 'ba', segments: [{ cell, territory: { kind: 'cahier' }, alpha: 45 }] },
            { id: 'bb', segments: [{ cell, territory: { kind: 'cahier' } }] },
          ],
        }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    // Nœud hérité (ancienne clé = catégorie) édité par l'auteur, avant toute synchronisation.
    const contenuLegende = [
      { type: 'figureLegendEntry', attrs: { key: ck, auto: false }, content: [{ type: 'text', text: 'Entrée éditée' }] },
    ]
    const figureTeinte = {
      type: 'figure',
      attrs: { spec: specTeinte, width: 'full', align: 'left', height: 'normal', id: 'fig-teinte' },
      content: textes().map((n) => (n.type === 'figureLegend' ? { ...n, content: contenuLegende } : n)),
    }
    const { wrapper, vm } = await monter([figureTeinte as any])
    const entrees = entreesLegende(vm.editor)
    // La teintée, dessinée d'abord, hérite du nœud édité sous SA clé ; la pleine couleur repart en auto.
    expect(entrees.map((e) => e.key)).toEqual([`${ck}#alpha-45`, ck])
    expect(entrees.map((e) => e.texte)).toEqual(['Entrée éditée', 'Indicateur A'])
    expect(entrees.filter((e) => e.texte === 'Entrée éditée')).toHaveLength(1)
    wrapper.unmount()
  })

  it('les entrées de légende sont des nœuds du document, créés par la sync hors historique (#1369)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    const entrees = entreesLegende(vm.editor)
    expect(entrees.map((e) => [e.key, e.auto, e.texte])).toEqual([
      ['53', true, 'Bretagne'],
      ['35238', true, 'Rennes'],
    ])
    // La création par sync est hors historique : undo ne la retire pas.
    vm.editor.commands.undo()
    await settle()
    expect(entreesLegende(vm.editor)).toHaveLength(2)
    // Aucune transaction au simple rendu.
    const docAvant = vm.editor.state.doc
    await settle()
    expect(vm.editor.state.doc).toBe(docAvant)
    wrapper.unmount()
  })

  it('éditer une entrée bascule SON auto (pas celui du nœud de légende) et survit au tri, formatage compris', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    const ed = vm.editor
    const bretagne = entreesLegende(ed).find((e) => e.key === '53')!
    const debut = bretagne.pos + 1
    const fin = debut + bretagne.node.content.size
    ed.chain().setTextSelection({ from: debut, to: fin }).toggleBold().run()
    await settle()
    let apresEdit = entreesLegende(ed).find((e) => e.key === '53')!
    expect(apresEdit.auto).toBe(false)
    expect(apresEdit.texte).toBe('Bretagne')
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    let legendeAuto: boolean | undefined
    ed.state.doc.descendants((n: any) => {
      if (n.type.name === 'figureLegend') legendeAuto = n.attrs.auto !== false
    })
    expect(legendeAuto).toBe(true)

    // Tri décroissant : Rennes (10) devant Bretagne (5) ; l'entrée éditée suit et garde son gras.
    vm.toolbarActions.setFigureBars({ sort: 'descendant' })
    await settle()
    const apresTri = entreesLegende(ed)
    expect(apresTri.map((e) => e.key)).toEqual(['35238', '53'])
    apresEdit = apresTri.find((e) => e.key === '53')!
    expect(apresEdit.auto).toBe(false)
    expect(apresEdit.texte).toBe('Bretagne')
    const gras = apresEdit.node.content.firstChild?.marks?.some((m: any) => m.type.name === 'bold') ?? false
    expect(gras).toBe(true)
    wrapper.unmount()
  })

  it('undo/redo en deux temps (texte puis gras) ne figent pas les entrées voisines (#1369 r8)', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    const ed = vm.editor
    const bretagne = entreesLegende(ed).find((e) => e.key === '53')!
    ed.commands.setTextSelection(bretagne.pos + 1 + bretagne.node.content.size)
    ed.commands.insertContent(' !')
    await settle()
    const apresSaisie = entreesLegende(ed).find((e) => e.key === '53')!
    ed.chain().setTextSelection({
      from: apresSaisie.pos + 1 + apresSaisie.node.content.size - 2,
      to: apresSaisie.pos + 1 + apresSaisie.node.content.size,
    }).toggleBold().run()
    await settle()
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    ed.commands.undo()
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    ed.commands.undo()
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    ed.commands.redo()
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    ed.commands.redo()
    await settle()
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    expect(entreesLegende(ed).find((e) => e.key === '53')!.texte).toBe('Bretagne !')
    wrapper.unmount()
  })

  it('changer la source de couleur remplace les entrées ; les clés revenues repartent de l’auto', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    const ed = vm.editor
    const bretagne = entreesLegende(ed).find((e) => e.key === '53')!
    ed.commands.setTextSelection(bretagne.pos + 1 + bretagne.node.content.size)
    ed.commands.insertContent(' !')
    await settle()
    expect(entreesLegende(ed).find((e) => e.key === '53')).toMatchObject({ auto: false, texte: 'Bretagne !' })
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    ed.commands.undo()
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    ed.commands.redo()
    await settle()
    expect(entreesLegende(ed).find((e) => e.key === '35238')!.auto).toBe(true)
    expect(entreesLegende(ed).find((e) => e.key === '53')!.texte).toBe('Bretagne !')

    // #1539: la source de couleur est l'encodage partagé (plus bars.colourSource).
    const specCourante = (): any => { let s: any; ed.state.doc.descendants((n: any) => { if (n.type.name === 'figure') s = n.attrs.spec }); return s }
    vm.toolbarActions.applyFigureSpec({ ...specCourante(), encodings: { ...specCourante().encodings, colour: { kind: 'source', par: 'cellule' } } })
    await settle()
    expect(entreesLegende(ed).map((e) => [e.key, e.auto, e.texte])).toEqual([
      [cellKey({ resource: 'ra', coordinates: {} }), true, 'Indicateur A'],
    ])

    vm.toolbarActions.applyFigureSpec({ ...specCourante(), encodings: { ...specCourante().encodings, colour: { kind: 'source', par: 'territoire' } } })
    await settle()
    expect(entreesLegende(ed).map((e) => [e.key, e.auto, e.texte])).toEqual([
      ['53', true, 'Bretagne'],
      ['35238', true, 'Rennes'],
    ])
    wrapper.unmount()
  })

  it('un texte d’entrée édité survit au rechargement du document', async () => {
    const { wrapper, vm } = await monter([figureTerritoires])
    const ed = vm.editor
    const rennes = entreesLegende(ed).find((e) => e.key === '35238')!
    ed.commands.setTextSelection(rennes.pos + 1)
    ed.commands.insertContent('ma ')
    await settle()
    const json = ed.getJSON()
    wrapper.unmount()

    const remonte = await monter([json.content![0]!])
    const entrees = entreesLegende(remonte.vm.editor)
    expect(entrees.find((e) => e.key === '35238')).toMatchObject({ auto: false, texte: 'ma Rennes' })
    remonte.wrapper.unmount()
  })
})
