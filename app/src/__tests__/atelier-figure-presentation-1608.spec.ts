/**
 * #1608 — le dialogue « Présentation de la figure » (coquille partagée,
 * dimension Textes, aperçu vivant par le rendu partagé) et son câblage
 * boîte à outils → Atelier.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DialoguePresentationFigure from '@/cahier/figure/DialoguePresentationFigure.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { documentInvalidPath, type CahierDocument, type CahierNode } from '@/cahier/document'
import { sansConditionsRef } from '@/atelier/figureAttrs'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import { reinitialiserPresentationFigure } from '@/cahier/figure/operations'
import { displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'
import { figurePourPrereglage } from '@/cahier/figure/prereglages'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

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
    ...figurePourPrereglage('nuage', 'commune')!,
    mark: 'point',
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

const partCellA = { resource: 'part_a', coordinates: { mode: 'a' } }
const discoveryAvecAnneau = [
  ...discovery,
  {
    resource_id: 'part_a', label: 'Produit A', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'mode', values: [{ value: 'a', label: 'A' }] }],
      default_point: { mode: 'a' },
    },
  },
] as unknown as FigureDiscoveryResource[]
const cohortsAvecAnneau = [
  ...cohorts,
  {
    key: `${cellKey(partCellA)}|commune`, cell: partCellA, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 50, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 70, status: 'measured', sources: [] },
    ],
  },
] as unknown as AdmittedCohort[]

function specCourbeDonnees(): CahierFigureSpec {
  return specCourbe({
    courbe: {
      ...courbeVide(),
      axe: 'horizon',
      nameSource: 'cellule',
      series: [{ id: 's1', cell: { resource: 'acces_equipements', coordinates: {} }, territory: { kind: 'cahier' } }],
    },
  })
}

function specAnneauDonnees(): CahierFigureSpec {
  return specAnneau({
    anneau: {
      groupes: [{
        id: 'g1',
        rings: [{
          id: 'r1',
          parts: [{ cell: partCellA, territory: { kind: 'cahier' } }],
          tourComplet: { kind: 'somme' },
        }],
      }],
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    },
  })
}

function figureNode(
  spec: CahierFigureSpec,
  types: readonly string[] = SIX,
  attrs: Record<string, unknown> = {},
): CahierNode {
  return {
    type: 'figure',
    attrs: { spec, id: 'fig-1', width: 'full', align: 'left', height: 'normal', ...attrs },
    content: types.map((type) => (type === 'figureGroupNames'
      ? { type, content: [] }
      : { type, attrs: { auto: true } })),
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

function nomsLignes(wrapper: ReturnType<typeof monterDialog>): string[] {
  return wrapper.findAll('.choix-donnees__item-label').map((n) => n.text())
}

describe('Dialogue Présentation — coquille partagée et dimension Textes (#1608)', () => {
  it('en-tête « Type » fixe + bande OngletsDonnees avec la cellule Textes et son résumé vivant', () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    expect(w.find('[role="dialog"]').exists()).toBe(true)
    expect(w.find('[role="dialog"]').attributes('aria-label')).toBe('Présentation de la figure')
    expect(w.find('.choix-donnees__type .choix-donnees__label').text()).toBe('Type')
    expect(w.find('[data-presentation-type]').text()).toBe('Barres')
    const strip = w.find('[data-onglet="textes"]')
    expect(strip.exists()).toBe(true)
    expect(strip.text()).toContain('Textes')
    expect(strip.text()).toContain('7 / 7 affichés')
    expect(strip.classes()).toContain('choix-donnees__enc--actif')

    // Résumé vivant : un texte absent, la barre des noms coupée.
    const partiel = monterDialog({
      figureNode: figureNode(specBarres({ display: { points: false, names: false } }), ['figureTitle', 'figureSource']),
    })
    expect(partiel.find('[data-onglet="textes"]').text()).toContain('2 / 7 affichés')
    const nue = monterDialog({ figureNode: figureNode(specBarres(), []) })
    expect(nue.find('[data-onglet="textes"]').text()).toContain('Nue')
    const singulier = monterDialog({
      figureNode: figureNode(specNuage(), ['figureTitle']),
    })
    expect(singulier.find('[data-onglet="textes"]').text()).toContain('1 / 6 affiché')
    expect(singulier.find('[data-onglet="textes"]').text()).not.toContain('affichés')
  })

  it('liste les éléments de texte, les drapeaux de dessin et « Nue », avec leur état', () => {
    const w = monterDialog({
      figureNode: figureNode(specBarres({ display: { names: false } }), ['figureTitle', 'figureLegend']),
    })
    expect(nomsLignes(w)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Légende', 'Sources',
      'Noms des barres', 'Nue',
    ])
    const etat = (id: string) => w.find(`[data-presentation-bascule="${id}"]`).attributes('aria-pressed')
    expect(etat('title')).toBe('true')
    expect(etat('subtitle')).toBe('false')
    expect(etat('axisX')).toBe('false')
    expect(etat('axisY')).toBe('false')
    expect(etat('legend')).toBe('true')
    expect(etat('sources')).toBe('false')
    expect(etat('names')).toBe('false')
    expect(etat('nue')).toBe('false')
    expect(w.find('[data-presentation-bascule="title"]').attributes('aria-label')).toBe('Masquer : Titre')
    expect(w.find('[data-presentation-bascule="subtitle"]').attributes('aria-label')).toBe('Afficher : Sous-titre')
    expect(w.find('[data-presentation-bascule="nue"]').attributes('aria-label')).toBe('Figure nue')
    // Le résumé de la ligne Nue est un état, jamais une commande.
    expect(w.find('[data-presentation-ligne="nue"] .choix-donnees__item-detail').text()).toBe('Textes affichés')
  })

  it('sans spec ni marque, le dialogue n’invente pas de marque', () => {
    const w = monterDialog({ figureNode: { type: 'figure', attrs: {}, content: [] } })
    expect(w.find('[data-presentation-type]').text()).toBe('Type indisponible')
    expect(w.find('[data-presentation-type]').text()).not.toBe('Nuage')
    expect(w.find('[data-onglet="textes"]').text()).toContain('Indisponible')
    expect(w.find('[data-presentation-ligne]').exists()).toBe(false)
    expect(w.find('[data-presentation-detail]').exists()).toBe(false)
    expect(w.find('[data-presentation-apercu] [data-cahier-figure]').exists()).toBe(false)
  })

  it('chaque bascule émet son opération ; la ligne sélectionnée pilote le panneau de détail', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await w.find('[data-presentation-bascule="title"]').trigger('click')
    expect(w.emitted('setTextElement')!.at(-1)).toEqual([['figureTitle'], false])
    await w.find('[data-presentation-bascule="names"]').trigger('click')
    expect(w.emitted('setDisplay')!.at(-1)).toEqual(['names', false])

    // Ligne sélectionnée : le détail montre son état et son contrôle.
    expect(w.find('[data-presentation-detail]').text()).toContain('Titre')
    expect(w.find('[data-presentation-etat]').text()).toBe('Affiché')
    await w.find('[data-presentation-ligne="legend"]').trigger('click')
    expect(w.find('[data-presentation-ligne="legend"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-presentation-detail]').text()).toContain('Légende')
    expect(w.find('[data-presentation-etat]').text()).toBe('Affiché')
    await w.find('[data-presentation-detail-bascule]').trigger('click')
    expect(w.emitted('setTextElement')!.at(-1)).toEqual([['figureLegend'], false])

    // « Nue » allumé retire tous les textes ; éteint les rétablit tous.
    const nue = monterDialog({ figureNode: figureNode(specBarres(), []) })
    expect(nue.find('[data-presentation-bascule="nue"]').attributes('aria-pressed')).toBe('true')
    expect(nue.find('[data-presentation-bascule="nue"]').attributes('aria-label')).toBe('Figure nue')
    expect(nue.find('[data-presentation-ligne="nue"] .choix-donnees__item-detail').text()).toBe('Figure nue')
    await nue.find('[data-presentation-ligne="nue"]').trigger('click')
    expect(nue.find('[data-presentation-detail]').text()).toContain('Figure nue')
    expect(nue.find('[data-presentation-detail-bascule]').text()).toBe('Rétablir les textes de la figure')
    await nue.find('[data-presentation-bascule="nue"]').trigger('click')
    const restaure = nue.emitted('setTextElement')!.at(-1)![0] as string[]
    expect(restaure).toEqual(SIX)
    expect(nue.emitted('setTextElement')!.at(-1)![1]).toBe(true)

    const pleine = monterDialog({ figureNode: figureNode(specBarres()) })
    await pleine.find('[data-presentation-ligne="nue"]').trigger('click')
    expect(pleine.find('[data-presentation-detail-bascule]').text()).toBe('Masquer tous les textes')
    await pleine.find('[data-presentation-bascule="nue"]').trigger('click')
    const retire = pleine.emitted('setTextElement')!.at(-1)![0] as string[]
    expect(retire).toEqual(['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureGroupNames', 'figureLegend', 'figureSource'])
    expect(pleine.emitted('setTextElement')!.at(-1)![1]).toBe(false)
  })

  it('chaque marque offre ses lignes : Anneau avec ses deux axes et Noms de groupe, Courbe avec Points, Nuage sans drapeau', async () => {
    const arc = monterDialog({ figureNode: figureNode(specAnneau(), ['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource']) })
    expect(nomsLignes(arc)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Noms de groupe', 'Légende', 'Sources', 'Nue',
    ])
    expect(arc.find('[data-presentation-type]').text()).toBe('Anneau')
    expect(arc.find('[data-onglet="textes"]').text()).toContain('4 / 7 affichés')
    expect(arc.find('[data-presentation-ligne="axisX"]').exists()).toBe(true)
    expect(arc.find('[data-presentation-ligne="axisY"]').exists()).toBe(true)
    await arc.find('[data-presentation-bascule="nue"]').trigger('click')
    expect(arc.emitted('setTextElement')!.at(-1)![0]).toEqual([
      'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureGroupNames', 'figureLegend', 'figureSource',
    ])
    const arcNue = monterDialog({ figureNode: figureNode(specAnneau(), []) })
    await arcNue.find('[data-presentation-bascule="nue"]').trigger('click')
    expect(arcNue.emitted('setTextElement')!.at(-1)![0]).toEqual([
      'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureGroupNames', 'figureLegend', 'figureSource',
    ])
    expect(arcNue.emitted('setTextElement')!.at(-1)![1]).toBe(true)

    const courbe = monterDialog({
      figureNode: figureNode(specCourbe({ display: { points: true } }), [...SIX]),
    })
    expect(nomsLignes(courbe)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Légende', 'Sources', 'Points', 'Nue',
    ])
    expect(courbe.find('[data-presentation-type]').text()).toBe('Courbe')
    expect(courbe.find('[data-onglet="textes"]').text()).toContain('7 / 7 affichés')
    await courbe.find('[data-presentation-bascule="points"]').trigger('click')
    expect(courbe.emitted('setDisplay')!.at(-1)).toEqual(['points', false])

    const nuage = monterDialog({ figureNode: figureNode(specNuage(), SIX) })
    expect(nomsLignes(nuage)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Légende', 'Sources', 'Nue',
    ])
    expect(nuage.find('[data-presentation-type]').text()).toBe('Nuage')
    expect(nuage.find('[data-onglet="textes"]').text()).toContain('6 / 6 affichés')
  })

  it('sur téléphone : aperçu, puis liste → détail avec le lien retour', async () => {
    stubPhone(true)
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    // L'aperçu plein largeur est la première rangée du corps.
    const corps = w.find('.choix-donnees__corps')
    expect(corps.element.firstElementChild?.classList.contains('choix-donnees__toile')).toBe(true)
    expect(w.find('[data-presentation-apercu]').exists()).toBe(true)

    // Liste seule d'abord ; choisir une ligne passe au détail.
    expect(w.find('.choix-donnees__gauche').classes()).not.toContain('choix-donnees__pane--hidden-mobile')
    expect(w.find('.choix-donnees__droite').classes()).toContain('choix-donnees__pane--hidden-mobile')
    await w.find('[data-presentation-ligne="sources"]').trigger('click')
    expect(w.find('.choix-donnees__gauche').classes()).toContain('choix-donnees__pane--hidden-mobile')
    expect(w.find('.choix-donnees__droite').classes()).not.toContain('choix-donnees__pane--hidden-mobile')
    expect(w.find('[data-presentation-detail]').text()).toContain('Sources')
    const retour = w.find('.choix-donnees__back')
    expect(retour.text()).toBe('← Textes')
    await retour.trigger('click')
    expect(w.find('.choix-donnees__gauche').classes()).not.toContain('choix-donnees__pane--hidden-mobile')
    expect(w.find('.choix-donnees__droite').classes()).toContain('choix-donnees__pane--hidden-mobile')
  })

  it('pied : « Réinitialiser la présentation », statut « Appliqué en direct », « Fermer »', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    const pied = w.find('.choix-donnees__pied')
    expect(pied.text()).toContain('Réinitialiser la présentation')
    expect(pied.text()).toContain('Appliqué en direct')
    await w.find('[data-presentation-reinitialiser]').trigger('click')
    expect(w.emitted('reset')).toHaveLength(1)
    await w.find('[data-presentation-fermer]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('l’aperçu rend la vraie Figure par le rendu partagé et reflète la présence des textes', async () => {
    const w = monterDialog({ figureNode: figureNode(specNuage(), SIX) })
    await nextTick()
    const apercu = w.find('[data-presentation-apercu]')
    expect(apercu.find('[data-cahier-figure]').exists()).toBe(true)
    expect(apercu.find('[data-cahier-figure]').attributes('data-mark')).toBe('point')
    expect(apercu.find('.cahier-figure__nuage').exists()).toBe(true)
    expect(apercu.find('[data-figure-text="figureTitle"]').exists()).toBe(true)
    expect(apercu.find('[data-figure-text="figureTitle"]').text().length).toBeGreaterThan(0)

    await w.setProps({ figureNode: figureNode(specNuage(), ['figureSource']) })
    await nextTick()
    expect(w.find('[data-presentation-apercu] [data-figure-text="figureTitle"]').exists()).toBe(false)
    expect(w.find('[data-presentation-apercu] [data-figure-text="figureAxisY"]').exists()).toBe(false)
    expect(w.find('[data-presentation-apercu] [data-figure-text="figureSource"]').exists()).toBe(true)
  })

  it('l’aperçu couvre toutes les marques (Barres, Courbe, Anneau, Nuage) par le même rendu', async () => {
    const cas = [
      {
        nom: 'Barres', spec: specBarres(), mark: 'bar', classe: 'cahier-figure__barres',
        contexte: { cohorts, discovery },
        types: SIX,
      },
      {
        nom: 'Courbe', spec: specCourbeDonnees(), mark: 'line', classe: 'cahier-figure__courbe',
        contexte: { cohorts: cohortsAvecCourbe, discovery: discoveryAvecCourbe },
        types: SIX,
      },
      {
        nom: 'Anneau', spec: specAnneauDonnees(), mark: 'arc', classe: 'cahier-figure__anneau',
        contexte: { cohorts: cohortsAvecAnneau, discovery: discoveryAvecAnneau },
        types: ['figureTitle', 'figureSubtitle', 'figureGroupNames', 'figureLegend', 'figureSource'],
      },
      {
        nom: 'Nuage', spec: specNuage(), mark: 'point', classe: 'cahier-figure__nuage',
        contexte: { cohorts, discovery },
        types: SIX,
      },
    ] as const
    for (const item of cas) {
      const w = monterDialog({
        figureNode: figureNode(item.spec, item.types),
        cohorts: item.contexte.cohorts,
        discovery: item.contexte.discovery,
      })
      await nextTick()
      const apercu = w.find('[data-presentation-apercu]')
      expect(apercu.find('[data-cahier-figure]').exists(), `${item.nom} : Figure rendue`).toBe(true)
      expect(apercu.find('[data-cahier-figure]').attributes('data-mark'), `${item.nom} : marque`).toBe(item.mark)
      expect(apercu.find(`.${item.classe}`).exists(), `${item.nom} : dessin partagé`).toBe(true)
      expect(apercu.find('[data-figure-text="figureTitle"]').exists(), `${item.nom} : titre présent`).toBe(true)

      const sansTitre = item.types.filter((type) => type !== 'figureTitle')
      await w.setProps({ figureNode: figureNode(item.spec, sansTitre) })
      await nextTick()
      expect(w.find('[data-presentation-apercu] [data-figure-text="figureTitle"]').exists(), `${item.nom} : titre absent`).toBe(false)
      if (item.types.includes('figureGroupNames')) {
        expect(w.find('[data-presentation-apercu] [data-figure-text="figureGroupNames"]').exists()).toBe(true)
        expect(w.find('[data-presentation-apercu] .cahier-figure-group-name').text().length).toBeGreaterThan(0)
      }
    }
  })
})

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))
  }
}

interface ContexteFigure {
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
}

async function monterEditeurAvecDialogue(nodeFigure: CahierNode, contexte: ContexteFigure = {}) {
  const refTerritoires = reference
  const listeCohorts = contexte.cohorts ?? cohorts
  const listeDiscovery = contexte.discovery ?? discovery
  const ctx = {
    reference: ref(refTerritoires),
    cohorts: ref(listeCohorts),
    discovery: ref(listeDiscovery),
    loading: ref(false),
    erreur: ref<string | null>(null),
    editable: ref(true),
  }
  const doc = ref<CahierDocument>({ type: 'doc', content: [nodeFigure] })
  const ferme = ref(false)
  const Harness = defineComponent({
    components: { DocumentEditor, DialoguePresentationFigure },
    setup() {
      const edRef = ref<any>(null)
      const figureCourant = computed(() => {
        const state = edRef.value?.toolbarState as { figureNode?: CahierNode | null } | undefined
        return state?.figureNode ?? null
      })
      function setTextElement(elements: readonly any[], present: boolean) {
        edRef.value?.toolbarActions.setFigureTextElement(elements, present)
      }
      function setDisplay(key: 'points' | 'names', value: boolean) {
        edRef.value?.toolbarActions.setFigureDisplay(key, value)
      }
      function reinitialiser() {
        edRef.value?.toolbarActions.reinitialiserPresentation()
      }
      function fermer() { ferme.value = true }
      return {
        doc, edRef, figureCourant, ferme, refTerritoires, listeCohorts, listeDiscovery,
        setTextElement, setDisplay, reinitialiser, fermer,
      }
    },
    template: `
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <DialoguePresentationFigure
        v-if="figureCourant"
        :open="!ferme"
        :figure-node="figureCourant"
        :reference="refTerritoires"
        :cohorts="listeCohorts"
        :discovery="listeDiscovery"
        :loading="false"
        :erreur="null"
        @set-text-element="setTextElement"
        @set-display="setDisplay"
        @reset="reinitialiser"
        @close="fermer"
      />
    `,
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
  const selectionner = () => {
    let pos = -1
    ed.state.doc.descendants((node: any, p: number) => {
      if (node.type.name === 'figure') pos = p
      return true
    })
    if (pos < 0) return
    ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
  }
  if (posFigure >= 0) {
    selectionner()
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
  const typesEnfants = (): string[] => {
    const types: string[] = []
    figureNodeCourant().forEach((child: any) => types.push(child.type.name))
    return types
  }
  const contenuEnfant = (type: string): any => {
    const figure = figureNodeCourant()
    for (let i = 0; i < figure.childCount; i += 1) {
      const child = figure.child(i)
      if (child.type.name === type) return child
    }
    return null
  }
  const texteEnfant = (type: string): string => contenuEnfant(type)?.textContent ?? ''
  const autoEnfant = (type: string): boolean | undefined => contenuEnfant(type)?.attrs?.auto
  const apercu = () => wrapper.find('[data-presentation-apercu]')
  // La forme STOCKÉE de la Figure : `conditionsRef` (presse-papiers) n'est jamais un fait du document.
  const docCourant = () => ({ type: 'doc', content: [sansConditionsRef(figureNodeCourant().toJSON())] })
  return {
    wrapper, doc, ed, vm, apercu, figureNodeCourant, typesEnfants, contenuEnfant,
    texteEnfant, autoEnfant, docCourant, selectionner,
  }
}

describe('Présentation — les Textes pilotent les nœuds du document en direct (#1608)', () => {
  it('retirer un texte le supprime (aperçu, résumé) ; le remettre rend le défaut auto ; annuler/rétablir', async () => {
    const { wrapper, ed, typesEnfants, texteEnfant, autoEnfant, apercu, selectionner } = await monterEditeurAvecDialogue(
      figureNode(specNuage(), SIX),
    )
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('6 / 6 affichés')

    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual(['figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource'])
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(false)
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('5 / 6 affichés')
    expect(wrapper.find('[data-presentation-bascule="title"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('[data-presentation-detail]').text()).toContain('Masqué')

    // Le détail (ligne Titre sélectionnée) remet le nœud avec son défaut automatique.
    await wrapper.find('[data-presentation-detail-bascule]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual(SIX)
    expect(autoEnfant('figureTitle')).toBe(true)
    expect(texteEnfant('figureTitle').length).toBeGreaterThan(0)
    expect(apercu().find('[data-figure-text="figureTitle"]').text().length).toBeGreaterThan(0)
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('6 / 6 affichés')

    // Une transaction par geste : annuler/rétablir suit.
    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle()
    expect(typesEnfants()).not.toContain('figureTitle')
    ed.commands.undo()
    await settle()
    expect(typesEnfants()).toContain('figureTitle')
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)
    ed.commands.redo()
    await settle()
    expect(typesEnfants()).not.toContain('figureTitle')
    ed.commands.undo()
    await settle()
    expect(typesEnfants()).toContain('figureTitle')
    // L'historique peut restaurer une sélection de texte : resélectionner la Figure rouvre l'aperçu du dialogue.
    selectionner()
    await settle()
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)
  })

  it('« Nue » retire tous les textes en un pas ; rappuyer les rétablit tous (auto)', async () => {
    const { wrapper, ed, typesEnfants, autoEnfant, texteEnfant, apercu } = await monterEditeurAvecDialogue(
      figureNode(specNuage(), SIX),
    )
    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual([])
    expect(apercu().findAll('[data-figure-text]')).toHaveLength(0)
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('Nue')
    expect(wrapper.find('[data-presentation-bascule="nue"]').attributes('aria-pressed')).toBe('true')
    await wrapper.find('[data-presentation-ligne="nue"]').trigger('click')
    expect(wrapper.find('[data-presentation-detail]').text()).toContain('Figure nue')

    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual(SIX)
    for (const type of SIX) expect(autoEnfant(type), type).toBe(true)
    expect(texteEnfant('figureTitle').length).toBeGreaterThan(0)
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('6 / 6 affichés')

    ed.commands.undo()
    await settle()
    expect(typesEnfants()).toEqual([])
  })

  it('Barres : Légende ajoutée synchronise ses entrées ; retirée, elle part ; Noms des barres reste un drapeau', async () => {
    const spec = specBarres()
    const { wrapper, figureNodeCourant, contenuEnfant, typesEnfants, apercu, docCourant } =
      await monterEditeurAvecDialogue(
        figureNode(spec, ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureSource']),
      )
    expect(typesEnfants()).not.toContain('figureLegend')
    expect(wrapper.find('[data-presentation-bascule="legend"]').attributes('aria-pressed')).toBe('false')

    await wrapper.find('[data-presentation-bascule="legend"]').trigger('click')
    await settle()
    const legende = contenuEnfant('figureLegend')
    expect(legende).not.toBeNull()
    const entrees: string[] = []
    legende.forEach((child: any) => { if (child.type.name === 'figureLegendEntry') entrees.push(child.textContent) })
    expect(entrees.length).toBeGreaterThan(0)
    expect(documentInvalidPath(docCourant())).toBeNull()
    expect(apercu().find('[data-figure-text="figureLegend"]').exists()).toBe(true)

    // Retirer la légende retire le nœud, l'aperçu et l'échelle de couleur.
    await wrapper.find('[data-presentation-bascule="legend"]').trigger('click')
    await settle()
    expect(typesEnfants()).not.toContain('figureLegend')
    expect(apercu().find('[data-figure-text="figureLegend"]').exists()).toBe(false)

    // Noms des barres : drapeau de dessin, jamais un nœud de texte.
    await wrapper.find('[data-presentation-bascule="names"]').trigger('click')
    await settle()
    const displayApres = (figureNodeCourant().attrs.spec as CahierFigureSpec).display
    expect(displayApres.names).toBe(false)
    expect(typesEnfants()).not.toContain('names')
    await wrapper.find('[data-presentation-bascule="names"]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).display.names).toBe(true)
  })

  it('Sous-titre, Titre de l’axe X, Titre de l’axe Y et Sources : chaque bascule retire/ajoute son nœud et met le résumé à jour', async () => {
    const cas: Array<[string, string]> = [
      ['subtitle', 'figureSubtitle'],
      ['axisX', 'figureAxisX'],
      ['axisY', 'figureAxisY'],
      ['sources', 'figureSource'],
    ]
    const { wrapper, typesEnfants, texteEnfant, autoEnfant } = await monterEditeurAvecDialogue(
      figureNode(specNuage(), SIX),
    )
    let restants = SIX.length
    for (const [cle, type] of cas) {
      await wrapper.find(`[data-presentation-bascule="${cle}"]`).trigger('click')
      await settle()
      restants -= 1
      expect(typesEnfants(), `${cle} retiré`).not.toContain(type)
      expect(wrapper.find('[data-onglet="textes"]').text(), `${cle} : résumé`)
        .toContain(`${restants} / 6 ${restants > 1 ? 'affichés' : 'affiché'}`)
      await wrapper.find(`[data-presentation-bascule="${cle}"]`).trigger('click')
      await settle()
      restants += 1
      expect(typesEnfants(), `${cle} rétabli`).toEqual(SIX)
      expect(autoEnfant(type), `${cle} : auto`).toBe(true)
      if (type === 'figureSource') expect(texteEnfant(type).length, `${cle} : contenu auto`).toBeGreaterThan(0)
      expect(wrapper.find('[data-onglet="textes"]').text()).toContain('6 / 6 affichés')
    }
  })

  it('Anneau : Noms de groupe crée le conteneur peuplé depuis le modèle ; retiré, il disparaît', async () => {
    const spec = specAnneauDonnees()
    const { wrapper, contenuEnfant, typesEnfants, apercu, docCourant } = await monterEditeurAvecDialogue(
      figureNode(spec, ['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource']),
      { cohorts: cohortsAvecAnneau, discovery: discoveryAvecAnneau },
    )
    expect(wrapper.find('[data-presentation-bascule="groupNames"]').attributes('aria-pressed')).toBe('false')

    await wrapper.find('[data-presentation-bascule="groupNames"]').trigger('click')
    await settle()
    const conteneur = contenuEnfant('figureGroupNames')
    expect(conteneur).not.toBeNull()
    const noms: any[] = []
    conteneur.forEach((child: any) => { if (child.type.name === 'figureGroupName') noms.push(child) })
    expect(noms.length).toBeGreaterThan(0)
    expect(noms[0].attrs.groupeId).toBe('g1')
    expect(noms[0].attrs.auto).toBe(true)
    expect(noms[0].textContent.trim().length).toBeGreaterThan(0)
    expect(documentInvalidPath(docCourant())).toBeNull()
    expect(apercu().find('[data-figure-text="figureGroupNames"]').exists()).toBe(true)
    expect(apercu().find('.cahier-figure-group-name').text().trim().length).toBeGreaterThan(0)

    await wrapper.find('[data-presentation-bascule="groupNames"]').trigger('click')
    await settle()
    expect(typesEnfants()).not.toContain('figureGroupNames')
    expect(apercu().find('[data-figure-text="figureGroupNames"]').exists()).toBe(false)
  })

  it('Courbe : Points est un drapeau de dessin (setFigureDisplay), pas un nœud', async () => {
    const spec = specCourbeDonnees()
    const { wrapper, figureNodeCourant, typesEnfants } = await monterEditeurAvecDialogue(
      figureNode(spec, SIX),
      { cohorts: cohortsAvecCourbe, discovery: discoveryAvecCourbe },
    )
    expect(wrapper.find('[data-presentation-bascule="points"]').attributes('aria-pressed')).toBe('false')
    const avant = typesEnfants()
    await wrapper.find('[data-presentation-bascule="points"]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).display.points).toBe(true)
    expect(typesEnfants()).toEqual(avant)
    expect(wrapper.find('[data-presentation-bascule="points"]').attributes('aria-pressed')).toBe('true')
  })

  it('« Réinitialiser la présentation » : la présentation revient aux défauts, les contenus et données restent, un seul pas d’annulation', async () => {
    const base = specBarres()
    const specPerso: CahierFigureSpec = {
      ...base,
      display: { points: true, names: false },
      texts: { title: 'Titre écrit' },
      alignments: { title: 'centre', subtitle: 'centre' },
      colours: { mark: '#112233' },
      bars: {
        ...base.bars!,
        orientation: 'lignes',
        sort: 'descendant',
        sortSousBarres: 'ascendant',
        percentScale: true,
        nameSource: 'territoire',
        inclineLabels: true,
        barWidth: 'large',
        labels: { b1: 'Barre écrite' },
        reperes: { x: { value: 12, label: 'Cible' } },
        bars: [{
          id: 'g1',
          libelle: 'Groupe écrit',
          showName: false,
          barres: [{
            id: 'b1',
            showName: false,
            segments: [{ cell: cellX, territory: { kind: 'cahier' } }],
          }],
        }],
      },
    }
    const noeud = figureNode(specPerso, ['figureTitle'], { width: 'half', align: 'center', height: 'tall' })
    noeud.content = [{
      type: 'figureTitle',
      attrs: { auto: false, textAlign: 'center' },
      content: [{ type: 'text', text: 'Titre écrit' }],
    }]
    const { wrapper, vm, ed, figureNodeCourant, typesEnfants, texteEnfant, autoEnfant, apercu, docCourant } =
      await monterEditeurAvecDialogue(noeud)

    await wrapper.find('[data-presentation-reinitialiser]').trigger('click')
    await settle()

    // Présence par défaut : les textes manquants sont rétablis en `auto`, le titre écrit reste tel quel.
    expect(typesEnfants()).toEqual(SIX)
    expect(autoEnfant('figureTitle')).toBe(false)
    expect(texteEnfant('figureTitle')).toBe('Titre écrit')
    for (const type of SIX.filter((t) => t !== 'figureTitle')) expect(autoEnfant(type), type).toBe(true)
    expect(apercu().find('[data-figure-text="figureTitle"]').text()).toBe('Titre écrit')
    expect(documentInvalidPath(docCourant())).toBeNull()

    const figure = figureNodeCourant()
    expect(figure.attrs.width).toBe('full')
    expect(figure.attrs.align).toBe('left')
    expect(figure.attrs.height).toBe('normal')
    const specApres = figure.attrs.spec as CahierFigureSpec
    expect(specApres.display).toEqual(displayedByDefault())
    expect(specApres.texts).toEqual({ title: 'Titre écrit' })
    expect(specApres.alignments).toBeUndefined()
    expect(specApres.colours).toBeUndefined()
    const bars = specApres.bars!
    expect(bars.orientation).toBe('colonnes')
    expect(bars.nameSource).toBe('cellule')
    expect(bars.inclineLabels).toBeUndefined()
    expect(bars.barWidth).toBeUndefined()
    expect(bars.bars[0]!.showName).toBeUndefined()
    expect(bars.bars[0]!.barres[0]!.showName).toBeUndefined()
    // Données, contenus écrits, repères et percentScale sont préservés.
    expect(bars.percentScale).toBe(true)
    expect(bars.sort).toBe('descendant')
    expect(bars.sortSousBarres).toBe('ascendant')
    expect(bars.labels).toEqual({ b1: 'Barre écrite' })
    expect(bars.bars[0]!.libelle).toBe('Groupe écrit')
    expect(bars.reperes).toEqual({ y: { value: 12, label: 'Cible', axis: 'y' } })
    expect(bars.bars[0]!.barres[0]!.segments[0]!.cell).toEqual(cellX)

    // Un seul annuler rend le document d'avant (nœud écrit, spec et attributs).
    vm.toolbarActions.undo()
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle'])
    expect(autoEnfant('figureTitle')).toBe(false)
    expect(texteEnfant('figureTitle')).toBe('Titre écrit')
    const avant = figureNodeCourant()
    expect(avant.attrs.width).toBe('half')
    expect(avant.attrs.align).toBe('center')
    expect(avant.attrs.height).toBe('tall')
    const specAvant = avant.attrs.spec as CahierFigureSpec
    expect(specAvant.display).toEqual({ points: true, names: false })
    expect(specAvant.colours).toEqual({ mark: '#112233' })
    expect(specAvant.alignments).toEqual({ title: 'centre', subtitle: 'centre' })
    expect(specAvant.bars!.orientation).toBe('lignes')
    expect(specAvant.bars!.percentScale).toBe(true)
    expect(specAvant.bars!.nameSource).toBe('territoire')
    expect(specAvant.bars!.barWidth).toBe('large')
    expect(specAvant.bars!.reperes).toEqual({ x: { value: 12, label: 'Cible' } })
    expect(ed.state.doc.content.size).toBeGreaterThan(0)
  })

  it('Anneau : Réinitialiser rétablit les sept nœuds de l’insertion (axes compris) ; Rétablir après Nue aussi', async () => {
    const base = specAnneauDonnees()
    const specPerso: CahierFigureSpec = {
      ...base,
      texts: { title: 'Titre anneau' },
      anneau: { ...base.anneau!, echelle: 'commun' },
    }
    const noeud = figureNode(specPerso, ['figureTitle'], { width: 'half', align: 'right', height: 'tall' })
    noeud.content = [{
      type: 'figureTitle',
      attrs: { auto: false },
      content: [{ type: 'text', text: 'Titre anneau' }],
    }]
    const { wrapper, figureNodeCourant, contenuEnfant, typesEnfants, texteEnfant, autoEnfant, docCourant } =
      await monterEditeurAvecDialogue(noeud, { cohorts: cohortsAvecAnneau, discovery: discoveryAvecAnneau })
    const SEPT = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureGroupNames', 'figureLegend', 'figureSource']

    await wrapper.find('[data-presentation-reinitialiser]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual(SEPT)
    expect(autoEnfant('figureTitle')).toBe(false)
    expect(texteEnfant('figureTitle')).toBe('Titre anneau')
    for (const type of SEPT.filter((t) => t !== 'figureTitle' && t !== 'figureGroupNames')) {
      expect(autoEnfant(type), type).toBe(true)
    }
    const groupeNoms = contenuEnfant('figureGroupNames')
    expect(groupeNoms).not.toBeNull()
    let nomGroupeAuto: boolean | undefined
    groupeNoms.forEach((child: any) => { if (child.type.name === 'figureGroupName') nomGroupeAuto = child.attrs.auto })
    expect(nomGroupeAuto).toBe(true)
    expect(documentInvalidPath(docCourant())).toBeNull()
    expect(wrapper.find('[data-onglet="textes"]').text()).toContain('7 / 7 affichés')
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.anneau!.echelle).toBe('chacun-le-sien')
    expect(specApres.anneau!.tri).toBe('manuel')
    expect(specApres.anneau!.groupes[0]!.rings[0]!.parts[0]!.cell).toEqual(partCellA)

    // « Nue » retire tout ; le rabattre rétablit les sept nœuds par défaut (auto).
    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual([])
    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual(SEPT)
    for (const type of SEPT.filter((t) => t !== 'figureGroupNames')) expect(autoEnfant(type), type).toBe(true)
    expect(contenuEnfant('figureGroupNames')).not.toBeNull()
    expect(documentInvalidPath(docCourant())).toBeNull()
  })

  it('réinitialiserPresentationFigure préserve repères, textes, séries et données d’une Courbe', () => {
    const base = specCourbeDonnees()
    const specPerso: CahierFigureSpec = {
      ...base,
      display: { points: true },
      texts: { title: 'Courbe écrite' },
      alignments: { title: 'centre' },
      colours: { mark: '#abcdef' },
      courbe: {
        ...base.courbe!,
        nameSource: 'territoire',
        inclineLabels: true,
        labels: { s1: 'Série écrite' },
        reperes: { y: { value: 12, label: 'Cible' } },
      },
    }
    const r = reinitialiserPresentationFigure(specPerso)
    expect(r.display).toEqual(displayedByDefault())
    expect(r.texts).toEqual({ title: 'Courbe écrite' })
    expect(r.alignments).toBeUndefined()
    expect(r.colours).toBeUndefined()
    expect(r.courbe!.nameSource).toBe('cellule')
    expect(r.courbe!.inclineLabels).toBeUndefined()
    expect(r.courbe!.labels).toEqual({ s1: 'Série écrite' })
    expect(r.courbe!.reperes).toEqual({ y: { value: 12, label: 'Cible' } })
    expect(r.courbe!.series).toEqual(specPerso.courbe!.series)
    expect(r.encodings).toEqual(specPerso.encodings)
  })
})
