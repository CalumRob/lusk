/**
 * #1609 — le dialogue « Présentation de la figure » : dimensions Mise en page
 * (Largeur, Hauteur, Alignement — attributs de la Figure) et Style (les
 * réglages propres à la marque sortis de la boîte à outils).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DialoguePresentationFigure from '@/cahier/figure/DialoguePresentationFigure.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import type { CahierDocument, CahierNode } from '@/cahier/document'
import { barresVides } from '@/cahier/figure/barres/brouillon'
import { FIGURE_BAR_WIDTH_DEFAUT } from '@/cahier/figure/barres/types'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import { etatStyle } from '@/cahier/figure/miseEnPageStyle'
import { displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'
import { figurePourPrereglage } from '@/cahier/figure/prereglages'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const cellX = { resource: 'rx', coordinates: {} }
const cellPct = { resource: 'pct', coordinates: {} }
const cellDensite = { resource: 'densite', coordinates: {} }

const reference: Territoire[] = atelierReferenceFixture

const discovery = [
  { resource_id: 'rx', label: 'Indicateur X', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  { resource_id: 'pct', label: 'Part équipée', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  { resource_id: 'densite', label: 'Densité', unit: 'hab/km²', allowed_levels: ['commune'], cellule: { coordinates: [] } },
] as unknown as FigureDiscoveryResource[]

const cohorts: AdmittedCohort[] = [
  {
    key: `${cellKey(cellPct)}|commune`, cell: cellPct, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 10, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 30, status: 'measured', sources: [] },
    ],
  },
  {
    key: `${cellKey(cellX)}|commune`, cell: cellX, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 20, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 40, status: 'measured', sources: [] },
    ],
  },
] as unknown as AdmittedCohort[]

const accesCell5 = { resource: 'acces_equipements', coordinates: { horizon: '5' } }
const accesCell15 = { resource: 'acces_equipements', coordinates: { horizon: '15' } }
const discoveryAvecCourbe = [
  ...discovery,
  {
    resource_id: 'acces_equipements', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'horizon', values: [{ value: '5', label: '5 min' }, { value: '15', label: '15 min' }] }],
      default_point: { horizon: '15' },
    },
  },
] as unknown as FigureDiscoveryResource[]
const cohortsAvecCourbe = [
  ...cohorts,
  {
    key: `${cellKey(accesCell5)}|commune`, cell: accesCell5, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 12, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 18, status: 'measured', sources: [] },
    ],
  },
  {
    key: `${cellKey(accesCell15)}|commune`, cell: accesCell15, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 24, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 32, status: 'measured', sources: [] },
    ],
  },
] as unknown as AdmittedCohort[]

function specBarres(
  overrides: Partial<CahierFigureSpec> = {},
  bars: Partial<NonNullable<CahierFigureSpec['bars']>> = {},
  cell = cellPct,
): CahierFigureSpec {
  return {
    ...figurePourPrereglage('barres', 'commune')!,
    mark: 'bar',
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      ...bars,
    },
    ...overrides,
  }
}

function specCourbeDonnees(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('courbe', 'commune')!,
    mark: 'line',
    display: displayedByDefault(),
    texts: {},
    courbe: {
      ...courbeVide(),
      axe: 'horizon',
      nameSource: 'cellule',
      series: [{ id: 's1', cell: { resource: 'acces_equipements', coordinates: {} }, territory: { kind: 'cahier' } }],
    },
    ...overrides,
  }
}

function specNuage(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('nuage', 'commune')!,
    mark: 'point',
    display: displayedByDefault(),
    texts: {},
    ...overrides,
  }
}

function specAnneau(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('anneau', 'commune')!,
    mark: 'arc',
    display: displayedByDefault(),
    texts: {},
    ...overrides,
  }
}

const SIX = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']

function figureNode(
  spec: CahierFigureSpec,
  attrs: Record<string, unknown> = {},
): CahierNode {
  return {
    type: 'figure',
    attrs: { spec, id: 'fig-1', width: 'full', align: 'left', height: 'normal', ...attrs },
    content: SIX.map((type) => ({ type, attrs: { auto: true } })),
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
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
})

function monterDialog(props: Record<string, unknown> = {}) {
  const wrapper = mount(DialoguePresentationFigure, {
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      figureNode: figureNode(specBarres()),
      reference,
      cohorts,
      discovery,
      loading: false,
      erreur: null,
      territoire: reference[0] ?? null,
      ...props,
    },
  })
  montages.push(wrapper)
  return wrapper
}

function nomsLignes(wrapper: ReturnType<typeof monterDialog>): string[] {
  return wrapper.findAll('.choix-donnees__item-label').map((n) => n.text())
}
function resumesLignes(wrapper: ReturnType<typeof monterDialog>): string[] {
  return wrapper.findAll('.choix-donnees__item-detail').map((n) => n.text())
}
async function choisirDimension(wrapper: ReturnType<typeof monterDialog>, id: string): Promise<void> {
  await wrapper.find(`[data-onglet="${id}"]`).trigger('click')
}
async function choisirLigne(wrapper: ReturnType<typeof monterDialog>, id: string): Promise<void> {
  await wrapper.find(`[data-presentation-ligne="${id}"]`).trigger('click')
}
async function cliquerOption(wrapper: ReturnType<typeof monterDialog>, controle: string, option: string): Promise<void> {
  await wrapper.find(`[data-presentation-controle="${controle}"] [data-presentation-option="${option}"]`).trigger('click')
}

describe('État Style du module miseEnPageStyle (#1609)', () => {
  it('retombe sur les défauts partagés des marques', () => {
    const defautsBarres = barresVides()
    const defautsCourbe = courbeVide()
    expect(etatStyle(null)).toEqual({
      orientation: defautsBarres.orientation,
      largeurBarres: FIGURE_BAR_WIDTH_DEFAUT,
      nomSourceBarres: defautsBarres.nameSource,
      nomSourceCourbe: defautsCourbe.nameSource,
      percentScale: defautsBarres.percentScale,
    })
  })
})

describe('Dialogue Présentation — dimension Mise en page (#1609)', () => {
  it('la bande porte les dimensions Textes, Mise en page et Style avec leurs résumés vivants', () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    expect(w.find('[data-onglet="textes"]').text()).toContain('Textes')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('Mise en page')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
    expect(w.find('[data-onglet="style"]').text()).toContain('Style')
    expect(w.find('[data-onglet="style"]').text()).toContain('Colonnes · Moyennes · Indicateur')
    expect(w.find('[data-onglet="textes"]').classes()).toContain('choix-donnees__enc--actif')
    expect(w.find('[data-onglet="mise-en-page"]').classes()).not.toContain('choix-donnees__enc--actif')

    // Les attributs absents retombent sur les défauts partagés.
    const defauts = monterDialog({
      figureNode: { type: 'figure', attrs: { spec: specBarres(), id: 'fig-1' }, content: [] },
    })
    expect(defauts.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
  })

  it('Mise en page : Largeur, Hauteur et Alignement — résumés, détail et émission des attributs', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await choisirDimension(w, 'mise-en-page')
    expect(w.find('[data-onglet="mise-en-page"]').classes()).toContain('choix-donnees__enc--actif')
    expect(w.find('[data-onglet="textes"]').classes()).not.toContain('choix-donnees__enc--actif')
    expect(nomsLignes(w)).toEqual(['Largeur', 'Hauteur', 'Alignement', 'Espacement'])
    expect(resumesLignes(w)).toEqual(['100 %', 'Normale', 'Gauche', 'Normal'])

    // Première ligne sélectionnée : le détail porte le contrôle et son état.
    expect(w.find('[data-presentation-detail]').text()).toContain('Largeur')
    expect(w.find('[data-presentation-etat]').text()).toBe('100 %')
    expect(w.find('[data-presentation-controle="mise-largeur"] [data-presentation-option="full"]').attributes('aria-pressed')).toBe('true')
    await cliquerOption(w, 'mise-largeur', 'half')
    expect(w.emitted('setFigureAttr')!.at(-1)).toEqual(['width', 'half'])

    await choisirLigne(w, 'mise-hauteur')
    expect(w.find('[data-presentation-detail]').text()).toContain('Hauteur')
    expect(w.find('[data-presentation-etat]').text()).toBe('Normale')
    await cliquerOption(w, 'mise-hauteur', 'tall')
    expect(w.emitted('setFigureAttr')!.at(-1)).toEqual(['height', 'tall'])

    await choisirLigne(w, 'mise-alignement')
    expect(w.find('[data-presentation-detail]').text()).toContain('Alignement')
    expect(w.find('[data-presentation-etat]').text()).toBe('Gauche')
    expect(w.find('[data-presentation-controle="mise-alignement"] [data-presentation-option="left"]').attributes('aria-label')).toBe('Aligner la figure à gauche')
    await cliquerOption(w, 'mise-alignement', 'right')
    expect(w.emitted('setFigureAttr')!.at(-1)).toEqual(['align', 'right'])

    // L'état vivant suit la Figure : résumés de la bande et des lignes.
    await w.setProps({
      figureNode: figureNode(specBarres(), { width: 'half', height: 'tall', align: 'right' }),
    })
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Haute · Droite · Normal')
    expect(resumesLignes(w)).toEqual(['1/2', 'Haute', 'Droite', 'Normal'])
    expect(w.find('[data-presentation-controle="mise-alignement"] [data-presentation-option="right"]').attributes('aria-pressed')).toBe('true')
  })

  it('Mise en page : l’aperçu reflète largeur, hauteur et alignement', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await nextTick()
    const figureApercu = () => w.find('[data-presentation-apercu] [data-cahier-figure]')
    expect(figureApercu().attributes('data-largeur')).toBe('full')
    expect(figureApercu().attributes('data-hauteur')).toBe('normal')
    expect(figureApercu().attributes('data-align')).toBe('left')

    await w.setProps({ figureNode: figureNode(specBarres(), { width: 'third', height: 'compact', align: 'center' }) })
    await nextTick()
    expect(figureApercu().attributes('data-largeur')).toBe('third')
    expect(figureApercu().attributes('data-hauteur')).toBe('compact')
    expect(figureApercu().attributes('data-align')).toBe('center')
  })
})

describe('Dialogue Présentation — dimension Style (#1609)', () => {
  it('Barres : Orientation, Largeur des barres, Nom source et Échelle 0–100 % (unité %)', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await choisirDimension(w, 'style')
    expect(w.find('[data-onglet="style"]').classes()).toContain('choix-donnees__enc--actif')
    expect(w.find('[data-onglet="style"]').text()).toContain('Colonnes · Moyennes · Indicateur')
    expect(nomsLignes(w)).toEqual(['Orientation', 'Largeur des barres', 'Nom source', 'Échelle 0–100 %'])
    expect(resumesLignes(w)).toEqual(['Colonnes', 'Moyennes', 'Indicateur', 'Désactivée'])
    // Les étiquettes inclinées ne sont pas du Style (elles vivent dans Axes, #1611).
    expect(w.find('[data-etiquettes-inclinees]').exists()).toBe(false)
    expect(nomsLignes(w)).not.toContain('Étiquettes inclinées')

    await cliquerOption(w, 'style-orientation', 'lignes')
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ orientation: 'lignes' }])

    await choisirLigne(w, 'style-largeur')
    expect(w.find('[data-presentation-detail]').text()).toContain('Largeur des barres')
    expect(w.find('[data-presentation-etat]').text()).toBe('Moyennes')
    await cliquerOption(w, 'style-largeur', 'large')
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ barWidth: 'large' }])

    await choisirLigne(w, 'style-nom-source')
    expect(w.find('[data-presentation-detail]').text()).toContain('Nom source')
    await cliquerOption(w, 'style-nom-source', 'territoire')
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ nameSource: 'territoire' }])

    await choisirLigne(w, 'style-echelle-pourcent')
    expect(w.find('[data-presentation-detail]').text()).toContain('Échelle 0–100 %')
    const echelle = () => w.find('[data-presentation-controle="style-echelle-pourcent"] [data-presentation-option="echelle-pourcent"]')
    expect(echelle().attributes('aria-pressed')).toBe('false')
    await echelle().trigger('click')
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ percentScale: true }])

    // L'état vivant : bande et lignes suivent la spec.
    await w.setProps({
      figureNode: figureNode(specBarres({}, {
        orientation: 'lignes', barWidth: 'large', nameSource: 'territoire', percentScale: true,
      })),
    })
    expect(w.find('[data-onglet="style"]').text()).toContain('Lignes · Larges · Territoire · Échelle 100 %')
    expect(resumesLignes(w)).toEqual(['Lignes', 'Larges', 'Territoire', 'Activée'])
    expect(echelle().attributes('aria-pressed')).toBe('true')
  })

  it('Échelle 0–100 % n’est offerte que pour une unité « % »', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres({}, {}, cellDensite)) })
    await choisirDimension(w, 'style')
    expect(nomsLignes(w)).toEqual(['Orientation', 'Largeur des barres', 'Nom source'])
    expect(w.find('[data-presentation-ligne="style-echelle-pourcent"]').exists()).toBe(false)
    // Même avec percentScale actif dans la spec, la ligne reste absente hors unité « % ».
    await w.setProps({ figureNode: figureNode(specBarres({}, { percentScale: true }, cellDensite)) })
    expect(w.find('[data-presentation-ligne="style-echelle-pourcent"]').exists()).toBe(false)
  })

  it('Courbe : seul le Nom source est offert et émet un changement de la part Courbe', async () => {
    const w = monterDialog({
      figureNode: figureNode(specCourbeDonnees()),
      cohorts: cohortsAvecCourbe,
      discovery: discoveryAvecCourbe,
    })
    await choisirDimension(w, 'style')
    expect(w.find('[data-onglet="style"]').text()).toContain('Indicateur')
    expect(nomsLignes(w)).toEqual(['Nom source'])
    expect(resumesLignes(w)).toEqual(['Indicateur'])
    await cliquerOption(w, 'style-nom-source', 'territoire')
    expect(w.emitted('setFigureCourbe')!.at(-1)).toEqual([{ nameSource: 'territoire' }])
    expect(w.emitted('setFigureBars')).toBeUndefined()

    await w.setProps({
      figureNode: figureNode(specCourbeDonnees({
        courbe: { ...specCourbeDonnees().courbe!, nameSource: 'territoire' },
      })),
    })
    expect(w.find('[data-onglet="style"]').text()).toContain('Territoire')
    expect(resumesLignes(w)).toEqual(['Territoire'])
  })

  it('Nuage et Anneau : le Style n’invente aucun réglage de marque', async () => {
    for (const spec of [specNuage(), specAnneau()]) {
      const w = monterDialog({ figureNode: figureNode(spec) })
      await choisirDimension(w, 'style')
      expect(w.find('[data-onglet="style"]').text()).toContain('Aucun réglage')
      expect(nomsLignes(w)).toEqual([])
      expect(w.find('[data-presentation-detail]').exists()).toBe(false)
    }
  })

  it('l’aperçu reflète orientation, largeur des barres, nom source et échelle 0–100 %', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await nextTick()
    const apercu = () => w.find('[data-presentation-apercu]')
    const barres = () => apercu().find('.cahier-figure__barres')
    const premierSegment = () => barres().find('.cahier-barres__segment')
    expect(barres().attributes('data-orientation')).toBe('colonnes')
    expect(barres().attributes('data-echelle-pourcent')).toBeUndefined()
    expect(barres().find('.cahier-barres__piste').exists()).toBe(false)
    const largeurMoyenne = Number(premierSegment().attributes('width'))
    const nomCellule = barres().find('.cahier-barres__barre').attributes('data-nom')

    await w.setProps({ figureNode: figureNode(specBarres({}, { barWidth: 'large' })) })
    await nextTick()
    expect(Number(premierSegment().attributes('width'))).toBeGreaterThan(largeurMoyenne)

    await w.setProps({
      figureNode: figureNode(specBarres({}, {
        orientation: 'lignes', barWidth: 'large', nameSource: 'territoire', percentScale: true,
      })),
    })
    await nextTick()
    expect(barres().attributes('data-orientation')).toBe('lignes')
    expect(barres().attributes('data-echelle-pourcent')).toBe('')
    expect(barres().find('.cahier-barres__piste').exists()).toBe(true)
    expect(barres().find('.cahier-barres__barre').attributes('data-nom')).not.toBe(nomCellule)
  })
})

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))
  }
}

async function monterEditeurAvecDialogue(
  nodeFigure: CahierNode,
  contexte: { cohorts?: readonly AdmittedCohort[]; discovery?: readonly FigureDiscoveryResource[] } = {},
) {
  const listeCohorts = contexte.cohorts ?? cohorts
  const listeDiscovery = contexte.discovery ?? discovery
  const ctx = {
    reference: ref(reference),
    cohorts: ref(listeCohorts),
    discovery: ref(listeDiscovery),
    loading: ref(false),
    erreur: ref<string | null>(null),
    editable: ref(true),
  }
  const territoireCahier = ref(reference[0] ?? null)
  const doc = ref<CahierDocument>({ type: 'doc', content: [nodeFigure] })
  const Harness = defineComponent({
    components: { DocumentEditor, DialoguePresentationFigure },
    setup() {
      const edRef = ref<any>(null)
      const figureCourant = computed(() => {
        const state = edRef.value?.toolbarState as { figureNode?: CahierNode | null } | undefined
        return state?.figureNode ?? null
      })
      function setFigureAttr(name: string, value: unknown) {
        edRef.value?.toolbarActions.setFigureAttr(name, value)
      }
      function setFigureBars(change: unknown) {
        edRef.value?.toolbarActions.setFigureBars(change)
      }
      function setFigureCourbe(change: unknown) {
        edRef.value?.toolbarActions.setFigureCourbe(change)
      }
      function setTextElement(elements: readonly any[], present: boolean) {
        edRef.value?.toolbarActions.setFigureTextElement(elements, present)
      }
      function setDisplay(key: 'points' | 'names', value: boolean) {
        edRef.value?.toolbarActions.setFigureDisplay(key, value)
      }
      function reinitialiser() {
        edRef.value?.toolbarActions.reinitialiserPresentation()
      }
      return {
        doc, edRef, figureCourant, reference, listeCohorts, listeDiscovery, territoireCahier,
        setFigureAttr, setFigureBars, setFigureCourbe,
        setTextElement, setDisplay, reinitialiser,
      }
    },
    template: `
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <DialoguePresentationFigure
        v-if="figureCourant"
        :open="true"
        :figure-node="figureCourant"
        :reference="reference"
        :cohorts="listeCohorts"
        :discovery="listeDiscovery"
        :loading="false"
        :erreur="null"
        :territoire="territoireCahier"
        @set-figure-attr="setFigureAttr"
        @set-figure-bars="setFigureBars"
        @set-figure-courbe="setFigureCourbe"
        @set-text-element="setTextElement"
        @set-display="setDisplay"
        @reset="reinitialiser"
      />
    `,
  })
  const wrapper = mount(Harness, {
    global: {
      provide: { cahierFigureContext: ctx, cahierTerritoire: territoireCahier },
      stubs: { teleport: true },
    },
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
  return { wrapper, ed, vm, figureNodeCourant }
}

describe('Présentation — Mise en page et Style appliqués en direct et annulables (#1609)', () => {
  it('Mise en page : changer largeur, hauteur et alignement met à jour la Figure, l’aperçu et l’historique', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(figureNode(specBarres()))
    await choisirDimension(wrapper as any, 'mise-en-page')
    await cliquerOption(wrapper as any, 'mise-largeur', 'half')
    await settle()
    expect(figureNodeCourant().attrs.width).toBe('half')
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Normale · Gauche · Normal')
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-largeur')).toBe('half')

    await choisirLigne(wrapper as any, 'mise-hauteur')
    await cliquerOption(wrapper as any, 'mise-hauteur', 'tall')
    await settle()
    await choisirLigne(wrapper as any, 'mise-alignement')
    await cliquerOption(wrapper as any, 'mise-alignement', 'center')
    await settle()
    expect(figureNodeCourant().attrs.height).toBe('tall')
    expect(figureNodeCourant().attrs.align).toBe('center')
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Haute · Centrée · Normal')

    // Un pas d'annulation par geste.
    ed.commands.undo()
    await settle()
    expect(figureNodeCourant().attrs.align).toBe('left')
    ed.commands.undo()
    await settle()
    expect(figureNodeCourant().attrs.height).toBe('normal')
    ed.commands.undo()
    await settle()
    expect(figureNodeCourant().attrs.width).toBe('full')
    ed.commands.redo()
    await settle()
    expect(figureNodeCourant().attrs.width).toBe('half')
  })

  it('Style Barres : chaque réglage change la spec, l’aperçu et s’annule', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(figureNode(specBarres()))
    await choisirDimension(wrapper as any, 'style')
    await cliquerOption(wrapper as any, 'style-orientation', 'lignes')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.orientation).toBe('lignes')
    expect(wrapper.find('[data-presentation-apercu] .cahier-figure__barres').attributes('data-orientation')).toBe('lignes')

    await choisirLigne(wrapper as any, 'style-largeur')
    await cliquerOption(wrapper as any, 'style-largeur', 'fine')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.barWidth).toBe('fine')

    await choisirLigne(wrapper as any, 'style-nom-source')
    await cliquerOption(wrapper as any, 'style-nom-source', 'territoire')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.nameSource).toBe('territoire')

    await choisirLigne(wrapper as any, 'style-echelle-pourcent')
    await wrapper.find('[data-presentation-controle="style-echelle-pourcent"] [data-presentation-option="echelle-pourcent"]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.percentScale).toBe(true)
    expect(wrapper.find('[data-presentation-apercu] .cahier-figure__barres').attributes('data-echelle-pourcent')).toBe('')
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Lignes · Fines · Territoire · Échelle 100 %')

    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.percentScale).toBe(false)
    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.nameSource).toBe('cellule')
    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.barWidth).toBeUndefined()
    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.orientation).toBe('colonnes')
  })

  it('Style Courbe : Nom source change la part Courbe, l’aperçu et s’annule', async () => {
    const node = figureNode(specCourbeDonnees())
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(node, {
      cohorts: cohortsAvecCourbe,
      discovery: discoveryAvecCourbe,
    })
    await choisirDimension(wrapper as any, 'style')
    const nomSerie = () => wrapper.find('[data-presentation-apercu] .cahier-figure__courbe .cahier-courbe__serie').attributes('data-nom')
    expect((nomSerie() ?? '').length).toBeGreaterThan(0)
    const avant = nomSerie()
    await cliquerOption(wrapper as any, 'style-nom-source', 'territoire')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).courbe!.nameSource).toBe('territoire')
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Territoire')
    // Le nom des séries vient du territoire : le rendu de l'aperçu change.
    expect(nomSerie()).not.toBe(avant)
    expect(nomSerie()).toContain('Commune A')
    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).courbe!.nameSource).toBe('cellule')
  })
})
