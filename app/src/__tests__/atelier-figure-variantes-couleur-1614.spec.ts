/**
 * #1614 — les variantes de couleur de la boîte à outils : rangée compacte
 * adaptée au mode de couleur de la Figure sélectionnée (couleur du repère,
 * palette catégorielle, dégradé numérique), application immédiate annulable
 * par les actions existantes, état actif, et « Plus… » ouvrant le dialogue
 * Présentation sur la dimension Couleurs. Aucune nouvelle palette : toutes
 * les couleurs viennent des atomes / ensembles existants.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import fs from 'node:fs'
import path from 'node:path'
import { NodeSelection } from '@tiptap/pm/state'

import DialoguePresentationFigure from '@/cahier/figure/DialoguePresentationFigure.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import EditorToolbar from '@/atelier/EditorToolbar.vue'
import type { CahierDocument, CahierNode } from '@/cahier/document'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import {
  PRESETS_ECHELLES,
  PRESETS_PALETTES_CATEGORIELLES,
  categoriesPourPalette,
  echelleAvecKind,
  echelleEffective,
} from '@/cahier/figure/echellesCouleur'
import { variantesCouleurFigure } from '@/cahier/figure/variantesCouleur'
import { ATOMES, ENSEMBLES_CATEGORIELS, valeurAtome } from '@/couleurs/atomes'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import type { CleDimensionPresentation } from '@/cahier/figure/miseEnPageStyle'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const cellX = { resource: 'rx', coordinates: {} }
const cellY = { resource: 'ry', coordinates: {} }
const reference: Territoire[] = atelierReferenceFixture

const discovery = [
  { resource_id: 'rx', label: 'Indicateur X', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  { resource_id: 'ry', label: 'Indicateur Y', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
] as unknown as FigureDiscoveryResource[]

const cohorts: AdmittedCohort[] = [
  {
    key: `${cellKey(cellX)}|commune`, cell: cellX, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 10, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 30, status: 'measured', sources: [] },
    ],
  },
  {
    key: `${cellKey(cellY)}|commune`, cell: cellY, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 20, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 40, status: 'measured', sources: [] },
    ],
  },
] as unknown as AdmittedCohort[]

function specNuage(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cellX, y: cellY },
    display: displayedByDefault(), texts: {},
    ...overrides,
  }
}

function specNuageCouleur(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return specNuage({ encodings: { x: cellX, y: cellY, colour: cellX }, ...overrides })
}

function specBarres(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cellX },
    display: displayedByDefault(), texts: {},
    bars: {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    },
    ...overrides,
  }
}

function figureNode(spec: CahierFigureSpec, content: readonly unknown[] = []): CahierNode {
  return {
    type: 'figure',
    attrs: { spec, id: 'fig-1614', width: 'full', align: 'left', height: 'normal' },
    content: content as any,
  }
}

function stubPhone(matches: boolean): void {
  ;(window as any).matchMedia = () => ({ matches, addEventListener() {}, removeEventListener() {} })
}

beforeEach(() => {
  stubPhone(false)
  if (!(window as any).ResizeObserver) {
    ;(window as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  }
})

const montages: Array<{ unmount: () => void }> = []
const hotes: HTMLElement[] = []
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
})

function hote(): HTMLElement {
  const el = document.createElement('div')
  document.body.appendChild(el)
  hotes.push(el)
  return el
}

/* ---------------------------------------------------------- modèle pur */

describe('Variantes de couleur — modèle adapté au mode (#1614)', () => {
  it('mono-couleur : quatre couleurs de thème du repère (Marque, Mobilité, Démographie, Habitat), valeur moyenne des atomes', () => {
    const variantes = variantesCouleurFigure(specNuage(), { categories: [], colourType: null })
    expect(variantes.map((v) => v.id)).toEqual(['marque', 'mobilite', 'demographie', 'habitat'])
    expect(variantes.map((v) => v.label)).toEqual(['Marque', 'Mobilité', 'Démographie', 'Habitat'])
    for (const v of variantes) {
      expect(v.mode).toBe('marque')
      if (v.mode !== 'marque') throw new Error('mode marque attendu')
      expect(v.color).toBe(valeurAtome(v.id, 'moyenne'))
      expect(v.colors).toEqual([v.color])
      expect(v.active).toBe(false)
      expect(v.ariaLabel).toContain(v.label)
    }
  })

  it('mono-couleur : la variante de la couleur portée par la spec est active (insensible à la casse)', () => {
    const mobilite = valeurAtome('mobilite', 'moyenne')!
    const variantes = variantesCouleurFigure(
      specNuage({ colours: { mark: mobilite.toUpperCase() } }),
      { categories: [], colourType: null },
    )
    expect(variantes.find((v) => v.id === 'mobilite')?.active).toBe(true)
    expect(variantes.filter((v) => v.active)).toHaveLength(1)
  })

  it('catégorielle : quatre aperçus d’ensembles, application par catégories, état actif sur l’ensemble appliqué', () => {
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const categories = [
      { key: 'a', label: 'A', color: pale10.colors[0]!.toLowerCase() },
      { key: 'b', label: 'B', color: pale10.colors[1]!.toLowerCase() },
    ]
    const variantes = variantesCouleurFigure(specNuageCouleur(), {
      categories, colourType: 'categoriel',
    })
    expect(variantes).toHaveLength(4)
    expect(variantes.map((v) => v.id)).toEqual(
      PRESETS_PALETTES_CATEGORIELLES.slice(0, 4).map((p) => p.id),
    )
    const pale8 = variantes.find((v) => v.id === 'pale8-alterne')!
    expect(pale8.mode).toBe('categoriel')
    if (pale8.mode !== 'categoriel') throw new Error('mode catégoriel attendu')
    const pale8Preset = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale8-alterne')!
    expect(pale8.colors).toEqual(pale8Preset.colors)
    expect(pale8.change).toEqual({
      scale: null,
      categories: { a: pale8Preset.colors[0], b: pale8Preset.colors[1] },
    })
    expect(variantes.find((v) => v.id === 'pale10-alterne')?.active).toBe(true)
    expect(variantes.filter((v) => v.active)).toHaveLength(1)
  })

  it('numérique : Séquentielle / Divergente depuis l’échelle effective, prévisualisées par leurs arrêts', () => {
    const variantes = variantesCouleurFigure(specNuageCouleur(), {
      categories: [], colourType: 'numerique',
    })
    expect(variantes.map((v) => [v.id, v.label])).toEqual([
      ['sequentielle', 'Séquentielle'],
      ['divergente', 'Divergente'],
    ])
    const effective = echelleEffective(null)
    for (const v of variantes) {
      expect(v.mode).toBe('numerique')
      if (v.mode !== 'numerique') throw new Error('mode numérique attendu')
      const attendue = echelleAvecKind(v.id as 'sequentielle' | 'divergente', effective)
      expect(v.colors).toEqual(attendue.colors)
      expect(v.change).toEqual({ scale: attendue, categories: null })
    }
    expect(variantes.find((v) => v.id === 'sequentielle')?.active).toBe(true)
    expect(variantes.find((v) => v.id === 'divergente')?.active).toBe(false)

    const divergente = variantesCouleurFigure(
      specNuageCouleur({
        colours: {
          scale: {
            preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 5,
            colors: ['#000000', '#cdccc7', '#ffffff'], center: { kind: 'milieu' },
          },
        },
      }),
      { categories: [], colourType: 'numerique' },
    )
    expect(divergente.find((v) => v.id === 'divergente')?.active).toBe(true)
    expect(divergente.find((v) => v.id === 'sequentielle')?.active).toBe(false)
  })

  it('categoriesPourPalette : la règle unique d’écriture d’un ensemble, cyclage inclus', () => {
    const preset = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale8-alterne')!
    const categories = Array.from(
      { length: preset.colors.length + 2 },
      (_, i) => ({ key: `c${i}`, label: `C${i}`, color: '#000000' }),
    )
    const ecrites = categoriesPourPalette(categories, preset)
    expect(ecrites[`c0`]).toBe(preset.colors[0])
    expect(ecrites[`c${preset.colors.length}`]).toBe(preset.colors[0])
    expect(ecrites[`c${preset.colors.length + 1}`]).toBe(preset.colors[1])
    expect(categoriesPourPalette([], preset)).toEqual({})
  })

  it('type de Couleur inconnu (null) : aucune variante de teintes devinée, même avec une échelle portée', () => {
    const spec = specNuageCouleur({
      colours: {
        scale: {
          preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 5,
          colors: ['#000000', '#cdccc7', '#ffffff'], center: { kind: 'milieu' },
        },
      },
    })
    expect(variantesCouleurFigure(spec, { categories: [], colourType: null })).toEqual([])
  })

  it('cachées : pas de spec, toile catégorielle sans catégorie, cellule sans type connu', () => {
    expect(variantesCouleurFigure(null, { categories: [], colourType: null })).toEqual([])
    // Une toile (Barres) sans Couleur Cellule est « Palette » dans le dialogue :
    // sans catégorie réelle, aucune variante ne peut s’appliquer.
    expect(variantesCouleurFigure(specBarres(), { categories: [], colourType: 'categoriel' })).toEqual([])
    expect(variantesCouleurFigure(specNuageCouleur(), { categories: [], colourType: null })).toEqual([])
    expect(variantesCouleurFigure(specNuageCouleur(), { categories: [], colourType: 'categoriel' })).toEqual([])
  })

  it('aucune nouvelle palette : chaque couleur vient des atomes, des ensembles ou des arrêts existants', () => {
    const connues = new Set<string>()
    for (const atome of ATOMES) connues.add(atome.value.toLowerCase())
    for (const ensemble of ENSEMBLES_CATEGORIELS) for (const hex of ensemble.colors) connues.add(hex.toLowerCase())
    for (const preset of PRESETS_ECHELLES) for (const hex of preset.colors) connues.add(hex.toLowerCase())
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const toutes = [
      ...variantesCouleurFigure(specNuage(), { categories: [], colourType: null }),
      ...variantesCouleurFigure(specNuageCouleur(), {
        categories: [{ key: 'a', label: 'A', color: pale10.colors[0]! }], colourType: 'categoriel',
      }),
      ...variantesCouleurFigure(specNuageCouleur(), { categories: [], colourType: 'numerique' }),
    ]
    for (const v of toutes) for (const hex of v.colors) expect(connues.has(hex.toLowerCase()), hex).toBe(true)
  })
})

/* ---------------------------------------------------------- boîte à outils */

function monterToolbar(extra: Record<string, unknown> = {}) {
  const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any
  const w = mount(EditorToolbar, {
    attachTo: hote(),
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false,
      isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
      isFigure: true, figureAttrs: { spec: specNuage() }, figureDiscovery: [],
      ...extra,
    },
  })
  montages.push(w)
  return w
}

describe('Boîte à outils — rangée des variantes de couleur (#1614)', () => {
  it('aucune Figure sélectionnée : pas de rangée', () => {
    const w = monterToolbar({ isFigure: false, figureAttrs: null })
    expect(w.find('[data-variantes-couleur]').exists()).toBe(false)
  })

  it('mono-couleur : quatre pastilles, état actif, clic émet setFigureMarkColor', async () => {
    const mobilite = valeurAtome('mobilite', 'moyenne')!
    const w = monterToolbar({
      figureAttrs: { spec: specNuage({ colours: { mark: mobilite } }) },
    })
    const rangee = w.find('[data-variantes-couleur]')
    expect(rangee.exists()).toBe(true)
    expect(rangee.attributes('aria-label')).toBe('Variantes de couleur')
    const boutons = rangee.findAll('[data-variante-couleur]')
    expect(boutons.map((b) => b.attributes('data-variante-couleur'))).toEqual(
      ['marque', 'mobilite', 'demographie', 'habitat'],
    )
    expect(boutons.map((b) => b.attributes('data-variante-mode'))).toEqual(
      ['marque', 'marque', 'marque', 'marque'],
    )
    expect(rangee.find('[data-variante-couleur="mobilite"]').attributes('aria-pressed')).toBe('true')
    expect(rangee.find('[data-variante-couleur="marque"]').attributes('aria-pressed')).toBe('false')
    expect(rangee.find('[data-variante-couleur="mobilite"]').attributes('aria-label')).toContain('Mobilité')

    await rangee.find('[data-variante-couleur="demographie"]').trigger('click')
    expect(w.emitted('setFigureMarkColor')).toEqual([[valeurAtome('demographie', 'moyenne')]])
    expect(w.emitted('setFigureColours')).toBeUndefined()
  })

  it('catégorielle : quatre aperçus de palette, clic émet setFigureColours sur les catégories', async () => {
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const pale8 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale8-alterne')!
    const categories = [
      { key: 'a', label: 'A', color: pale10.colors[0]! },
      { key: 'b', label: 'B', color: pale10.colors[1]! },
    ]
    const w = monterToolbar({
      figureAttrs: { spec: specNuageCouleur() },
      figureColourType: 'categoriel',
      figureCategories: categories,
    })
    const rangee = w.find('[data-variantes-couleur]')
    expect(rangee.findAll('[data-variante-couleur]')).toHaveLength(4)
    expect(rangee.find('[data-variante-couleur="pale10-alterne"]').attributes('aria-pressed')).toBe('true')

    await rangee.find('[data-variante-couleur="pale8-alterne"]').trigger('click')
    expect(w.emitted('setFigureColours')).toEqual([[{
      scale: null,
      categories: { a: pale8.colors[0], b: pale8.colors[1] },
    }]])
    expect(w.emitted('setFigureMarkColor')).toBeUndefined()
  })

  it('numérique : Séquentielle / Divergente, clic émet le changement d’échelle du dialogue', async () => {
    const w = monterToolbar({
      figureAttrs: { spec: specNuageCouleur() },
      figureColourType: 'numerique',
      figureCategories: [],
    })
    const rangee = w.find('[data-variantes-couleur]')
    expect(rangee.findAll('[data-variante-couleur]').map((b) => b.attributes('data-variante-couleur')))
      .toEqual(['sequentielle', 'divergente'])
    expect(rangee.find('[data-variante-couleur="sequentielle"]').attributes('aria-pressed')).toBe('true')
    expect(rangee.find('[data-variante-couleur="divergente"]').attributes('aria-pressed')).toBe('false')
    expect(rangee.find('[data-variante-couleur="sequentielle"]').attributes('aria-label')).toContain('Séquentielle')

    // Comme `changerKind` du dialogue : recliquer le dégradé déjà actif n’écrit rien (pas de pas d’annulation vide).
    await rangee.find('[data-variante-couleur="sequentielle"]').trigger('click')
    expect(w.emitted('setFigureColours')).toBeUndefined()

    await rangee.find('[data-variante-couleur="divergente"]').trigger('click')
    const attendue = echelleAvecKind('divergente', echelleEffective(null))
    expect(w.emitted('setFigureColours')).toEqual([[{ scale: attendue, categories: null }]])
  })

  it('sur téléphone : la rangée suit le panneau Figure (cachée replié, visible déplié)', async () => {
    stubPhone(true)
    const w = monterToolbar()
    await nextTick()
    const boutonFigure = () => w.findAll('button').find((b) => b.text().trim() === 'Figure')
    expect(boutonFigure()).toBeDefined()
    expect(w.find('[data-variantes-couleur]').exists()).toBe(false)

    await boutonFigure()!.trigger('click')
    expect(w.find('[data-variantes-couleur]').exists()).toBe(true)

    await boutonFigure()!.trigger('click')
    expect(w.find('[data-variantes-couleur]').exists()).toBe(false)
  })

  it('« Plus… » en fin de rangée : ouvre la Présentation sur Couleurs ; le bouton Présentation reste sans dimension', async () => {
    const w = monterToolbar()
    const plus = w.find('[data-variante-plus]')
    expect(plus.exists()).toBe(true)
    expect(plus.text()).toBe('Plus…')
    expect(plus.attributes('aria-label')).toContain('Couleurs')
    await plus.trigger('click')
    expect(w.emitted('openPresentation')).toEqual([['couleurs']])

    await w.find('[data-figure-presentation]').trigger('click')
    expect(w.emitted('openPresentation')!.at(-1)).toEqual([])
  })

  it('aperçus rendus des deux côtés : barre de cases en catégoriel, pastille en mono-couleur', () => {
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const wCat = monterToolbar({
      figureAttrs: { spec: specNuageCouleur() },
      figureColourType: 'categoriel',
      figureCategories: [{ key: 'a', label: 'A', color: pale10.colors[0]! }],
    })
    for (const bouton of wCat.findAll('[data-variante-couleur]')) {
      const barre = bouton.find('.ed-variante .echelle-couleur__barre')
      expect(barre.exists()).toBe(true)
      expect(bouton.findAll('.echelle-couleur__case').length).toBeGreaterThan(0)
    }

    const wMarque = monterToolbar()
    for (const bouton of wMarque.findAll('[data-variante-couleur]')) {
      expect(bouton.find('.ed-variante__pastille').exists()).toBe(true)
      expect(bouton.find('.echelle-couleur').exists()).toBe(false)
    }
  })

  it('largeur définie de l’aperçu : la règle .ed-variante donne une colonne à la barre (jamais 0)', () => {
    // Régression (#1614 retour) : dans le bouton flex, `.echelle-couleur { width: 100% }`
    // se résolvait contre une largeur indéfinie et la barre mesurait 0 px — aperçus vides.
    const source = fs.readFileSync(path.resolve(__dirname, '../atelier/EditorToolbar.vue'), 'utf8')
    const regle = source.match(/\.ed-variante\s*\{[^}]*\}/)?.[0] ?? ''
    expect(regle, regle).toContain('display: grid')
    expect(regle, regle).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(source).toContain('.ed-variante .echelle-couleur')
  })
})

/* ---------------------------------------------------------- dialogue : ouverture sur Couleurs */

function monterDialog(props: Record<string, unknown> = {}) {
  const wrapper = mount(DialoguePresentationFigure, {
    attachTo: hote(),
    global: { stubs: { teleport: true } },
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      figureNode: figureNode(specNuage()),
      reference,
      cohorts,
      discovery,
      loading: false,
      erreur: null,
      ...props,
    },
  })
  montages.push(wrapper)
  return wrapper
}

describe('Dialogue Présentation — ouverture sur une dimension (#1614)', () => {
  it('par défaut, l’ouverture reste sur Textes', () => {
    const w = monterDialog()
    expect(w.find('[data-onglet="textes"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-onglet="couleurs"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-presentation-ligne="title"]').exists()).toBe(true)
  })

  it('dimensionInitiale « couleurs » : la bande et la rangée Couleur de la figure sont actives à l’ouverture', async () => {
    const w = monterDialog({ dimensionInitiale: 'couleurs' })
    await nextTick()
    expect(w.find('[data-onglet="couleurs"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-onglet="textes"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-presentation-ligne="couleur-marque"]').exists()).toBe(true)
    expect(w.find('[data-presentation-detail]').text()).toContain('Couleur de la figure')
  })

  it('réouverture sur Couleurs après une première ouverture par défaut', async () => {
    const w = monterDialog()
    expect(w.find('[data-onglet="textes"]').attributes('aria-pressed')).toBe('true')
    await w.setProps({ open: false })
    await w.setProps({ open: true, dimensionInitiale: 'couleurs' })
    await nextTick()
    expect(w.find('[data-onglet="couleurs"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-presentation-ligne="couleur-marque"]').exists()).toBe(true)
  })
})

/* ---------------------------------------------------------- éditeur : application + annulation + Plus… */

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))
  }
}

async function monterEditeurVariantes(nodeFigure: CahierNode) {
  const ctx = {
    reference: ref(reference),
    cohorts: ref(cohorts),
    discovery: ref(discovery),
    loading: ref(false),
    erreur: ref<string | null>(null),
    editable: ref(true),
  }
  const doc = ref<CahierDocument>({ type: 'doc', content: [nodeFigure] })
  const presentationOuverte = ref(false)
  const dimensionInitiale = ref<CleDimensionPresentation | null>(null)
  const Harness = defineComponent({
    components: { DocumentEditor, EditorToolbar, DialoguePresentationFigure },
    setup() {
      const edRef = ref<any>(null)
      const state = () => edRef.value?.toolbarState
      const actions = () => edRef.value?.toolbarActions
      const figureCourant = computed(() => state()?.figureNode ?? null)
      function ouvrirPresentation(dimension?: CleDimensionPresentation | null) {
        if (!figureCourant.value) return
        dimensionInitiale.value = dimension ?? null
        presentationOuverte.value = true
      }
      function setFigureMarkColor(v: string | null) { actions().setFigureMarkColor(v) }
      function setFigureColours(v: any) { actions().setFigureColours(v) }
      function setFigureBars(c: any) { actions().setFigureBars(c) }
      function setFigureCourbe(c: any) { actions().setFigureCourbe(c) }
      function setFigureRepere(a: any, r: any) { actions().setFigureRepere(a, r) }
      return {
        doc, edRef, state, actions, figureCourant, presentationOuverte, dimensionInitiale,
        ouvrirPresentation, setFigureMarkColor, setFigureColours, setFigureBars, setFigureCourbe, setFigureRepere,
      }
    },
    template: `
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <EditorToolbar
        v-if="state()?.editor"
        :editor="state().editor"
        :in-table="state().inTable"
        :can-undo="state().canUndo"
        :can-redo="state().canRedo"
        :is-bold="state().isBold"
        :is-italic="state().isItalic"
        :is-underline="state().isUnderline"
        :is-bullet="state().isBullet"
        :is-ordered="state().isOrdered"
        :text-color="state().textColor"
        :highlight-color="state().highlightColor"
        :font-size="state().fontSize"
        :font-family="state().fontFamily"
        :line-height="state().lineHeight"
        :line-height-mixed="state().lineHeightMixed"
        :text-align="state().textAlign"
        :is-figure="state().isFigure"
        :figure-attrs="state().figureAttrs"
        :figure-mark-color="state().figureMarkColor"
        :figure-categories="state().figureCategories"
        :figure-colour-type="state().figureColourType"
        :figure-discovery="state().figureDiscovery ?? []"
        :figure-reference="state().figureReference ?? []"
        @set-figure-mark-color="setFigureMarkColor"
        @set-figure-colours="setFigureColours"
        @open-presentation="ouvrirPresentation"
        @set-figure-bars="setFigureBars"
        @set-figure-courbe="setFigureCourbe"
        @set-figure-repere="setFigureRepere"
      />
      <DialoguePresentationFigure
        v-if="figureCourant && presentationOuverte"
        :open="presentationOuverte"
        :figure-node="figureCourant"
        :reference="reference"
        :cohorts="cohorts"
        :discovery="discovery"
        :loading="false"
        :erreur="null"
        :dimension-initiale="dimensionInitiale"
        :figure-mark-color="state()?.figureMarkColor"
        :figure-categories="state()?.figureCategories"
        :figure-colour-type="state()?.figureColourType"
        @set-figure-mark-color="setFigureMarkColor"
        @set-figure-colours="setFigureColours"
        @close="presentationOuverte = false"
      />
    `,
    data() {
      return { reference, cohorts, discovery }
    },
  })
  const wrapper = mount(Harness, {
    global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } },
  })
  montages.push(wrapper)
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  let posFigure = -1
  ed.state.doc.descendants((node: any, pos: number) => {
    if (node.type.name === 'figure') posFigure = pos
    return true
  })
  if (posFigure >= 0) {
    ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, posFigure)))
    await settle()
  }
  const figureNodeCourant = (): any => {
    let trouve: any = null
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'figure') trouve = node
      return true
    })
    return trouve
  }
  return { wrapper, ed, figureNodeCourant }
}

describe('Variantes dans l’éditeur — application, annulation, « Plus… » (#1614)', () => {
  it('mono-couleur : le clic pose la couleur du repère dans le document, l’état actif suit, annuler/rétablir en un pas', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurVariantes(
      figureNode(specNuage(), [{ type: 'figureTitle', attrs: { auto: true } }]),
    )
    const mobilite = valeurAtome('mobilite', 'moyenne')!
    const bouton = () => wrapper.find('[data-variante-couleur="mobilite"]')
    expect(bouton().exists()).toBe(true)
    expect(bouton().attributes('aria-pressed')).toBe('false')

    await bouton().trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).colours?.mark).toBe(mobilite)
    expect(bouton().attributes('aria-pressed')).toBe('true')

    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).colours?.mark).toBeUndefined()
    expect(bouton().attributes('aria-pressed')).toBe('false')

    ed.commands.redo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).colours?.mark).toBe(mobilite)
    expect(bouton().attributes('aria-pressed')).toBe('true')
  })

  it('« Plus… » : le dialogue Présentation s’ouvre sur Couleurs, depuis la rangée de la boîte à outils', async () => {
    const { wrapper } = await monterEditeurVariantes(
      figureNode(specNuage(), [{ type: 'figureTitle', attrs: { auto: true } }]),
    )
    await wrapper.find('[data-variante-plus]').trigger('click')
    await settle()
    expect(wrapper.find('[data-onglet="couleurs"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[data-presentation-ligne="couleur-marque"]').exists()).toBe(true)
    expect(wrapper.find('[data-presentation-detail]').text()).toContain('Couleur de la figure')
  })
})
