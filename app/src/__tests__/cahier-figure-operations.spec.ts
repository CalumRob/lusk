import { describe, expect, it } from 'vitest'

import {
  changerPartieBarres, changerPartieCourbe, commettreFigure,
  definirAffichage, definirCouleurCategorie, definirCouleurMarque, definirCouleurs,
  definirRepere, repereDe, retirerEncodage, retirerFiltre,
} from '@/cahier/figure/operations'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { REGISTRE_MARQUES, descripteurMarque } from '@/cahier/figure/operations/registreMarques'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'

const cell: FigureCell = { resource: 'chomage', coordinates: { sex: 'F' } }
const autreCell: FigureCell = { resource: 'revenu', coordinates: { detail: 'median' } }

function spec(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell, colour: cell },
    display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
    texts: {},
    ...overrides,
  }
}

const filtreActif = {
  conditions: {
    A: { source: { kind: 'cellule' as const, cellule: cell, niveau: 'commune' as const }, condition: { kind: 'au-moins' as const, valeur: 1 } },
  },
  expression: 'A',
  auto: true,
}

describe('commettreFigure (Cohérence de figure)', () => {
  it('A→B : changement de Cellule de Couleur purge les couleurs héritées', () => {
    const avant = spec({ colours: { categories: { A: '#111111' }, mark: '#000' } })
    const apres = spec({ encodings: { x: cell, y: cell, colour: autreCell }, colours: { categories: { A: '#111111' }, mark: '#000' } })
    const resultat = commettreFigure(avant, apres)
    expect(resultat.colours).toBeUndefined()
  })

  it('A→A : même Cellule de Couleur re-choisie conserve les couleurs', () => {
    const avant = spec({ colours: { categories: { A: '#111111' } } })
    const apres = spec({ colours: { categories: { A: '#111111' } } })
    expect(commettreFigure(avant, apres).colours?.categories).toEqual({ A: '#111111' })
  })

  it('filtre gagné active le sous-titre', () => {
    const avant = spec()
    const apres = spec({ filtre: filtreActif as never })
    expect(commettreFigure(avant, apres).display.subtitle).toBe(true)
  })

  it('un filtre déjà présent ne force pas le sous-titre', () => {
    const avant = spec({ filtre: filtreActif as never, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true } })
    const apres = spec({ filtre: filtreActif as never, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true } })
    expect(commettreFigure(avant, apres).display.subtitle).toBe(false)
  })

  it('null avant (nouvelle figure) : filtre actif active le sous-titre', () => {
    const apres = spec({ filtre: filtreActif as never })
    expect(commettreFigure(null, apres).display.subtitle).toBe(true)
  })

  it('null avant sans filtre : sous-titre inchangé', () => {
    expect(commettreFigure(null, spec()).display.subtitle).toBe(false)
  })

  it('figure filtrée enregistrée hors « modifier » démarre sous-titre actif (enregistrerFigure, branche non-modifier)', () => {
    // enregistrerFigure (AtelierView) applique commettreFigure(null, spec) avant d'insérer.
    const specFiltre = spec({ filtre: filtreActif as never, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true } })
    const enregistre = commettreFigure(null, specFiltre)
    expect(enregistre.display.subtitle).toBe(true)
  })
})

describe('opérations de figure', () => {
  it('definirCouleurMarque pose puis retire la couleur du repère', () => {
    const avec = definirCouleurMarque(spec(), '#abc')
    expect(avec.colours?.mark).toBe('#abc')
    const sans = definirCouleurMarque(avec, null)
    expect(sans.colours?.mark).toBeUndefined()
  })

  it('definirCouleurCategorie pose puis retire une catégorie', () => {
    const avec = definirCouleurCategorie(spec(), 'A', '#111')
    expect(avec.colours?.categories).toEqual({ A: '#111' })
    const sans = definirCouleurCategorie(avec, 'A', null)
    expect(sans.colours?.categories).toBeUndefined()
  })

  it('definirCouleurs écrit puis retire échelle/catégories', () => {
    const avec = definirCouleurs(spec(), { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } as never })
    expect(avec.colours?.scale?.preset).toBe('terracotta')
    const vide = definirCouleurs(avec, { scale: null })
    expect(vide.colours).toBeUndefined()
  })

  it('retirerEncodage retire la variable et purge les couleurs de Couleur', () => {
    const base = spec({ colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } as never, mark: '#000' } })
    const sansCouleur = retirerEncodage(base, 'colour')
    expect(sansCouleur.encodings.colour).toBeUndefined()
    expect(sansCouleur.colours).toEqual({ mark: '#000' })
  })

  it('definirAffichage change un drapeau sans toucher le reste', () => {
    const suivant = definirAffichage(spec(), 'legend', false)
    expect(suivant.display.legend).toBe(false)
    expect(suivant.display.title).toBe(true)
  })

  it('retirerFiltre retire le filtre de figure', () => {
    const avec = spec({ filtre: filtreActif as never })
    const sans = retirerFiltre(avec)
    expect(sans.filtre).toBeUndefined()
    expect(avec.filtre).toBeDefined()
  })
})

describe('descripteurs de marque (repère)', () => {
  it('point: lit et écrit le repère au niveau racine', () => {
    const base = spec()
    const avec = definirRepere(base, 'y', { value: 10, axis: 'y' })
    expect(repereDe(avec, 'y')).toEqual({ value: 10, axis: 'y' })
    expect(avec.reperes?.y).toEqual({ value: 10, axis: 'y' })
    expect(repereDe(definirRepere(avec, 'y', null), 'y')).toBeUndefined()
  })

  it('bar: lit et écrit le repère dans la part barres', () => {
    const base = spec({
      mark: 'bar',
      prereglage: 'barres',
      encodings: {},
      bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' } as never,
    })
    const avec = definirRepere(base, 'y', { value: 5, axis: 'y' })
    expect(repereDe(avec, 'y')).toEqual({ value: 5, axis: 'y' })
    expect(avec.bars?.reperes?.y).toEqual({ value: 5, axis: 'y' })
    expect(avec.reperes).toBeUndefined()
    expect(repereDe(definirRepere(avec, 'y', null), 'y')).toBeUndefined()
  })

  it('line: lit et écrit le repère dans la part courbe', () => {
    const base = spec({
      mark: 'line',
      prereglage: 'courbe',
      encodings: {},
      courbe: { series: [], nameSource: 'cellule', colourSource: 'cellule' } as never,
    })
    const avec = definirRepere(base, 'x', { value: 2, axis: 'x' })
    expect(repereDe(avec, 'x')).toEqual({ value: 2, axis: 'x' })
    expect(avec.courbe?.reperes?.x).toEqual({ value: 2, axis: 'x' })
    expect(avec.reperes).toBeUndefined()
  })
})

describe('opérations de part (barres/courbe)', () => {
  it('changerPartieBarres modifie la part barres au niveau spec', () => {
    const base = spec({
      mark: 'bar', prereglage: 'barres', encodings: {},
      bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' } as never,
    })
    const suivant = changerPartieBarres(base, { orientation: 'lignes' })
    expect(suivant.bars?.orientation).toBe('lignes')
  })

  it('changerPartieCourbe modifie la part courbe au niveau spec', () => {
    const base = spec({
      mark: 'line', prereglage: 'courbe', encodings: {},
      courbe: { series: [], nameSource: 'cellule', colourSource: 'cellule' } as never,
    })
    const suivant = changerPartieCourbe(base, { nameSource: 'territoire' } as never)
    expect(suivant.courbe?.nameSource).toBe('territoire')
  })
})

describe('registre des descripteurs de marque', () => {
  it('chaque Préréglage a un descripteur de marque', () => {
    for (const prereglage of FIGURE_PREREGLAGES) {
      const descripteur = REGISTRE_MARQUES[prereglage.mark]
      expect(descripteur, `marque ${prereglage.mark} (préréglage ${prereglage.id})`).toBeDefined()
      expect(descripteur?.mark).toBe(prereglage.mark)
    }
  })

  it('barres et courbe sont toujours catégorielles et ont une légende de modèle propre', () => {
    expect(descripteurMarque('bar').natureCouleur).toBe('toujours-categorielle')
    expect(descripteurMarque('bar').legendeDepuisModelePropre).toBe(true)
    expect(descripteurMarque('line').natureCouleur).toBe('toujours-categorielle')
    expect(descripteurMarque('line').legendeDepuisModelePropre).toBe(true)
    expect(descripteurMarque('point').natureCouleur).toBe('variable')
    expect(descripteurMarque('point').legendeDepuisModelePropre).toBe(false)
  })
})
