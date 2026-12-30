/**
 * #1608, repointée en #1666 — la section Éléments de l'Éditeur de figure
 * (ex-dimension Textes du dialogue « Présentation » supprimé) : résumés,
 * bascules du brouillon, commit au « Valider » en un pas d'annulation, et
 * rendu partagé de la Figure commise.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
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
    // Le Préréglage seul est incomplet pour « Valider » : x/y réels (rx/ry).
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

/** L'Éditeur de figure (#1666) : props.figureNode y devient spec + éléments + attributs. */
function monterDialog(props: Record<string, unknown> = {}) {
  const node = (props.figureNode as CahierNode | undefined) ?? figureNode(specNuage())
  const attrs = (node.attrs ?? {}) as Record<string, unknown>
  const spec = (attrs.spec as CahierFigureSpec | undefined) ?? null
  const content = Array.isArray(node.content) ? node.content : []
  const wrapper = mount(DataChooser, {
    attachTo: document.body,
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      spec,
      level: spec?.rows.level ?? 'commune',
      prereglages: FIGURE_PREREGLAGES,
      reference,
      discovery: (props.discovery as any) ?? discovery,
      loading: false,
      error: null,
      territoire: reference[0] ?? null,
      elementsFigure: content.map((c: any) => String(c.type)),
      largeurFigure: (attrs.width as any) ?? undefined,
      hauteurFigure: (attrs.height as any) ?? undefined,
      alignementFigure: (attrs.align as any) ?? undefined,
    },
  })
  montages.push(wrapper)
  return wrapper
}

async function ouvrirElements(wrapper: ReturnType<typeof monterDialog>): Promise<void> {
  const entete = wrapper.find('[data-onglet="elements"]')
  if (entete.exists() && entete.attributes('aria-expanded') !== 'true') {
    await entete.trigger('click')
    await nextTick()
  }
}

/** Les libellés des lignes de la section Éléments ouverte. */
function nomsLignes(wrapper: ReturnType<typeof monterDialog>): string[] {
  return wrapper.find('[data-section="elements"]')
    .findAll('.choix-donnees__item-label').map((n) => n.text())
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

describe('Éditeur — coquille et section Éléments (#1608, #1666)', () => {
  it('tiroir Type en tête et tiroir Éléments avec son résumé vivant', () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    expect(w.find('[role="dialog"]').exists()).toBe(true)
    expect(w.find('[data-onglet="type"]').text()).toContain('Barres')
    const strip = w.find('[data-onglet="elements"]')
    expect(strip.exists()).toBe(true)
    expect(strip.text()).toContain('Éléments')
    expect(strip.text()).toContain('7 / 7 affichés')
    expect(strip.attributes('aria-expanded')).toBe('false')

    // Résumé vivant : un texte absent, la barre des noms coupée.
    const partiel = monterDialog({
      figureNode: figureNode(specBarres({ display: { points: false, names: false } }), ['figureTitle', 'figureSource']),
    })
    expect(partiel.find('[data-onglet="elements"]').text()).toContain('2 / 7 affichés')
    const nue = monterDialog({ figureNode: figureNode(specBarres(), []) })
    expect(nue.find('[data-onglet="elements"]').text()).toContain('Nue')
    const singulier = monterDialog({
      figureNode: figureNode(specNuage(), ['figureTitle']),
    })
    expect(singulier.find('[data-onglet="elements"]').text()).toContain('1 / 6 affiché')
    expect(singulier.find('[data-onglet="elements"]').text()).not.toContain('affichés')
  })

  it('liste les éléments de texte, les drapeaux de dessin et « Nue », avec leur état', async () => {
    const w = monterDialog({
      figureNode: figureNode(specBarres({ display: { names: false } }), ['figureTitle', 'figureLegend']),
    })
    await ouvrirElements(w)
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
    // Le résumé de la ligne Nue est un état, jamais une commande.
    const ligneNue = w.findAll('li').find((li) => li.find('[data-presentation-bascule="nue"]').exists())!
    expect(ligneNue.find('.choix-donnees__item-detail').text()).toBe('Textes affichés')
  })

  it('à l’insertion, l’Éditeur part du premier Préréglage avec ses éléments par défaut', async () => {
    const w = monterDialog({ figureNode: { type: 'figure', attrs: {}, content: [] } })
    expect(w.find('[data-onglet="type"]').text()).toContain('Nuage de points')
    expect(w.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')
    await ouvrirElements(w)
    expect(nomsLignes(w)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Légende', 'Sources', 'Nue',
    ])
  })

  it('chaque bascule écrit le brouillon en direct ; « Nue » les retire ou les rétablit tous', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await ouvrirElements(w)
    await w.find('[data-presentation-bascule="title"]').trigger('click')
    await nextTick()
    expect(w.find('[data-presentation-bascule="title"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-onglet="elements"]').text()).toContain('6 / 7 affichés')
    await w.find('[data-presentation-bascule="names"]').trigger('click')
    await nextTick()
    expect(w.find('[data-onglet="elements"]').text()).toContain('5 / 7 affichés')
    await w.find('[data-presentation-bascule="legend"]').trigger('click')
    await nextTick()
    expect(w.find('[data-presentation-bascule="legend"]').attributes('aria-pressed')).toBe('false')

    const [specComise, options] = await validerEditeur(w)
    expect(specComise.display.names).toBe(false)
    expect(options.presentation.elements).not.toContain('figureTitle')
    expect(options.presentation.elements).not.toContain('figureLegend')
    expect(options.presentation.elements).toContain('figureSource')

    // « Nue » allumé retire tous les textes du brouillon ; éteint les rétablit tous.
    const nue = monterDialog({ figureNode: figureNode(specBarres(), []) })
    await ouvrirElements(nue)
    expect(nue.find('[data-presentation-bascule="nue"]').attributes('aria-pressed')).toBe('true')
    const ligneNue = nue.findAll('li').find((li) => li.find('[data-presentation-bascule="nue"]').exists())!
    expect(ligneNue.find('.choix-donnees__item-detail').text()).toBe('Figure nue')
    await nue.find('[data-presentation-bascule="nue"]').trigger('click')
    await nextTick()
    expect(nue.find('[data-onglet="elements"]').text()).toContain('7 / 7 affichés')
    const [, optionsNue] = await validerEditeur(nue)
    expect(optionsNue.presentation.elements).toEqual(expect.arrayContaining(SIX))

    const pleine = monterDialog({ figureNode: figureNode(specBarres()) })
    await ouvrirElements(pleine)
    await pleine.find('[data-presentation-bascule="nue"]').trigger('click')
    await nextTick()
    expect(pleine.find('[data-onglet="elements"]').text()).toContain('Nue')
    expect(pleine.find('[data-presentation-bascule="title"]').attributes('aria-pressed')).toBe('false')
    const [, optionsPleine] = await validerEditeur(pleine)
    expect(optionsPleine.presentation.elements).toEqual([])
  })

  it('chaque marque offre ses lignes : Anneau avec ses deux axes et Noms de groupe, Courbe avec Points, Nuage sans drapeau', async () => {
    const SEPT = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureGroupNames', 'figureLegend', 'figureSource']
    const arc = monterDialog({ figureNode: figureNode(specAnneauDonnees(), ['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource']), discovery: discoveryAvecAnneau })
    await ouvrirElements(arc)
    expect(nomsLignes(arc)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Noms de groupe', 'Légende', 'Sources', 'Nue',
    ])
    expect(arc.find('[data-onglet="type"]').text()).toContain('Anneau')
    expect(arc.find('[data-onglet="elements"]').text()).toContain('4 / 7 affichés')
    expect(arc.find('[data-presentation-bascule="axisX"]').exists()).toBe(true)
    expect(arc.find('[data-presentation-bascule="axisY"]').exists()).toBe(true)
    await arc.find('[data-presentation-bascule="nue"]').trigger('click')
    await nextTick()
    expect(arc.find('[data-onglet="elements"]').text()).toContain('Nue')
    const [, optionsArc] = await validerEditeur(arc)
    expect(optionsArc.presentation.elements).toEqual([])

    const arcNue = monterDialog({ figureNode: figureNode(specAnneauDonnees(), []), discovery: discoveryAvecAnneau })
    await ouvrirElements(arcNue)
    await arcNue.find('[data-presentation-bascule="nue"]').trigger('click')
    await nextTick()
    const [, optionsArcNue] = await validerEditeur(arcNue)
    expect(optionsArcNue.presentation.elements).toEqual(expect.arrayContaining(SEPT))

    const courbe = monterDialog({
      figureNode: figureNode({ ...specCourbeDonnees(), display: { points: true } }, [...SIX]),
      discovery: discoveryAvecCourbe,
    })
    await ouvrirElements(courbe)
    expect(nomsLignes(courbe)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Légende', 'Sources', 'Points', 'Nue',
    ])
    expect(courbe.find('[data-onglet="type"]').text()).toContain('Courbe')
    expect(courbe.find('[data-onglet="elements"]').text()).toContain('7 / 7 affichés')
    await courbe.find('[data-presentation-bascule="points"]').trigger('click')
    await nextTick()
    expect(courbe.find('[data-onglet="elements"]').text()).toContain('6 / 7 affichés')
    const [specCourbeComise] = await validerEditeur(courbe)
    expect(specCourbeComise.display.points).toBe(false)

    const nuage = monterDialog({ figureNode: figureNode(specNuage(), SIX) })
    await ouvrirElements(nuage)
    expect(nomsLignes(nuage)).toEqual([
      'Titre', 'Sous-titre', 'Titre de l’axe X', 'Titre de l’axe Y', 'Légende', 'Sources', 'Nue',
    ])
    expect(nuage.find('[data-onglet="type"]').text()).toContain('Nuage de points')
    expect(nuage.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')
    expect(nuage.find('[data-presentation-bascule="points"]').exists()).toBe(false)
    expect(nuage.find('[data-presentation-bascule="names"]').exists()).toBe(false)
  })

  it('« Réinitialiser la présentation » agit sur le brouillon ; « Annuler » jette tout', async () => {
    const w = monterDialog({
      figureNode: figureNode(specBarres({ display: { points: false, names: false } }), ['figureTitle'], { width: 'half', height: 'tall', align: 'right' }),
    })
    await w.find('[data-onglet="mise-en-page"]').trigger('click')
    await nextTick()
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Haute · Droite · Normal')
    expect(w.find('[data-presentation-reinitialiser]').text()).toContain('Réinitialiser la présentation')
    await w.find('[data-presentation-reinitialiser]').trigger('click')
    await nextTick()
    // Le brouillon seul est remis aux défauts : rien n'est encore commis.
    expect(w.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
    expect(w.find('[data-onglet="elements"]').text()).toContain('7 / 7 affichés')
    expect(w.emitted('save')).toBeUndefined()
    await w.findAll('button').find((b) => b.text().trim() === 'Annuler')!.trigger('click')
    await nextTick()
    expect(w.emitted('cancel')).toHaveLength(1)
    expect(w.emitted('save')).toBeUndefined()
  })

  it('le rendu partagé rend la vraie Figure et reflète la présence des textes de la spec commise', async () => {
    const monterRendu = (types: readonly string[]) => {
      const wrapper = mount(DocumentRenderer, {
        props: {
          conditionsDuCahier: LISTE_CONDITIONS_VIDE,
          document: { type: 'doc', content: [figureNode(specNuage(), types)] } as CahierDocument,
          reference, cohorts, discovery, loading: false, erreur: null, territoire: reference[0] ?? null,
        },
      })
      montages.push(wrapper)
      return wrapper
    }
    const complet = monterRendu(SIX)
    await nextTick()
    expect(complet.find('[data-cahier-figure]').exists()).toBe(true)
    expect(complet.find('[data-cahier-figure]').attributes('data-mark')).toBe('point')
    expect(complet.find('.cahier-figure__nuage').exists()).toBe(true)
    expect(complet.find('[data-figure-text="figureTitle"]').exists()).toBe(true)
    expect(complet.find('[data-figure-text="figureTitle"]').text().length).toBeGreaterThan(0)

    const partiel = monterRendu(['figureSource'])
    await nextTick()
    expect(partiel.find('[data-figure-text="figureTitle"]').exists()).toBe(false)
    expect(partiel.find('[data-figure-text="figureAxisY"]').exists()).toBe(false)
    expect(partiel.find('[data-figure-text="figureSource"]').exists()).toBe(true)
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
      const monterRendu = (types: readonly string[]) => {
        const wrapper = mount(DocumentRenderer, {
          props: {
            conditionsDuCahier: LISTE_CONDITIONS_VIDE,
            document: { type: 'doc', content: [figureNode(item.spec, types)] } as CahierDocument,
            reference, cohorts: item.contexte.cohorts, discovery: item.contexte.discovery,
            loading: false, erreur: null, territoire: reference[0] ?? null,
          },
        })
        montages.push(wrapper)
        return wrapper
      }
      const w = monterRendu([...item.types])
      await nextTick()
      expect(w.find('[data-cahier-figure]').exists(), `${item.nom} : Figure rendue`).toBe(true)
      expect(w.find('[data-cahier-figure]').attributes('data-mark'), `${item.nom} : marque`).toBe(item.mark)
      expect(w.find(`.${item.classe}`).exists(), `${item.nom} : dessin partagé`).toBe(true)
      expect(w.find('[data-figure-text="figureTitle"]').exists(), `${item.nom} : titre présent`).toBe(true)

      const sansTitre = monterRendu(item.types.filter((type) => type !== 'figureTitle'))
      await nextTick()
      expect(sansTitre.find('[data-figure-text="figureTitle"]').exists(), `${item.nom} : titre absent`).toBe(false)
      if (item.types.includes('figureGroupNames')) {
        expect(w.find('[data-figure-text="figureGroupNames"]').exists()).toBe(true)
        expect(w.find('.cahier-figure-group-name').text().length).toBeGreaterThan(0)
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
  sectionCible?: string
}

async function validerHarnais(wrapper: any): Promise<void> {
  await wrapper.findAll('button').find((b: any) => b.text().trim() === 'Valider')!.trigger('click')
  await settle()
}

async function ouvrirElementsHarnais(wrapper: any): Promise<void> {
  const entete = wrapper.find('[data-onglet="elements"]')
  if (entete.exists() && entete.attributes('aria-expanded') !== 'true') {
    await entete.trigger('click')
    await settle()
  }
}

async function monterEditeurAvecDialogue(nodeFigure: CahierNode, contexte: ContexteFigure = {}) {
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
        sectionCible: contexte.sectionCible ?? 'elements', appliquer, rouvrirEditeur,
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
  // L'aperçu, après commit, est le document rendu par l'Éditeur.
  const apercu = () => wrapper.find('.cahier-doc-root')
  // La forme STOCKÉE de la Figure : `conditionsRef` (presse-papiers) n'est jamais un fait du document.
  const docCourant = () => ({ type: 'doc', content: [sansConditionsRef(figureNodeCourant().toJSON())] })
  const rouvrirEditeur = async (): Promise<void> => {
    ;(wrapper.vm as any).rouvrirEditeur()
    await settle()
  }
  return {
    wrapper, doc, ed, vm, apercu, figureNodeCourant, typesEnfants, contenuEnfant,
    texteEnfant, autoEnfant, docCourant, selectionner, rouvrirEditeur,
  }
}

describe('Éditeur — les Éléments du brouillon se commettent au Valider en un pas (#1608, #1666)', () => {
  it('retirer un texte ne touche le document qu’au Valider ; annuler/rétablir suit en un pas', async () => {
    const { wrapper, ed, typesEnfants, autoEnfant, apercu, selectionner } = await monterEditeurAvecDialogue(
      figureNode(specNuage(), SIX),
    )
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')

    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle()
    // Brouillon seul : le document porte encore le titre.
    expect(typesEnfants()).toEqual(SIX)
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('5 / 6 affichés')
    expect(wrapper.find('[data-presentation-bascule="title"]').attributes('aria-pressed')).toBe('false')

    // Remettre la bascule au brouillon rend le résumé complet, puis on retire à nouveau.
    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle()
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')
    await wrapper.find('[data-presentation-bascule="title"]').trigger('click')
    await settle()

    await validerHarnais(wrapper)
    expect(typesEnfants()).toEqual(SIX.filter((t) => t !== 'figureTitle'))
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(false)

    ed.commands.undo()
    await settle()
    expect(typesEnfants()).toContain('figureTitle')
    expect(autoEnfant('figureTitle')).toBe(true)
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)
    ed.commands.redo()
    await settle()
    expect(typesEnfants()).not.toContain('figureTitle')
    ed.commands.undo()
    await settle()
    expect(typesEnfants()).toContain('figureTitle')
    selectionner()
    await settle()
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)
  })

  it('« Nue » retire tous les textes au Valider ; le rabattre au brouillon les rétablit tous (auto)', async () => {
    const { wrapper, typesEnfants, autoEnfant, texteEnfant, apercu, rouvrirEditeur } = await monterEditeurAvecDialogue(
      figureNode(specNuage(), SIX),
    )
    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual(SIX)
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('Nue')
    expect(wrapper.find('[data-presentation-bascule="nue"]').attributes('aria-pressed')).toBe('true')

    await validerHarnais(wrapper)
    expect(typesEnfants()).toEqual([])
    expect(apercu().findAll('[data-figure-text]')).toHaveLength(0)

    await rouvrirEditeur()
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('Nue')
    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')

    await validerHarnais(wrapper)
    expect(typesEnfants()).toEqual(SIX)
    for (const type of SIX) expect(autoEnfant(type), type).toBe(true)
    expect(texteEnfant('figureTitle').length).toBeGreaterThan(0)
    expect(apercu().find('[data-figure-text="figureTitle"]').exists()).toBe(true)

    // Pas d'assert d'annulation ici : les deux « Valider » de la session tombent
    // dans le même groupe d'historique (délai de regroupement ProseMirror) ;
    // le pas unique est prouvé par les sessions à un commit ci-dessus et au reset.
  })

  it('Barres : Légende ajoutée synchronise ses entrées au Valider ; retirée, elle part ; Noms des barres reste un drapeau', async () => {
    const spec = specBarres()
    const { wrapper, figureNodeCourant, contenuEnfant, typesEnfants, apercu, docCourant, rouvrirEditeur } =
      await monterEditeurAvecDialogue(
        figureNode(spec, ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureSource']),
      )
    expect(typesEnfants()).not.toContain('figureLegend')
    expect(wrapper.find('[data-presentation-bascule="legend"]').attributes('aria-pressed')).toBe('false')

    await wrapper.find('[data-presentation-bascule="legend"]').trigger('click')
    await settle()
    expect(typesEnfants()).not.toContain('figureLegend')
    await validerHarnais(wrapper)
    const legende = contenuEnfant('figureLegend')
    expect(legende).not.toBeNull()
    const entrees: string[] = []
    legende.forEach((child: any) => { if (child.type.name === 'figureLegendEntry') entrees.push(child.textContent) })
    expect(entrees.length).toBeGreaterThan(0)
    expect(documentInvalidPath(docCourant())).toBeNull()
    expect(apercu().find('[data-figure-text="figureLegend"]').exists()).toBe(true)

    await rouvrirEditeur()
    await wrapper.find('[data-presentation-bascule="legend"]').trigger('click')
    await settle()
    await validerHarnais(wrapper)
    expect(typesEnfants()).not.toContain('figureLegend')
    expect(apercu().find('[data-figure-text="figureLegend"]').exists()).toBe(false)

    // Noms des barres : drapeau de dessin, jamais un nœud de texte.
    await rouvrirEditeur()
    await wrapper.find('[data-presentation-bascule="names"]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).display.names).not.toBe(false)
    await validerHarnais(wrapper)
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).display.names).toBe(false)
    expect(typesEnfants()).not.toContain('names')

    await rouvrirEditeur()
    await wrapper.find('[data-presentation-bascule="names"]').trigger('click')
    await settle()
    await validerHarnais(wrapper)
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).display.names).toBe(true)
  })

  it('Sous-titre, Titre de l’axe X, Titre de l’axe Y et Sources : chaque bascule retire/ajoute son nœud au Valider et met le résumé à jour', async () => {
    const cas: Array<[string, string]> = [
      ['subtitle', 'figureSubtitle'],
      ['axisX', 'figureAxisX'],
      ['axisY', 'figureAxisY'],
      ['sources', 'figureSource'],
    ]
    const { wrapper, typesEnfants, texteEnfant, autoEnfant, rouvrirEditeur } = await monterEditeurAvecDialogue(
      figureNode(specNuage(), SIX),
    )
    let restants = SIX.length
    for (const [cle, type] of cas) {
      await wrapper.find(`[data-presentation-bascule="${cle}"]`).trigger('click')
      await settle()
      restants -= 1
      expect(typesEnfants(), `${cle} retiré seulement au brouillon`).toContain(type)
      expect(wrapper.find('[data-onglet="elements"]').text(), `${cle} : résumé du brouillon`)
        .toContain(`${restants} / 6 ${restants > 1 ? 'affichés' : 'affiché'}`)
      await validerHarnais(wrapper)
      expect(typesEnfants(), `${cle} retiré au Valider`).not.toContain(type)

      await rouvrirEditeur()
      await wrapper.find(`[data-presentation-bascule="${cle}"]`).trigger('click')
      await settle()
      restants += 1
      expect(wrapper.find('[data-onglet="elements"]').text()).toContain('6 / 6 affichés')
      await validerHarnais(wrapper)
      expect(typesEnfants(), `${cle} rétabli`).toEqual(SIX)
      expect(autoEnfant(type), `${cle} : auto`).toBe(true)
      if (type === 'figureSource') expect(texteEnfant(type).length, `${cle} : contenu auto`).toBeGreaterThan(0)

      await rouvrirEditeur()
    }
  })

  it('Anneau : Noms de groupe crée le conteneur peuplé depuis le modèle au Valider ; retiré, il disparaît', async () => {
    const spec = specAnneauDonnees()
    const { wrapper, contenuEnfant, typesEnfants, apercu, docCourant, rouvrirEditeur } = await monterEditeurAvecDialogue(
      figureNode(spec, ['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource']),
      { cohorts: cohortsAvecAnneau, discovery: discoveryAvecAnneau },
    )
    expect(wrapper.find('[data-presentation-bascule="groupNames"]').attributes('aria-pressed')).toBe('false')

    await wrapper.find('[data-presentation-bascule="groupNames"]').trigger('click')
    await settle()
    expect(typesEnfants()).not.toContain('figureGroupNames')
    await validerHarnais(wrapper)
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

    await rouvrirEditeur()
    await wrapper.find('[data-presentation-bascule="groupNames"]').trigger('click')
    await settle()
    await validerHarnais(wrapper)
    expect(typesEnfants()).not.toContain('figureGroupNames')
    expect(apercu().find('[data-figure-text="figureGroupNames"]').exists()).toBe(false)
  })

  it('Courbe : Points est un drapeau de dessin du brouillon, pas un nœud', async () => {
    const spec = specCourbeDonnees()
    const { wrapper, figureNodeCourant, typesEnfants } = await monterEditeurAvecDialogue(
      figureNode(spec, SIX),
      { cohorts: cohortsAvecCourbe, discovery: discoveryAvecCourbe },
    )
    expect(wrapper.find('[data-presentation-bascule="points"]').attributes('aria-pressed')).toBe('false')
    const avant = typesEnfants()
    await wrapper.find('[data-presentation-bascule="points"]').trigger('click')
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).display.points).not.toBe(true)
    expect(wrapper.find('[data-presentation-bascule="points"]').attributes('aria-pressed')).toBe('true')
    await validerHarnais(wrapper)
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).display.points).toBe(true)
    expect(typesEnfants()).toEqual(avant)
  })

  it('« Réinitialiser la présentation » remet le brouillon aux défauts ; le Valider les committe en un pas, contenus et données préservés', async () => {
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
    const { wrapper, ed, figureNodeCourant, typesEnfants, texteEnfant, autoEnfant, apercu, docCourant } =
      await monterEditeurAvecDialogue(noeud, { sectionCible: 'mise-en-page' })

    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('1/2 · Haute · Centrée · Normal')
    await wrapper.find('[data-presentation-reinitialiser]').trigger('click')
    await settle()

    // Le brouillon seul est remis aux défauts : le document garde la présentation écrite.
    expect(figureNodeCourant().attrs.width).toBe('half')
    expect(typesEnfants()).toEqual(['figureTitle'])
    expect(wrapper.find('[data-onglet="mise-en-page"]').text()).toContain('100 % · Normale · Gauche · Normal')
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('7 / 7 affichés')

    await validerHarnais(wrapper)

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
    ed.commands.undo()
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
    ed.commands.redo()
    await settle()
    expect(figureNodeCourant().attrs.width).toBe('full')
    expect(typesEnfants()).toEqual(SIX)
  })

  it('Anneau : Réinitialiser rétablit les sept nœuds de l’insertion (axes compris) au Valider ; « Nue » puis Rétablir aussi', async () => {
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
    const { wrapper, figureNodeCourant, contenuEnfant, typesEnfants, texteEnfant, autoEnfant, docCourant, rouvrirEditeur } =
      await monterEditeurAvecDialogue(noeud, { cohorts: cohortsAvecAnneau, discovery: discoveryAvecAnneau, sectionCible: 'mise-en-page' })
    const SEPT = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureGroupNames', 'figureLegend', 'figureSource']

    await wrapper.find('[data-presentation-reinitialiser]').trigger('click')
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle'])
    await validerHarnais(wrapper)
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
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.anneau!.echelle).toBe('chacun-le-sien')
    expect(specApres.anneau!.tri).toBe('manuel')
    expect(specApres.anneau!.groupes[0]!.rings[0]!.parts[0]!.cell).toEqual(partCellA)

    // « Nue » retire tout au Valider ; le rabattre au brouillon rétablit les sept nœuds par défaut (auto).
    await rouvrirEditeur()
    await ouvrirElementsHarnais(wrapper)
    expect(wrapper.find('[data-onglet="elements"]').text()).toContain('7 / 7 affichés')
    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    await validerHarnais(wrapper)
    expect(typesEnfants()).toEqual([])

    await rouvrirEditeur()
    await ouvrirElementsHarnais(wrapper)
    await wrapper.find('[data-presentation-bascule="nue"]').trigger('click')
    await settle()
    await validerHarnais(wrapper)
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
