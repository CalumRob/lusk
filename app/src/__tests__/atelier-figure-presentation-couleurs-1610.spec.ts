/**
 * #1610 — la dimension « Couleurs » du dialogue Présentation : rangées
 * Couleur de la figure / Dégradé-Palette / Couleurs par catégorie, résumés vivants et
 * cellule de la bande, contrôles réutilisés de l'ancienne section Couleurs,
 * application en direct et annulation, aperçu vivant ; la boîte à outils ne
 * porte plus la section Couleurs.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DialoguePresentationFigure from '@/cahier/figure/DialoguePresentationFigure.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import EditorToolbar from '@/atelier/EditorToolbar.vue'
import type { CahierDocument, CahierNode } from '@/cahier/document'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import { PRESETS_ECHELLES, PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'
import { ENSEMBLES_CATEGORIELS, FAMILLES_ATOMES, atomeForte, atomePale, valeurAtome } from '@/couleurs/atomes'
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
    attrs: { spec, id: 'fig-1610', width: 'full', align: 'left', height: 'normal' },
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

function monterDialog(props: Record<string, unknown> = {}) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(DialoguePresentationFigure, {
    attachTo: hote,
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

async function ouvrirCouleurs(w: ReturnType<typeof monterDialog>): Promise<void> {
  await w.find('[data-onglet="couleurs"]').trigger('click')
}

async function ouvrirRangee(w: ReturnType<typeof monterDialog>, id: string): Promise<void> {
  await w.find(`[data-presentation-ligne="${id}"]`).trigger('click')
}

/** L'union dédupliquée attendue dans la grille unique (#1458). */
function tailleGrilleUnique(): number {
  const vus = new Set<string>()
  for (const famille of FAMILLES_ATOMES) for (const atome of famille.atomes) vus.add(atome.value.toLowerCase())
  for (const ensemble of ENSEMBLES_CATEGORIELS) for (const hex of ensemble.colors) vus.add(hex.toLowerCase())
  for (const preset of PRESETS_ECHELLES) for (const hex of preset.colors) vus.add(hex.toLowerCase())
  return vus.size
}

function derniereEchelle(w: ReturnType<typeof monterDialog>): any {
  return (w.emitted('setFigureColours')!.at(-1)![0] as any).scale
}

describe('Dialogue Présentation — dimension Couleurs : rangées et résumés (#1610)', () => {
  it('Figure mono-couleur : la seule rangée Couleur de la figure, son résumé et la cellule de la bande suivent la couleur', async () => {
    const w = monterDialog({ figureNode: figureNode(specNuage()) })
    await ouvrirCouleurs(w)
    const cellule = w.find('[data-onglet="couleurs"]')
    expect(cellule.attributes('aria-pressed')).toBe('true')
    expect(cellule.text()).toContain('Couleurs')
    expect(cellule.text()).toContain('Par défaut')

    expect(w.find('[data-presentation-ligne="couleur-marque"]').exists()).toBe(true)
    expect(w.find('[data-presentation-ligne="couleur-teintes"]').exists()).toBe(false)
    expect(w.find('[data-presentation-ligne="couleur-categories"]').exists()).toBe(false)
    expect(w.find('[data-presentation-ligne="couleur-marque"] .choix-donnees__item-detail').text()).toBe('Par défaut')
    expect(w.find('[data-presentation-ligne="couleur-marque"] .choix-donnees__item-label').text()).toBe('Couleur de la figure')
    expect(w.find('[data-presentation-detail]').text()).toContain('Couleur de la figure')
    expect(w.find('[data-presentation-detail]').text()).not.toContain('Couleur du repère')
    expect(w.find('[data-presentation-detail]').text()).toContain('Par défaut')

    await w.setProps({ figureNode: figureNode(specNuage({ colours: { mark: '#112233' } })) })
    await nextTick()
    expect(w.find('[data-presentation-ligne="couleur-marque"] .choix-donnees__item-detail').text()).toBe('#112233')
    expect(w.find('[data-onglet="couleurs"]').text()).toContain('#112233')
    expect(w.find('[data-presentation-detail] [data-presentation-etat]').text()).toBe('#112233')
  })

  it('Couleur de la figure fournie par l’hôte : rangée, bande et contrôle lisent la même valeur effective', async () => {
    const couleurHote = valeurAtome('mobilite', 'pale')!
    const couleurSpec = valeurAtome('mobilite', 'forte')!
    const w = monterDialog({
      figureNode: figureNode(specNuage({ colours: { mark: couleurSpec } })),
      figureMarkColor: couleurHote,
    })
    await ouvrirCouleurs(w)
    const resume = couleurHote.toUpperCase()
    expect(w.find('[data-presentation-ligne="couleur-marque"] .choix-donnees__item-detail').text()).toBe(resume)
    expect(w.find('[data-onglet="couleurs"]').text()).toContain(resume)

    await ouvrirRangee(w, 'couleur-marque')
    const detail = w.find('[data-presentation-detail]')
    expect(detail.find('[data-presentation-etat]').text()).toBe(resume)
    const selectionnee = detail.find(`[data-preset-color="${couleurHote.toLowerCase()}"]`)
    expect(selectionnee.attributes('style')).toContain('outline-color: var(--accent-primary')
    const autre = detail.find(`[data-preset-color="${couleurSpec.toLowerCase()}"]`)
    expect(autre.attributes('style')).not.toContain('outline-color: var(--accent-primary')
    expect((detail.find('input[type="color"]').element as HTMLInputElement).value).toBe(couleurHote)
  })

  it('Couleur de la figure : grille unique, atome, Par défaut et pipette Personnalisée… (#1468 réutilisé)', async () => {
    const w = monterDialog({ figureNode: figureNode(specNuage({ colours: { mark: '#93BEBD' } })) })
    await ouvrirCouleurs(w)
    const detail = w.find('[data-presentation-detail]')
    expect(detail.findAll('.presets-couleur')).toHaveLength(1)
    expect(detail.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
    const selectionnee = detail.find('[data-preset-color="#93bebd"]')
    expect(selectionnee.attributes('style')).toContain('outline-color: var(--accent-primary')
    expect(detail.find('[data-couleur-defaut]').text()).toBe('Par défaut')

    const pastille = detail.find('[data-atome="mobilite-pale"]')
    const hex = pastille.attributes('data-preset-color')!
    expect(hex).toBe(valeurAtome('mobilite', 'pale'))
    await pastille.trigger('click')
    expect(w.emitted('setFigureMarkColor')!.at(-1)).toEqual([hex])

    await detail.find('[data-couleur-defaut]').trigger('click')
    expect(w.emitted('setFigureMarkColor')!.at(-1)).toEqual([null])

    const pipette = detail.find('input[type="color"]')
    ;(pipette.element as HTMLInputElement).value = '#123456'
    await pipette.trigger('change')
    expect(w.emitted('setFigureMarkColor')!.at(-1)).toEqual(['#123456'])
  })

  it('Figure à toile sans Couleur Cellule : la rangée Palette remplace Couleur de la figure', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await ouvrirCouleurs(w)
    expect(w.find('[data-presentation-ligne="couleur-marque"]').exists()).toBe(false)
    expect(w.find('[data-presentation-ligne="couleur-teintes"]').exists()).toBe(true)
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    // Une toilette sans Couleur Cellule reste catégorielle par défaut (#1539) :
    // le résumé de Palette nomme l'ensemble catégoriel en vigueur.
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-label').text()).toBe('Palette')
    expect(w.find('[data-presentation-detail]').text()).toContain('Palette')
    expect(w.find('[data-presentation-detail]').text()).not.toContain('Teintes')
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-detail').text()).toBe(pale10.label)
    expect(w.find('[data-onglet="couleurs"]').text()).toContain(pale10.label)
  })

  it('Couleur numérique : Dégradé résume Séquentielle puis Divergente, la bande suit', async () => {
    const w = monterDialog({
      figureNode: figureNode(specNuageCouleur()),
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
    })
    await ouvrirCouleurs(w)
    expect(w.find('[data-presentation-ligne="couleur-marque"]').exists()).toBe(false)
    expect(w.find('[data-presentation-ligne="couleur-categories"]').exists()).toBe(false)
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-label').text()).toBe('Dégradé')
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-detail').text()).toBe('Séquentielle')
    expect(w.find('[data-onglet="couleurs"]').text()).toContain('Séquentielle')

    await ouvrirRangee(w, 'couleur-teintes')
    expect(w.find('[data-presentation-detail] .choix-donnees__label').text()).toBe('Dégradé')
    expect(w.find('[data-presentation-detail]').text()).not.toContain('Teintes')
    expect(w.find('[data-presentation-detail] .ed-scale').attributes('aria-label')).toBe('Dégradé de l’échelle')
    expect(w.find('[data-presentation-detail] [data-echelle-kind="sequentielle"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-presentation-detail] [data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('false')
    await w.find('[data-echelle-kind="divergente"]').trigger('click')
    const divergente = derniereEchelle(w)
    expect(divergente).toMatchObject({ preset: 'chaine', kind: 'divergente', mode: 'classes' })
    expect(divergente.colors).toHaveLength(3)

    await w.setProps({
      figureNode: figureNode(specNuageCouleur({ colours: { scale: divergente } })),
    })
    await nextTick()
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-detail').text()).toBe('Divergente')
    expect(w.find('[data-onglet="couleurs"]').text()).toContain('Divergente')
    expect(w.find('[data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-presentation-detail]').text()).toContain('Bas')
    expect(w.find('[data-presentation-detail]').text()).toContain('Haut')
    expect(w.find('[data-ajouter-arret]').exists()).toBe(false)
  })

  it('Couleur catégorielle : Palette et Couleurs par catégorie résument la palette active', async () => {
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const categories = [
      { key: 'a', label: 'A', color: pale10.colors[0]!.toLowerCase() },
      { key: 'b', label: 'B', color: pale10.colors[1]!.toLowerCase() },
    ]
    const w = monterDialog({
      figureNode: figureNode(specNuageCouleur()),
      figureColourType: 'categoriel',
      figureCategories: categories,
    })
    await ouvrirCouleurs(w)
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-label').text()).toBe('Palette')
    expect(w.find('[data-presentation-ligne="couleur-categories"] .choix-donnees__item-label').text()).toBe('Couleurs par catégorie')
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-detail').text()).toBe(pale10.label)
    expect(w.find('[data-presentation-ligne="couleur-categories"] .choix-donnees__item-detail').text()).toBe(pale10.label)
    expect(w.find('[data-onglet="couleurs"]').text()).toContain(pale10.label)

    await w.setProps({
      figureCategories: [
        { key: 'a', label: 'A', color: '#111111' },
        { key: 'b', label: 'B', color: '#222222' },
      ],
    })
    await nextTick()
    expect(w.find('[data-presentation-ligne="couleur-teintes"] .choix-donnees__item-detail').text()).toBe('Personnalisées')
    expect(w.find('[data-presentation-ligne="couleur-categories"] .choix-donnees__item-detail').text()).toBe('Personnalisées')
  })
})

describe('Dialogue Présentation — dimension Couleurs : contrôles réutilisés (#1610)', () => {
  it('Dégradé numérique : chaîne d’arrêts, grille unique, classes et réglages avancés', async () => {
    const w = monterDialog({
      figureNode: figureNode(specNuageCouleur()),
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
    })
    await ouvrirCouleurs(w)
    await ouvrirRangee(w, 'couleur-teintes')

    const arrets = w.findAll('[data-arret]')
    expect(arrets.map((b) => b.attributes('aria-label'))).toEqual([
      `Début — ${atomePale('#57726F')}`, `Fin — ${atomeForte('#57726F')}`,
    ])
    expect(w.find('[data-ajouter-arret]').text()).toContain('Ajouter un arrêt')

    // Cliquer l'arrêt déplie la grille unique sous sa rangée ; un atome remplace l'arrêt.
    await w.find('[data-arret="0"]').trigger('click')
    const grille = w.find('.ed-atomes')
    expect(grille.exists()).toBe(true)
    expect(grille.findAll('.presets-couleur')).toHaveLength(1)
    expect(grille.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
    expect(grille.find('[data-atome="mobilite-pale"]').attributes('aria-label')).toBe(`Mobilité, pâle — ${valeurAtome('mobilite', 'pale')}`)
    await grille.find('[data-atome="mobilite-pale"]').trigger('click')
    expect(derniereEchelle(w).colors).toEqual([valeurAtome('mobilite', 'pale'), atomeForte('#57726F')])

    // Une couleur de preset (non atome) colore aussi un arrêt, par le même chemin setTeinte.
    await w.find('[data-preset-color="#93bebd"]').trigger('click')
    expect(derniereEchelle(w).colors).toEqual(['#93bebd', atomeForte('#57726F')])

    // Ajouter un arrêt insère avant Fin, grille ouverte sur le nouvel arrêt, retirable ; plafond 5.
    await w.find('[data-ajouter-arret]').trigger('click')
    const trois = derniereEchelle(w)
    expect(trois.colors).toHaveLength(3)
    await w.setProps({
      figureNode: figureNode(specNuageCouleur({ colours: { scale: trois } })),
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
    })
    await nextTick()
    expect(w.find('[data-arret="1"]').attributes('aria-expanded')).toBe('true')
    expect(w.findAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      `Début — ${trois.colors[0]}`, `Arrêt — ${trois.colors[1]}`, `Fin — ${trois.colors[2]}`,
    ])
    expect(w.find('[data-arret="1"]').attributes('title')).toBe(`Arrêt — ${trois.colors[1]}`)
    await w.find('[data-retirer-arret="1"]').trigger('click')
    expect(derniereEchelle(w).colors).toEqual([trois.colors[0], trois.colors[2]])

    const cinq = monterDialog({
      figureNode: figureNode(specNuageCouleur({
        colours: {
          scale: {
            preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 5,
            colors: ['#ffffff', '#dddddd', '#aaaaaa', '#555555', '#000000'],
          },
        },
      })),
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
    })
    await ouvrirCouleurs(cinq)
    await ouvrirRangee(cinq, 'couleur-teintes')
    const ajouterCinq = cinq.find('[data-ajouter-arret]')
    expect(ajouterCinq.attributes('disabled')).toBeDefined()
    expect(ajouterCinq.attributes('title')).toBe('Maximum : 5 arrêts')
    expect(cinq.findAll('[data-retirer-arret]')).toHaveLength(3)

    // Nombre de classes : bouton « 5 » ouvrant les options 3–10 + ∞ ; choix 10 émis et options refermées.
    const classes = monterDialog({
      figureNode: figureNode(specNuageCouleur()),
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
    })
    await ouvrirCouleurs(classes)
    await ouvrirRangee(classes, 'couleur-teintes')
    const bouton = classes.find('[data-classes-bouton]')
    expect(bouton.text()).toContain('5')
    expect(bouton.attributes('aria-expanded')).toBe('false')
    await bouton.trigger('click')
    expect(bouton.attributes('aria-expanded')).toBe('true')
    expect(classes.findAll('[data-classes-option]').map((o) => o.attributes('data-classes-option')))
      .toEqual(['3', '4', '5', '6', '7', '8', '9', '10', 'infini'])
    await classes.find('[data-classes-option="10"]').trigger('click')
    expect(derniereEchelle(classes)).toMatchObject({ mode: 'classes', classes: 10 })
    expect(classes.findAll('[data-classes-option]')).toHaveLength(0)

    await classes.setProps({
      figureNode: figureNode(specNuageCouleur({ colours: { scale: derniereEchelle(classes) } })),
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
    })
    await nextTick()
    await classes.find('[data-classes-bouton]').trigger('click')
    expect(classes.find('[data-classes-option="10"]').attributes('aria-pressed')).toBe('true')
    await classes.find('[data-classes-option="infini"]').trigger('click')
    expect(derniereEchelle(classes)).toMatchObject({ mode: 'continu' })

    // Divergente : centre réglable et arrêt médian non retirable.
    const div = monterDialog({
      figureNode: figureNode(specNuageCouleur({
        colours: {
          scale: {
            preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 5,
            colors: ['#000000', '#cdccc7', '#ffffff'], center: { kind: 'milieu' },
          },
        },
      })),
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
    })
    await ouvrirCouleurs(div)
    await ouvrirRangee(div, 'couleur-teintes')
    expect(div.findAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      'Bas — #000000', 'Centre — #cdccc7', 'Haut — #ffffff',
    ])
    expect(div.findAll('[data-retirer-arret]')).toHaveLength(0)
    await div.find('.ed-reglages').trigger('click')
    await div.findAll('.ed-segmented button').find((b) => b.text().trim().startsWith('Zéro'))!.trigger('click')
    expect(derniereEchelle(div)).toMatchObject({ kind: 'divergente', center: { kind: 'zero' } })
  })

  it('Palette catégorielle : les cinq ensembles avec leur barre, « Personnalisé… » ouvre la catégorie', async () => {
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const categories = [
      { key: 'a', label: 'A', color: pale10.colors[0]!.toLowerCase() },
      { key: 'b', label: 'B', color: pale10.colors[1]!.toLowerCase() },
    ]
    const w = monterDialog({
      figureNode: figureNode(specNuageCouleur()),
      figureColourType: 'categoriel',
      figureCategories: categories,
    })
    await ouvrirCouleurs(w)
    await ouvrirRangee(w, 'couleur-teintes')
    expect(w.find('[data-presentation-detail] .choix-donnees__label').text()).toBe('Palette')
    expect(w.find('[data-presentation-detail] .ed-scale').attributes('aria-label')).toBe('Palette de l’échelle')
    expect(w.find('[data-presentation-detail]').text()).not.toContain('Teintes')
    const bandes = w.findAll('[data-palette-categorielle]')
    expect(bandes).toHaveLength(5)
    for (const bande of bandes) expect(bande.text()).toBe('')
    expect(w.find('[data-palette-categorielle="pale10-alterne"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-palette-categorielle="pale10-alterne"]').attributes('title'))
      .toContain(`Pâle alterné, 10 couleurs — ${pale10.colors.join(' ')}`)
    await w.find('[data-palette-categorielle="pale8-alterne"]').trigger('click')
    const pale8 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale8-alterne')!
    expect(w.emitted('setFigureColours')!.at(-1)![0]).toEqual({
      scale: null,
      categories: { a: pale8.colors[0], b: pale8.colors[1] },
    })

    // « Personnalisé… » bascule sur la rangée des catégories, première catégorie dépliée.
    await w.find('[data-personnalise-categoriel]').trigger('click')
    await nextTick()
    expect(w.find('[data-presentation-ligne="couleur-categories"]').attributes('aria-pressed')).toBe('true')
    const panneau = w.find('[data-couleur-categorie]')
    expect(panneau.exists()).toBe(true)
    expect(panneau.attributes('aria-label')).toBe('Couleur de catégorie')
    expect(panneau.find('[data-atome="mobilite-forte"]').exists()).toBe(true)
    expect(panneau.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
  })

  it('Couleurs par catégorie : grille unique, Personnalisée… et Par défaut', async () => {
    const categories = [
      { key: 'cle-voiture', label: 'Voiture', color: '#111111' },
      { key: 'cle-velo', label: 'Vélo', color: '#222222' },
    ]
    const w = monterDialog({
      figureNode: figureNode(specNuageCouleur()),
      figureColourType: 'categoriel',
      figureCategories: categories,
    })
    await ouvrirCouleurs(w)
    await ouvrirRangee(w, 'couleur-categories')
    expect(w.find('[data-presentation-detail] .choix-donnees__label').text()).toBe('Couleurs par catégorie')
    expect(w.find('[data-presentation-detail]').text()).not.toContain('Couleurs de catégorie')
    const boutons = w.findAll('.ed-btn--category')
    expect(boutons).toHaveLength(2)
    expect(boutons[0]!.attributes('title')).toBe('Voiture — #111111')
    expect(w.find('[data-couleur-categorie]').exists()).toBe(false)
    await boutons[0]!.trigger('click')
    const panneau = w.find('[data-couleur-categorie]')
    expect(panneau.exists()).toBe(true)
    expect(panneau.find('.presets-couleur').exists()).toBe(true)
    expect(panneau.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
    expect(panneau.find('[data-atome="mobilite-forte"]').attributes('title')).toContain(valeurAtome('mobilite', 'forte')!)
    await panneau.find('[data-atome="mobilite-forte"]').trigger('click')
    expect(w.emitted('setFigureCategoryColor')!.at(-1)).toEqual(['cle-voiture', valeurAtome('mobilite', 'forte')])
    // Choisir une pastille referme le détail de la catégorie.
    expect(w.find('[data-couleur-categorie]').exists()).toBe(false)

    await boutons[1]!.trigger('click')
    const panneauVelo = w.find('[data-couleur-categorie]')
    const pipette = panneauVelo.find('input[type="color"]')
    ;(pipette.element as HTMLInputElement).value = '#abcdef'
    await pipette.trigger('change')
    expect(w.emitted('setFigureCategoryColor')!.at(-1)).toEqual(['cle-velo', '#abcdef'])
    expect(w.find('[data-couleur-categorie]').exists()).toBe(true)
    await panneauVelo.find('[data-categorie-defaut]').trigger('click')
    expect(w.emitted('setFigureCategoryColor')!.at(-1)).toEqual(['cle-velo', null])
    expect(w.find('[data-couleur-categorie]').exists()).toBe(false)
  })

  it('sur téléphone : la bande bascule vers Couleurs, liste puis détail avec le retour « ← Couleurs »', async () => {
    stubPhone(true)
    const w = monterDialog({ figureNode: figureNode(specNuageCouleur()) })
    expect(w.find('[data-presentation-liste]').exists()).toBe(true)
    await ouvrirCouleurs(w)
    expect(w.find('.choix-donnees__back').text()).toBe('← Couleurs')
    expect(w.find('[data-presentation-ligne="couleur-teintes"]').exists()).toBe(true)
    await ouvrirRangee(w, 'couleur-teintes')
    expect(w.find('[data-presentation-detail]').text()).toContain('Dégradé')
    expect(w.find('[data-presentation-detail]').text()).not.toContain('Teintes')
    await w.find('.choix-donnees__back').trigger('click')
    expect(w.find('.choix-donnees__left, .choix-donnees__gauche').classes()).not.toContain('choix-donnees__pane--hidden-mobile')
  })

  it('l’aperçu reflète la couleur de la figure du nœud vivant', async () => {
    const w = monterDialog({ figureNode: figureNode(specNuage(), [
      { type: 'figureTitle', attrs: { auto: true } },
      { type: 'figureLegend', attrs: { auto: true } },
    ]) })
    await nextTick()
    expect(w.find('[data-presentation-apercu] [data-cahier-figure]').attributes('style'))
      .not.toContain('#112233')
    await w.setProps({ figureNode: figureNode(specNuage({ colours: { mark: '#112233' } }), [
      { type: 'figureTitle', attrs: { auto: true } },
      { type: 'figureLegend', attrs: { auto: true } },
    ]) })
    await nextTick()
    expect(w.find('[data-presentation-apercu] [data-cahier-figure]').attributes('style'))
      .toContain('#112233')
  })
})

/* --------------------------------------------------- direct + undo (éditeur) */

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))
  }
}

async function monterEditeurAvecDialogue(
  nodeFigure: CahierNode,
  options: {
    figureColourType?: 'numerique' | 'categoriel' | null
    figureCategories?: readonly { key: string; label: string; color: string }[]
  } = {},
) {
  const refTerritoires = reference
  const ctx = {
    reference: ref(refTerritoires),
    cohorts: ref(cohorts),
    discovery: ref(discovery),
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
      const actions = () => edRef.value?.toolbarActions
      function setMarkColor(v: string | null) { actions().setFigureMarkColor(v) }
      function setCategoryColor(key: string, v: string | null) { actions().setFigureCategoryColor(key, v) }
      function setColours(v: any) { actions().setFigureColours(v) }
      function reinitialiser() { actions().reinitialiserPresentation() }
      function fermer() { ferme.value = true }
      const figureColourType = ref(options.figureColourType)
      const figureCategories = ref(options.figureCategories)
      return {
        doc, edRef, figureCourant, ferme, refTerritoires, ctx,
        figureColourType, figureCategories,
        setMarkColor, setCategoryColor, setColours, reinitialiser, fermer,
      }
    },
    template: `
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <DialoguePresentationFigure
        v-if="figureCourant"
        :open="!ferme"
        :figure-node="figureCourant"
        :reference="refTerritoires"
        :cohorts="ctx.cohorts.value"
        :discovery="ctx.discovery.value"
        :loading="false"
        :erreur="null"
        :figure-colour-type="figureColourType"
        :figure-categories="figureCategories"
        @set-figure-mark-color="setMarkColor"
        @set-figure-category-color="setCategoryColor"
        @set-figure-colours="setColours"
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
  const apercu = () => wrapper.find('[data-presentation-apercu]')
  return { wrapper, ed, vm, figureNodeCourant, selectionner, apercu }
}

describe('Présentation — Couleurs appliquées en direct et annulables (#1610)', () => {
  it('Couleur de la figure : le document, le résumé et l’aperçu changent ; annuler/rétablir suivent', async () => {
    const { wrapper, ed, figureNodeCourant, apercu } = await monterEditeurAvecDialogue(
      figureNode(specNuage({
        display: displayedByDefault(),
      }), [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
      ]),
    )
    await wrapper.find('[data-onglet="couleurs"]').trigger('click')
    await settle()
    await wrapper.find('[data-presentation-ligne="couleur-marque"]').trigger('click')
    await settle()
    const figureEditeur = () => wrapper.find('.cahier-editor [data-cahier-figure]')
    expect(apercu().find('[data-cahier-figure]').attributes('style')).not.toContain('#93BEBD')
    expect(figureEditeur().attributes('style')).not.toContain('#93BEBD')

    const pastille = wrapper.find('[data-atome="mobilite-pale"]')
    const hex = pastille.attributes('data-preset-color')!
    await pastille.trigger('click')
    await settle()

    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.colours?.mark).toBe(hex)
    expect(wrapper.find('[data-presentation-ligne="couleur-marque"] .choix-donnees__item-detail').text()).toBe(hex.toUpperCase())
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain(hex.toUpperCase())
    // L'aperçu du dialogue ET la figure rendue dans l'éditeur lisent la même spec.
    expect(apercu().find('[data-cahier-figure]').attributes('style')).toContain(hex)
    expect(figureEditeur().attributes('style')).toContain(hex)

    ed.commands.undo()
    await settle()
    expect(wrapper.find('[data-onglet="couleurs"]').text()).not.toContain(hex.toUpperCase())
    expect(apercu().find('[data-cahier-figure]').attributes('style')).not.toContain(hex)
    expect(figureEditeur().attributes('style')).not.toContain(hex)

    ed.commands.redo()
    await settle()
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain(hex.toUpperCase())
    expect(apercu().find('[data-cahier-figure]').attributes('style')).toContain(hex)
    expect(figureEditeur().attributes('style')).toContain(hex)
  })

  it('Dégradé : le passage en Divergente s’applique en direct et s’annule en un pas', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(
      figureNode(specNuageCouleur(), [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
      ]),
    )
    await wrapper.find('[data-onglet="couleurs"]').trigger('click')
    await settle()
    await wrapper.find('[data-presentation-ligne="couleur-teintes"]').trigger('click')
    await settle()
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain('Séquentielle')

    await wrapper.find('[data-echelle-kind="divergente"]').trigger('click')
    await settle()
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.colours?.scale?.kind).toBe('divergente')
    expect(specApres.colours?.scale?.colors).toHaveLength(3)
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain('Divergente')

    ed.commands.undo()
    await settle()
    const specAvant = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specAvant.colours?.scale).toBeUndefined()
    expect(wrapper.find('[data-onglet="couleurs"]').text()).toContain('Séquentielle')
  })

  it('Couleurs par catégorie : l’override s’applique en direct et s’annule', async () => {
    const categories = [
      { key: 'a', label: 'A', color: '#111111' },
      { key: 'b', label: 'B', color: '#222222' },
    ]
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(
      figureNode(specNuageCouleur(), [{ type: 'figureTitle', attrs: { auto: true } }]),
      { figureColourType: 'categoriel', figureCategories: categories },
    )
    await wrapper.find('[data-onglet="couleurs"]').trigger('click')
    await settle()
    await wrapper.find('[data-presentation-ligne="couleur-categories"]').trigger('click')
    await settle()
    await wrapper.find('[data-categorie="a"]').trigger('click')
    await settle()
    const pastille = wrapper.find('[data-couleur-categorie] [data-atome="mobilite-forte"]')
    const hex = pastille.attributes('data-preset-color')!
    await pastille.trigger('click')
    await settle()
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.colours?.categories).toEqual({ a: hex })

    ed.commands.undo()
    await settle()
    const specAvant = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specAvant.colours?.categories).toBeUndefined()
  })
})

describe('Boîte à outils — plus de section Couleurs (#1610)', () => {
  function monterToolbar(extra: Record<string, unknown> = {}) {
    const hote = document.createElement('div')
    document.body.appendChild(hote)
    hotes.push(hote)
    const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any
    const w = mount(EditorToolbar, {
      attachTo: hote,
      props: {
        editor, inTable: false, canUndo: false, canRedo: false, isBold: false,
        isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
        isFigure: true, figureAttrs: { spec: specNuageCouleur() }, figureDiscovery: [],
        ...extra,
      },
    })
    montages.push(w)
    return w
  }

  it('aucune section Couleurs complète dans la boîte à outils (hors variantes rapides #1614)', () => {
    const w = monterToolbar()
    expect(w.findAll('button.ed-btn--section').some((b) => b.text().includes('Couleurs'))).toBe(false)
    expect(w.find('[data-section-couleurs]').exists()).toBe(false)
    expect(w.text()).not.toContain('Couleur du repère')
    expect(w.text()).not.toContain('Couleur de la figure')
    expect(w.text()).not.toContain('Teintes')
    expect(w.text()).not.toContain('Couleurs de catégorie')
    expect(w.text()).not.toContain('Couleurs par catégorie')
    expect(w.find('[data-echelle-kind]').exists()).toBe(false)
    expect(w.find('[data-preset-color]').exists()).toBe(false)
    expect(w.find('.ed-scale').exists()).toBe(false)
  })

  it('une fois les sections dépliées, la boîte ne porte ni section Couleurs ni Mise en page et garde Données et le repère', async () => {
    const w = monterToolbar({ figureAttrs: { spec: specNuageCouleur() } })
    const sections = () => w.findAll('button.ed-btn--section')
    const libelles = sections().map((b) => b.text().trim())
    expect(libelles).toContain('Données')
    expect(libelles).toContain('Ligne de repère')
    expect(libelles.some((l) => l.includes('Couleurs'))).toBe(false)
    expect(libelles.some((l) => l.includes('Mise en page'))).toBe(false)
    expect(libelles.some((l) => /Barres|Courbes/.test(l))).toBe(false)

    for (const nom of ['Données', 'Ligne de repère']) {
      const bouton = sections().find((b) => b.text().includes(nom))
      expect(bouton, nom).toBeDefined()
      await bouton!.trigger('click')
    }
    // Les réglages de Figure restent vivants : lignes Données et bloc Repère.
    expect(w.find('[data-filtre-ligne]').exists()).toBe(true)
    expect(w.find('[data-section-repere]').exists()).toBe(true)

    // Aucun vaisseau ni contrôle de Couleurs même une fois toutes les sections dépliées.
    expect(w.find('[data-section-couleurs]').exists()).toBe(false)
    expect(w.find('[data-echelle-kind]').exists()).toBe(false)
    expect(w.find('[data-echelle-barre]').exists()).toBe(false)
    expect(w.find('[data-arret]').exists()).toBe(false)
    expect(w.find('[data-ajouter-arret]').exists()).toBe(false)
    expect(w.find('[data-classes-bouton]').exists()).toBe(false)
    expect(w.find('[data-palette-categorielle]').exists()).toBe(false)
    expect(w.find('[data-personnalise-categoriel]').exists()).toBe(false)
    expect(w.find('[data-couleur-categorie]').exists()).toBe(false)
    expect(w.find('.ed-scale').exists()).toBe(false)
    expect(w.find('.ed-swatch').exists()).toBe(false)
    expect(w.find('input[type="color"]').exists()).toBe(false)
    expect(w.find('[data-preset-color]').exists()).toBe(false)
    expect(w.text()).not.toContain('Couleur du repère')
    expect(w.text()).not.toContain('Couleur de la figure')
  })
})
