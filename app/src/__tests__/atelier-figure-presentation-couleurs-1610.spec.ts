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

import DataChooser from '@/cahier/figure/DataChooser.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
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

/**
 * L'Éditeur de figure sur la même spec (#1666) : la section Couleurs y porte
 * le catalogue et les rangées de présentation empilées. Les anciens props
 * « hôte » du dialogue (figureMarkColor, figureColourType…) n'existent plus :
 * l'Éditeur les dérive du brouillon et de son modèle — ils sont ignorés ici.
 */
function monterDialog(props: Record<string, unknown> = {}) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const node = (props.figureNode as CahierNode | undefined) ?? figureNode(specNuage())
  const attrs = (node.attrs ?? {}) as Record<string, unknown>
  const spec = (attrs.spec as CahierFigureSpec | undefined) ?? specNuage()
  const content = Array.isArray(node.content) ? node.content : []
  const wrapper = mount(DataChooser, {
    attachTo: hote,
    global: { stubs: { teleport: true } },
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      spec,
      level: spec.rows.level,
      prereglages: FIGURE_PREREGLAGES,
      reference,
      discovery,
      loading: false,
      error: null,
      elementsFigure: content.map((c: any) => String(c.type)),
      largeurFigure: (attrs.width as any) ?? 'full',
      hauteurFigure: (attrs.height as any) ?? 'normal',
      alignementFigure: (attrs.align as any) ?? 'left',
    },
  })
  montages.push(wrapper)
  return wrapper
}

async function ouvrirCouleurs(w: ReturnType<typeof monterDialog>): Promise<void> {
  await w.find('[data-onglet="colour"]').trigger('click')
  await nextTick()
}

/** Les rangées de présentation sont empilées dans la section (#1666) : rien à sélectionner. */
async function ouvrirRangee(_w: ReturnType<typeof monterDialog>, _id: string): Promise<void> {
}

/** Le bloc d'une rangée de Couleurs dans la section (titre + contrôles). */
function blocRangee(w: ReturnType<typeof monterDialog>, reglage: string) {
  return w.find(`[data-couleurs-reglages="${reglage}"]`)
}

/** Valide l'Éditeur monté seul et rend la spec commise. */
async function validerEditeur(w: ReturnType<typeof monterDialog>): Promise<CahierFigureSpec> {
  await w.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
  await nextTick()
  const saves = w.emitted('save')
  expect(saves?.length).toBeTruthy()
  return saves!.at(-1)![0] as CahierFigureSpec
}

/** L'union dédupliquée attendue dans la grille unique (#1458). */
function tailleGrilleUnique(): number {
  const vus = new Set<string>()
  for (const famille of FAMILLES_ATOMES) for (const atome of famille.atomes) vus.add(atome.value.toLowerCase())
  for (const ensemble of ENSEMBLES_CATEGORIELS) for (const hex of ensemble.colors) vus.add(hex.toLowerCase())
  for (const preset of PRESETS_ECHELLES) for (const hex of preset.colors) vus.add(hex.toLowerCase())
  return vus.size
}

describe('Éditeur — section Couleurs : rangées et résumés (#1610, #1666)', () => {
  it('Figure mono-couleur : la seule rangée Couleur de la figure et son résumé suivent la couleur', async () => {
    const w = monterDialog({ figureNode: figureNode(specNuage()) })
    await ouvrirCouleurs(w)
    const cellule = w.find('[data-onglet="colour"]')
    expect(cellule.attributes('aria-expanded')).toBe('true')
    expect(cellule.text()).toContain('Couleurs')

    expect(blocRangee(w, 'mark').exists()).toBe(true)
    expect(blocRangee(w, 'teintes').exists()).toBe(false)
    expect(blocRangee(w, 'categories').exists()).toBe(false)
    expect(w.text()).toContain('Couleur de la figure — Par défaut')
    expect(w.text()).not.toContain('Couleur du repère')

    const w2 = monterDialog({ figureNode: figureNode(specNuage({ colours: { mark: '#112233' } })) })
    await ouvrirCouleurs(w2)
    expect(w2.text()).toContain('Couleur de la figure — #112233')
    expect(blocRangee(w2, 'mark').find('[data-couleur-defaut]').exists()).toBe(true)
  })

  it('Couleur de la figure de la spec : rangée et contrôle lisent la même valeur effective', async () => {
    const couleurSpec = valeurAtome('mobilite', 'pale')!
    const w = monterDialog({
      figureNode: figureNode(specNuage({ colours: { mark: couleurSpec } })),
    })
    await ouvrirCouleurs(w)
    const resume = couleurSpec.toUpperCase()
    expect(w.text()).toContain(`Couleur de la figure — ${resume}`)

    const bloc = blocRangee(w, 'mark')
    const selectionnee = bloc.find(`[data-preset-color="${couleurSpec.toLowerCase()}"]`)
    expect(selectionnee.attributes('style')).toContain('outline-color: var(--accent-primary')
    const autre = bloc.find(`[data-preset-color="${valeurAtome('mobilite', 'forte')!.toLowerCase()}"]`)
    expect(autre.attributes('style')).not.toContain('outline-color: var(--accent-primary')
    expect((bloc.find('input[type="color"]').element as HTMLInputElement).value).toBe(couleurSpec)
  })

  it('Couleur de la figure : grille unique, atome, Par défaut et pipette Personnalisée… (#1468 réutilisé)', async () => {
    const w = monterDialog({ figureNode: figureNode(specNuage({ colours: { mark: '#93BEBD' } })) })
    await ouvrirCouleurs(w)
    const detail = blocRangee(w, 'mark')
    expect(detail.findAll('.presets-couleur')).toHaveLength(1)
    expect(detail.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
    const selectionnee = detail.find('[data-preset-color="#93bebd"]')
    expect(selectionnee.attributes('style')).toContain('outline-color: var(--accent-primary')
    expect(detail.find('[data-couleur-defaut]').text()).toBe('Par défaut')

    const pastille = detail.find('[data-atome="mobilite-pale"]')
    const hex = pastille.attributes('data-preset-color')!
    expect(hex).toBe(valeurAtome('mobilite', 'pale'))
    await pastille.trigger('click')
    await nextTick()
    // Le brouillon suit en direct : la pastille choisie devient la sélectionnée.
    expect(blocRangee(w, 'mark').find(`[data-preset-color="${hex.toLowerCase()}"]`).attributes('style'))
      .toContain('outline-color: var(--accent-primary')

    await blocRangee(w, 'mark').find('[data-couleur-defaut]').trigger('click')
    await nextTick()
    expect(w.text()).toContain('Couleur de la figure — Par défaut')

    const pipette = blocRangee(w, 'mark').find('input[type="color"]')
    ;(pipette.element as HTMLInputElement).value = '#123456'
    await pipette.trigger('change')
    await nextTick()
    const specComise = await validerEditeur(w)
    expect(specComise.colours?.mark).toBe('#123456')
  })

  it('Figure à toile sans Couleur Cellule : la rangée Palette remplace Couleur de la figure', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await ouvrirCouleurs(w)
    expect(blocRangee(w, 'mark').exists()).toBe(false)
    expect(blocRangee(w, 'teintes').exists()).toBe(true)
    // Une toile sans Couleur Cellule reste catégorielle par défaut (#1539) :
    // la rangée des teintes se lit « Palette », jamais « Couleur de la figure ».
    expect(w.text()).toContain('Palette —')
    expect(w.text()).not.toContain('Couleur de la figure —')
    expect(w.text()).not.toContain('Teintes —')
  })

  it('Couleur numérique : Dégradé résume Séquentielle puis Divergente dans le brouillon', async () => {
    const w = monterDialog({ figureNode: figureNode(specNuageCouleur()) })
    await ouvrirCouleurs(w)
    expect(blocRangee(w, 'mark').exists()).toBe(false)
    expect(blocRangee(w, 'categories').exists()).toBe(false)
    expect(w.text()).toContain('Dégradé — Séquentielle')

    const bloc = blocRangee(w, 'teintes')
    expect(bloc.find('.ed-scale').attributes('aria-label')).toBe('Dégradé de l’échelle')
    expect(bloc.find('[data-echelle-kind="sequentielle"]').attributes('aria-pressed')).toBe('true')
    expect(bloc.find('[data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('false')
    await bloc.find('[data-echelle-kind="divergente"]').trigger('click')
    await nextTick()
    expect(w.text()).toContain('Dégradé — Divergente')
    const blocDiv = blocRangee(w, 'teintes')
    expect(blocDiv.find('[data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('true')
    expect(blocDiv.text()).toContain('Bas')
    expect(blocDiv.text()).toContain('Haut')
    expect(blocDiv.find('[data-ajouter-arret]').exists()).toBe(false)

    const specComise = await validerEditeur(w)
    expect(specComise.colours?.scale).toMatchObject({ preset: 'chaine', kind: 'divergente', mode: 'classes' })
    expect(specComise.colours?.scale?.colors).toHaveLength(3)
  })

  it('Couleur catégorielle : Palette et Couleurs par catégorie résument la palette active', async () => {
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await ouvrirCouleurs(w)
    expect(w.text()).toContain('Palette —')
    expect(w.text()).toContain('Couleurs par catégorie —')
    expect(blocRangee(w, 'categories').exists()).toBe(true)

    // Choisir un ensemble dans le brouillon : les deux résumés le nomment.
    await w.find('[data-palette-categorielle="pale8-alterne"]').trigger('click')
    await nextTick()
    expect(w.text()).toContain('Palette — Pâle alterné, 8 couleurs')
    expect(w.text()).toContain('Couleurs par catégorie — Pâle alterné, 8 couleurs')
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
    await nextTick()
    // Le brouillon suit en direct : les libellés des arrêts portent la nouvelle chaîne.
    expect(w.findAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      `Début — ${valeurAtome('mobilite', 'pale')}`, `Fin — ${atomeForte('#57726F')}`,
    ])

    // Une couleur de preset (non atome) colore aussi un arrêt, par le même chemin setTeinte.
    await w.find('[data-preset-color="#93bebd"]').trigger('click')
    await nextTick()
    expect(w.findAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      `Début — #93bebd`, `Fin — ${atomeForte('#57726F')}`,
    ])

    // Ajouter un arrêt insère avant Fin, grille ouverte sur le nouvel arrêt, retirable ; plafond 5.
    await w.find('[data-ajouter-arret]').trigger('click')
    await nextTick()
    expect(w.find('[data-arret="1"]').attributes('aria-expanded')).toBe('true')
    const labelsTrois = w.findAll('[data-arret]').map((b) => b.attributes('aria-label'))
    expect(labelsTrois).toHaveLength(3)
    expect(labelsTrois[0]).toBe('Début — #93bebd')
    expect(labelsTrois[1]).toMatch(/^Arrêt — /)
    expect(labelsTrois[2]).toBe(`Fin — ${atomeForte('#57726F')}`)
    expect(w.find('[data-arret="1"]').attributes('title')).toBe(labelsTrois[1])
    await w.find('[data-retirer-arret="1"]').trigger('click')
    await nextTick()
    expect(w.findAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      `Début — #93bebd`, `Fin — ${atomeForte('#57726F')}`,
    ])
    const specDegrade = await validerEditeur(w)
    expect(specDegrade.colours?.scale?.colors).toEqual(['#93bebd', atomeForte('#57726F')])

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
    await nextTick()
    expect(classes.findAll('[data-classes-option]')).toHaveLength(0)
    expect(classes.find('[data-classes-bouton]').text()).toContain('10')

    await classes.find('[data-classes-bouton]').trigger('click')
    expect(classes.find('[data-classes-option="10"]').attributes('aria-pressed')).toBe('true')
    await classes.find('[data-classes-option="infini"]').trigger('click')
    await nextTick()
    const specClasses = await validerEditeur(classes)
    expect(specClasses.colours?.scale).toMatchObject({ mode: 'continu' })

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
    const boutonZero = div.findAll('.ed-segmented button').find((b) => b.text().trim().startsWith('Zéro'))!
    await boutonZero.trigger('click')
    await nextTick()
    expect(div.findAll('.ed-segmented button').find((b) => b.text().trim().startsWith('Zéro'))!.attributes('aria-pressed')).toBe('true')
    const specDiv = await validerEditeur(div)
    expect(specDiv.colours?.scale).toMatchObject({ kind: 'divergente', center: { kind: 'zero' } })
  })

  it('Palette catégorielle : les cinq ensembles avec leur barre, « Personnalisé… » ouvre la catégorie', async () => {
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    // Barres sans Couleur Cellule : catégorielle par défaut, une entrée de légende réelle.
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await ouvrirCouleurs(w)
    const blocTeintes = blocRangee(w, 'teintes')
    expect(blocTeintes.find('.ed-scale').attributes('aria-label')).toBe('Palette de l’échelle')
    expect(blocTeintes.text()).not.toContain('Teintes')
    const bandes = w.findAll('[data-palette-categorielle]')
    expect(bandes).toHaveLength(5)
    for (const bande of bandes) expect(bande.text()).toBe('')
    expect(w.find('[data-palette-categorielle="pale10-alterne"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-palette-categorielle="pale10-alterne"]').attributes('title'))
      .toContain(`Pâle alterné, 10 couleurs — ${pale10.colors.join(' ')}`)
    await w.find('[data-palette-categorielle="pale8-alterne"]').trigger('click')
    await nextTick()
    const pale8 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale8-alterne')!
    const specPalette = await validerEditeur(w)
    expect(specPalette.colours?.scale).toBeUndefined()
    expect(Object.values(specPalette.colours?.categories ?? {})).toEqual([pale8.colors[0]])

    // « Personnalisé… » déplie la première catégorie dans sa rangée, toujours visible dessous.
    await w.find('[data-personnalise-categoriel]').trigger('click')
    await nextTick()
    const panneau = w.find('[data-couleur-categorie]')
    expect(panneau.exists()).toBe(true)
    expect(panneau.attributes('aria-label')).toBe('Couleur de catégorie')
    expect(panneau.find('[data-atome="mobilite-forte"]').exists()).toBe(true)
    expect(panneau.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
  })

  it('Couleurs par catégorie : grille unique, Personnalisée… et Par défaut', async () => {
    // Barres sans Couleur Cellule : catégorielle par défaut, entrées réelles du modèle.
    const w = monterDialog({ figureNode: figureNode(specBarres()) })
    await ouvrirCouleurs(w)
    expect(w.text()).toContain('Couleurs par catégorie —')
    const boutons = w.findAll('.ed-btn--category')
    expect(boutons.length).toBeGreaterThanOrEqual(1)
    const cleCategorie = boutons[0]!.attributes('data-categorie')!
    expect(boutons[0]!.attributes('title')).toMatch(/ — #/)
    expect(w.find('[data-couleur-categorie]').exists()).toBe(false)
    await boutons[0]!.trigger('click')
    const panneau = w.find('[data-couleur-categorie]')
    expect(panneau.exists()).toBe(true)
    expect(panneau.find('.presets-couleur').exists()).toBe(true)
    expect(panneau.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
    expect(panneau.find('[data-atome="mobilite-forte"]').attributes('title')).toContain(valeurAtome('mobilite', 'forte')!)
    await panneau.find('[data-atome="mobilite-forte"]').trigger('click')
    await nextTick()
    // Choisir une pastille referme le détail de la catégorie.
    expect(w.find('[data-couleur-categorie]').exists()).toBe(false)
    const specAtome = await validerEditeur(w)
    expect(specAtome.colours?.categories?.[cleCategorie]).toBe(valeurAtome('mobilite', 'forte'))

    await w.findAll('.ed-btn--category')[0]!.trigger('click')
    const panneau2 = w.find('[data-couleur-categorie]')
    const pipette = panneau2.find('input[type="color"]')
    ;(pipette.element as HTMLInputElement).value = '#abcdef'
    await pipette.trigger('change')
    await nextTick()
    expect(w.find('[data-couleur-categorie]').exists()).toBe(true)
    await panneau2.find('[data-categorie-defaut]').trigger('click')
    await nextTick()
    expect(w.find('[data-couleur-categorie]').exists()).toBe(false)
    const specDefaut = await validerEditeur(w)
    expect(Object.keys(specDefaut.colours?.categories ?? {})).not.toContain(cleCategorie)
  })

  it('l’Aperçu DocumentRenderer reflète la couleur de la figure commise', async () => {
    const enfants = [
      { type: 'figureTitle', attrs: { auto: true } },
      { type: 'figureLegend', attrs: { auto: true } },
    ]
    const monterApercu = (spec: CahierFigureSpec) => {
      const wrapper = mount(DocumentRenderer, {
        props: {
          conditionsDuCahier: LISTE_CONDITIONS_VIDE,
          document: { type: 'doc', content: [figureNode(spec, enfants)] } as CahierDocument,
          reference, cohorts, discovery, loading: false, erreur: null,
        },
      })
      montages.push(wrapper)
      return wrapper
    }
    const avant = monterApercu(specNuage())
    await nextTick()
    expect(avant.find('[data-cahier-figure]').attributes('style')).not.toContain('#112233')

    const w = monterDialog({ figureNode: figureNode(specNuage()) })
    await ouvrirCouleurs(w)
    const pipette = blocRangee(w, 'mark').find('input[type="color"]')
    ;(pipette.element as HTMLInputElement).value = '#112233'
    await pipette.trigger('change')
    await nextTick()
    const specComise = await validerEditeur(w)
    const apres = monterApercu(specComise)
    await nextTick()
    expect(apres.find('[data-cahier-figure]').attributes('style')).toContain('#112233')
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
  _options: {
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
  const editeurOuvert = ref(true)
  const Harness = defineComponent({
    components: { DocumentEditor, DataChooser },
    setup() {
      const edRef = ref<any>(null)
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
      return {
        doc, edRef, editeurOuvert, figureCourant, specCourant, attrsCourant, elementsCourant,
        refTerritoires, ctx, prereglages: FIGURE_PREREGLAGES, appliquer,
      }
    },
    template: `
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <DataChooser
        v-if="editeurOuvert && specCourant"
        :open="editeurOuvert"
        :discovery="ctx.discovery.value"
        :loading="false"
        :error="null"
        :level="specCourant.rows.level"
        :spec="specCourant"
        :prereglages="prereglages"
        :reference="refTerritoires"
        :elements-figure="elementsCourant"
        :largeur-figure="attrsCourant.width"
        :hauteur-figure="attrsCourant.height"
        :alignement-figure="attrsCourant.align"
        section-cible="colour"
        @save="appliquer"
        @cancel="editeurOuvert = false"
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
  return { wrapper, ed, vm, figureNodeCourant, selectionner }
}

describe('Éditeur — Couleurs commises au Valider et annulables en un pas (#1610, #1666)', () => {
  it('Couleur de la figure : le brouillon, le document et la figure rendue changent au Valider ; annuler/rétablir suivent', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(
      figureNode(specNuage({
        display: displayedByDefault(),
      }), [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
      ]),
    )
    await settle()
    const figureEditeur = () => wrapper.find('.cahier-editor [data-cahier-figure]')
    expect(figureEditeur().attributes('style')).not.toContain('#93BEBD')

    const pastille = wrapper.find('[data-atome="mobilite-pale"]')
    const hex = pastille.attributes('data-preset-color')!
    await pastille.trigger('click')
    await settle()
    // Brouillon vivant : le résumé de la rangée suit avant le commit.
    expect(wrapper.text()).toContain(`Couleur de la figure — ${hex.toUpperCase()}`)
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).colours?.mark).toBeUndefined()

    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.colours?.mark).toBe(hex)
    expect(figureEditeur().attributes('style')).toContain(hex)

    ed.commands.undo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).colours?.mark).toBeUndefined()
    expect(figureEditeur().attributes('style')).not.toContain(hex)

    ed.commands.redo()
    await settle()
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).colours?.mark).toBe(hex)
    expect(figureEditeur().attributes('style')).toContain(hex)
  })

  it('Dégradé : le passage en Divergente se commet au Valider et s’annule en un pas', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(
      figureNode(specNuageCouleur(), [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
      ]),
    )
    await settle()
    expect(wrapper.text()).toContain('Dégradé — Séquentielle')

    await wrapper.find('[data-echelle-kind="divergente"]').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('Dégradé — Divergente')
    expect((figureNodeCourant().attrs.spec as CahierFigureSpec).colours?.scale).toBeUndefined()

    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.colours?.scale?.kind).toBe('divergente')
    expect(specApres.colours?.scale?.colors).toHaveLength(3)

    ed.commands.undo()
    await settle()
    const specAvant = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specAvant.colours?.scale).toBeUndefined()
  })

  it('Couleurs par catégorie : l’override se commet au Valider et s’annule', async () => {
    const { wrapper, ed, figureNodeCourant } = await monterEditeurAvecDialogue(
      figureNode(specBarres(), [{ type: 'figureTitle', attrs: { auto: true } }]),
    )
    await settle()
    const boutonCategorie = wrapper.find('.ed-btn--category')
    const cleCategorie = boutonCategorie.attributes('data-categorie')!
    await boutonCategorie.trigger('click')
    await settle()
    const pastille = wrapper.find('[data-couleur-categorie] [data-atome="mobilite-forte"]')
    const hex = pastille.attributes('data-preset-color')!
    await pastille.trigger('click')
    await settle()
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    const specApres = figureNodeCourant().attrs.spec as CahierFigureSpec
    expect(specApres.colours?.categories).toEqual({ [cleCategorie]: hex })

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
