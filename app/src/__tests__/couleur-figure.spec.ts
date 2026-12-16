/**
 * Le type d'une Couleur et ses catégories (#1336) : une seule règle, lue par la
 * boîte à outils. Aucune catégorie inventée, aucune échelle perdue.
 */
import { describe, expect, it } from 'vitest'

import type { FigureModel } from '@/cahier/figure/grammar'
import {
  categoriesFigure, paletteCategorielleFigure, specApresEditionFigure, specAvecCouleurs, specSansEncodage, typeCouleurFigure,
} from '@/cahier/figure/couleurFigure'
import type { CahierFigureSpec } from '@/cahier/figure/types'

const cell = { resource: 'chomage', coordinates: { sex: 'F' } }

function spec(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell, colour: cell },
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
    ...overrides,
  }
}

function modele(overrides: Partial<FigureModel> = {}): FigureModel {
  return {
    legend: { visible: true, entries: [] },
    ...overrides,
  } as unknown as FigureModel
}

const LEGENDE_NUMERIQUE = {
  kind: 'sequentielle' as const,
  mode: 'classes' as const,
  title: 'Chômage (%)',
  bands: [],
  colors: ['#eee', '#633'],
  ticks: [0, 10],
  tickLabels: ['0', '10'],
}

describe('couleurFigure (#1336)', () => {
  it('Nuage : clés de catégorie étrangères dormantes — jamais listées brutes, ne rendent pas une Couleur numérique catégorielle (#1536 règle 6)', () => {
    const stored = spec({ colours: { categories: { 'Etranger': '#ff0000' } } })
    const modelNum = modele({ colourLegend: LEGENDE_NUMERIQUE, legend: { visible: true, entries: [{ key: 'series', label: 'Communes', marker: 'dot' }] } })
    // la clé étrangère ne correspond à aucune catégorie propre du Nuage : dormant
    expect(categoriesFigure(stored, modelNum)).toEqual([])
    // ...et ne fait pas basculer une Couleur numérique en catégorielle
    expect(typeCouleurFigure(stored, modelNum)).toBe('numerique')
    // même sans modèle : jamais de liste brute
    expect(categoriesFigure(stored, modele())).toEqual([])
  })

  it('Nuage : un modèle numérique (colourLegend + bandes) ne doit pas exposer ses bandes comme catégories, même si des catégories sont stockées (#1536 durcissement)', () => {
    const stored = spec({ colours: { categories: { A: '#111111' } } })
    const modelNum = modele({
      colourLegend: LEGENDE_NUMERIQUE,
      legend: { visible: true, entries: [
        { key: 'series', label: 'Communes', marker: 'dot' },
        { key: 'band-0', label: '0 - 10', marker: 'dot', color: '#f00' },
        { key: 'band-1', label: '10 - 20', marker: 'dot', color: '#0f0' },
      ] },
    })
    expect(categoriesFigure(stored, modelNum)).toEqual([])
    expect(typeCouleurFigure(stored, modelNum)).toBe('numerique')
  })
  it('est numérique quand le modèle porte une échelle de couleur', () => {
    expect(typeCouleurFigure(spec(), modele({ colourLegend: LEGENDE_NUMERIQUE }))).toBe('numerique')
    expect(typeCouleurFigure(spec({ colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } } }), modele())).toBe('numerique')
  })

  it('est catégorielle quand le modèle ne porte que des catégories nommées', () => {
    const model = modele({ legend: { visible: true, entries: [{ key: 'Femmes', label: 'Femmes', marker: 'dot', color: '#57726f' }] } })
    expect(typeCouleurFigure(spec(), model)).toBe('categoriel')
  })

  it('ne fabrique jamais une catégorie « Communes » depuis la légende de série', () => {
    const model = modele({ legend: { visible: true, entries: [{ key: 'series', label: 'Communes', marker: 'dot' }] } })
    expect(categoriesFigure(spec(), model)).toEqual([])
    expect(typeCouleurFigure(spec(), model)).toBe('numerique')
  })

  it('Nuage : catégories listées seulement si la clé correspond aux catégories propres du modèle ; clé étrangère dormante ; sans modèle rien de brut (#1536 règle 6)', () => {
    const stored = spec({ colours: { categories: { 'Secteur A': '#57726f', 'Secteur B': '#b36a5e', 'Etranger': '#ff0000' } } })
    const model = modele({ legend: { visible: true, entries: [
      { key: 'series', label: 'Communes', marker: 'dot' },
      { key: 'Secteur A', label: 'Secteur A', marker: 'dot', color: '#aaa' },
      { key: 'Secteur B', label: 'Secteur B', marker: 'dot', color: '#bbb' },
    ] } })
    // seules les clés propres au Nuage ; la clé étrangère reste dormante
    expect(categoriesFigure(stored, model)).toEqual([
      { key: 'Secteur A', label: 'Secteur A', color: '#57726f' },
      { key: 'Secteur B', label: 'Secteur B', color: '#b36a5e' },
    ])
    // sans modèle (catégories inconnues) : jamais de liste brute (règle 6)
    expect(categoriesFigure(stored, modele())).toEqual([])
    expect(categoriesFigure(spec(), modele({ colourLegend: LEGENDE_NUMERIQUE }))).toEqual([])
    expect(categoriesFigure(spec({ encodings: { x: cell, y: cell } }), modele())).toEqual([])
  })

  it('une Figure de Barres est catégorielle : ses catégories sont les clés de sa légende, couleur enregistrée par clé (#1369)', () => {
    const barresSpec = spec({
      prereglage: 'barres',
      mark: 'bar',
      encodings: {},
      colours: { categories: { 'cle-voiture': '#123456' } },
      bars: {
        bars: [{ barres: [{ segments: [{ cell, territory: { kind: 'cahier' } }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false,
        nameSource: 'cellule', colourSource: 'cellule',
      },
    })
    const model = modele({
      bars: {
        legend: [
          { key: 'cle-voiture', label: 'Voiture', color: paletteCategorielleFigure()[0], missing: false },
          { key: 'cle-velo', label: 'Vélo', color: paletteCategorielleFigure()[1], missing: false },
        ],
      },
    } as never)
    expect(typeCouleurFigure(barresSpec, model)).toBe('categoriel')
    expect(categoriesFigure(barresSpec, model)).toEqual([
      { key: 'cle-voiture', label: 'Voiture', color: '#123456' },
      { key: 'cle-velo', label: 'Vélo', color: paletteCategorielleFigure()[1] },
    ])
    // Sans modèle composé, rien n'est listé : une couleur enregistrée pour une
    // clé non montrée reste dans la spec, jamais affichée en code brut (#1369 r7).
    expect(categoriesFigure(barresSpec, null)).toEqual([])

    const apresBascule = spec({
      ...barresSpec,
      bars: { ...barresSpec.bars!, colourSource: 'territoire' },
      colours: { categories: { '35238': '#654321' } },
    })
    const modeleCellules = modele({
      bars: { legend: [{ key: 'cle-voiture', label: 'Voiture', color: '#111111', missing: false }] },
    } as never)
    expect(categoriesFigure(apresBascule, modeleCellules).map((c) => c.key)).toEqual(['cle-voiture'])
    expect(apresBascule.colours?.categories).toEqual({ '35238': '#654321' })
  })

  it('specAvecCouleurs écrit puis retire échelle et catégories', () => {
    const base = spec()
    const avecEchelle = specAvecCouleurs(base, { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } })
    expect(avecEchelle.colours?.scale?.preset).toBe('terracotta')
    const avecCategories = specAvecCouleurs(avecEchelle, { scale: null, categories: { A: '#000' } })
    expect(avecCategories.colours).toEqual({ categories: { A: '#000' } })
    const vide = specAvecCouleurs(avecCategories, { categories: null })
    expect(vide.colours).toBeUndefined()
    expect(base.colours).toBeUndefined() // aucune mutation de l'entrée
  })

  it('specSansEncodage retire la Couleur, son échelle ET ses catégories, pas les autres', () => {
    const base = spec({ colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 5 }, categories: { A: '#111111' }, mark: '#000' } })
    const sansX = specSansEncodage(base, 'x')
    expect(sansX.encodings.x).toBeUndefined()
    expect(sansX.colours?.scale).toBeDefined()
    expect(sansX.colours?.categories).toEqual({ A: '#111111' })
    const sansCouleur = specSansEncodage(base, 'colour')
    expect(sansCouleur.encodings.colour).toBeUndefined()
    expect(sansCouleur.colours).toEqual({ mark: '#000' })
    expect(base.encodings.colour).toBeDefined()
    expect(base.colours?.categories).toEqual({ A: '#111111' })
  })

  it('est catégorielle pour une source référence, toujours (#1369 r17)', () => {
    const ref = spec({ encodings: { x: cell, y: cell, colour: { kind: 'reference', attribute: 'littoral' } } })
    expect(typeCouleurFigure(ref, modele())).toBe('categoriel')
    expect(categoriesFigure(ref, modele({
      legend: { visible: true, entries: [{ key: 'C', label: 'Littorale', marker: 'dot', color: '#111111' }] },
    })).map((c) => c.key)).toEqual(['C'])
  })

  it('changer la Cellule de Couleur par édition purge les couleurs héritées (#1369 r15)', () => {
    const autreCellule = { resource: 'revenu', coordinates: { detail: 'median' } }
    const avant = spec({ colours: { categories: { A: '#111111', B: '#222222' } } })
    const apresNumerique = specApresEditionFigure(avant, spec({ encodings: { x: cell, y: cell, colour: autreCellule }, colours: { categories: { A: '#111111', B: '#222222' } } }))
    expect(apresNumerique.colours).toBeUndefined()
    // La variable héritée comptait pour catégorielle ; la nouvelle repart du défaut numérique.
    expect(typeCouleurFigure(apresNumerique, modele({ colourLegend: LEGENDE_NUMERIQUE }))).toBe('numerique')
    expect(categoriesFigure(apresNumerique, modele({ colourLegend: LEGENDE_NUMERIQUE }))).toEqual([])
    // Même Cellule révalidée : le choix catégorique explicite survit.
    const memeCellule = specApresEditionFigure(avant, spec({ colours: { categories: { A: '#111111', B: '#222222' } } }))
    expect(memeCellule.colours?.categories).toEqual({ A: '#111111', B: '#222222' })
    // Règle 6 (#1536) : les catégories stockées ne comptent que si elles correspondent
    // aux catégories propres du Nuage (le modèle les expose) ; des clés sans correspondance sont dormantes.
    const modeleCat = modele({ legend: { visible: true, entries: [
      { key: 'A', label: 'A', marker: 'dot', color: '#aaa' },
      { key: 'B', label: 'B', marker: 'dot', color: '#bbb' },
    ] } })
    expect(typeCouleurFigure(memeCellule, modeleCat)).toBe('categoriel')
    // Retirer puis remettre une autre variable purge aussi.
    const retiree = specApresEditionFigure(avant, spec({ encodings: { x: cell, y: cell }, colours: { categories: { A: '#111111' } } }))
    expect(retiree.colours).toBeUndefined()
  })
})
