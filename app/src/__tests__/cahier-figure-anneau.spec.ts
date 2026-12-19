/**
 * L'Anneau (#1575) : un anneau est une liste ordonnée de parts (le segment
 * partagé des Barres), chacune lue par l'unique évaluation de segment. Tour
 * complet par anneau (somme, 100 %, tout un indicateur, nombre), échelle
 * chacun le sien / commun, dépassement et absences honnêtes, couleur par la
 * loi unique et tri des parts.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { composeFigure } from '../cahier/figure/grammar'
import { figurePourPrereglage } from '../cahier/figure/prereglages'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import type { CahierFigureSpec } from '../cahier/figure/types'
import type {
  FigureAnneauGroupe, FigureAnneauPart, FigureAnneauRing, FigureAnneauSpec, FigureAnneauTourComplet,
} from '../cahier/figure/anneau/types'
import {
  ajouterAnneauParts, anneauVide, anneauxPlats, appliquerFiltrePartsAnneau, clePartAnneau, coherencerEchelleAnneau,
  definirAlphaPart, definirEchelleAnneau, definirLibelleGroupeAnneau, definirTerritoirePart,
  definirTourComplet, definirTriAnneau, retirerPartAnneau, unitesPartageesAnneau, uniteEffectiveAnneau,
} from '../cahier/figure/anneau/brouillon'
import { normaliserPartieAnneau } from '../cahier/figure/anneau/persistance'
import { FIGURE_ANNEAU_TOUR_NUL_TEXT } from '../cahier/content'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const cellA = { resource: 'part_a', coordinates: { mode: 'a' } }
const cellB = { resource: 'part_b', coordinates: { mode: 'b' } }
const cellC = { resource: 'part_c', coordinates: { mode: 'c' } }
const cellTotal = { resource: 'total', coordinates: {} }
const cellVar = { resource: 'variable', coordinates: {} }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'part_a', label: 'Produit A', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'a', label: 'A', unit: '%' }] }], default_point: { mode: 'a' } },
  },
  {
    resource_id: 'part_b', label: 'Produit B', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'b', label: 'B', unit: '%' }] }], default_point: { mode: 'b' } },
  },
  {
    resource_id: 'part_c', label: 'Âge moyen', unit: 'ans', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'c', label: 'C', unit: 'ans' }] }], default_point: { mode: 'c' } },
  },
  {
    resource_id: 'total', label: 'Total du parc', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'variable', label: 'Variable de couleur', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
] as unknown as FigureDiscoveryResource[]

function cohorte(
  cell: { resource: string; coordinates: Record<string, string> },
  level: string,
  rows: Array<[string, number | null]>,
): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`,
    cell,
    level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territoire, value]) => ({
      territory: territoire,
      type: level,
      nom: territoire,
      value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
    })),
  } as unknown as AdmittedCohort
}

const cohorts: AdmittedCohort[] = [
  cohorte(cellA, 'commune', [['22001', 50], ['22002', 30]]),
  cohorte(cellA, 'departement', [['22', 40]]),
  cohorte(cellA, 'region', [['53', 60]]),
  cohorte(cellB, 'commune', [['22001', 50], ['22002', 70]]),
  cohorte(cellB, 'departement', [['22', 60]]),
  cohorte(cellB, 'region', [['53', 40]]),
  cohorte(cellC, 'commune', [['22001', 10]]),
  cohorte(cellTotal, 'commune', [['22001', 200]]),
  cohorte(cellVar, 'commune', [['22001', 42]]),
  cohorte(cellVar, 'departement', [['22', 84]]),
]

const cahier: Territoire = atelierReferenceFixture.find((t) => t.territoire === '22001')!

function part(
  cell: FigureAnneauPart['cell'],
  territory: FigureAnneauPart['territory'] = { kind: 'cahier' },
  extra: Partial<FigureAnneauPart> = {},
): FigureAnneauPart {
  return { cell, territory, ...extra }
}

function ring(
  parts: FigureAnneauPart[],
  tourComplet: FigureAnneauTourComplet = { kind: 'somme' },
  id?: string,
): FigureAnneauRing {
  return { ...(id ? { id } : {}), parts, tourComplet }
}

function groupe(rings: FigureAnneauRing[], id?: string, libelle?: string): FigureAnneauGroupe {
  return { ...(id ? { id } : {}), ...(libelle ? { libelle } : {}), rings }
}

function anneau(
  rings: FigureAnneauRing[],
  overrides: Partial<FigureAnneauSpec> = {},
): FigureAnneauSpec {
  return {
    groupes: rings.length ? [groupe(rings)] : [],
    echelle: 'chacun-le-sien', tri: 'manuel', ...overrides,
  }
}

function ring0(an: FigureAnneauSpec): FigureAnneauRing {
  return anneauxPlats(an)[0]!.anneau
}

function spec(
  specAnneau: FigureAnneauSpec,
  overrides: Partial<CahierFigureSpec> = {},
): CahierFigureSpec {
  return {
    ...figurePourPrereglage('anneau', 'commune')!,
    anneau: specAnneau,
    ...overrides,
  }
}

function compose(specValue: CahierFigureSpec, options: { cahierTerritory?: Territoire | null } = {}) {
  return composeFigure({
    spec: specValue,
    reference: atelierReferenceFixture,
    cohorts,
    discovery,
    cahierTerritory: options.cahierTerritory === undefined ? cahier : options.cahierTerritory,
  })
}

describe('Anneau — tour complet par somme et parts', () => {
  it('somme par défaut : les parts remplissent le tour, la part de chacune est sa fraction', () => {
    const modele = compose(spec(anneau([ring([part(cellA), part(cellB)], { kind: 'somme' }, 'a1')])))
    const ringModele = modele.anneau!.rings[0]!
    expect(ringModele.drawn).toBe(true)
    expect(ringModele.reason).toBeNull()
    expect(ringModele.tourComplet).toBe(100)
    expect(ringModele.parts.map((p) => p.value)).toEqual([50, 50])
    expect(ringModele.parts.map((p) => p.fraction)).toEqual([0.5, 0.5])
    expect(ringModele.parts.map((p) => p.share)).toEqual([50, 50])
    expect(ringModele.remainder).toBe(0)
    expect(ringModele.unit).toBe('%')
    expect(modele.anneau!.unit).toBe('%')
  })

  it('un anneau de comparaison partage la clé de part et la couleur avec le premier (source par indicateur)', () => {
    const an = anneau([
      ring([part(cellA, { kind: 'cahier' }), part(cellB, { kind: 'cahier' })], { kind: 'somme' }, 'r1'),
      ring([
        part(cellA, { kind: 'fixed', type: 'departement', id: '22' }, { alpha: 45 }),
        part(cellB, { kind: 'fixed', type: 'departement', id: '22' }, { alpha: 45 }),
      ], { kind: 'somme' }, 'r2'),
    ])
    const modele = compose(spec(an))
    const [r1, r2] = modele.anneau!.rings
    expect(r1!.label).toBe('Commune A')
    expect(r2!.label).toBe('Département 22')
    expect(r2!.parts.map((p) => p.key)).toEqual(r1!.parts.map((p) => p.key))
    // Même clé de part (cellule) = même couleur de base ; l'alpha éclaircit l'extérieur.
    const a1 = r1!.parts[0]!
    const a2 = r2!.parts[0]!
    expect(a2.key).toBe(a1.key)
    expect(a2.fill).toContain('color-mix')
    expect(a2.fill).toContain('45%')
    expect(a1.fill).not.toContain('color-mix')
    expect(r2!.parts[1]!.fill).toContain('45%')
  })

  it('une part à rattachement générateur se déploie en une part par membre retenu (jamais deux lectures)', () => {
    const an = anneau([ring([
      part(cellA, { kind: 'generator', source: { kind: 'fixed', type: 'departement', id: '22' }, level: 'commune' }),
    ], { kind: 'somme' }, 'r1')])
    const modele = compose(spec(an))
    const r = modele.anneau!.rings[0]!
    expect(r.drawn).toBe(true)
    expect(r.parts.map((p) => p.value)).toEqual([50, 30])
    expect(r.parts.map((p) => p.fraction)).toEqual([0.625, 0.375])
    expect(new Set(r.parts.map((p) => p.occurrenceKey)).size).toBe(2)
    expect(r.parts.every((p) => p.sourceKey === 'r1::0')).toBe(true)
    expect(r.parts.map((p) => p.occurrenceKey)).toEqual(['r1::0#22001', 'r1::0#22002'])
  })

  it('100 % : seulement un tour de 100, les parts connues remplissent leur part et le reste est une piste', () => {
    const modele = compose(spec(anneau([ring([part(cellA, { kind: 'cahier' })], { kind: 'pour-cent' }, 'r1')])))
    const r = modele.anneau!.rings[0]!
    expect(r.drawn).toBe(true)
    expect(r.tourComplet).toBe(100)
    expect(r.parts[0]!.fraction).toBe(0.5)
    expect(r.remainder).toBe(0.5)
    expect(r.remainderInclutAbsence).toBe(false)
  })

  it('un nombre écrit fixe le tour complet', () => {
    const modele = compose(spec(anneau([ring([part(cellA), part(cellB)], { kind: 'nombre', valeur: 400 }, 'r1')])))
    const r = modele.anneau!.rings[0]!
    expect(r.tourComplet).toBe(400)
    expect(r.parts.map((p) => p.fraction)).toEqual([0.125, 0.125])
    expect(r.remainder).toBe(0.75)
  })

  it('un tout (Cellule entière) fixe le tour complet et se lit à son propre territoire', () => {
    const modele = compose(spec(anneau([
      ring([part(cellA), part(cellB)], {
        kind: 'cellule', cell: cellTotal, territory: { kind: 'cahier' },
      }, 'r1'),
    ])))
    const r = modele.anneau!.rings[0]!
    expect(r.drawn).toBe(true)
    expect(r.tourComplet).toBe(200)
    expect(r.parts.map((p) => p.fraction)).toEqual([0.25, 0.25])
    expect(r.remainder).toBe(0.5)
  })

  it('un tout sans valeur : l’anneau n’est pas dessiné et la raison est montrée ; les autres anneaux restent', () => {
    const modele = compose(spec(anneau([
      ring([part(cellA)], { kind: 'cellule', cell: cellTotal, territory: { kind: 'fixed', type: 'commune', id: '29002' } }, 'r1'),
      ring([part(cellA)], { kind: 'somme' }, 'r2'),
    ])))
    const [r1, r2] = modele.anneau!.rings
    expect(r1!.drawn).toBe(false)
    expect(r1!.reason).toContain('Total indisponible')
    expect(r1!.reason).toContain('Total du parc')
    expect(r2!.drawn).toBe(true)
  })
})

describe('Anneau — dépassement et absences honnêtes', () => {
  it('des parts qui dépassent le tour complet : l’anneau n’est pas dessiné, la raison donne somme et total', () => {
    const modele = compose(spec(anneau([
      ring([part(cellA), part(cellB)], { kind: 'nombre', valeur: 80 }, 'r1'),
      ring([part(cellA)], { kind: 'somme' }, 'r2'),
    ])))
    const [r1, r2] = modele.anneau!.rings
    expect(r1!.drawn).toBe(false)
    expect(r1!.reason).toBe('La somme des parts (100) dépasse le total (80)')
    expect(r1!.parts.every((p) => p.fraction === null)).toBe(true)
    expect(r2!.drawn).toBe(true)
  })

  it('une part sans valeur en mode somme : l’anneau n’est pas dessiné, la part est nommée avec sa raison', () => {
    // 29001 n’a pas de ligne dans la cohorte : absence de donnée, jamais zéro.
    const modele = compose(spec(anneau([
      ring([part(cellA), part(cellB, { kind: 'fixed', type: 'commune', id: '29001' })], { kind: 'somme' }, 'r1'),
      ring([part(cellA)], { kind: 'somme' }, 'r2'),
    ])))
    const [r1, r2] = modele.anneau!.rings
    expect(r1!.drawn).toBe(false)
    expect(r1!.reason).toContain('Part sans valeur')
    expect(r1!.reason).toContain('Produit B')
    expect(r2!.drawn).toBe(true)
  })

  it('une part sans valeur contre un tour fixe : les parts connues sont dessinées, l’absente nommée jamais dimensionnée, reste incluant l’absence', () => {
    const modele = compose(spec(anneau([
      ring([part(cellA), part(cellB, { kind: 'fixed', type: 'commune', id: '29001' })], { kind: 'nombre', valeur: 200 }, 'r1'),
    ])))
    const r = modele.anneau!.rings[0]!
    expect(r.drawn).toBe(true)
    expect(r.reason).toBeNull()
    const connue = r.parts.find((p) => p.key === cellKey(cellA))!
    const absente = r.parts.find((p) => p.key === cellKey(cellB))!
    expect(connue.fraction).toBe(0.25)
    expect(absente.fraction).toBeNull()
    expect(absente.share).toBeNull()
    expect(absente.missing).toBe(true)
    expect(r.missingPartLabels.some((label) => label.includes('Produit B'))).toBe(true)
    expect(r.remainderInclutAbsence).toBe(true)
    expect(r.remainder).toBeCloseTo(0.75)
    expect(modele.anneau!.legend.some((e) => e.missing && e.label.includes('Produit B'))).toBe(true)
  })

  it('en échelle commune, un tour fixe dessine les parts connues et nomme l’absence ; une somme incomplète n’est pas dessinée', () => {
    const modele = compose(spec(anneau([
      ring([part(cellA), part(cellB, { kind: 'fixed', type: 'commune', id: '29001' })], { kind: 'nombre', valeur: 200 }, 'r1'),
      ring([part(cellA)], { kind: 'nombre', valeur: 100 }, 'r2'),
    ], { echelle: 'commun' })))
    const [r1, r2] = modele.anneau!.rings
    expect(r1!.drawn).toBe(true)
    expect(r1!.parts.find((p) => p.value === null)!.missing).toBe(true)
    expect(r1!.missingPartLabels.some((label) => label.includes('Produit B'))).toBe(true)
    expect(r1!.remainderInclutAbsence).toBe(true)
    expect(r2!.drawn).toBe(true)
    expect(modele.anneau!.tourCommun).toBe(200)

    const incomplet = compose(spec(anneau([
      ring([part(cellA), part(cellB, { kind: 'fixed', type: 'commune', id: '29001' })], { kind: 'somme' }, 'r1'),
      ring([part(cellA)], { kind: 'nombre', valeur: 200 }, 'r2'),
    ], { echelle: 'commun' })))
    const [s1, s2] = incomplet.anneau!.rings
    expect(s1!.drawn).toBe(false)
    expect(s1!.reason).toContain('Part sans valeur')
    expect(s2!.drawn).toBe(true)
  })
})

describe('Anneau — échelle chacun le sien / commun', () => {
  it('chacun le sien : chaque anneau a son propre tour complet', () => {
    const modele = compose(spec(anneau([
      ring([part(cellA), part(cellB)], { kind: 'somme' }, 'r1'),
      ring([part(cellA), part(cellB)], { kind: 'nombre', valeur: 200 }, 'r2'),
    ])))
    expect(modele.anneau!.tourCommun).toBeNull()
    expect(modele.anneau!.rings.map((r) => r.tourComplet)).toEqual([100, 200])
  })

  it('commun : tous les anneaux se lisent contre le plus grand tour complet', () => {
    const modele = compose(spec(anneau([
      ring([part(cellA), part(cellB)], { kind: 'somme' }, 'r1'),
      ring([part(cellA), part(cellB)], { kind: 'nombre', valeur: 200 }, 'r2'),
    ], { echelle: 'commun' })))
    expect(modele.anneau!.tourCommun).toBe(200)
    expect(modele.anneau!.rings.map((r) => r.tourComplet)).toEqual([200, 200])
    expect(modele.anneau!.rings[0]!.parts[0]!.fraction).toBe(0.25)
    expect(modele.anneau!.rings[1]!.parts[0]!.fraction).toBe(0.25)
  })

  it('commun n’est offert que quand les anneaux partagent une unité', () => {
    const partage = anneau([ring([part(cellA)]), ring([part(cellB)])])
    expect(unitesPartageesAnneau(partage, discovery)).toEqual({ partage: true, unite: '%' })
    const mixte = anneau([ring([part(cellA)]), ring([part(cellC)])])
    expect(unitesPartageesAnneau(mixte, discovery).partage).toBe(false)
    expect(unitesPartageesAnneau(anneauVide(), discovery).partage).toBe(false)
  })

  it('en commun, la figure est verrouillée sur une seule unité', () => {
    const an = anneau([ring([part(cellA)]), ring([part(cellB)])], { echelle: 'commun' })
    expect(uniteEffectiveAnneau(an, { kind: 'nouvelle' }, discovery)).toBe('%')
    expect(uniteEffectiveAnneau(an, { kind: 'anneau', anneauId: 'anneau-2' }, discovery)).toBe('%')
    const chacun = anneau([ring([part(cellA)]), ring([part(cellB)])], { echelle: 'chacun-le-sien' })
    expect(uniteEffectiveAnneau(chacun, { kind: 'nouvelle' }, discovery)).toBeNull()
  })

  it('chaque anneau a son unité : la première part d’un anneau verrouille son unité', () => {
    const an = anneau([ring([part(cellA)], { kind: 'somme' }, 'r1'), ring([part(cellC)], { kind: 'somme' }, 'r2')])
    expect(uniteEffectiveAnneau(an, { kind: 'anneau', anneauId: 'r1' }, discovery)).toBe('%')
    expect(uniteEffectiveAnneau(an, { kind: 'anneau', anneauId: 'r2' }, discovery)).toBe('ans')
  })
})

describe('Anneau — couleur par la loi unique des Barres', () => {
  it('source par territoire : une couleur par territoire, partagée entre anneaux', () => {
    const an = anneau([
      ring([part(cellA, { kind: 'cahier' }), part(cellB, { kind: 'fixed', type: 'commune', id: '22002' })], { kind: 'somme' }, 'r1'),
      ring([part(cellA, { kind: 'fixed', type: 'commune', id: '22001' })], { kind: 'somme' }, 'r2'),
    ])
    const modele = compose(spec(an, { encodings: { colour: { kind: 'source', par: 'territoire' } } }))
    const [r1, r2] = modele.anneau!.rings
    expect(r1!.parts[0]!.fill).toBe(r2!.parts[0]!.fill)
    expect(r1!.parts[0]!.fill).not.toBe(r1!.parts[1]!.fill)
    expect(modele.anneau!.legend.some((e) => e.categoryKey === '22001')).toBe(true)
    expect(modele.anneau!.colourSource).toBe('territoire')
  })

  it('source par indicateur : une couleur par Cellule, partagée entre anneaux et distinguée par l’alpha', () => {
    const an = anneau([
      ring([part(cellA), part(cellB)], { kind: 'somme' }, 'r1'),
      ring([part(cellA, { kind: 'cahier' }, { alpha: 45 })], { kind: 'somme' }, 'r2'),
    ])
    const modele = compose(spec(an, { encodings: { colour: { kind: 'source', par: 'cellule' } } }))
    const [r1, r2] = modele.anneau!.rings
    expect(r1!.parts[0]!.fill).not.toBe(r1!.parts[1]!.fill)
    expect(r2!.parts[0]!.fill).toContain('color-mix')
    expect(modele.anneau!.legend.some((e) => e.alpha === 45)).toBe(true)
  })

  it('variable de Couleur : la loi unique évalue la Couleur par part à son territoire', () => {
    const an = anneau([
      ring([part(cellA, { kind: 'cahier' })], { kind: 'somme' }, 'r1'),
      ring([part(cellA, { kind: 'fixed', type: 'departement', id: '22' })], { kind: 'somme' }, 'r2'),
    ])
    const modele = compose(spec(an, { encodings: { colour: cellVar } }))
    expect(modele.colourLegend).toBeDefined()
    expect(modele.anneau!.colourSource).toBeNull()
    expect(modele.anneau!.legend).toEqual([])
  })
})

describe('Anneau — invariants de tour complet et d’échelle (revue 2)', () => {
  it('un tour complet nul donne une raison explicite : l’anneau n’est jamais écarté en silence', () => {
    // Cohorte dont toutes les valeurs sont zéro : somme des parts = 0.
    const zeroCohorts: AdmittedCohort[] = [
      cohorte(cellA, 'commune', [['22001', 0]]),
    ]
    const modele = composeFigure({
      spec: spec(anneau([ring([part(cellA)], { kind: 'somme' }, 'r1')])),
      reference: atelierReferenceFixture,
      cohorts: zeroCohorts,
      discovery,
      cahierTerritory: cahier,
    })
    const r = modele.anneau!.rings[0]!
    expect(r.drawn).toBe(false)
    expect(r.reason).toBe(FIGURE_ANNEAU_TOUR_NUL_TEXT)
    expect(modele.nonTracees.rows.some((row) => row.reasons.includes(FIGURE_ANNEAU_TOUR_NUL_TEXT))).toBe(true)
  })

  it('100 % sur une unité non en pourcentage : traité honnêtement comme la somme des parts, jamais un 100 inventé', () => {
    const modele = compose(spec(anneau([ring([part(cellC)], { kind: 'pour-cent' }, 'r1')])))
    const r = modele.anneau!.rings[0]!
    expect(r.unit).toBe('ans')
    expect(r.tourComplet).toBe(10)
    expect(r.parts[0]!.fraction).toBe(1)
    expect(r.drawn).toBe(true)

    // L'opération refuse d'écrire un « 100 % » sur une unité non en pourcentage.
    const ans = anneau([ring([part(cellC)], { kind: 'somme' }, 'r1')])
    expect(definirTourComplet(ans, 'r1', { kind: 'pour-cent' }, discovery).groupes[0]!.rings[0]!.tourComplet)
      .toEqual({ kind: 'somme' })
    // Et la normalisation de persistance d'un stock obsolète le ramène à la somme.
    const stocke = spec(anneau([ring([part(cellC)], { kind: 'pour-cent' }, 'r1')]))
    expect(normaliserPartieAnneau(stocke, discovery).anneau!.groupes[0]!.rings[0]!.tourComplet).toEqual({ kind: 'somme' })
    // Tandis qu'un « 100 % » sur une unité en pourcentage reste écrit tel quel.
    const pourcent = anneau([ring([part(cellA)], { kind: 'pour-cent' }, 'r1')])
    expect(definirTourComplet(pourcent, 'r1', { kind: 'pour-cent' }, discovery).groupes[0]!.rings[0]!.tourComplet)
      .toEqual({ kind: 'pour-cent' })
  })

  it('échelle commun : jamais de repli silencieux alors que la figure est rapportée commun', () => {
    const mixte = anneau([ring([part(cellA)], { kind: 'somme' }, 'r1'), ring([part(cellC)], { kind: 'somme' }, 'r2')])
    // L'opération refuse l'échelle commune sur des unités mélangées.
    expect(definirEchelleAnneau(mixte, 'commun', discovery).echelle).toBe('chacun-le-sien')
    // Une échelle commune stockée par un ancien état est éteinte par cohérence ou par la persistance.
    const stockée = { ...mixte, echelle: 'commun' as const }
    expect(coherencerEchelleAnneau(stockée, discovery).echelle).toBe('chacun-le-sien')
    expect(normaliserPartieAnneau(spec(stockée), discovery).anneau!.echelle).toBe('chacun-le-sien')
    // Une échelle commune valide reste commune tant que toutes les parts partagent leur unité.
    const commun = anneau([
      ring([part(cellA, { kind: 'cahier' })], { kind: 'somme' }, 'r1'),
      ring([part(cellB, { kind: 'cahier' })], { kind: 'somme' }, 'r2'),
    ], { echelle: 'commun' })
    expect(commun.echelle).toBe('commun')
    // L'ajout d'une part d'une autre unité éteint l'échelle commune (jamais un repli silencieux).
    const ajoute = ajouterAnneauParts(commun, { kind: 'anneau', anneauId: 'r2' }, [part(cellC)], discovery)
    expect(ajoute.echelle).toBe('chacun-le-sien')
    // Et le modèle ne rapporte jamais « commun » sur une échelle commune incohérente.
    expect(compose(spec(stockée)).anneau!.echelle).toBe('chacun-le-sien')
  })
})

describe('Anneau — ordre, disposition, opérations et filtre', () => {
  it('tri écrit, descendant, ascendant ; absents toujours en dernier', () => {
    const parts = [part(cellA), part(cellB), part(cellC)]
    const base = anneau([ring(parts, { kind: 'somme' }, 'r1')])
    const ordre = (tri: FigureAnneauSpec['tri']) => compose(spec({ ...base, tri })).anneau!.rings[0]!.parts.map((p) => p.value)
    expect(ordre('manuel')).toEqual([50, 50, 10])
    expect(ordre('descendant')).toEqual([50, 50, 10])
    expect(ordre('ascendant')).toEqual([10, 50, 50])
    const avecAbsente = anneau([ring([
      part(cellA), part(cellB, { kind: 'fixed', type: 'commune', id: '29001' }), part(cellC),
    ], { kind: 'nombre', valeur: 100 }, 'r1')])
    expect(compose(spec({ ...avecAbsente, tri: 'descendant' })).anneau!.rings[0]!.parts.map((p) => p.value))
      .toEqual([50, 10, null])
    expect(compose(spec({ ...avecAbsente, tri: 'ascendant' })).anneau!.rings[0]!.parts.map((p) => p.value))
      .toEqual([10, 50, null])
  })

  it('groupes d’anneaux : un groupe porte un nom, ses anneaux restent concentriques et gardent leur nom', () => {
    const an = anneau([ring([part(cellA)], { kind: 'somme' }, 'r1'), ring([part(cellB)], { kind: 'somme' }, 'r2')])
    const modele = compose(spec(an))
    expect(modele.anneau!.groupes).toHaveLength(1)
    expect(modele.anneau!.groupes[0]!.rings).toHaveLength(2)
    expect(modele.anneau!.groupes[0]!.name).toBe('Commune A')
    expect(modele.anneau!.groupes[0]!.defaultName).toBe('Commune A')
    expect(modele.anneau!.groupes[0]!.customLabel).toBe(false)
    expect(modele.anneau!.rings.map((r) => r.groupeId)).toEqual(['groupe-1', 'groupe-1'])

    const nomme = definirLibelleGroupeAnneau(an, 'groupe-1', 'Mon groupe')
    const modeleNomme = compose(spec(nomme))
    expect(modeleNomme.anneau!.groupes[0]!.name).toBe('Mon groupe')
    expect(modeleNomme.anneau!.groupes[0]!.defaultName).toBe('Commune A')
    expect(modeleNomme.anneau!.groupes[0]!.customLabel).toBe(true)
    // L'anneau garde son propre nom pour l'infobulle et l'aria.
    expect(modeleNomme.anneau!.rings[0]!.label).toBe('Commune A')

    // Blanc ou null retire la surcharge : le groupe retrouve son nom automatique.
    const efface = definirLibelleGroupeAnneau(nomme, 'groupe-1', '   ')
    expect(efface.groupes[0]!.libelle).toBeUndefined()
    const modeleEfface = compose(spec(efface))
    expect(modeleEfface.anneau!.groupes[0]!.name).toBe('Commune A')
    expect(modeleEfface.anneau!.groupes[0]!.customLabel).toBe(false)
  })

  it('aucune cible crée un nouveau groupe côte à côte ; un groupe cible ajoute un anneau (3 au plus) ; un anneau cible empile des parts', () => {
    let an = anneauVide()
    an = ajouterAnneauParts(an, { kind: 'nouvelle' }, [part(cellA), part(cellB)], discovery)
    expect(an.groupes).toHaveLength(1)
    expect(an.groupes[0]!.rings).toHaveLength(1)
    const groupeId = an.groupes[0]!.id!
    const id = an.groupes[0]!.rings[0]!.id!
    // Un anneau cible : les parts s'empilent dedans (même groupe, même anneau).
    an = ajouterAnneauParts(an, { kind: 'anneau', anneauId: id }, [part(cellA, { kind: 'cahier' }, { alpha: 45 })], discovery)
    expect(an.groupes[0]!.rings).toHaveLength(1)
    expect(an.groupes[0]!.rings[0]!.parts).toHaveLength(3)
    expect(an.groupes[0]!.rings[0]!.parts[2]!.alpha).toBe(45)
    // Un groupe cible : un nouvel anneau dans CE groupe, au plus 3.
    an = ajouterAnneauParts(an, { kind: 'groupe', groupeId }, [part(cellB)], discovery)
    an = ajouterAnneauParts(an, { kind: 'groupe', groupeId }, [part(cellB)], discovery)
    expect(an.groupes[0]!.rings).toHaveLength(3)
    // Au-delà de 3, l'opération refuse : le panneau offre un nouveau groupe.
    const refuse = ajouterAnneauParts(an, { kind: 'groupe', groupeId }, [part(cellB)], discovery)
    expect(refuse.groupes[0]!.rings).toHaveLength(3)
    // Une nouvelle cible crée un second groupe côte à côte.
    an = ajouterAnneauParts(an, { kind: 'nouvelle' }, [part(cellA)], discovery)
    expect(an.groupes).toHaveLength(2)
    expect(an.groupes[1]!.rings).toHaveLength(1)

    an = retirerPartAnneau(an, id, 2, discovery)
    expect(an.groupes[0]!.rings[0]!.parts).toHaveLength(2)
    an = definirAlphaPart(an, id, 0, 45)
    expect(anneauxPlats(an)[0]!.anneau.parts[0]!.alpha).toBe(45)
    an = definirTerritoirePart(an, id, 0, { kind: 'fixed', type: 'departement', id: '22' }, discovery)
    expect(anneauxPlats(an)[0]!.anneau.parts[0]!.territory).toEqual({ kind: 'fixed', type: 'departement', id: '22' })
    an = definirTourComplet(an, id, { kind: 'nombre', valeur: 300 }, discovery)
    expect(anneauxPlats(an)[0]!.anneau.tourComplet).toEqual({ kind: 'nombre', valeur: 300 })
    an = definirTriAnneau(an, 'descendant')
    expect(an.tri).toBe('descendant')
    an = definirEchelleAnneau(an, 'commun', discovery)
    expect(an.echelle).toBe('commun')
  })

  it('filtre de part : filtre par part puis retrait par la même opération', () => {
    let an = anneauVide()
    an = ajouterAnneauParts(an, { kind: 'nouvelle' }, [part(cellA), part(cellB)], discovery)
    const id = an.groupes[0]!.rings[0]!.id!
    const cle = clePartAnneau(id, 1)
    const filtre = { conditions: {}, expression: '', auto: true, extra: undefined } as unknown as import('../cahier/figure/core/filtre').FiltreSpecData
    const avec = { conditions: { A: { source: { kind: 'cellule' as const, cellule: cellA, niveau: 'commune' as const }, condition: { kind: 'au-moins' as const, valeur: 1 } } }, expression: 'A', auto: true }
    void filtre
    an = appliquerFiltrePartsAnneau(an, [cle], avec)
    expect(anneauxPlats(an)[0]!.anneau.parts[1]!.filtre).toEqual(avec)
    an = appliquerFiltrePartsAnneau(an, [cle], { conditions: {}, expression: '', auto: true })
    expect(anneauxPlats(an)[0]!.anneau.parts[1]!.filtre).toBeUndefined()
  })

  it('unité : sous « chacun le sien », un nouvel anneau (nouveau groupe ou dans un groupe) accepte une autre unité ; sous « commun » la figure reste verrouillée', () => {
    let an = anneauVide()
    an = ajouterAnneauParts(an, { kind: 'nouvelle' }, [part(cellA)], discovery)
    const groupeId = an.groupes[0]!.id!
    expect(uniteEffectiveAnneau(an, { kind: 'nouvelle' }, discovery)).toBeNull()
    expect(uniteEffectiveAnneau(an, { kind: 'groupe', groupeId }, discovery)).toBeNull()
    expect(uniteEffectiveAnneau(an, { kind: 'anneau', anneauId: an.groupes[0]!.rings[0]!.id! }, discovery)).toBe('%')
    // Nouvel anneau dans le groupe avec une autre unité : accepté.
    an = ajouterAnneauParts(an, { kind: 'groupe', groupeId }, [part(cellC)], discovery)
    expect(an.groupes[0]!.rings).toHaveLength(2)
    expect(anneauxPlats(an)[1]!.anneau.parts[0]!.cell).toEqual(cellC)
    // En échelle commune, tous les anneaux restent sous l'unité partagée de la figure.
    const commun = { ...anneau([ring([part(cellA)], { kind: 'somme' }, 'r1')], { echelle: 'commun' }) }
    expect(uniteEffectiveAnneau(commun, { kind: 'nouvelle' }, discovery)).toBe('%')
    expect(uniteEffectiveAnneau(commun, { kind: 'groupe', groupeId: 'groupe-1' }, discovery)).toBe('%')
    void ring0
  })
})
