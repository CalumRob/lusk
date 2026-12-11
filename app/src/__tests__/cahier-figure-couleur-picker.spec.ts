/**
 * Le sélecteur de teintes en chaîne (#1391) : kind segmenté, rangées
 * d'arrêts, grille d'atomes dépliée sous la rangée, ensembles catégoriels
 * en rangées sans nom visible.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import { PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'
import type { CahierFigureSpec, FigureColourScale } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import { atomeForte, atomePale, valeurAtome } from '@/couleurs/atomes'

const cell = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any

function specNuage(scale?: FigureColourScale): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell, colour: cell },
    display: displayedByDefault(), texts: {},
    ...(scale ? { colours: { scale } } : {}),
  }
}

function monter(spec: CahierFigureSpec, extra: Record<string, unknown> = {}) {
  return mount(EditorToolbar, {
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false, isItalic: false,
      isUnderline: false, isBullet: false, isOrdered: false, isFigure: true,
      figureAttrs: { spec }, figureDiscovery: [], figureColourType: 'numerique',
      figureColourDomain: { min: 0, max: 100 },
      ...extra,
    },
  })
}

async function ouvrirPanneau(w: ReturnType<typeof monter>) {
  await w.findAll('button.ed-btn--section').find((b) => b.text().includes('Couleurs'))!.trigger('click')
  await w.find('.ed-scale__barre').trigger('click')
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
    expect(w.find('[data-echelle-kind="sequentielle"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('false')
    const arretes = w.findAll('[data-arret]')
    // La rangée porte la valeur courante de l'arrêt, infobulle et nom accessible.
    expect(arretes.map((b) => b.attributes('aria-label'))).toEqual([
      `Début — ${atomePale('#57726F')}`, `Fin — ${atomeForte('#57726F')}`,
    ])
    expect(arretes[0]!.attributes('title')).toBe(`Début — ${atomePale('#57726F')}`)
    const ajouter = w.find('[data-ajouter-arret]')
    expect(ajouter.text()).toContain('Ajouter un arrêt')
    expect(ajouter.attributes('disabled')).toBeUndefined()
    expect(ajouter.find('svg').exists()).toBe(true)
    expect(w.find('[data-retirer-arret]').exists()).toBe(false)
  })

  it('cliquer l’arrêt déplie la grille d’atomes sous sa rangée ; un atome remplace l’arrêt dans la chaîne', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await w.find('[data-arret="0"]').trigger('click')
    const grille = w.find('.ed-atomes')
    expect(grille.exists()).toBe(true)
    // Aucun nom visible dans la grille (#1391 retour propriétaire) : ni les
    // familles ni les niveaux ne s'affichent ; tout est porté par les
    // infobulles et aria-label des pastilles. Seule la tuile libre se lit.
    expect(grille.text()).not.toContain('Mobilité')
    expect(grille.text()).not.toContain('Pâle')
    expect(grille.text()).not.toContain('Moyenne')
    expect(grille.text()).not.toContain('Forte')
    expect(grille.findAll('.ed-atomes__famille')).toHaveLength(13)
    expect(grille.text()).toContain('Personnalisé…')
    const mobilitePale = grille.find('[data-atome="mobilite-pale"]')
    expect(mobilitePale.attributes('aria-label')).toBe(`Mobilité, pâle — ${valeurAtome('mobilite', 'pale')}`)
    expect(mobilitePale.attributes('title')).toBe(`Mobilité, pâle — ${valeurAtome('mobilite', 'pale')}`)
    await mobilitePale.trigger('click')
    const scale = derniereEchelle(w)
    expect(scale).toMatchObject({ preset: 'chaine', kind: 'sequentielle' })
    expect(scale.colors).toEqual([valeurAtome('mobilite', 'pale'), atomeForte('#57726F')])
  })

  it('« + Ajouter un arrêt » insère avant Fin (grille ouverte sur le nouvel arrêt), retirable, plafond 5', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await w.find('[data-ajouter-arret]').trigger('click')
    const trois = derniereEchelle(w)
    expect(trois.colors).toHaveLength(3)
    expect(trois.colors[0]).toBe(atomePale('#57726F'))
    expect(trois.colors[2]).toBe(atomeForte('#57726F'))
    expect(trois.colors[1]).not.toBe(trois.colors[0])
    expect(trois.colors[1]).not.toBe(trois.colors[2])

    await w.setProps({ figureAttrs: { spec: specNuage(trois) } })
    expect(w.find('[data-arret="1"]').attributes('aria-expanded')).toBe('true')
    expect(w.findAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      `Début — ${trois.colors[0]}`, `Arrêt — ${trois.colors[1]}`, `Fin — ${trois.colors[2]}`,
    ])
    // Le titre de l'arrêt suit sa valeur courante après alimentation par le parent.
    expect(w.find('[data-arret="1"]').attributes('title')).toBe(`Arrêt — ${trois.colors[1]}`)
    await w.find('[data-retirer-arret="1"]').trigger('click')
    expect(derniereEchelle(w).colors).toEqual([atomePale('#57726F'), atomeForte('#57726F')])

    const cinq = monter(specNuage({
      preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 5,
      colors: ['#ffffff', '#dddddd', '#aaaaaa', '#555555', '#000000'],
    }))
    await ouvrirPanneau(cinq)
    // Au plafond, la rangée reste visible mais désactivée, limite nommée.
    const ajouterCinq = cinq.find('[data-ajouter-arret]')
    expect(ajouterCinq.exists()).toBe(true)
    expect(ajouterCinq.attributes('disabled')).toBeDefined()
    expect(ajouterCinq.attributes('title')).toBe('Maximum : 5 arrêts')
    expect(cinq.findAll('[data-retirer-arret]')).toHaveLength(3)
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
    const options = w.findAll('[data-classes-option]')
    expect(options.map((o) => o.attributes('data-classes-option'))).toEqual(['3', '4', '5', '6', '7', '8', '9', '10', 'infini'])
    expect(w.find('[data-classes-option="5"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-classes-option="10"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-classes-option="infini"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-classes-option="infini"]').text()).toBe('∞')
    await w.find('[data-classes-option="10"]').trigger('click')
    expect(derniereEchelle(w)).toMatchObject({ mode: 'classes', classes: 10 })
    expect(w.find('[data-classes-option="10"]').exists()).toBe(false)
  })

  it('∞ applique le continu et se marque ; un nombre depuis ∞ revient aux classes', async () => {
    const w = monter(specNuage())
    await ouvrirPanneau(w)
    await w.find('[data-classes-bouton]').trigger('click')
    await w.find('[data-classes-option="infini"]').trigger('click')
    expect(derniereEchelle(w)).toMatchObject({ mode: 'continu' })
    expect(w.find('[data-classes-option="infini"]').exists()).toBe(false)

    await w.setProps({ figureAttrs: { spec: specNuage(derniereEchelle(w)) } })
    expect(w.find('[data-classes-bouton]').text()).toContain('∞')
    await w.find('[data-classes-bouton]').trigger('click')
    expect(w.find('[data-classes-option="infini"]').attributes('aria-pressed')).toBe('true')
    await w.find('[data-classes-option="5"]').trigger('click')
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
    await w.find('[data-arret="1"]').trigger('click')
    const personnalise = w.find('.ed-atomes__personnalise')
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
    await w.find('[data-arret="0"]').trigger('click')
    const mobilitePale = w.find('[data-atome="habitat-pale"]')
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
    expect(w.find('[data-echelle-kind="divergente"]').attributes('aria-pressed')).toBe('true')
    expect(w.findAll('[data-arret]').map((b) => b.attributes('aria-label'))).toEqual([
      'Bas — #000000', 'Centre — #cdccc7', 'Haut — #ffffff',
    ])
    expect(w.find('[data-ajouter-arret]').exists()).toBe(false)
    expect(w.find('[data-retirer-arret]').exists()).toBe(false)
    await w.find('[data-arret="1"]').trigger('click')
    const grisChaud = w.find('.ed-atomes [data-atome="neutres-gris-chaud"]')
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
    const bandes = w.findAll('[data-palette-categorielle]')
    expect(bandes).toHaveLength(5)
    for (const bande of bandes) expect(bande.text()).toBe('')
    expect(w.find('[data-palette-categorielle="pale10-alterne"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-palette-categorielle="actuelle"]').attributes('aria-pressed')).toBe('false')
    // Infobulles : les couleurs de l'ensemble sur sa rangée, l'hexadécimal de
    // chaque catégorie sur sa pastille des « Catégories ».
    expect(w.find('[data-palette-categorielle="pale10-alterne"]').attributes('title'))
      .toContain(`Pâle alterné, 10 couleurs — ${pale10.colors.join(' ')}`)
    const boutonsCate = w.findAll('.ed-btn--category')
    expect(boutonsCate[0]!.attributes('title')).toBe(`A — ${categories[0]!.color}`)
    await w.find('[data-palette-categorielle="pale8-alterne"]').trigger('click')
    const pale8 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale8-alterne')!
    expect((w.emitted('setFigureColours')!.at(-1)![0] as any)).toEqual({
      scale: null,
      categories: { a: pale8.colors[0], b: pale8.colors[1] },
    })
  })
})
