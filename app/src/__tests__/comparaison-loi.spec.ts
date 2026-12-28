import { describe, expect, it } from 'vitest'

import { moyenneDesValeurs, moyennePoolee, rangMembreDepuisBas, rangs, valeurComposante, valeursDesComposantes, type ComposantesAlignees, type RangMembre } from '@/comparaison/loi'
import { CELLULE_STATUSES, porteValeur, type CelluleStatus } from '@/payload/celluleStatus'

const M: CelluleStatus = 'measured'
const S: CelluleStatus = 'suppressed'
const NA: CelluleStatus = 'not_available'
const U: CelluleStatus = 'unsupported'
const NP: CelluleStatus = 'not_published'

const STATUTS_ATTENDUS = [
  ['measured', true],
  ['suppressed', false],
  ['not_available', false],
  ['unsupported', false],
  ['not_published', false],
] as const

const composantes = (
  numerateurs: (number | null)[],
  denominateurs: (number | null)[],
  statuts: CelluleStatus[] = numerateurs.map(() => M),
) => ({ numerateurs, denominateurs, statuts })

const valeurs = (liste: (number | null)[], statuts: CelluleStatus[] = liste.map(() => M)) =>
  ({ valeurs: liste, statuts })

describe('porteValeur', () => {
  it.each(STATUTS_ATTENDUS)('%s -> %s', (statut, attendu) => {
    expect(porteValeur(statut)).toBe(attendu)
  })

  it('lists every upstream status exactly once', () => {
    expect(STATUTS_ATTENDUS.map(([statut]) => statut)).toEqual([...CELLULE_STATUSES])
  })
})

describe('valeurComposante', () => {
  it.each([
    ['an ordinary ratio', 10, 100, 0.1],
    ['a measured zero numerator', 0, 100, 0],
    ['a zero denominator', 5, 0, null],
    ['a negative denominator', 5, -1, null],
    ['a non-finite numerator', Number.NaN, 10, null],
    ['a non-finite denominator', 10, Number.POSITIVE_INFINITY, null],
    ['an overflowing ratio', 1e308, 1e-308, null],
    ['a missing numerator', null, 10, null],
    ['a missing denominator', 10, null, null],
  ])('%s', (_label, numerateur, denominateur, expected) => {
    expect(valeurComposante(numerateur, denominateur)).toBe(expected)
  })
})

describe('valeursDesComposantes', () => {
  it('maps one aligned row, applying the one value rule per slot', () => {
    expect(valeursDesComposantes({
      numerateurs: [10, null, 5, 0],
      denominateurs: [100, 10, 0, 40],
      statuts: [M, M, M, S],
    })).toEqual({ valeurs: [0.1, null, null, null], statuts: [M, M, M, S] })
  })

  it('feeds the ranks of a composable Indicateur', () => {
    const ligne = { numerateurs: [10, 40, 20], denominateurs: [100, 100, 0], statuts: [M, M, M] }
    expect(rangs(valeursDesComposantes(ligne), [0, 1, 2])).toEqual({
      rangs: [{ position: 2, exAequo: 1 }, { position: 1, exAequo: 1 }, { position: null, exAequo: null }],
      eligibles: 2,
      manquants: 1,
    })
  })

  it('refuses misaligned arrays', () => {
    expect(() => valeursDesComposantes({ numerateurs: [1, 2], denominateurs: [1], statuts: [M, M] }))
      .toThrow(RangeError)
  })
})

describe('moyennePoolee', () => {
  it('pools the components, not the member ratios', () => {
    // member ratios are 0.1 and 0.15 (mean 0.125): pooling gives 40/300.
    expect(moyennePoolee(composantes([10, 30], [100, 200]), [0, 1]))
      .toEqual({ valeur: 40 / 300, eligibles: 2, manquants: 0, raison: null })
  })

  it('admits only the measured status', () => {
    expect(moyennePoolee(composantes([1, 2, 3, 4, 5], [10, 20, 30, 40, 50], [M, S, NA, U, NP]), [0, 1, 2, 3, 4]))
      .toEqual({ valeur: 0.1, eligibles: 1, manquants: 4, raison: null })
  })

  it('never leaks the numbers of an excluded member', () => {
    expect(moyennePoolee(composantes([10, 999, 20, 999], [100, 999, 100, 999], [M, S, M, NA]), [0, 1, 2, 3]))
      .toEqual({ valeur: 0.15, eligibles: 2, manquants: 2, raison: null })
  })

  it('keeps a measured zero as a value', () => {
    expect(moyennePoolee(composantes([0, 10], [50, 50]), [0, 1]))
      .toEqual({ valeur: 0.1, eligibles: 2, manquants: 0, raison: null })
    expect(moyennePoolee(composantes([0], [50]), [0]))
      .toEqual({ valeur: 0, eligibles: 1, manquants: 0, raison: null })
  })

  it('reads one member as its ratio', () => {
    expect(moyennePoolee(composantes([10], [40]), [0]))
      .toEqual({ valeur: 0.25, eligibles: 1, manquants: 0, raison: null })
  })

  it('treats a zero denominator as missing (owner decision 2026-12-09)', () => {
    expect(moyennePoolee(composantes([5, 10], [0, 100]), [0, 1]))
      .toEqual({ valeur: 0.1, eligibles: 1, manquants: 1, raison: null })
    expect(moyennePoolee(composantes([5], [0]), [0]))
      .toEqual({ valeur: null, eligibles: 0, manquants: 1, raison: 'aucune-valeur' })
  })

  it('treats a negative denominator as missing (owner decision 2026-12-09)', () => {
    expect(moyennePoolee(composantes([10, 20], [10, -30]), [0, 1]))
      .toEqual({ valeur: 1, eligibles: 1, manquants: 1, raison: null })
    expect(moyennePoolee(composantes([10, 20], [-10, -30]), [0, 1]))
      .toEqual({ valeur: null, eligibles: 0, manquants: 2, raison: 'aucune-valeur' })
  })

  it('treats a non-finite component as missing', () => {
    expect(moyennePoolee(composantes([Number.NaN, 10, 20], [100, Number.POSITIVE_INFINITY, 100]), [0, 1, 2]))
      .toEqual({ valeur: 0.2, eligibles: 1, manquants: 2, raison: null })
  })

  it('reports an overflowing sum, never a false zero', () => {
    expect(moyennePoolee(composantes([1, 1], [Number.MAX_VALUE, Number.MAX_VALUE]), [0, 1]))
      .toEqual({ valeur: null, eligibles: 2, manquants: 0, raison: 'valeur-non-finie' })
    expect(moyennePoolee(composantes([Number.MAX_VALUE, Number.MAX_VALUE], [1, 1]), [0, 1]))
      .toEqual({ valeur: null, eligibles: 2, manquants: 0, raison: 'valeur-non-finie' })
  })

  it('returns null with aucune-valeur for an empty group', () => {
    expect(moyennePoolee(composantes([], []), []))
      .toEqual({ valeur: null, eligibles: 0, manquants: 0, raison: 'aucune-valeur' })
  })

  it('returns null with aucune-valeur when every member is missing', () => {
    expect(moyennePoolee(composantes([1, 2], [3, 4], [S, NA]), [0, 1]))
      .toEqual({ valeur: null, eligibles: 0, manquants: 2, raison: 'aucune-valeur' })
  })

  it.each([[[3]], [[-1]], [[0.5]], [[0, 0]]])('refuses the invalid group index list %j', (indices) => {
    expect(() => moyennePoolee(composantes([1, 2, 3], [1, 2, 3]), indices)).toThrow(RangeError)
  })

  it('refuses misaligned arrays', () => {
    expect(() => moyennePoolee({ numerateurs: [1, 2, 3], denominateurs: [1, 2, 3], statuts: [M, M] }, [0]))
      .toThrow(RangeError)
  })
})

describe('moyenneDesValeurs', () => {
  it('means the eligible values, each member once', () => {
    expect(moyenneDesValeurs(valeurs([10, 20, null, 40], [M, M, M, S]), [0, 1, 2, 3]))
      .toEqual({ valeur: 15, eligibles: 2, manquants: 2, raison: null })
  })

  it('keeps a measured zero as a value', () => {
    expect(moyenneDesValeurs(valeurs([0, 0]), [0, 1]).valeur).toBe(0)
    expect(moyenneDesValeurs(valeurs([0, 10]), [0, 1]).valeur).toBe(5)
  })

  it('means negative values', () => {
    expect(moyenneDesValeurs(valeurs([-4, 6]), [0, 1]).valeur).toBe(1)
  })

  it('reads one member as its value', () => {
    expect(moyenneDesValeurs(valeurs([7]), [0])).toEqual({ valeur: 7, eligibles: 1, manquants: 0, raison: null })
  })

  it('returns null with aucune-valeur for an empty group or no eligible member', () => {
    expect(moyenneDesValeurs(valeurs([]), []))
      .toEqual({ valeur: null, eligibles: 0, manquants: 0, raison: 'aucune-valeur' })
    expect(moyenneDesValeurs(valeurs([1, 2], [S, S]), [0, 1]))
      .toEqual({ valeur: null, eligibles: 0, manquants: 2, raison: 'aucune-valeur' })
  })

  it('treats a non-finite value as missing', () => {
    expect(moyenneDesValeurs(valeurs([Number.NaN, 5, Number.POSITIVE_INFINITY]), [0, 1, 2]))
      .toEqual({ valeur: 5, eligibles: 1, manquants: 2, raison: null })
  })

  it('reports an overflowing sum', () => {
    expect(moyenneDesValeurs(valeurs([Number.MAX_VALUE, Number.MAX_VALUE]), [0, 1]))
      .toEqual({ valeur: null, eligibles: 2, manquants: 0, raison: 'valeur-non-finie' })
  })
})

describe('rangs', () => {
  it('gives competition ranks to ties', () => {
    expect(rangs(valeurs([10, 40, 40, 20]), [0, 1, 2, 3])).toEqual({
      rangs: [{ position: 4, exAequo: 1 }, { position: 1, exAequo: 2 }, { position: 1, exAequo: 2 }, { position: 3, exAequo: 1 }],
      eligibles: 4,
      manquants: 0,
    })
  })

  it('skips the ranks a tie consumed', () => {
    expect(rangs(valeurs([5, 5, 3]), [0, 1, 2]).rangs)
      .toEqual([{ position: 1, exAequo: 2 }, { position: 1, exAequo: 2 }, { position: 3, exAequo: 1 }])
  })

  it('gives a missing member no rank, occupying no place', () => {
    expect(rangs(valeurs([10, null, 5], [M, S, M]), [0, 1, 2])).toEqual({
      rangs: [{ position: 1, exAequo: 1 }, { position: null, exAequo: null }, { position: 2, exAequo: 1 }],
      eligibles: 2,
      manquants: 1,
    })
  })

  it('ranks negative values high-first', () => {
    expect(rangs(valeurs([-5, -1, -10]), [0, 1, 2]).rangs.map(({ position }) => position)).toEqual([2, 1, 3])
  })

  it('shares rank 1 and the whole tie count when every value is equal', () => {
    expect(rangs(valeurs([7, 7, 7]), [0, 1, 2])).toEqual({
      rangs: [{ position: 1, exAequo: 3 }, { position: 1, exAequo: 3 }, { position: 1, exAequo: 3 }],
      eligibles: 3,
      manquants: 0,
    })
  })

  it('reads one member as rank 1', () => {
    expect(rangs(valeurs([7]), [0])).toEqual({ rangs: [{ position: 1, exAequo: 1 }], eligibles: 1, manquants: 0 })
  })

  it('returns no rank at all when every member is missing', () => {
    expect(rangs(valeurs([null, null], [S, S]), [0, 1])).toEqual({
      rangs: [{ position: null, exAequo: null }, { position: null, exAequo: null }],
      eligibles: 0,
      manquants: 2,
    })
  })

  it('does not rank a non-finite value', () => {
    expect(rangs(valeurs([Number.NaN, 5]), [0, 1]).rangs)
      .toEqual([{ position: null, exAequo: null }, { position: 1, exAequo: 1 }])
  })

  it('ranks within the group, not within the whole aligned array', () => {
    expect(rangs(valeurs([10, 40, 40, 20]), [2, 0])).toEqual({
      rangs: [{ position: 1, exAequo: 1 }, { position: 2, exAequo: 1 }],
      eligibles: 2,
      manquants: 0,
    })
  })

  it('refuses an out-of-bounds group index', () => {
    expect(() => rangs(valeurs([1, 2]), [2])).toThrow(RangeError)
  })
})

// Property tests, hand-rolled: app/package.json has no property-testing library
// and none is added without asking. Same seeds every run, so a failure replays.
function mulberry32(graine: number): () => number {
  let etat = graine >>> 0
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0
    let t = etat
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const indices = (taille: number): number[] => Array.from({ length: taille }, (_, index) => index)

/** Random values+statuses: duplicates, zeros, negatives, nulls and non-finite numbers all occur. */
function echantillonValeurs(graine: number, nombre = 200): Array<{ valeurs: (number | null)[]; statuts: CelluleStatus[] }> {
  const alea = mulberry32(graine)
  return Array.from({ length: nombre }, () => {
    const taille = Math.floor(alea() * 13)
    const valeurs: (number | null)[] = []
    const statuts: CelluleStatus[] = []
    for (let index = 0; index < taille; index += 1) {
      statuts.push(CELLULE_STATUSES[Math.floor(alea() * CELLULE_STATUSES.length)])
      const forme = alea()
      valeurs.push(forme < 0.05 ? null : forme < 0.08 ? Number.NaN
        : forme < 0.10 ? Number.POSITIVE_INFINITY : Math.floor(alea() * 101) - 50)
    }
    return { valeurs, statuts }
  })
}

/** Every slot measured, finite and with a positive denominator: the pooling domain. */
function echantillonPoolables(graine: number, nombre = 200): ComposantesAlignees[] {
  const alea = mulberry32(graine)
  return Array.from({ length: nombre }, () => {
    const taille = 1 + Math.floor(alea() * 12)
    return {
      numerateurs: Array.from({ length: taille }, () => Math.floor(alea() * 101) - 50),
      denominateurs: Array.from({ length: taille }, () => 1 + Math.floor(alea() * 50)),
      statuts: Array.from({ length: taille }, () => M),
    }
  })
}

function melangeAleatoire(liste: readonly number[], alea: () => number): number[] {
  const melange = [...liste]
  for (let index = melange.length - 1; index > 0; index -= 1) {
    const autre = Math.floor(alea() * (index + 1))
    ;[melange[index], melange[autre]] = [melange[autre], melange[index]]
  }
  return melange
}

function partitionAleatoire(groupe: readonly number[], alea: () => number): number[][] {
  const parts = new Map<number, number[]>()
  for (const index of groupe) {
    const part = Math.floor(alea() * 3)
    parts.set(part, [...(parts.get(part) ?? []), index])
  }
  return [...parts.values()]
}

describe('propriétés', () => {
  it('P1 : tout rang est un entier de [1, eligibles]', () => {
    for (const [cas, { valeurs: liste, statuts }] of echantillonValeurs(1).entries()) {
      const classement = rangs({ valeurs: liste, statuts }, indices(liste.length))
      for (const rang of classement.rangs) {
        if (rang.position === null) {
          expect(rang.exAequo, `cas ${cas}`).toBeNull()
          continue
        }
        expect(Number.isInteger(rang.position), `cas ${cas}`).toBe(true)
        expect(rang.position, `cas ${cas}`).toBeGreaterThanOrEqual(1)
        expect(rang.position, `cas ${cas}`).toBeLessThanOrEqual(classement.eligibles)
        expect(Number.isInteger(rang.exAequo), `cas ${cas}`).toBe(true)
        expect(rang.exAequo, `cas ${cas}`).toBeGreaterThanOrEqual(1)
        expect(rang.exAequo, `cas ${cas}`).toBeLessThanOrEqual(classement.eligibles)
      }
    }
  })

  it('P2 : égalité de valeur ⇒ même rang et même ex æquo, valeur supérieure ⇒ meilleur rang', () => {
    for (const [cas, { valeurs: liste, statuts }] of echantillonValeurs(2).entries()) {
      const groupe = indices(liste.length)
      const classement = rangs({ valeurs: liste, statuts }, groupe)
      const avecRang = (index: number) => classement.rangs[index].position !== null
      for (const i of groupe) {
        for (const j of groupe) {
          if (!avecRang(i) || !avecRang(j)) continue
          const vi = liste[i] as number
          const vj = liste[j] as number
          if (vi === vj) {
            expect(classement.rangs[i].position, `cas ${cas} : ${i} et ${j}`).toBe(classement.rangs[j].position)
            expect(classement.rangs[i].exAequo, `cas ${cas} : ${i} et ${j}`).toBe(classement.rangs[j].exAequo)
          } else if (vi > vj) {
            expect(classement.rangs[i].position as number, `cas ${cas} : ${i} > ${j}`)
              .toBeLessThan(classement.rangs[j].position as number)
          }
        }
      }
      for (const position of new Set(classement.rangs.map(({ position }) => position)
        .filter((position): position is number => position !== null))) {
        expect(classement.rangs.filter((rang) => rang.position === position).length, `cas ${cas}`)
          .toBe(classement.rangs.find((rang) => rang.position === position)?.exAequo)
      }
    }
  })

  it('P3 : les rangs forment la suite de compétition 1, 1 + ex æquo, …', () => {
    for (const [cas, { valeurs: liste, statuts }] of echantillonValeurs(3).entries()) {
      const classement = rangs({ valeurs: liste, statuts }, indices(liste.length))
      const positions = [...new Set(classement.rangs.map(({ position }) => position)
        .filter((position): position is number => position !== null))].sort((a, b) => a - b)
      if (!positions.length) continue
      expect(positions[0], `cas ${cas}`).toBe(1)
      for (let k = 1; k < positions.length; k += 1) {
        const precedent = classement.rangs.find(({ position }) => position === positions[k - 1]) as RangMembre
        expect(positions[k], `cas ${cas}`).toBe(positions[k - 1] + (precedent.exAequo as number))
      }
    }
  })

  it('P4 : la moyenne poolée d’une partition égale la moyenne poolée des parties', () => {
    const fixe = composantes([1, 2, 3, 4], [10, 30, 30, 30])
    const parties = [[0], [1, 2], [3]]
    const sommeDen = parties.reduce((total, part) => total + part.reduce((s, i) => s + (fixe.denominateurs[i] as number), 0), 0)
    const recombinee = parties.reduce((total, part) => total +
      (moyennePoolee(fixe, part).valeur as number) * part.reduce((s, i) => s + (fixe.denominateurs[i] as number), 0), 0) / sommeDen
    expect(recombinee).toBeCloseTo(moyennePoolee(fixe, [0, 1, 2, 3]).valeur as number, 12)

    for (const [cas, ligne] of echantillonPoolables(4).entries()) {
      const groupe = indices(ligne.numerateurs.length)
      const entiere = moyennePoolee(ligne, groupe).valeur as number
      const parts = partitionAleatoire(groupe, mulberry32(4000 + cas))
      const poids = (part: readonly number[]) => part.reduce((total, index) => total + (ligne.denominateurs[index] as number), 0)
      const sommePoids = parts.reduce((total, part) => total + poids(part), 0)
      const parParties = parts.reduce((total, part) => total + (moyennePoolee(ligne, part).valeur as number) * poids(part), 0) / sommePoids
      expect(parParties, `cas ${cas}`).toBeCloseTo(entiere, 12)
    }
  })

  it('P5 : l’ordre du groupe ne change que l’ordre des résultats', () => {
    for (const [cas, ligne] of echantillonPoolables(5).entries()) {
      const groupe = indices(ligne.numerateurs.length)
      const melange = melangeAleatoire(groupe, mulberry32(5000 + cas))
      expect(moyennePoolee(ligne, melange), `cas ${cas}`).toEqual(moyennePoolee(ligne, groupe))
      const valeursLigne = valeursDesComposantes(ligne)
      const trie = rangs(valeursLigne, groupe)
      const melange2 = rangs(valeursLigne, melange)
      expect(melange2.eligibles, `cas ${cas}`).toBe(trie.eligibles)
      melange.forEach((index, position) => expect(melange2.rangs[position], `cas ${cas}`).toEqual(trie.rangs[index]))
    }
  })

  it('P6 : les nombres d’un membre non mesuré ne changent aucun résultat', () => {
    for (const { valeurs: liste, statuts } of echantillonValeurs(6)) {
      const groupe = indices(liste.length)
      const sansValeur = statuts.findIndex((statut) => statut !== 'measured')
      if (sansValeur < 0) continue
      const valeursModifiees = [...liste]
      valeursModifiees[sansValeur] = 1e6
      expect(rangs({ valeurs: valeursModifiees, statuts }, groupe))
        .toEqual(rangs({ valeurs: liste, statuts }, groupe))
      const original = { numerateurs: liste.map(() => 10), denominateurs: liste.map(() => 10), statuts }
      const modifie = {
        ...original,
        numerateurs: original.numerateurs.map((nombre, index) => index === sansValeur ? 1e6 : nombre),
        denominateurs: original.denominateurs.map((nombre, index) => index === sansValeur ? 1e6 : nombre),
      }
      expect(moyennePoolee(modifie, groupe)).toEqual(moyennePoolee(original, groupe))
    }
  })

  it('P7 : eligibles + manquants = taille du groupe, et chaque rang a un membre', () => {
    for (const { valeurs: liste, statuts } of echantillonValeurs(7)) {
      const groupe = indices(liste.length)
      const composables = {
        numerateurs: liste.map((valeur) => valeur),
        denominateurs: liste.map((valeur) => valeur === null ? 0 : 10),
        statuts,
      }
      for (const resultat of [moyennePoolee(composables, groupe), moyenneDesValeurs({ valeurs: liste, statuts }, groupe)]) {
        expect(resultat.eligibles + resultat.manquants).toBe(groupe.length)
      }
      const classement = rangs({ valeurs: liste, statuts }, groupe)
      expect(classement.eligibles + classement.manquants).toBe(groupe.length)
      expect(classement.rangs.filter(({ position }) => position !== null).length).toBe(classement.eligibles)
    }
  })

  it('P8 : la moyenne des valeurs reste entre le minimum et le maximum éligibles', () => {
    for (const { valeurs: liste, statuts } of echantillonValeurs(8)) {
      const resultat = moyenneDesValeurs({ valeurs: liste, statuts }, indices(liste.length))
      if (resultat.valeur === null) continue
      const retenues = liste.filter((valeur, index): valeur is number =>
        statuts[index] === 'measured' && valeur !== null && Number.isFinite(valeur))
      expect(resultat.valeur).toBeGreaterThanOrEqual(Math.min(...retenues))
      expect(resultat.valeur).toBeLessThanOrEqual(Math.max(...retenues))
    }
  })

  it('P9 : un groupe d’un membre mesuré et positif vaut son ratio et le rang 1', () => {
    for (const [cas, ligne] of echantillonPoolables(9).entries()) {
      const index = Math.floor(mulberry32(9000 + cas)() * ligne.numerateurs.length)
      const attendu = (ligne.numerateurs[index] as number) / (ligne.denominateurs[index] as number)
      expect(moyennePoolee(ligne, [index]).valeur as number, `cas ${cas}`).toBeCloseTo(attendu, 12)
      expect(rangs(valeursDesComposantes(ligne), [index]).rangs[0]).toEqual({ position: 1, exAequo: 1 })
    }
  })
})


describe('rangMembreDepuisBas (rang depuis la valeur la plus basse)', () => {
  it('classement competition ascendant avec ex aequo', () => {
    // valeurs 10,10,5,1 => rangs depuis bas: 1->pos1(ex2), 5->pos2(ex1), 10->pos3(ex2)
    const v = { valeurs: [10, 10, 5, 1], statuts: ['measured','measured','measured','measured'] as any }
    const g = [0,1,2,3]
    expect(rangMembreDepuisBas(v, g, 3)).toEqual({ position: 1, exAequo: 1, eligibles: 4 })
    expect(rangMembreDepuisBas(v, g, 2)).toEqual({ position: 2, exAequo: 1, eligibles: 4 })
    expect(rangMembreDepuisBas(v, g, 0)).toEqual({ position: 3, exAequo: 2, eligibles: 4 })
    expect(rangMembreDepuisBas(v, g, 1)).toEqual({ position: 3, exAequo: 2, eligibles: 4 })
  })
  it('ignore les valeurs sans statut mesuré', () => {
    const v = { valeurs: [10, null, 1], statuts: ['measured','not_available','measured'] as any }
    expect(rangMembreDepuisBas(v, [0,1,2], 2)).toEqual({ position: 1, exAequo: 1, eligibles: 2 })
    expect(rangMembreDepuisBas(v, [0,1,2], 0)).toEqual({ position: 2, exAequo: 1, eligibles: 2 })
  })
})
