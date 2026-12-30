import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * Barres — tri à deux niveaux (#1490).
 *
 * La part Barres porte deux tris indépendants : les créneaux entre eux (clé
 * historique : total de la PREMIÈRE sous-barre écrite) et les sous-barres dans
 * chaque créneau (total de la sous-barre = somme de ses segments, null dès
 * qu'un segment manque). Nulls derniers dans les deux sens, égalités dans
 * l'ordre écrit. Un ancien document (un seul `sort`) devient : créneaux = son
 * `sort`, sous-barres = `manuel` — rendu identique.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import BarresCanvas from '@/cahier/figure/barres/BarresCanvas.vue'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { documentInvalidPath } from '@/cahier/document'
import { displayedByDefault } from '@/cahier/figure/types'
import { composeFigure } from '../cahier/figure/grammar'
import { appliquerGlisserBarre, barresVides } from '../cahier/figure/barres/brouillon'
import { normaliserPartBarres } from '../cahier/figure/barres/types'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import type {
  CahierFigureSpec, FigureBar, FigureBarGroup, FigureBarsSpec,
} from '../cahier/figure/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const velo = { resource: 'acces_velo', coordinates: { mode: 'velo' } }
const age = { resource: 'structure_age', coordinates: { detail: '65-79' } }
const inconnu = { resource: 'inconnu', coordinates: {} }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%',
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }], default_point: { mode: 'voiture' } },
  },
  {
    resource_id: 'acces_velo', label: 'Accès à vélo', unit: '%',
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'velo', label: 'Vélo', unit: '%' }] }], default_point: { mode: 'velo' } },
  },
  {
    resource_id: 'structure_age', label: 'Structure par âge', unit: 'ans',
    cellule: { coordinates: [{ name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: 'ans' }] }], default_point: { detail: '65-79' } },
  },
]

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<[string, number | null]>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`,
    cell,
    level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
    })),
  }
}

const cohorts: AdmittedCohort[] = [
  cohorte(voiture, 'commune', [['22001', 50], ['22002', 25]]),
  cohorte(velo, 'commune', [['22001', 20], ['22002', 10]]),
  cohorte(age, 'commune', [['22001', 40]]),
  cohorte(voiture, 'region', [['53', 60]]),
  cohorte(velo, 'region', [['53', 30]]),
]

const cahier: Territoire = atelierReferenceFixture.find((t) => t.territoire === '22001')!

/** Une sous-barre par son id, à partir de ses Cellules (Cahier par défaut). */
function barre(id: string, ...cells: Array<FigureBar['segments'][number]['cell']>): FigureBar {
  return { id, segments: cells.map((cell) => ({ cell, territory: { kind: 'cahier' } })) }
}

function barreRegionale(id: string, cell: FigureBar['segments'][number]['cell']): FigureBar {
  return { id, segments: [{ cell, territory: { kind: 'fixed', type: 'region', id: '53' } }] }
}

function groupe(id: string, ...barres: FigureBar[]): FigureBarGroup {
  return { id, barres }
}

function barsSpec(groupes: FigureBarGroup[], override: Partial<FigureBarsSpec> = {}): FigureBarsSpec {
  return {
    bars: groupes, orientation: 'colonnes', sort: 'manuel', percentScale: false,
    nameSource: 'cellule', ...override,
  }
}

function specDe(bars: FigureBarsSpec): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
    encodings: {}, display: displayedByDefault(), texts: {}, bars,
  }
}

function compose(spec: CahierFigureSpec) {
  const model = composeFigure({
    spec: resoudreSpecFigure(spec, LISTE_CONDITIONS_VIDE), reference: atelierReferenceFixture, cohorts, discovery, cahierTerritory: cahier,
  })
  expect(model.bars).toBeTruthy()
  return model.bars!
}

/** Les ids des sous-barres dessinées, créneau par créneau. */
function idsDessines(model: ReturnType<typeof compose>): string[][] {
  return model.groupes!.map((g) => g.barres.map((b) => b.id))
}

function docAvecBars(bars: unknown) {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: {
        id: 'f1',
        spec: {
          prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
          encodings: {}, display: displayedByDefault(), texts: {}, bars,
        },
      },
      content: [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureSubtitle', attrs: { auto: true } },
        { type: 'figureAxisX', attrs: { auto: true } },
        { type: 'figureAxisY', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
        { type: 'figureSource', attrs: { auto: true } },
      ],
    }],
  }
}

describe('tri des sous-barres dans chaque créneau (#1490)', () => {
  it('trie par total de sous-barre aux deux sens, nulls derniers, égalités dans l’ordre écrit', () => {
    // a = pile 50 + 20 = 70 ; b = 40 ; c = 50 ; d = absent ; e = 50 (égalité avec c, écrite après).
    const groupes = [groupe('g1',
      barre('a', voiture, velo),
      barre('b', age),
      barre('c', voiture),
      barre('d', inconnu),
      barre('e', voiture),
    )]
    const descendant = compose(specDe(barsSpec(groupes, { sortSousBarres: 'descendant' })))
    expect(descendant.groupes![0]!.barres.map((b) => b.total)).toEqual([70, 50, 50, 40, null])
    expect(idsDessines(descendant)).toEqual([['a', 'c', 'e', 'b', 'd']])

    const ascendant = compose(specDe(barsSpec(groupes, { sortSousBarres: 'ascendant' })))
    expect(ascendant.groupes![0]!.barres.map((b) => b.total)).toEqual([40, 50, 50, 70, null])
    expect(idsDessines(ascendant)).toEqual([['b', 'c', 'e', 'a', 'd']])

    const manuel = compose(specDe(barsSpec(groupes, { sortSousBarres: 'manuel' })))
    expect(idsDessines(manuel)).toEqual([['a', 'b', 'c', 'd', 'e']])
  })

  it('une sous-barre dont un segment manque a une clé nulle et passe en dernier — même si un segment a une valeur', () => {
    // a = pile voiture (50) + inconnu (absent) : total dessiné 50, clé de tri nulle.
    // b = voiture région 53 : 60.
    const groupes = [groupe('g1', barre('a', voiture, inconnu), barreRegionale('b', voiture))]
    const ascendant = compose(specDe(barsSpec(groupes, { sortSousBarres: 'ascendant' })))
    // Le total dessiné reste la somme des segments disponibles.
    const parId = new Map(ascendant.groupes![0]!.barres.map((b) => [b.id, b]))
    expect(parId.get('a')!.total).toBe(50)
    expect(parId.get('b')!.total).toBe(60)
    // Clé nulle => a en dernier (si la clé était 50, a précéderait b à l'ascendant).
    expect(idsDessines(ascendant)).toEqual([['b', 'a']])
    const descendant = compose(specDe(barsSpec(groupes, { sortSousBarres: 'descendant' })))
    expect(idsDessines(descendant)).toEqual([['b', 'a']])
  })
})

describe('tri des créneaux : clé = première sous-barre écrite (#1490)', () => {
  // g1 : écrite [y=20, z=40] (clé créneau 20, même si le tri interne dessine z en premier)
  // g2 : écrite [v=60, w=50] (clé 60)
  // g3 : écrite [r=30] (clé 30)
  const groupes = [
    groupe('g1', barre('y', velo), barre('z', age)),
    groupe('g2', barreRegionale('v', voiture), barre('w', voiture)),
    groupe('g3', barreRegionale('r', velo)),
  ]

  it('calcule la clé avant tout tri interne : le tri interne ne change pas l’ordre des créneaux', () => {
    // Créneaux décroissants : clés 60, 30, 20 => g2, g3, g1. Sous-barres décroissantes :
    // g1 dessinerait z (40) en premier ; si la clé lisait la première dessinée, g1
    // (40) passerait devant g3 (30) — ce n'est pas la loi.
    const model = compose(specDe(barsSpec(groupes, { sort: 'descendant', sortSousBarres: 'descendant' })))
    expect(model.groupes!.map((g) => g.id)).toEqual(['g2', 'g3', 'g1'])
    expect(idsDessines(model)).toEqual([['v', 'w'], ['r'], ['z', 'y']])

    // Miroir croissant : clés 20, 30, 60 => g1, g3, g2.
    const miroir = compose(specDe(barsSpec(groupes, { sort: 'ascendant', sortSousBarres: 'descendant' })))
    expect(miroir.groupes!.map((g) => g.id)).toEqual(['g1', 'g3', 'g2'])
    expect(idsDessines(miroir)).toEqual([['z', 'y'], ['r'], ['v', 'w']])
  })

  it('les niveaux sont indépendants : chaque tri ne régit que son niveau', () => {
    const cas = {
      crénaux: ['descendant', 'ascendant', 'manuel'] as const,
      sousBarres: ['ascendant', 'descendant', 'manuel'] as const,
    }
    const ordres = new Map<string, { groupes: string[]; sous: Record<string, string[]> }>()
    for (const sort of cas.crénaux) {
      for (const sortSousBarres of cas.sousBarres) {
        const model = compose(specDe(barsSpec(groupes, { sort, sortSousBarres })))
        ordres.set(`${sort}/${sortSousBarres}`, {
          groupes: model.groupes!.map((g) => g.id),
          sous: Object.fromEntries(model.groupes!.map((g) => [g.id, g.barres.map((b) => b.id)])),
        })
      }
    }
    // Changer le tri des sous-barres ne bouge jamais l'ordre des créneaux.
    for (const sort of cas.crénaux) {
      const attendus = ordres.get(`${sort}/manuel`)!.groupes
      for (const sortSousBarres of cas.sousBarres) {
        expect(ordres.get(`${sort}/${sortSousBarres}`)!.groupes).toEqual(attendus)
      }
    }
    // Changer le tri des créneaux ne bouge jamais l'ordre interne des sous-barres.
    for (const sortSousBarres of cas.sousBarres) {
      const attendus = ordres.get(`manuel/${sortSousBarres}`)!.sous
      for (const sort of cas.crénaux) {
        expect(ordres.get(`${sort}/${sortSousBarres}`)!.sous).toEqual(attendus)
      }
    }
    expect(ordres.get('manuel/manuel')).toEqual({
      groupes: ['g1', 'g2', 'g3'],
      sous: { g1: ['y', 'z'], g2: ['v', 'w'], g3: ['r'] },
    })
    expect(ordres.get('descendant/ascendant')).toEqual({
      groupes: ['g2', 'g3', 'g1'],
      sous: { g1: ['y', 'z'], g2: ['w', 'v'], g3: ['r'] },
    })
    expect(ordres.get('descendant/descendant')).toEqual({
      groupes: ['g2', 'g3', 'g1'],
      sous: { g1: ['z', 'y'], g2: ['v', 'w'], g3: ['r'] },
    })
  })

  it('égalités de clé entre créneaux : l’ordre écrit est conservé aux deux sens', () => {
    const egalite = [
      groupe('g1', barre('a', voiture)),
      groupe('g2', barre('b', voiture)),
      groupe('g3', barre('c', age)),
    ]
    const descendant = compose(specDe(barsSpec(egalite, { sort: 'descendant' })))
    expect(descendant.groupes!.map((g) => g.id)).toEqual(['g1', 'g2', 'g3'])
    const ascendant = compose(specDe(barsSpec(egalite, { sort: 'ascendant' })))
    expect(ascendant.groupes!.map((g) => g.id)).toEqual(['g3', 'g1', 'g2'])
  })
})

describe('glisser dans la toile : bascule le seul niveau concerné (#1490)', () => {
  function specGlisser(sortSousBarres: FigureBarsSpec['sortSousBarres'] = 'ascendant'): FigureBarsSpec {
    return barsSpec([
      groupe('g1', barre('a', velo), barre('b', age)),
      groupe('g2', barre('c', voiture)),
    ], { sort: 'descendant', sortSousBarres })
  }

  it('glisser une sous-barre au centre : tri des sous-barres en manuel, tri des créneaux conservé', () => {
    const spec = specGlisser('ascendant')
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g1', barreCibleId: 'b', zone: 'centre', cote: 'apres',
      ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(next.sortSousBarres).toBe('manuel')
    expect(next.sort).toBe('descendant')
    expect(next.bars[0]!.barres.map((b) => b.id)).toEqual(['b', 'a'])
  })

  it('glisser une sous-barre dans un autre créneau : tri des sous-barres en manuel seulement', () => {
    const spec = specGlisser('ascendant')
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g2', barreCibleId: 'c', zone: 'centre', cote: null,
      ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(next.sortSousBarres).toBe('manuel')
    expect(next.sort).toBe('descendant')
    expect(next.bars.map((g) => g.barres.map((b) => b.id))).toEqual([['b'], ['c', 'a']])
  })

  it('glisser au bord d’un créneau : tri des créneaux en manuel, tri des sous-barres conservé', () => {
    const spec = specGlisser('ascendant')
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g2', barreCibleId: 'c', zone: 'apres', cote: null,
      ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(next.sort).toBe('manuel')
    expect(next.sortSousBarres).toBe('ascendant')
    expect(next.bars.map((g) => g.barres.map((b) => b.id))).toEqual([['b'], ['c'], ['a']])
  })

  it('glisser hors figure : tri des créneaux en manuel, tri des sous-barres conservé', () => {
    const spec = specGlisser('ascendant')
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: null, barreCibleId: null, zone: 'hors-apres', cote: null,
      ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(next.sort).toBe('manuel')
    expect(next.sortSousBarres).toBe('ascendant')
  })

  it('glisser depuis l’ordre dessiné des sous-barres : le geste part du dessin et bascule le tri interne en manuel', () => {
    // Écriture : g1 [b=40, a=20]. Tri interne ascendant : dessin [a=20, b=40].
    // On glisse a (dessinée première) après b : dessin [b, a].
    const spec = barsSpec([groupe('g1', barre('b', age), barre('a', velo))], {
      sort: 'manuel', sortSousBarres: 'ascendant',
    })
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g1', barreCibleId: 'b', zone: 'centre', cote: 'apres',
      ordreDessineGroupes: ['g1'], ordreDessineBarres: ['a', 'b'],
    })
    expect(next.sortSousBarres).toBe('manuel')
    expect(next.sort).toBe('manuel')
    expect(next.bars[0]!.barres.map((b) => b.id)).toEqual(['b', 'a'])
    // Un dépôt sans effet sur l'ordre dessiné rend la spec telle quelle (tri conservé).
    const noop = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g1', barreCibleId: 'a', zone: 'centre', cote: null,
      ordreDessineGroupes: ['g1'], ordreDessineBarres: ['a', 'b'],
    })
    expect(noop).toBe(spec)
  })

  it('si le niveau concerné est déjà en manuel, l’autre tri reste intact', () => {
    const spec = barsSpec([
      groupe('g1', barre('a', velo), barre('b', age)),
      groupe('g2', barre('c', voiture)),
    ], { sort: 'ascendant', sortSousBarres: 'descendant' })
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g1', barreCibleId: 'b', zone: 'centre', cote: 'apres',
      ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(next.sort).toBe('ascendant')
    expect(next.sortSousBarres).toBe('manuel')
  })
})

describe('contrôles de tri dans l’onglet Barres (#1490)', () => {
  function monterCanvas(spec: FigureBarsSpec) {
    return mount(BarresCanvas, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        spec, modele: null, reference: atelierReferenceFixture, cahier,
        unite: '%', loading: false, cible: { kind: 'nouvelle' } as const,
      },
    })
  }

  it('porte deux contrôles segmentés à icônes dans l’en-tête de la toile, nommés, reflétant les deux tris de la spec', () => {
    const spec = barsSpec([groupe('g1', barre('a', velo), barre('b', age))], { sort: 'descendant' })
    delete spec.sortSousBarres
    const w = monterCanvas(spec)
    const creneaux = w.find('[aria-label="Inter-groupe"]')
    const sousBarres = w.find('[aria-label="Intra-groupe"]')
    expect(creneaux.exists()).toBe(true)
    expect(sousBarres.exists()).toBe(true)
    expect(creneaux.findAll('button')).toHaveLength(3)
    expect(sousBarres.findAll('button')).toHaveLength(3)
    // Les deux groupes vivent dans la rangée d'en-tête, aux côtés de l'orientation ; plus aucun bandeau dédié.
    expect(w.find('[data-tris-barres]').exists()).toBe(false)
    expect(w.findAll('.barres-canvas__entete [data-orientation-barres]')).toHaveLength(2)
    expect(w.findAll('.barres-canvas__entete [data-tri-creneaux]')).toHaveLength(3)
    expect(w.findAll('.barres-canvas__entete [data-tri-sous-barres]')).toHaveLength(3)
    // Libellés courts visibles par niveau ; les boutons sont des icônes (pas de texte).
    expect(w.text()).toContain('Inter-groupe')
    expect(w.text()).toContain('Intra-groupe')
    const descendant = w.find('[data-tri-creneaux="descendant"]')
    expect(descendant.text()).toBe('')
    expect(descendant.find('svg').exists()).toBe(true)
    expect(descendant.attributes('aria-label')).toBe('Inter-groupe : Décroissant')
    expect(descendant.attributes('title')).toBe('Trier par valeur — Inter-groupe : Décroissant')
    expect(descendant.attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-tri-creneaux="manuel"]').attributes('aria-pressed')).toBe('false')
    // Un ancien document (sans sortSousBarres) affiche le tri des sous-barres en manuel.
    expect(w.find('[data-tri-sous-barres="manuel"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-tri-sous-barres="descendant"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-tri-sous-barres="manuel"]').attributes('aria-label')).toBe('Intra-groupe : Ordre manuel')
    expect(w.find('[data-tri-sous-barres="manuel"]').attributes('title')).toBe('Trier par valeur — Intra-groupe : Ordre manuel')
    w.unmount()
  })

  it('chaque contrôle n’émet que son propre tri', async () => {
    const spec = barsSpec([groupe('g1', barre('a', velo), barre('b', age))], {
      sort: 'descendant', sortSousBarres: 'ascendant',
    })
    const w = monterCanvas(spec)
    await w.find('[data-tri-creneaux="ascendant"]').trigger('click')
    expect(w.emitted('update:spec')![0]).toEqual([{ ...spec, sort: 'ascendant' }])
    await w.find('[data-tri-sous-barres="descendant"]').trigger('click')
    expect(w.emitted('update:spec')![1]).toEqual([{ ...spec, sortSousBarres: 'descendant' }])
    w.unmount()
  })

  it('cliquer le tri déjà actif n’émet rien', async () => {
    const spec = barsSpec([groupe('g1', barre('a', velo))], { sort: 'manuel' })
    delete spec.sortSousBarres
    const w = monterCanvas(spec)
    await w.find('[data-tri-creneaux="manuel"]').trigger('click')
    await w.find('[data-tri-sous-barres="manuel"]').trigger('click')
    expect(w.emitted('update:spec')).toBeUndefined()
    w.unmount()
  })
})

describe('migration des anciens documents (#1490)', () => {
  // Clés des créneaux (première sous-barre écrite) : g1 = 20, g2 = 60, g3 = 30.
  // L'ordre écrit des groupes [g1, g2, g3] diffère donc des trois ordres triés :
  // manuel [g1, g2, g3], descendant [g2, g3, g1], ascendant [g1, g3, g2].
  const groupes = [
    groupe('g1', barre('a', velo), barre('b', age)),
    groupe('g2', barreRegionale('c', voiture), barre('d', voiture)),
    groupe('g3', barreRegionale('e', velo), barre('f', age)),
  ]

  it('un ancien document (un seul sort) garde ses créneaux triés et ses sous-barres en ordre écrit', () => {
    const attendus: Record<FigureBarsSpec['sort'], { groupes: string[]; sous: string[][] }> = {
      manuel: { groupes: ['g1', 'g2', 'g3'], sous: [['a', 'b'], ['c', 'd'], ['e', 'f']] },
      descendant: { groupes: ['g2', 'g3', 'g1'], sous: [['c', 'd'], ['e', 'f'], ['a', 'b']] },
      ascendant: { groupes: ['g1', 'g3', 'g2'], sous: [['a', 'b'], ['e', 'f'], ['c', 'd']] },
    }
    // Les trois ordres de créneaux attendus sont distincts : chaque tri est discriminant.
    expect(new Set(Object.values(attendus).map((attendu) => attendu.groupes.join('|'))).size).toBe(3)
    for (const sort of ['manuel', 'descendant', 'ascendant'] as const) {
      const ancien = barsSpec(groupes, { sort })
      delete ancien.sortSousBarres
      const model = compose(specDe(ancien))
      expect(model.groupes!.map((g) => g.id)).toEqual(attendus[sort].groupes)
      expect(idsDessines(model)).toEqual(attendus[sort].sous)
      // Rendu identique à la migration explicite : sous-barres en manuel.
      const migre = compose(specDe({ ...ancien, sortSousBarres: 'manuel' }))
      expect(model).toEqual(migre)
    }
  })

  it('normaliserPartBarres matérialise le tri des sous-barres en manuel sans toucher au tri des créneaux', () => {
    const ancien = barsSpec(groupes, { sort: 'descendant' })
    delete ancien.sortSousBarres
    const migre = normaliserPartBarres(ancien)
    expect(migre.sort).toBe('descendant')
    expect(migre.sortSousBarres).toBe('manuel')
    expect(normaliserPartBarres(migre)).toEqual(migre)
    expect(barresVides().sortSousBarres).toBe('manuel')
  })

  it('le schéma accepte les deux tris et refuse un tri de sous-barres inconnu', () => {
    const base = barsSpec(groupes, { sort: 'descendant', sortSousBarres: 'ascendant' })
    expect(documentInvalidPath(docAvecBars(base))).toBeNull()
    const ancien = barsSpec(groupes, { sort: 'ascendant' })
    delete ancien.sortSousBarres
    expect(documentInvalidPath(docAvecBars(ancien))).toBeNull()
    expect(documentInvalidPath(docAvecBars({ ...base, sortSousBarres: 'aleatoire' }))).toContain('figure.bars.sortSousBarres')
  })
})
