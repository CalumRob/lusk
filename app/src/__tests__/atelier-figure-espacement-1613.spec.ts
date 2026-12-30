/**
 * #1613 — Espacement (Compact / Normal / Aéré) : réglage de présentation
 * dans la spec de la Figure, rangée « Mise en page » du dialogue Présentation,
 * une seule loi d'espacement rendue par Modifier, l'Aperçu et l'aperçu du
 * dialogue, et réinitialisation.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DialoguePresentationFigure from '@/cahier/figure/DialoguePresentationFigure.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { figureSpecInvalidPath, type CahierDocument, type CahierNode } from '@/cahier/document'
import { ESPACEMENT_FIGURE_DEFAUT, FIGURE_SPACINGS, displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import {
  definirEspacement, reinitialiserPresentationFigure, reporterVersMarque,
} from '@/cahier/figure/operations'
import { ecartHauteurDessinFigure, resoudreEspacementFigure } from '@/cahier/figure/espacement'
import { CAHIER_SCATTER_HEIGHTS } from '@/cahier/figure/marks/cahierScatterGeometry'
import { etatMiseEnPage } from '@/cahier/figure/miseEnPageStyle'
import { figurePresentationResumeMiseEnPage } from '@/cahier/content'
import { figurePourPrereglage } from '@/cahier/figure/prereglages'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const reference: Territoire[] = atelierReferenceFixture
const cellX = { resource: 'rx', coordinates: {} }
const cellY = { resource: 'ry', coordinates: {} }
const horizon15 = { resource: 'acces', coordinates: { horizon: '15' } }

const discovery = [
  { resource_id: 'rx', label: 'Indicateur X', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  { resource_id: 'ry', label: 'Indicateur Y', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  {
    resource_id: 'acces', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'horizon', values: [{ value: '15', label: '15 min' }] }],
      default_point: { horizon: '15' },
    },
  },
] as unknown as FigureDiscoveryResource[]

function cohort(cell: { resource: string; coordinates: Record<string, string> }, values: Array<[string, number]>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|commune`, cell, level: 'commune', availability: { status: 'available' },
    values: values.map(([territory, value]) => ({
      territory, type: 'commune', nom: `Commune ${territory}`, value, status: 'measured', sources: [],
    })),
  } as unknown as AdmittedCohort
}

const cohorts: AdmittedCohort[] = [
  cohort(cellX, [['22001', 1000], ['22002', 2500]]),
  cohort(cellY, [['22001', 0.12], ['22002', 0.34]]),
  cohort(horizon15, [['22001', 0.3], ['22002', 0.4]]),
]

function specNuage(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('nuage', 'commune')!,
    mark: 'point',
    encodings: { x: cellX, y: cellY },
    display: displayedByDefault(),
    texts: {},
    ...overrides,
  }
}

function specBarres(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('barres', 'commune')!,
    mark: 'bar',
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    },
    ...overrides,
  }
}

function specCourbe(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('courbe', 'commune')!,
    mark: 'line',
    display: displayedByDefault(),
    texts: {},
    courbe: {
      ...courbeVide(),
      axe: 'horizon',
      series: [{ id: 's1', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }],
    },
    ...overrides,
  }
}

function specAnneau(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('anneau', 'commune')!,
    mark: 'arc',
    display: displayedByDefault(),
    texts: {},
    anneau: {
      groupes: [{
        id: 'g1',
        rings: [{ id: 'r1', parts: [{ cell: cellX, territory: { kind: 'cahier' } }], tourComplet: { kind: 'somme' } }],
      }],
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    },
    ...overrides,
  }
}

const SIX = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']

function figureNode(spec: CahierFigureSpec): CahierNode {
  return {
    type: 'figure',
    attrs: { spec, id: 'fig-1', width: 'full', align: 'left', height: 'normal' },
    content: SIX.map((type) => ({ type, attrs: { auto: true } })),
  }
}

const territoire = reference[0]!
const montages: Array<{ unmount: () => void }> = []

beforeEach(() => {
  if (!(window as any).ResizeObserver) {
    ;(window as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  }
  ;(window as any).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
})

afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
})

function monterApercu(spec: CahierFigureSpec) {
  const wrapper = mount(DocumentRenderer, {
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      document: { type: 'doc', content: [figureNode(spec)] } as CahierDocument,
      reference, cohorts, discovery, loading: false, erreur: null, territoire,
    },
  })
  montages.push(wrapper)
  return wrapper
}

async function monterDialog(spec: CahierFigureSpec) {
  const wrapper = mount(DialoguePresentationFigure, {
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      figureNode: figureNode(spec),
      reference,
      cohorts,
      discovery,
      loading: false,
      erreur: null,
      territoire,
    },
  })
  montages.push(wrapper)
  await nextTick()
  return wrapper
}

async function choisirDimension(wrapper: VueWrapper<any>, id: string): Promise<void> {
  await wrapper.find(`[data-onglet="${id}"]`).trigger('click')
}

async function choisirLigne(wrapper: VueWrapper<any>, id: string): Promise<void> {
  await wrapper.find(`[data-presentation-ligne="${id}"]`).trigger('click')
}

function nomsLignes(wrapper: VueWrapper<any>): string[] {
  return wrapper.findAll('.choix-donnees__item-label').map((n) => n.text())
}

function resumesLignes(wrapper: VueWrapper<any>): string[] {
  return wrapper.findAll('.choix-donnees__item-detail').map((n) => n.text())
}

describe('Espacement — spec, validation et résolution (#1613)', () => {
  it('les trois densités sont fermées et le défaut partagé vaut « normal »', () => {
    expect([...FIGURE_SPACINGS]).toEqual(['compact', 'normal', 'aere'])
    expect(ESPACEMENT_FIGURE_DEFAUT).toBe('normal')
  })

  it('absent ou invalide retombe sur Normal ; chaque marque lit la même loi', () => {
    for (const spec of [specNuage(), specBarres(), specCourbe(), specAnneau()]) {
      expect(resoudreEspacementFigure(spec)).toBe('normal')
      expect(resoudreEspacementFigure({ ...spec, spacing: 'compact' })).toBe('compact')
      expect(resoudreEspacementFigure({ ...spec, spacing: 'aere' })).toBe('aere')
      expect(resoudreEspacementFigure({ ...spec, spacing: 'dense' as never })).toBe('normal')
    }
    expect(resoudreEspacementFigure(null)).toBe('normal')
    expect(resoudreEspacementFigure(undefined)).toBe('normal')
  })

  it('la validation accepte les trois densités, refuse toute autre valeur et toute clé inconnue', () => {
    expect(figureSpecInvalidPath(specNuage())).toBeNull()
    for (const spacing of FIGURE_SPACINGS) {
      expect(figureSpecInvalidPath(specNuage({ spacing }))).toBeNull()
    }
    expect(figureSpecInvalidPath(specNuage({ spacing: 'dense' as never }))).toBe('figure.spacing')
    expect(figureSpecInvalidPath(specNuage({ spacing: 12 as never }))).toBe('figure.spacing')
    expect(figureSpecInvalidPath({ ...specNuage(), espacement: 'aere' })).toBe('figure')
  })

  it('l’opération d’écriture pose la densité sans toucher au reste de la spec', () => {
    const avant = specBarres({ texts: { title: 'Titre écrit' } })
    const apres = definirEspacement(avant, 'aere')
    expect(apres.spacing).toBe('aere')
    expect(avant.spacing).toBeUndefined()
    expect(apres.texts).toEqual({ title: 'Titre écrit' })
    expect(apres.bars).toEqual(avant.bars)
    expect(definirEspacement(apres, 'compact').spacing).toBe('compact')
  })

  it('un changement de marque reporte l’espacement comme les autres présentations', () => {
    const source = specBarres({ spacing: 'aere' })
    const cible = reporterVersMarque(specNuage(), source)
    expect(cible.spacing).toBe('aere')
    expect(reporterVersMarque(specNuage(), specBarres()).spacing).toBeUndefined()
  })

  it('l’état de Mise en page porte l’espacement résolu de la spec', () => {
    expect(etatMiseEnPage({ width: 'half', height: 'tall', align: 'right' }, specNuage({ spacing: 'compact' }))).toEqual({
      largeur: 'half', hauteur: 'tall', alignement: 'right', espacement: 'compact',
    })
    expect(etatMiseEnPage({}, specNuage()).espacement).toBe('normal')
    expect(etatMiseEnPage(null, null).espacement).toBe('normal')
  })

  it('le résumé de la bande enchaîne largeur, hauteur, alignement et espacement', () => {
    expect(figurePresentationResumeMiseEnPage('100 %', 'Normale', 'Gauche', 'Normal'))
      .toBe('100 % · Normale · Gauche · Normal')
    expect(figurePresentationResumeMiseEnPage('1/2', 'Haute', 'Centrée', 'Aéré'))
      .toBe('1/2 · Haute · Centrée · Aéré')
  })
})

describe('Espacement — réinitialisation (#1613)', () => {
  it('revient à Normal (absence) en préservant textes écrits, données et repères', () => {
    const avant = specNuage({
      spacing: 'aere',
      texts: { title: 'Titre de l’auteur' },
      reperes: { y: { value: 0.25, axis: 'y' } },
    })
    const apres = reinitialiserPresentationFigure(avant)
    expect(apres.spacing).toBeUndefined()
    expect(resoudreEspacementFigure(apres)).toBe('normal')
    expect(apres.texts).toEqual({ title: 'Titre de l’auteur' })
    expect(apres.encodings).toEqual(avant.encodings)
    expect(apres.reperes).toEqual(avant.reperes)
    expect(reinitialiserPresentationFigure(specBarres({ spacing: 'compact' })).bars?.bars)
      .toEqual(specBarres().bars!.bars)
  })
})

describe('Espacement — rendu Aperçu (#1613)', () => {
  it('chaque densité pose son attribut sur la Figure rendue, Normal par défaut', async () => {
    for (const [spacing, attendu] of [
      [undefined, 'normal'],
      ['compact', 'compact'],
      ['normal', 'normal'],
      ['aere', 'aere'],
    ] as const) {
      const w = monterApercu(specNuage(spacing === undefined ? {} : { spacing }))
      await nextTick()
      expect(w.find('[data-cahier-figure]').attributes('data-espacement')).toBe(attendu)
    }
  })

  it('la loi d’espacement vit une seule fois dans les tokens partagés de la feuille du Cahier', () => {
    const feuille = readFileSync(join(process.cwd(), 'src/atelier/cahierDoc.css'), 'utf8')
    // Normal = l’espacement d’aujourd’hui, exprimé en tokens (inchangé, au pixel).
    expect(feuille).toMatch(/--figure-gap-serre:\s*calc\(var\(--space-1\) \/ 2\)/)
    expect(feuille).toMatch(/--figure-gap:\s*var\(--space-2\);/)
    expect(feuille).toMatch(/--figure-gap-texte:\s*calc\(var\(--space-2\) \* 0\.75\)/)
    expect(feuille).toMatch(/--figure-gap-large:\s*var\(--space-3\)/)
    expect(feuille).toMatch(/--figure-gap-groupes:\s*var\(--space-4\)/)
    // Compact serre vraiment, Aéré respire vraiment (round 2 : la première
    // table ±4 px restait invisible à 100 %) — les cinq variables, en tokens.
    const blocDe = (densite: string): string => {
      const m = feuille.match(new RegExp(`\\[data-espacement="${densite}"\\][^{]*\\{([^}]*)\\}`, 's'))
      expect(m, `bloc ${densite}`).not.toBeNull()
      return m![1]!
    }
    const compact = blocDe('compact')
    expect(compact).toContain('--figure-gap-serre: 0')
    expect(compact).toContain('--figure-gap: calc(var(--space-1) / 2)')
    expect(compact).toContain('--figure-gap-texte: var(--space-1)')
    expect(compact).toContain('--figure-gap-large: var(--space-2)')
    expect(compact).toContain('--figure-gap-groupes: var(--space-2)')
    const aere = blocDe('aere')
    expect(aere).toContain('--figure-gap-serre: var(--space-2)')
    expect(aere).toContain('--figure-gap: var(--space-5)')
    expect(aere).toContain('--figure-gap-texte: var(--space-3)')
    expect(aere).toContain('--figure-gap-large: var(--space-6)')
    expect(aere).toContain('--figure-gap-groupes: var(--space-8)')
    // Les écarts entre blocs passent tous par la loi.
    expect(feuille).toContain('.cahier-figure-chart-area { grid-area: chart; margin-top: var(--figure-gap)')
    expect(feuille).toMatch(/\.cahier-figure-text--source \{[^}]*margin-top: var\(--figure-gap\)/s)
    expect(feuille).toContain('margin-top: var(--figure-gap-serre)')
    // Dans les blocs : légende, échelle de couleur, anneaux et grille des groupes.
    const legende = readFileSync(join(process.cwd(), 'src/cahier/figure/CahierColourScaleLegend.vue'), 'utf8')
    expect(legende).toContain('gap: var(--figure-gap, var(--space-2))')
    expect(legende).toContain('margin-top: var(--figure-gap, var(--space-2))')
    const anneau = readFileSync(join(process.cwd(), 'src/cahier/figure/marks/CahierDonutChart.vue'), 'utf8')
    expect(anneau).toContain('gap: var(--figure-gap-large, var(--space-3))')
    const grille = readFileSync(join(process.cwd(), 'src/cahier/figure/marks/grilleGroupes.css'), 'utf8')
    expect(grille).toContain('gap: var(--figure-gap-groupes, var(--space-4))')
  })

  it('le respir du dessin est une seule loi : Normal ne bouge pas d’une unité, Compact resserre, Aéré élargit', () => {
    expect(ecartHauteurDessinFigure('normal')).toBe(0)
    expect(ecartHauteurDessinFigure(undefined)).toBe(0)
    expect(ecartHauteurDessinFigure('dense')).toBe(0)
    expect(ecartHauteurDessinFigure('compact')).toBe(-24)
    expect(ecartHauteurDessinFigure('aere')).toBe(24)
  })

  it('la hauteur du dessin suit la densité dans l’Aperçu (Barres et Nuage, même loi)', async () => {
    for (const [spec, fabriquer] of [
      ['barres', () => specBarres({ spacing: 'aere' })],
      ['barres', () => specBarres({ spacing: 'compact' })],
      ['barres', () => specBarres()],
      ['nuage', () => specNuage({ spacing: 'aere' })],
      ['nuage', () => specNuage({ spacing: 'compact' })],
      ['nuage', () => specNuage()],
    ] as const) {
      const laSpec = fabriquer()
      const w = monterApercu(laSpec)
      await nextTick()
      const svg = w.find(spec === 'barres' ? '.cahier-barres__svg' : '.cahier-scatter-svg')
      const attendu = CAHIER_SCATTER_HEIGHTS.normal + ecartHauteurDessinFigure(laSpec.spacing)
      expect(svg.exists(), `${spec} ${laSpec.spacing ?? 'normal'}`).toBe(true)
      expect(svg.attributes('viewBox')?.trim().split(/\s+/).at(-1)).toBe(String(attendu))
    }
  })

  it('la marge basse émise est identique en Aperçu, Modifier et aperçu du dialogue (round 3)', async () => {
    // Barres à nom sur une ligne : extension droite 21 + garde 3 = 24, partout pareil.
    const apercu = monterApercu(specBarres())
    await nextTick()
    expect(apercu.find('[data-cahier-figure]').attributes('style')).toContain('--figure-axis-y-bottom: 24px')
    const { wrapper } = await monterEditeurAvecDialogue(figureNode(specBarres()))
    expect(wrapper.find('.ProseMirror [data-cahier-figure]').attributes('style')).toContain('--figure-axis-y-bottom: 24px')
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('style')).toContain('--figure-axis-y-bottom: 24px')
  })

  it('le diamètre de l’Anneau suit la même loi (base Hauteur × ½, écart ±24)', async () => {
    for (const [spacing, attendu] of [
      [undefined, '170px'],
      ['compact', '158px'],
      ['aere', '182px'],
    ] as const) {
      const w = monterApercu(specAnneau(spacing === undefined ? {} : { spacing }))
      await nextTick()
      const anneau = w.find('.cahier-donut')
      expect(anneau.exists(), `${spacing ?? 'normal'}`).toBe(true)
      expect(anneau.attributes('style')).toContain(`--cahier-donut-max-size: ${attendu}`)
    }
  })
})

describe('Espacement — dialogue Présentation (#1613)', () => {
  it('la rangée Espacement rejoint Mise en page, avec résumé vivant et contrôle', async () => {
    const w = await monterDialog(specBarres())
    await choisirDimension(w, 'mise-en-page')
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
    expect(nomsLignes(w)).toEqual(['Largeur', 'Hauteur', 'Alignement', 'Espacement'])
    expect(resumesLignes(w)).toEqual(['100 %', 'Normale', 'Gauche', 'Normal'])

    await choisirLigne(w, 'mise-espacement')
    expect(w.find('[data-presentation-detail]').text()).toContain('Espacement')
    expect(w.find('[data-presentation-etat]').text()).toBe('Normal')
    const options = w.findAll('[data-presentation-controle="mise-espacement"] [data-presentation-option]')
    expect(options.map((o) => o.attributes('data-presentation-option'))).toEqual(['compact', 'normal', 'aere'])
    expect(options.map((o) => o.text())).toEqual(['Compact', 'Normal', 'Aéré'])
    expect(w.find('[data-presentation-controle="mise-espacement"] [data-presentation-option="normal"]').attributes('aria-pressed')).toBe('true')

    await w.find('[data-presentation-controle="mise-espacement"] [data-presentation-option="aere"]').trigger('click')
    expect(w.emitted('setFigureSpacing')!.at(-1)).toEqual(['aere'])

    // L’état vivant suit la spec : bande, ligne, détail et aperçu.
    await w.setProps({ figureNode: figureNode(specBarres({ spacing: 'aere' })) })
    await nextTick()
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Aéré')
    expect(resumesLignes(w)).toEqual(['100 %', 'Normale', 'Gauche', 'Aéré'])
    expect(w.find('[data-presentation-controle="mise-espacement"] [data-presentation-option="aere"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-espacement')).toBe('aere')
  })

  it('l’aperçu reflète Compact puis revient à Normal par défaut', async () => {
    const w = await monterDialog(specNuage({ spacing: 'compact' }))
    await nextTick()
    expect(w.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-espacement')).toBe('compact')
    await w.setProps({ figureNode: figureNode(specNuage()) })
    await nextTick()
    expect(w.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-espacement')).toBe('normal')
  })
})

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))
  }
}

async function monterEditeurAvecDialogue(nodeFigure: CahierNode) {
  const ctx = {
    reference: ref(reference),
    cohorts: ref(cohorts),
    discovery: ref(discovery),
    loading: ref(false),
    erreur: ref<string | null>(null),
    editable: ref(true),
  }
  const territoireCahier = ref(territoire)
  const doc = ref<CahierDocument>({ type: 'doc', content: [nodeFigure] })
  const Harness = defineComponent({
    components: { DocumentEditor, DialoguePresentationFigure },
    setup() {
      const edRef = ref<any>(null)
      const figureCourant = computed(() => {
        const state = edRef.value?.toolbarState as { figureNode?: CahierNode | null } | undefined
        return state?.figureNode ?? null
      })
      return {
        doc, edRef, figureCourant, reference, cohorts, discovery, territoireCahier,
        setFigureAttr: (name: string, value: unknown) => edRef.value?.toolbarActions.setFigureAttr(name, value),
        setFigureSpacing: (value: unknown) => edRef.value?.toolbarActions.setFigureSpacing(value),
        reinitialiser: () => edRef.value?.toolbarActions.reinitialiserPresentation(),
      }
    },
    template: `
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <DialoguePresentationFigure
        v-if="figureCourant"
        :open="true"
        :figure-node="figureCourant"
        :reference="reference"
        :cohorts="cohorts"
        :discovery="discovery"
        :loading="false"
        :erreur="null"
        :territoire="territoireCahier"
        @set-figure-attr="setFigureAttr"
        @set-figure-spacing="setFigureSpacing"
        @reset="reinitialiser"
      />
    `,
  })
  const wrapper = mount(Harness, {
    global: { provide: { cahierFigureContext: ctx, cahierTerritoire: territoireCahier }, stubs: { teleport: true } },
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

describe('Espacement — Modifier, Aperçu et dialogue en accord, annulable (#1613)', () => {
  it('Modifier et Aperçu portent la même densité pour la même spec', async () => {
    const { wrapper } = await monterEditeurAvecDialogue(figureNode(specBarres({ spacing: 'aere' })))
    await choisirDimension(wrapper as any, 'mise-en-page')
    // Modifier : le nœud de l’éditeur.
    const modifiee = wrapper.find('.ProseMirror [data-cahier-figure]')
    expect(modifiee.exists()).toBe(true)
    expect(modifiee.attributes('data-espacement')).toBe('aere')
    // Aperçu du dialogue.
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-espacement')).toBe('aere')
    // Aperçu (DocumentRenderer seul) sur la même spec.
    const apercu = monterApercu(specBarres({ spacing: 'aere' }))
    await nextTick()
    expect(apercu.find('[data-cahier-figure]').attributes('data-espacement')).toBe('aere')
  })

  it('choisir Compact change la spec, les trois rendus et s’annule ; la réinitialisation rend Normal', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(figureNode(specBarres()))
    await choisirDimension(wrapper as any, 'mise-en-page')
    await choisirLigne(wrapper as any, 'mise-espacement')
    await wrapper.find('[data-presentation-controle="mise-espacement"] [data-presentation-option="compact"]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).spacing).toBe('compact')
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-espacement')).toBe('compact')
    expect(wrapper.find('.ProseMirror [data-cahier-figure]').attributes('data-espacement')).toBe('compact')
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Compact')

    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).spacing).toBeUndefined()
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-espacement')).toBe('normal')

    // Réinitialisation depuis le pied du dialogue.
    await wrapper.find('[data-presentation-controle="mise-espacement"] [data-presentation-option="aere"]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).spacing).toBe('aere')
    await wrapper.find('[data-presentation-reinitialiser]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).spacing).toBeUndefined()
    expect(wrapper.find('[data-presentation-apercu] [data-cahier-figure]').attributes('data-espacement')).toBe('normal')
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
  })
})
