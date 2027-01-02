/**
 * #1609 — le dialogue « Présentation de la figure » : dimensions Mise en page
 * (Largeur, Hauteur, Alignement — attributs de la Figure) et Style (les
 * réglages propres à la marque sortis de la boîte à outils).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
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

/** L'Éditeur de figure (#1666) : props.figureNode y devient spec + éléments + attributs. */
function monterDialog(props: Record<string, unknown> = {}) {
  const node = (props.figureNode as CahierNode | undefined) ?? figureNode(specBarres())
  const attrs = (node.attrs ?? {}) as Record<string, unknown>
  const spec = (attrs.spec as CahierFigureSpec | undefined) ?? specBarres()
  const content = Array.isArray(node.content) ? node.content : []
  const wrapper = mount(DataChooser, {
    attachTo: document.body,
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      spec,
      level: spec.rows.level,
      prereglages: FIGURE_PREREGLAGES,
      reference,
      discovery: (props.discovery as any) ?? discovery,
      loading: false,
      error: null,
      territoire: (props.territoire as any) ?? reference[0] ?? null,
      elementsFigure: content.map((c: any) => String(c.type)),
      largeurFigure: (attrs.width as any) ?? undefined,
      hauteurFigure: (attrs.height as any) ?? undefined,
      alignementFigure: (attrs.align as any) ?? undefined,
    },
  })
  montages.push(wrapper)
  return wrapper
}

/** Les libellés des groupes de la section ouverte (Largeur, Hauteur, …). */
function nomsLignes(wrapper: ReturnType<typeof monterDialog>): string[] {
  return wrapper.findAll('.choix-donnees__presentation-bloc > .choix-donnees__label').map((n) => n.text())
}
async function choisirDimension(wrapper: ReturnType<typeof monterDialog>, id: string): Promise<void> {
  await wrapper.find(`[data-onglet="${id}"]`).trigger('click')
  await nextTick()
}
async function cliquerOption(wrapper: ReturnType<typeof monterDialog>, controle: string, option: string): Promise<void> {
  await wrapper.find(`[data-presentation-controle="${controle}"] [data-presentation-option="${option}"]`).trigger('click')
  await nextTick()
}

/** Valide l'Éditeur monté seul et rend [spec, options] commises. */
async function validerEditeur(wrapper: ReturnType<typeof monterDialog>): Promise<[CahierFigureSpec, any]> {
  await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
  await nextTick()
  const saves = wrapper.emitted('save')
  expect(saves?.length).toBeTruthy()
  const dernier = saves!.at(-1)!
  return [dernier[0] as CahierFigureSpec, dernier[1]]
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

describe('Éditeur — section Mise en page (#1609, #1666)', () => {
  it('les tiroirs portent Éléments, Mise en page et Style avec leurs résumés vivants', () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    expect(w.find('[data-onglet="elements"]').text()).toContain('Éléments')
    expect(w.find('[data-onglet="elements"]').text()).toContain('affichés')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('Mise en page')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
    expect(w.find('[data-onglet="style"]').text()).toContain('Style')
    expect(w.find('[data-onglet="style"]').text()).toContain('Colonnes · Moyennes · Indicateur')
    expect(w.find('[data-onglet="mise-en-page"]').attributes('aria-expanded')).toBe('false')

    // Les attributs absents retombent sur les défauts partagés.
    const defauts = monterDialog({
      figureNode: { type: 'figure', attrs: { spec: specBarres(), id: 'fig-1' }, content: [] },
    })
    expect(defauts.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
  })

  it('Mise en page : Largeur, Hauteur et Alignement — groupes, résumé vivant et options commises', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await choisirDimension(w, 'mise-en-page')
    expect(w.find('[data-onglet="mise-en-page"]').attributes('aria-expanded')).toBe('true')
    expect(nomsLignes(w)).toEqual(['Largeur', 'Hauteur', 'Espacement', 'Alignement'])
    expect(w.find('[data-presentation-controle="mise-largeur"] [data-presentation-option="full"]').attributes('aria-pressed')).toBe('true')
    await cliquerOption(w, 'mise-largeur', 'half')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Normale · Gauche · Normal')

    await cliquerOption(w, 'mise-hauteur', 'tall')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Haute · Gauche · Normal')
    expect(w.find('[data-presentation-controle="mise-alignement"] [data-presentation-option="left"]').attributes('aria-label')).toBe('Aligner la figure à gauche')
    await cliquerOption(w, 'mise-alignement', 'right')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Haute · Droite · Normal')
    expect(w.find('[data-presentation-controle="mise-alignement"] [data-presentation-option="right"]').attributes('aria-pressed')).toBe('true')

    const [, options] = await validerEditeur(w)
    expect(options.presentation).toMatchObject({ largeur: 'half', hauteur: 'tall', alignement: 'right' })
  })

  it('Mise en page : la toile suit la disposition du brouillon en direct', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await choisirDimension(w, 'mise-en-page')
    await nextTick()
    const largeurAvant = w.find('[data-figure-contenu]').attributes('style') ?? ''
    await cliquerOption(w, 'mise-largeur', 'third')
    await cliquerOption(w, 'mise-hauteur', 'compact')
    await cliquerOption(w, 'mise-alignement', 'center')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('1/3 · Compacte · Centrée · Normal')
    // La disposition de la toile est calculée depuis la largeur du brouillon ;
    // l'alignement du brouillon porte les marges de la page en style inline
    // sur la boîte (`margesAlignementFigure`, loi unique).
    const styleBoite = w.find('.canvas-figure').attributes('style') ?? ''
    expect(styleBoite).toContain('margin-left: auto')
    expect(styleBoite).toContain('margin-right: auto')
    expect(largeurAvant).not.toBe('')
    const [, options] = await validerEditeur(w)
    expect(options.presentation).toMatchObject({ largeur: 'third', hauteur: 'compact', alignement: 'center' })
    expect(largeurAvant).toContain('width:')
  })

  it('Hauteur du brouillon : la boîte de la toile se remesure et suit la hauteur disposée (#1666 revue)', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await choisirDimension(w, 'mise-en-page')
    // happy-dom ne dispose rien : la hauteur disposée du dessin est simulée
    // sur l'élément mesuré ; le changement de hauteur du brouillon doit
    // déclencher la remesure et la boîte doit suivre, jamais rester en arrière.
    let hauteurDispo = 367
    const contenuEl = w.find('[data-figure-contenu]').element as HTMLElement
    Object.defineProperty(contenuEl, 'offsetHeight', { configurable: true, get: () => hauteurDispo })
    const hauteurBoite = () => w.find('.canvas-figure').attributes('style') ?? ''

    await cliquerOption(w, 'mise-hauteur', 'compact')
    expect(hauteurBoite()).toContain('height: 367px')

    hauteurDispo = 520
    await cliquerOption(w, 'mise-hauteur', 'tall')
    expect(hauteurBoite()).toContain('height: 520px')
    expect(hauteurBoite()).not.toContain('height: 367px')
  })
})

describe('Éditeur — section Style (#1609, #1666)', () => {
  it('Barres : Orientation, Largeur des barres, Nom source et Échelle 0–100 % (unité %)', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await choisirDimension(w, 'style')
    expect(w.find('[data-onglet="style"]').attributes('aria-expanded')).toBe('true')
    expect(w.find('[data-onglet="style"]').text()).toContain('Colonnes · Moyennes · Indicateur')
    expect(nomsLignes(w)).toEqual(['Orientation', 'Largeur des barres', 'Nom source', 'Échelle 0–100 %'])
    // Les étiquettes inclinées ne sont pas du Style (elles vivent dans Axes, #1611).
    expect(nomsLignes(w)).not.toContain('Étiquettes inclinées')

    await cliquerOption(w, 'style-orientation', 'lignes')
    expect(w.find('[data-onglet="style"]').text()).toContain('Lignes')
    await cliquerOption(w, 'style-largeur', 'large')
    await cliquerOption(w, 'style-nom-source', 'territoire')
    const echelle = () => w.find('[data-presentation-controle="style-echelle-pourcent"] [data-presentation-option="echelle-pourcent"]')
    expect(echelle().attributes('aria-pressed')).toBe('false')
    await echelle().trigger('click')
    await nextTick()
    expect(echelle().attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-onglet="style"]').text()).toContain('Lignes · Larges · Territoire · Échelle 100 %')

    const [specComise] = await validerEditeur(w)
    expect(specComise.bars).toMatchObject({
      orientation: 'lignes', barWidth: 'large', nameSource: 'territoire', percentScale: true,
    })
  })

  it('Échelle 0–100 % n’est offerte que pour une unité « % »', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres({}, {}, cellDensite)) })
    await choisirDimension(w, 'style')
    expect(nomsLignes(w)).toEqual(['Orientation', 'Largeur des barres', 'Nom source'])
    expect(w.find('[data-presentation-controle="style-echelle-pourcent"]').exists()).toBe(false)
    // Même avec percentScale actif dans la spec, le groupe reste absent hors unité « % ».
    const w2 = monterDialog({ figureNode: figureNode(specBarres({}, { percentScale: true }, cellDensite)) })
    await choisirDimension(w2, 'style')
    expect(w2.find('[data-presentation-controle="style-echelle-pourcent"]').exists()).toBe(false)
  })

  it('Courbe : seul le Nom source est offert et change la part Courbe', async () => {
    const w = monterDialog({
      figureNode: figureNode(specCourbeDonnees()),
      discovery: discoveryAvecCourbe,
    })
    await choisirDimension(w, 'style')
    expect(w.find('[data-onglet="style"]').text()).toContain('Indicateur')
    expect(nomsLignes(w)).toEqual(['Nom source'])
    await cliquerOption(w, 'style-nom-source', 'territoire')
    expect(w.find('[data-onglet="style"]').text()).toContain('Territoire')
    const [specComise] = await validerEditeur(w)
    expect(specComise.courbe?.nameSource).toBe('territoire')
    expect(specComise.bars).toBeUndefined()
  })

  it('Nuage et Anneau : aucun tiroir Style n’est déclaré', async () => {
    for (const spec of [specNuage(), specAnneau()]) {
      const w = monterDialog({ figureNode: figureNode(spec) })
      expect(w.find('[data-onglet="style"]').exists()).toBe(false)
    }
  })

  it('l’Aperçu partagé reflète orientation, largeur des barres, nom source et échelle 0–100 % de la spec commise', async () => {
    const monterApercu = (spec: CahierFigureSpec) => {
      const wrapper = mount(DocumentRenderer, {
        props: {
          conditionsDuCahier: LISTE_CONDITIONS_VIDE,
          document: { type: 'doc', content: [figureNode(spec)] } as CahierDocument,
          reference, cohorts, discovery, loading: false, erreur: null, territoire: reference[0] ?? null,
        },
      })
      montages.push(wrapper)
      return wrapper
    }
    const avant = monterApercu(specBarres())
    await nextTick()
    const barresAvant = () => avant.find('.cahier-figure__barres')
    expect(barresAvant().attributes('data-orientation')).toBe('colonnes')
    expect(barresAvant().attributes('data-echelle-pourcent')).toBeUndefined()
    expect(barresAvant().find('.cahier-barres__piste').exists()).toBe(false)
    const largeurMoyenne = Number(barresAvant().find('.cahier-barres__segment').attributes('width'))
    const nomCellule = barresAvant().find('.cahier-barres__barre').attributes('data-nom')

    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await choisirDimension(w, 'style')
    await cliquerOption(w, 'style-largeur', 'large')
    const [specLarge] = await validerEditeur(w)
    const apercuLarge = monterApercu(specLarge)
    await nextTick()
    expect(Number(apercuLarge.find('.cahier-barres__segment').attributes('width'))).toBeGreaterThan(largeurMoyenne)

    const w2 = monterDialog({ figureNode: figureNode(specBarres({}, { barWidth: 'large' })) })
    await choisirDimension(w2, 'style')
    await cliquerOption(w2, 'style-orientation', 'lignes')
    await cliquerOption(w2, 'style-nom-source', 'territoire')
    await w2.find('[data-presentation-controle="style-echelle-pourcent"] [data-presentation-option="echelle-pourcent"]').trigger('click')
    const [specComise] = await validerEditeur(w2)

    const apres = monterApercu(specComise)
    await nextTick()
    const barresApres = apres.find('.cahier-figure__barres')
    expect(barresApres.attributes('data-orientation')).toBe('lignes')
    expect(barresApres.attributes('data-echelle-pourcent')).toBe('')
    expect(barresApres.find('.cahier-barres__piste').exists()).toBe(true)
    expect(barresApres.find('.cahier-barres__barre').attributes('data-nom')).not.toBe(nomCellule)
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
  contexte: { cohorts?: readonly AdmittedCohort[]; discovery?: readonly FigureDiscoveryResource[]; sectionCible?: string } = {},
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
    components: { DocumentEditor, DataChooser },
    setup() {
      const edRef = ref<any>(null)
      const editeurOuvert = ref(true)
      const state = () => edRef.value?.toolbarState
      const figureCourant = computed(() => {
        const s = edRef.value?.toolbarState as { figureNode?: CahierNode | null } | undefined
        return s?.figureNode ?? null
      })
      const specCourant = computed(() => state()?.figureSpec ?? null)
      const attrsCourant = computed(() => state()?.figureAttrs ?? {})
      const elementsCourant = computed(() =>
        ((figureCourant.value?.content ?? []) as Array<{ type?: unknown }>).map((c) => String(c.type)))
      function appliquer(spec: CahierFigureSpec, opts: any, liste: any) {
        edRef.value?.toolbarActions.applyFigureSpec(spec, liste, opts?.presentation ?? null)
        editeurOuvert.value = false
      }
      function rouvrirEditeur() { editeurOuvert.value = true }
      return {
        doc, edRef, editeurOuvert, figureCourant, specCourant, attrsCourant, elementsCourant,
        reference, listeDiscovery, territoireCahier, prereglages: FIGURE_PREREGLAGES,
        sectionCible: contexte.sectionCible ?? 'mise-en-page', appliquer, rouvrirEditeur,
      }
    },
    template: `
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <DataChooser
        v-if="editeurOuvert && specCourant"
        :open="editeurOuvert"
        :discovery="listeDiscovery"
        :loading="false"
        :error="null"
        :level="specCourant.rows.level"
        :spec="specCourant"
        :prereglages="prereglages"
        :reference="reference"
        :territoire="territoireCahier"
        :elements-figure="elementsCourant"
        :largeur-figure="attrsCourant.width"
        :hauteur-figure="attrsCourant.height"
        :alignement-figure="attrsCourant.align"
        :section-cible="sectionCible"
        @save="appliquer"
        @cancel="editeurOuvert = false"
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

describe('Éditeur — Mise en page et Style committés au Valider et annulables en un pas (#1609, #1666)', () => {
  it('Mise en page : largeur, hauteur et alignement du brouillon se commettent ensemble au Valider', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(figureNode(specBarres()))
    await cliquerOption(wrapper as any, 'mise-largeur', 'half')
    await settle()
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Normale · Gauche · Normal')
    expect(figureNodeCourant().attrs.width).toBe('full')

    await cliquerOption(wrapper as any, 'mise-hauteur', 'tall')
    await settle()
    await cliquerOption(wrapper as any, 'mise-alignement', 'center')
    await settle()
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Haute · Centrée · Normal')

    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    expect(figureNodeCourant().attrs.width).toBe('half')
    expect(figureNodeCourant().attrs.height).toBe('tall')
    expect(figureNodeCourant().attrs.align).toBe('center')
    expect(wrapper.find('.cahier-doc-root [data-cahier-figure]').attributes('data-largeur')).toBe('half')

    // Un seul pas d'annulation pour les trois attributs.
    ed.commands.undo()
    await settle()
    expect(figureNodeCourant().attrs.width).toBe('full')
    expect(figureNodeCourant().attrs.height).toBe('normal')
    expect(figureNodeCourant().attrs.align).toBe('left')
    ed.commands.redo()
    await settle()
    expect(figureNodeCourant().attrs.width).toBe('half')
    expect(figureNodeCourant().attrs.height).toBe('tall')
    expect(figureNodeCourant().attrs.align).toBe('center')
  })

  it('Style Barres : chaque réglage du brouillon change la spec au Valider et s’annule en un pas', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(figureNode(specBarres()), { sectionCible: 'style' })
    await cliquerOption(wrapper as any, 'style-orientation', 'lignes')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).bars!.orientation).toBe('colonnes')

    await cliquerOption(wrapper as any, 'style-largeur', 'fine')
    await settle()
    await cliquerOption(wrapper as any, 'style-nom-source', 'territoire')
    await settle()
    await wrapper.find('[data-presentation-controle="style-echelle-pourcent"] [data-presentation-option="echelle-pourcent"]').trigger('click')
    await settle()
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Lignes · Fines · Territoire · Échelle 100 %')

    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.bars).toMatchObject({
      orientation: 'lignes', barWidth: 'fine', nameSource: 'territoire', percentScale: true,
    })
    expect(wrapper.find('.cahier-doc-root .cahier-figure__barres').attributes('data-orientation')).toBe('lignes')
    expect(wrapper.find('.cahier-doc-root .cahier-figure__barres').attributes('data-echelle-pourcent')).toBe('')

    ed.commands.undo()
    await settle()
    const specAvant = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specAvant.bars!.percentScale).toBe(false)
    expect(specAvant.bars!.nameSource).toBe('cellule')
    expect(specAvant.bars!.barWidth).toBeUndefined()
    expect(specAvant.bars!.orientation).toBe('colonnes')
  })

  it('Style Courbe : Nom source change la part Courbe au Valider et s’annule', async () => {
    const node = figureNode(specCourbeDonnees())
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(node, {
      cohorts: cohortsAvecCourbe,
      discovery: discoveryAvecCourbe,
      sectionCible: 'style',
    })
    await cliquerOption(wrapper as any, 'style-nom-source', 'territoire')
    await settle()
    expect(wrapper.find('[data-onglet="style"]').text()).toContain('Territoire')
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).courbe!.nameSource).toBe('cellule')

    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).courbe!.nameSource).toBe('territoire')
    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).courbe!.nameSource).toBe('cellule')
  })
})
