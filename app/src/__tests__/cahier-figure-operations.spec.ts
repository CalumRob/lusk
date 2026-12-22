import { describe, expect, it } from 'vitest'

import {
  changerPartieBarres, changerPartieCourbe, commettreFigure,
  definirAffichage, definirCouleurCategorie, definirCouleurMarque, definirCouleurs,
  definirNomBarreVisible, definirNomGroupeVisible, definirNomsVisibles,
  definirRepere, repereDe, retirerEncodage, retirerFiltre,
} from '@/cahier/figure/operations'
import { insererFigureDansDocument } from '@/atelier/insertionFigure'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { REGISTRE_MARQUES, descripteurMarque } from '@/cahier/figure/operations/registreMarques'
import type { CahierDocument } from '@/cahier/document'
import type { FiltreSpecData } from '@/cahier/figure/core/filtre'
import { displayedByDefault } from '@/cahier/figure/types'
import type { CahierFigureSpec, FigureBarsSpec, FigureCell, FigureCourbeSpec, FigureDisplay } from '@/cahier/figure/types'

const cell: FigureCell = { resource: 'chomage', coordinates: { sex: 'F' } }
const autreCell: FigureCell = { resource: 'revenu', coordinates: { detail: 'median' } }

function spec(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell, colour: cell },
    display: { },
    texts: {},
    ...overrides,
  }
}

const filtreActif: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'cellule', cellule: cell, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } },
  },
  expression: 'A',
  auto: true,
}

const barsVides: FigureBarsSpec = {
  bars: [],
  orientation: 'colonnes',
  sort: 'manuel',
  percentScale: false,
  nameSource: 'cellule',
}

const courbeVide: FigureCourbeSpec = {
  series: [],
  nameSource: 'cellule',
}

describe('commettreFigure (Cohérence de figure)', () => {
  it('A→B : changement de Cellule de Couleur purge échelle et catégories, garde la couleur du repère (#1536)', () => {
    const avant = spec({ colours: { categories: { A: '#111111' }, mark: '#000' } })
    const apres = spec({ encodings: { x: cell, y: cell, colour: autreCell }, colours: { categories: { A: '#111111' }, mark: '#000' } })
    const resultat = commettreFigure(avant, apres)
    // Règle 1 (#1536) : la couleur du repère (mark) est indépendante de la Cellule de Couleur.
    expect(resultat.colours).toEqual({ mark: '#000' })
  })

  it('A→A : même Cellule de Couleur re-choisie conserve les couleurs', () => {
    const avant = spec({ colours: { categories: { A: '#111111' } } })
    const apres = spec({ colours: { categories: { A: '#111111' } } })
    expect(commettreFigure(avant, apres).colours?.categories).toEqual({ A: '#111111' })
  })

  it('filtre gagné ne touche aucun drapeau d’affichage : le sous-titre est un nœud (#1607)', () => {
    const display: FigureDisplay = { points: false, names: false }
    const avant = spec({ display })
    const apres = spec({ filtre: filtreActif, display })
    expect(commettreFigure(avant, apres).display).toEqual(display)
    // null avant (nouvelle figure) : rien d’ajouté au display non plus.
    expect(commettreFigure(null, apres).display).toEqual(display)
    expect(commettreFigure(null, spec()).display).toEqual({})
  })

  it('les seuls drapeaux d’affichage restants sont Points et Noms des barres (#1607)', () => {
    expect(displayedByDefault()).toEqual({ points: false })
  })

  it('null avant (insertion) purge échelle/catégories héritées, garde la couleur du repère (#1536)', () => {
    // Le commit d'insertion (avant = null) ne peut pas prouver « même cellule » :
    // échelle/catégories (liées à la variable) sont purgées, la couleur du repère reste (règle 1).
    const coloree = spec({ colours: { categories: { A: '#111111' }, mark: '#000' } })
    expect(commettreFigure(null, coloree).colours).toEqual({ mark: '#000' })
  })

  it('conserve display.names et les surcharges showName à travers la Cohérence (#1564)', () => {
    const avant = spec({
      mark: 'bar',
      prereglage: 'barres',
      encodings: {},
      display: { ...displayedByDefault(), names: false },
      bars: {
        ...barsVides,
        bars: [{
          id: 'g1',
          showName: true,
          barres: [{ id: 'b1', showName: false, segments: [{ cell, territory: { kind: 'cahier' } }] }],
        }],
      },
    })
    const apres = commettreFigure(avant, { ...avant, texts: { ...avant.texts, title: 'Titre écrit' } })
    expect(apres.display.names).toBe(false)
    expect(apres.bars!.bars[0]!.showName).toBe(true)
    expect(apres.bars!.bars[0]!.barres[0]!.showName).toBe(false)
  })
})

describe('insererFigureDansDocument (enregistrerFigure hors « modifier »)', () => {
  it('insère une figure filtrée avec ses six nœuds de texte, aucun drapeau de texte', () => {
    const doc: CahierDocument = { type: 'doc', content: [] }
    const specFiltre = spec({ filtre: filtreActif })

    const resultat = insererFigureDansDocument(doc, specFiltre)
    const figure = (resultat.content as Array<{ type: string; attrs?: { spec?: CahierFigureSpec }; content?: Array<{ type: string }> }>).find((n) => n.type === 'figure')

    expect(figure?.attrs?.spec?.filtre?.expression).toBe('A')
    expect(figure?.attrs?.spec?.display).toEqual({})
    expect(figure?.content?.map((n) => n.type)).toEqual([
      'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource',
    ])
  })

  it('insère une figure non filtrée sans forcer de sous-titre', () => {
    const doc: CahierDocument = { type: 'doc', content: [{ type: 'paragraph' }] }
    const resultat = insererFigureDansDocument(doc, spec())
    const figure = (resultat.content as Array<{ type: string; attrs?: { spec?: CahierFigureSpec }; content?: Array<{ type: string }> }>).find((n) => n.type === 'figure')
    expect(figure?.attrs?.spec?.display).toEqual({})
    expect(figure?.content?.map((n) => n.type)).toEqual([
      'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource',
    ])
    expect((resultat.content as unknown[]).length).toBe(2)
  })

  it('« Nue » insère une figure sans aucun nœud de texte, chemin document (#1607)', () => {
    const doc: CahierDocument = { type: 'doc', content: [{ type: 'paragraph' }] }
    const resultat = insererFigureDansDocument(doc, spec(), { nue: true })
    const figure = (resultat.content as Array<{ type: string; content?: unknown[] }>).find((n) => n.type === 'figure')
    expect(figure?.content).toEqual([])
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
    const avec = definirCouleurs(spec(), { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } })
    expect(avec.colours?.scale?.preset).toBe('terracotta')
    const vide = definirCouleurs(avec, { scale: null })
    expect(vide.colours).toBeUndefined()
  })

  it('retirerEncodage retire la variable et purge les couleurs de Couleur', () => {
    const base = spec({ colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 5 }, mark: '#000' } })
    const sansCouleur = retirerEncodage(base, 'colour')
    expect(sansCouleur.encodings.colour).toBeUndefined()
    expect(sansCouleur.colours).toEqual({ mark: '#000' })
  })

  it('definirAffichage change un drapeau de dessin sans toucher le reste', () => {
    const suivant = definirAffichage(spec(), 'names', false)
    expect(suivant.display.names).toBe(false)
    expect(suivant.texts).toEqual({})
  })

  it('les opérations de noms (#1564) : défaut de figure, surcharge de barre ou de groupe, retour au défaut', () => {
    const base = spec({
      mark: 'bar',
      prereglage: 'barres',
      encodings: {},
      bars: {
        ...barsVides,
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell, territory: { kind: 'cahier' } }] }] }],
      },
    })
    const sansNoms = definirNomsVisibles(base, false)
    expect(sansNoms.display.names).toBe(false)
    expect(sansNoms.bars).toBe(base.bars)
    const barreMasquee = definirNomBarreVisible(base, 'b1', false)
    expect(barreMasquee.bars!.bars[0]!.barres[0]!.showName).toBe(false)
    expect(definirNomBarreVisible(barreMasquee, 'b1', true).bars!.bars[0]!.barres[0]!.showName).toBe(true)
    expect(definirNomBarreVisible(barreMasquee, 'b1', null).bars!.bars[0]!.barres[0]!.showName).toBeUndefined()
    const groupeMasque = definirNomGroupeVisible(base, 'g1', false)
    expect(groupeMasque.bars!.bars[0]!.showName).toBe(false)
    expect(definirNomGroupeVisible(groupeMasque, 'g1', null).bars!.bars[0]!.showName).toBeUndefined()
    expect(definirNomBarreVisible(base, 'inconnue', false)).toBe(base)
    const nuage = spec()
    expect(definirNomBarreVisible(nuage, 'b1', false)).toBe(nuage)
  })

  it('retirerFiltre retire le filtre de figure', () => {
    const avec = spec({ filtre: filtreActif })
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
    const base = spec({ mark: 'bar', prereglage: 'barres', encodings: {}, bars: barsVides })
    const avec = definirRepere(base, 'y', { value: 5, axis: 'y' })
    expect(repereDe(avec, 'y')).toEqual({ value: 5, axis: 'y' })
    expect(avec.bars?.reperes?.y).toEqual({ value: 5, axis: 'y' })
    expect(avec.reperes).toBeUndefined()
    expect(repereDe(definirRepere(avec, 'y', null), 'y')).toBeUndefined()
  })

  it('line: lit et écrit le repère dans la part courbe', () => {
    const base = spec({ mark: 'line', prereglage: 'courbe', encodings: {}, courbe: courbeVide })
    const avec = definirRepere(base, 'x', { value: 2, axis: 'x' })
    expect(repereDe(avec, 'x')).toEqual({ value: 2, axis: 'x' })
    expect(avec.courbe?.reperes?.x).toEqual({ value: 2, axis: 'x' })
    expect(avec.reperes).toBeUndefined()
  })

  it('marque sans descripteur : lecture undefined, écriture no-op (cahier enregistré)', () => {
    const base = spec({ mark: 'area' })
    expect(repereDe(base, 'y')).toBeUndefined()
    const apres = definirRepere(base, 'y', { value: 1, axis: 'y' })
    expect(apres).toEqual(base)
  })
})

describe('opérations de part (barres/courbe)', () => {
  it('changerPartieBarres modifie la part barres au niveau spec', () => {
    const base = spec({ mark: 'bar', prereglage: 'barres', encodings: {}, bars: barsVides })
    const suivant = changerPartieBarres(base, { orientation: 'lignes' })
    expect(suivant.bars?.orientation).toBe('lignes')
  })

  it('changerPartieCourbe modifie la part courbe au niveau spec', () => {
    const base = spec({ mark: 'line', prereglage: 'courbe', encodings: {}, courbe: courbeVide })
    const suivant = changerPartieCourbe(base, { nameSource: 'territoire' })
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
    // #1539: Barres/Courbe supportent une Couleur variable (numérique/catégorielle).
    expect(descripteurMarque('bar').natureCouleur).toBe('variable')
    expect(descripteurMarque('bar').legendeDepuisModelePropre).toBe(true)
    expect(descripteurMarque('line').natureCouleur).toBe('variable')
    expect(descripteurMarque('line').legendeDepuisModelePropre).toBe(true)
    expect(descripteurMarque('point').natureCouleur).toBe('variable')
    expect(descripteurMarque('point').legendeDepuisModelePropre).toBe(false)
  })
})

describe('cohérence de figure (#1536)', () => {
  it('changement de Couleur : garde la couleur du repère, retire échelle et catégories (dialog)', () => {
    const avant = spec({ colours: { categories: { A: '#111111' }, scale: { preset: 'bleus', mode: 'classes', classes: 5 }, mark: '#ff00aa' } })
    // spec en forme de dialogue : même forme que DataChooser, cellule de couleur changée
    const apres = spec({ encodings: { x: cell, y: cell, colour: autreCell }, colours: { categories: { A: '#111111' }, scale: { preset: 'bleus', mode: 'classes', classes: 5 }, mark: '#ff00aa' } })
    const resultat = commettreFigure(avant, apres)
    expect(resultat.colours).toEqual({ mark: '#ff00aa' })
  })

  it('retrait de la Couleur (toolbox) : garde la couleur du repère, retire échelle et catégories', () => {
    const avant = spec({ colours: { categories: { A: '#111111' }, scale: { preset: 'bleus', mode: 'classes', classes: 5 }, mark: '#ff00aa' } })
    const apres = retirerEncodage(avant, 'colour')
    // le retrait passe par l'éditeur qui commet ; la cohérence doit donner le même résultat
    const resultat = commettreFigure(avant, apres)
    expect(resultat.colours).toEqual({ mark: '#ff00aa' })
    expect(resultat.encodings.colour).toBeUndefined()
  })

  it('retrait de la Couleur (dialog) : garde la couleur du repère, retire échelle et catégories', () => {
    const avant = spec({ colours: { categories: { A: '#111111' }, scale: { preset: 'bleus', mode: 'classes', classes: 5 }, mark: '#ff00aa' } })
    // le dialogue émet un spec sans encodage couleur mais avec les couleurs d'origine recopiées
    const apres = spec({ encodings: { x: cell, y: cell }, colours: { categories: { A: '#111111' }, scale: { preset: 'bleus', mode: 'classes', classes: 5 }, mark: '#ff00aa' } })
    const resultat = commettreFigure(avant, apres)
    expect(resultat.colours).toEqual({ mark: '#ff00aa' })
  })

  it('Nuage : repère conservé quand la cellule de son axe est inchangée (spec dialogue sans reperes)', () => {
    const avant = spec({ reperes: { x: { value: 0, axis: 'x' }, y: { value: 10, axis: 'y', label: 'seuil' } } })
    // le dialogue reconstruit le spec Nuage sans reperes
    const apres = spec({ encodings: { x: cell, y: cell, colour: cell } })
    const resultat = commettreFigure(avant, apres)
    expect(resultat.reperes).toEqual(avant.reperes)
  })

  it('Nuage : repère d’un axe retiré si la cellule de cet axe change, l’autre axe reste', () => {
    const avant = spec({ reperes: { x: { value: 0, axis: 'x' }, y: { value: 10, axis: 'y' } } })
    const apres = spec({ encodings: { x: autreCell, y: cell, colour: cell } })
    const resultat = commettreFigure(avant, apres)
    expect(resultat.reperes).toEqual({ y: { value: 10, axis: 'y' } })
  })

  it('Nuage : les deux repères retirés si les deux cellules d’axe changent', () => {
    const avant = spec({ reperes: { x: { value: 0, axis: 'x' }, y: { value: 10, axis: 'y' } } })
    const apres = spec({ encodings: { x: autreCell, y: autreCell, colour: cell } })
    expect(commettreFigure(avant, apres).reperes).toBeUndefined()
  })

  it('même Cellule (ordre de clés coordinates différent) = inchangée : garde repère et couleurs (#1536 durcissement)', () => {
    const cellAB: FigureCell = { resource: 'res', coordinates: { a: '1', b: '2' } }
    const cellBA: FigureCell = { resource: 'res', coordinates: { b: '2', a: '1' } }
    const avant = spec({
      encodings: { x: cellAB, y: cell, colour: cellAB },
      reperes: { x: { value: 1, axis: 'x' } },
      colours: { categories: { A: '#111111' }, scale: { preset: 'bleus', mode: 'classes', classes: 5 }, mark: '#ff00aa' },
    })
    // dialogue reconstruit la cellule avec un ordre de clés différent, sans reperes
    const apres = spec({
      encodings: { x: cellBA, y: cell, colour: cellBA },
      colours: { categories: { A: '#111111' }, scale: { preset: 'bleus', mode: 'classes', classes: 5 }, mark: '#ff00aa' },
    })
    const resultat = commettreFigure(avant, apres)
    expect(resultat.reperes).toEqual(avant.reperes)
    expect(resultat.colours).toEqual(avant.colours)
  })

  it('part étrangère : retire aussi les repères top-level sur une marque non-point', () => {
    const apres = spec({ mark: 'bar', prereglage: 'barres', encodings: {}, bars: barsVides, reperes: { x: { value: 1, axis: 'x' } } })
    const resultat = commettreFigure(null, apres)
    expect(resultat.reperes).toBeUndefined()
    expect(resultat.bars).toEqual(barsVides)
  })

  it('filtre sans conditions normalisé en absence de filtre (jamais « gagné »)', () => {
    const apres = spec({ filtre: { conditions: {}, expression: '', auto: true }, display: { points: false } })
    const resultat = commettreFigure(null, apres)
    expect(resultat.filtre).toBeUndefined()
    expect(resultat.display).toEqual({ points: false })
  })

  it('part étrangère retirée : bars supprimé sur une marque non-bar', () => {
    const apres = spec({ mark: 'point', bars: barsVides })
    const resultat = commettreFigure(null, apres)
    expect(resultat.bars).toBeUndefined()
  })

  it('part étrangère retirée : courbe supprimée sur une marque non-line', () => {
    const apres = spec({ mark: 'point', courbe: courbeVide })
    const resultat = commettreFigure(null, apres)
    expect(resultat.courbe).toBeUndefined()
  })

  it('part étrangère : la part propre de la marque est conservée', () => {
    const apres = spec({ mark: 'bar', prereglage: 'barres', encodings: {}, bars: barsVides, courbe: courbeVide })
    const resultat = commettreFigure(null, apres)
    expect(resultat.bars).toEqual(barsVides)
    expect(resultat.courbe).toBeUndefined()
  })
})

