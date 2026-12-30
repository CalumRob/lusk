/**
 * Le sélecteur de teintes en chaîne (#1391) : kind segmenté, rangées
 * d'arrêts, grille de couleurs unique dépliée sous la rangée (#1458 :
 * atomes + presets dédoublonnés, 12 colonnes, sans colonnes de familles),
 * ensembles catégoriels en rangées sans nom visible.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DOMWrapper, mount } from '@vue/test-utils'

import DialoguePresentationFigure from '@/cahier/figure/DialoguePresentationFigure.vue'
import { PRESETS_ECHELLES, PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'
import type { CahierFigureSpec, FigureColourScale } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { CahierNode } from '@/cahier/document'
import { ENSEMBLES_CATEGORIELS, FAMILLES_ATOMES, atomeForte, atomePale, valeurAtome } from '@/couleurs/atomes'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const cell = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }

function specNuage(scale?: FigureColourScale): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell, colour: cell },
    display: displayedByDefault(), texts: {},
    ...(scale ? { colours: { scale } } : {}),
  }
}

function noeudFigure(spec: CahierFigureSpec): CahierNode {
  return {
    type: 'figure',
    attrs: { spec, id: 'fig-couleur', width: 'full', align: 'left', height: 'normal' },
    content: [],
  }
}

const hotes: HTMLElement[] = []
const montages: Array<{ unmount: () => void }> = []
function monter(spec: CahierFigureSpec, extra: Record<string, unknown> = {}) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(DialoguePresentationFigure, {
    attachTo: hote,
    global: { stubs: { teleport: true } },
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      figureNode: noeudFigure(spec),
      reference: [], cohorts: [], discovery: [], loading: false, erreur: null,
      figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      figureCategories: [],
      ...extra,
    },
  })
  montages.push(wrapper)
  return wrapper
}

/** Les panneaux sont téléportés au body (#1391 retour) : on les lit dans le document. */
function panneauFindAll(sel: string) {
  return [...document.querySelectorAll(sel)].map((el) => new DOMWrapper(el as HTMLElement))
}
function panneauFind(sel: string) {
  const el = document.querySelector(sel)
  if (!el) throw new Error(`panneau introuvable : ${sel}`)
  return new DOMWrapper(el as HTMLElement)
}
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
})

async function ouvrirPanneau(w: ReturnType<typeof monter>) {
  await w.find('[data-onglet="couleurs"]').trigger('click')
  await w.find('[data-presentation-ligne="couleur-teintes"]').trigger('click')
}

/** L'union dédupliquée attendue dans la grille unique (#1458) : atomes, catégoriels, échelles. */
function tailleGrilleUnique(): number {
  const vus = new Set<string>()
  for (const famille of FAMILLES_ATOMES) for (const atome of famille.atomes) vus.add(atome.value.toLowerCase())
  for (const ensemble of ENSEMBLES_CATEGORIELS) for (const hex of ensemble.colors) vus.add(hex.toLowerCase())
  for (const preset of PRESETS_ECHELLES) for (const hex of preset.colors) vus.add(hex.toLowerCase())
  return vus.size
}

function derniereEchelle(w: ReturnType<typeof monter>): any {
  return (w.emitted('setFigureColours')!.at(-1)![0] as any).scale
}

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

describe('sélecteur en chaîne — séquentielle (#1391)', () => {
  it('montre Séquentielle | Divergente et les rangées Début / Fin de la chaîne par défaut (Marque)', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    expect(panneauFind('[data-echelle-kind="sequentielle"]').attributes('aria-pressed')).toBe('true')
    expect(panneauFind('[data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('false')
    const arretes = panneauFindAll('[data-arret]')
    // La rangée porte la valeur courante de l'arrêt, infobulle et nom accessible.
    expect(arretes.map((b) => b.attributes('aria-label'))).toEqual([
      `Début — ${atomePale('#57726F')}`, `Fin — ${atomeForte('#57726F')}`,
    ])
    expect(arretes[0]!.attributes('title')).toBe(`Début — ${atomePale('#57726F')}`)
    const ajouter = panneauFind('[data-ajouter-arret]')
    expect(ajouter.text()).toContain('Ajouter un arrêt')
    expect(ajouter.attributes('disabled')).toBeUndefined()
    expect(ajouter.find('svg').exists()).toBe(true)
    expect(panneauFindAll('[data-retirer-arret]')).toHaveLength(0)
  })

  it('cliquer l’arrêt déplie la grille unique sous sa rangée ; un atome remplace l’arrêt dans la chaîne (#1458)', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await panneauFind('[data-arret="0"]').trigger('click')
    const grille = panneauFind('.ed-atomes')
    expect(grille.exists()).toBe(true)
    // Aucun nom visible dans la grille (#1391 retour propriétaire) : ni les
    // familles ni les niveaux ne s'affichent ; tout est porté par les
    // infobulles et aria-label des pastilles. Seule la tuile libre se lit.
    expect(grille.text()).not.toContain('Mobilité')
    expect(grille.text()).not.toContain('Pâle')
    expect(grille.text()).not.toContain('Moyenne')
    expect(grille.text()).not.toContain('Forte')
    // Une SEULE grille plate (#1458) : ni colonnes de familles, ni seconde table.
    expect(grille.findAll('.ed-atomes__famille')).toHaveLength(0)
    expect(grille.findAll('.ed-category-atomes')).toHaveLength(0)
    expect(grille.findAll('.presets-couleur')).toHaveLength(1)
    expect(grille.findAll('[data-preset-color]')).toHaveLength(tailleGrilleUnique())
    expect(grille.text()).toContain('Personnalisé…')
    const mobilitePale = grille.find('[data-atome="mobilite-pale"]')
    expect(mobilitePale.attributes('aria-label')).toBe(`Mobilité, pâle — ${valeurAtome('mobilite', 'pale')}`)
    expect(mobilitePale.attributes('title')).toBe(`Mobilité, pâle — ${valeurAtome('mobilite', 'pale')}`)
    await mobilitePale.trigger('click')
    const scale = derniereEchelle(w)
    expect(scale).toMatchObject({ preset: 'chaine', kind: 'sequentielle' })
    expect(scale.colors).toEqual([valeurAtome('mobilite', 'pale'), atomeForte('#57726F')])
  })

  it('une couleur de preset (non atome) de la grille unique colore aussi un arrêt, par le même chemin setTeinte (#1458)', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await panneauFind('[data-arret="0"]').trigger('click')
    const grille = panneauFind('.ed-atomes')
    const pastille = grille.find('[data-preset-color="#93bebd"]')
    expect(pastille.exists()).toBe(true)
    await pastille.trigger('click')
    const scale = derniereEchelle(w)
    expect(scale).toMatchObject({ preset: 'chaine', kind: 'sequentielle' })
    expect(scale.colors).toEqual(['#93bebd', atomeForte('#57726F')])
  })

  it('« + Ajouter un arrêt » insère avant Fin (grille ouverte sur le nouvel arrêt), retirable, plafond 5', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await panneauFind('[data-ajouter-arret]').trigger('click')
    const trois = derniereEchelle(w)
    expect(trois.colors).toHaveLength(3)
    expect(trois.colors[0]).toBe(atomePale('#57726F'))
    expect(trois.colors[2]).toBe(atomeForte('#57726F'))
    expect(trois.colors[1]).not.toBe(trois.colors[0])
    expect(trois.colors[1]).not.toBe(trois.colors[2])

    await w.setProps({ figureNode: noeudFigure(specNuage(trois)) })
    expect(panneauFind('[data-arret="1"]').attributes('aria-expanded')).toBe('true')
    expect(panneauFindAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      `Début — ${trois.colors[0]}`, `Arrêt — ${trois.colors[1]}`, `Fin — ${trois.colors[2]}`,
    ])
    // Le titre de l'arrêt suit sa valeur courante après alimentation par le parent.
    expect(panneauFind('[data-arret="1"]').attributes('title')).toBe(`Arrêt — ${trois.colors[1]}`)
    await panneauFind('[data-retirer-arret="1"]').trigger('click')
    expect(derniereEchelle(w).colors).toEqual([atomePale('#57726F'), atomeForte('#57726F')])
    w.unmount()
    montages.splice(montages.lastIndexOf(w), 1)
    hotes.splice(hotes.lastIndexOf(w.element.parentElement as HTMLElement), 1)

    const cinq = monter(specNuage({
      preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 5,
      colors: ['#ffffff', '#dddddd', '#aaaaaa', '#555555', '#000000'],
    }))
    await ouvrirPanneau(cinq)
    // Au plafond, la rangée reste visible mais désactivée, limite nommée.
    const ajouterCinq = panneauFind('[data-ajouter-arret]')
    expect(ajouterCinq.exists()).toBe(true)
    expect(ajouterCinq.attributes('disabled')).toBeDefined()
    expect(ajouterCinq.attributes('title')).toBe('Maximum : 5 arrêts')
    expect(panneauFindAll('[data-retirer-arret]')).toHaveLength(3)
  })

  it('nombre de classes : bouton « 5 » ouvrant le panneau 3–10 + ∞, choix 10 émis et panneau refermé (#1391 retour)', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    const bouton = w.find('[data-classes-bouton]')
    expect(bouton.text()).toContain('5')
    expect(bouton.attributes('aria-expanded')).toBe('false')
    // Le segmenté « Rendu » a disparu : Classes/Continu vit dans ce sélecteur.
    expect(w.text()).not.toContain('Rendu')
    await bouton.trigger('click')
    expect(bouton.attributes('aria-expanded')).toBe('true')
    const options = panneauFindAll('[data-classes-option]')
    expect(options.map((o) => o.attributes('data-classes-option'))).toEqual(['3', '4', '5', '6', '7', '8', '9', '10', 'infini'])
    expect(panneauFind('[data-classes-option="5"]').attributes('aria-pressed')).toBe('true')
    expect(panneauFind('[data-classes-option="10"]').attributes('aria-pressed')).toBe('false')
    expect(panneauFind('[data-classes-option="infini"]').attributes('aria-pressed')).toBe('false')
    expect(panneauFind('[data-classes-option="infini"]').text()).toBe('∞')
    await panneauFind('[data-classes-option="10"]').trigger('click')
    expect(derniereEchelle(w)).toMatchObject({ mode: 'classes', classes: 10 })
    expect(panneauFindAll('[data-classes-option="10"]')).toHaveLength(0)
  })

  it('∞ applique le continu et se marque ; un nombre depuis ∞ revient aux classes', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await w.find('[data-classes-bouton]').trigger('click')
    await panneauFind('[data-classes-option="infini"]').trigger('click')
    expect(derniereEchelle(w)).toMatchObject({ mode: 'continu' })
    expect(panneauFindAll('[data-classes-option="infini"]')).toHaveLength(0)

    await w.setProps({ figureNode: noeudFigure(specNuage(derniereEchelle(w))) })
    expect(w.find('[data-classes-bouton]').text()).toContain('∞')
    await w.find('[data-classes-bouton]').trigger('click')
    expect(panneauFind('[data-classes-option="infini"]').attributes('aria-pressed')).toBe('true')
    await panneauFind('[data-classes-option="5"]').trigger('click')
    expect(derniereEchelle(w)).toMatchObject({ mode: 'classes', classes: 5 })
  })

  it('une figure stockée en continu affiche ∞ sur le bouton', async () => {
    const w = monter(specNuage({
      preset: 'chaine', kind: 'sequentielle', mode: 'continu', classes: 6,
      colors: ['#ffffff', '#000000'],
    }))
    await ouvrirPanneau(w)
    expect(w.find('[data-classes-bouton]').text()).toContain('∞')
  })

  it('la dernière tuile « Personnalisé… » ouvre la pipette native pour cet arrêt', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await panneauFind('[data-arret="1"]').trigger('click')
    const personnalise = panneauFind('.ed-atomes__personnalise')
    expect(personnalise.text()).toContain('Personnalisé…')
    const pipette = personnalise.find('input[type="color"]')
    expect(pipette.exists()).toBe(true)
    ;(pipette.element as HTMLInputElement).value = '#abcdef'
    await pipette.trigger('change')
    expect(derniereEchelle(w).colors).toEqual([atomePale('#57726F'), '#abcdef'])
  })

  it('une figure historique terracotta s’affiche en rangées de sa chaîne migrée', async () => {
    const w = monter(specNuage({ preset: 'terracotta', mode: 'classes', classes: 5 }))
    await ouvrirPanneau(w)
    await panneauFind('[data-arret="0"]').trigger('click')
    const mobilitePale = panneauFind('[data-atome="habitat-pale"]')
    expect(mobilitePale.exists()).toBe(true)
    await mobilitePale.trigger('click')
    expect(derniereEchelle(w).colors).toEqual([valeurAtome('habitat', 'pale'), atomeForte('#C98F6E')])
  })
})

describe('sélecteur en chaîne — divergente (#1391)', () => {
  it('trois rangées Bas / Centre / Haut, le centre choisit son neutre dans la grille', async () => {
    const w = monter(specNuage({
      preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 5,
      colors: ['#000000', '#cdccc7', '#ffffff'], center: { kind: 'milieu' },
    }))
    await ouvrirPanneau(w)
    expect(panneauFind('[data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('true')
    expect(panneauFindAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      'Bas — #000000', 'Centre — #cdccc7', 'Haut — #ffffff',
    ])
    expect(panneauFindAll('[data-ajouter-arret]')).toHaveLength(0)
    expect(panneauFindAll('[data-retirer-arret]')).toHaveLength(0)
    await panneauFind('[data-arret="1"]').trigger('click')
    const grisChaud = panneauFind('.ed-atomes [data-atome="neutres-gris-chaud"]')
    expect(grisChaud.attributes('aria-label')).toBe('Gris chaud — #cdccc7')
    expect(grisChaud.attributes('title')).toBe('Gris chaud — #cdccc7')
    await grisChaud.trigger('click')
    const scale = derniereEchelle(w)
    expect(scale).toMatchObject({ kind: 'divergente', center: { kind: 'milieu' } })
    expect(scale.colors).toEqual(['#000000', '#cdccc7', '#ffffff'])
  })
})

describe('sélecteur catégoriel — cinq rangées sans nom visible (#1391)', () => {
  it('Pale10 alterné est présélectionné quand les catégories portent ses couleurs ; choisir une rangée réassigne', async () => {
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const categories = [
      { key: 'a', label: 'A', color: pale10.colors[0]!.toLowerCase() },
      { key: 'b', label: 'B', color: pale10.colors[1]!.toLowerCase() },
    ]
    const w = monter(specNuage(), { figureColourType: 'categoriel', figureCategories: categories })
    await ouvrirPanneau(w)
    const bandes = panneauFindAll('[data-palette-categorielle]')
    expect(bandes).toHaveLength(5)
    for (const bande of bandes) expect(bande.text()).toBe('')
    expect(panneauFind('[data-palette-categorielle="pale10-alterne"]').attributes('aria-pressed')).toBe('true')
    expect(panneauFind('[data-palette-categorielle="actuelle"]').attributes('aria-pressed')).toBe('false')
    // Infobulles : les couleurs de l'ensemble sur sa rangée, l'hexadécimal de
    // chaque catégorie sur sa pastille des « Catégories ».
    expect(panneauFind('[data-palette-categorielle="pale10-alterne"]').attributes('title'))
      .toContain(`Pâle alterné, 10 couleurs — ${pale10.colors.join(' ')}`)
    await panneauFind('[data-palette-categorielle="pale8-alterne"]').trigger('click')
    const pale8 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale8-alterne')!
    expect((w.emitted('setFigureColours')!.at(-1)![0] as any)).toEqual({
      scale: null,
      categories: { a: pale8.colors[0], b: pale8.colors[1] },
    })
    // Les catégories réelles et leurs infobulles vivent sur la rangée « Couleurs par catégorie ».
    await w.find('[data-presentation-ligne="couleur-categories"]').trigger('click')
    const boutonsCate = w.findAll('.ed-btn--category')
    expect(boutonsCate[0]!.attributes('title')).toBe(`A — ${categories[0]!.color}`)
    expect(boutonsCate[1]!.attributes('title')).toBe(`B — ${categories[1]!.color}`)
  })
})
