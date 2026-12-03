import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { NOMS_THEMES } from '@/fiche/onglets'
import { THEMES_CANONIQUES } from '@/payload/types'

/**
 * Un seul propriétaire du nom d'affichage de chaque thème (#1292, propriétaire
 * 2026-12-03) : `NOMS_THEMES` (`app/src/fiche/onglets.ts`). Aucun autre module
 * de l'app ne définit le nom d'affichage d'un thème — pas de copie dans le
 * catalogue, les fixtures, la carte ou la fiche. Le nom historique retiré
 * « Économie/Emploi » est aussi refusé ; les commentaires peuvent le garder
 * (« historique »), jamais une chaîne rendue.
 */
const srcRoot = existsSync(resolve(process.cwd(), 'src'))
  ? resolve(process.cwd(), 'src')
  : resolve(process.cwd(), 'app/src')

const PROPRIETAIRE = resolve(srcRoot, 'fiche', 'onglets.ts')

/** Noms d'affichage app-owned (les six thèmes) + le nom retiré. */
const NOMS_INTERDITS: ReadonlySet<string> = new Set([
  ...Object.values(NOMS_THEMES),
  'Économie/Emploi', // nom historique renommé « Économie » (#1292)
])

/** Source .ts/.vue/.js sous `directory`. Ne masque aucune erreur de lecture. */
function fichiersSource(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) return fichiersSource(path)
    return /\.(ts|vue|js|mjs)$/.test(entry.name) ? [path] : []
  })
}

function sansCommentaires(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

const CHAINE = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g

/** String literals (single, double, template) in source order. */
function litterauxChaines(src: string): string[] {
  const out: string[] = []
  let m: RegExpExecArray | null
  CHAINE.lastIndex = 0
  while ((m = CHAINE.exec(src)) !== null) out.push(m[1] ?? m[2] ?? m[3] ?? '')
  return out
}

export interface ViolationNomTheme {
  readonly nom: string
  readonly litteral: string
}

/**
 * Détecte un nom d'affichage de thème DÉFINI dans le source : un littéral de
 * chaîne (simple, double ou template) EXACTEMENT égal à un nom interdit —
 * `label: 'Habitat'`, `nomTheme: "Économie"`, `libelle-premier="Milieux"`, … —
 * y compris une définition embarquée dans un source plus long. Les commentaires
 * sont retirés ; les mentions dans une phrase plus longue ne sont PAS des
 * définitions. Fonction pure testée directement (témoins positifs ci-dessous).
 */
export function detecterViolations(src: string): ViolationNomTheme[] {
  const violations: ViolationNomTheme[] = []
  const sansCom = sansCommentaires(src)
  for (const litteral of litterauxChaines(sansCom)) {
    for (const nom of NOMS_INTERDITS) {
      if (litteral === nom) violations.push({ nom, litteral })
    }
  }
  return violations
}

describe('noms de thèmes — NOMS_THEMES est le seul propriétaire (#1292)', () => {
  it('couvre exactement les six thèmes canoniques', () => {
    expect([...THEMES_CANONIQUES].sort()).toEqual(Object.keys(NOMS_THEMES).sort())
  })

  it('renomme le thème économie « Économie » (jamais « Économie/Emploi »)', () => {
    expect(NOMS_THEMES.economie).toBe('Économie')
  })

  // témoins positifs : un scan cassé ne peut pas passer
  it('détecteur : attrape une définition plantée dans une chaîne en mémoire', () => {
    expect(detecterViolations("const x = { label: 'Habitat' }")).not.toEqual([])
    expect(detecterViolations('const x = { label: "Économie" }')).not.toEqual([])
    expect(detecterViolations('const x = { nom: `Mobilité` }')).not.toEqual([])
    expect(detecterViolations("libelle-premier=\"Programmes et subventions\"")).not.toEqual([])
    expect(detecterViolations("nomTheme: 'Économie/Emploi'")).not.toEqual([])
  })

  it('détecteur : attrape une violation embarquée dans une source plus longue', () => {
    const echantillon = `
      // commentaire
      const a = 1
      const theme = {
        theme: 'habitat',
        label: 'Habitat', // définition embarquée dans une source plus longue
        sousGroupes: [],
      }
      const b = 2
    `
    expect(detecterViolations(echantillon)).not.toEqual([])
  })

  it('détecteur : ne confond pas une mention dans une phrase plus longue', () => {
    expect(detecterViolations("'le thème Habitat et son parc'")).toEqual([])
    expect(detecterViolations("'Story Milieux unique'")).toEqual([])
    expect(detecterViolations("from '@/components/fiche/GraphiqueQuadrantMilieux.vue'")).toEqual([])
  })

  it('aucun autre module de l’app ne définit un nom d’affichage de thème', () => {
    // la racine de scan existe et contient un nombre plausible de modules
    expect(existsSync(srcRoot)).toBe(true)
    const tous = fichiersSource(srcRoot)
    expect(tous.length).toBeGreaterThan(50)
    const contrevenants: string[] = []
    for (const fichier of tous) {
      if (fichier === PROPRIETAIRE) continue
      if (/\.spec\.[cm]?tsx?$/.test(fichier) || /\.test\.[cm]?tsx?$/.test(fichier)) continue
      if (fichier.includes('__tests__')) continue
      // ne masque aucune erreur de lecture
      const src = readFileSync(fichier, 'utf8')
      for (const v of detecterViolations(src)) contrevenants.push(`${fichier}: ${v.nom}`)
    }
    expect(contrevenants).toEqual([])
  })

  it('« Économie/Emploi » a disparu des modules et tests de l’app (comments historiques exclus)', () => {
    const contrevenants: string[] = []
    for (const fichier of fichiersSource(srcRoot)) {
      if (fichier.endsWith('noms-themes-owner.spec.ts')) continue // ce garde nomme le nom retiré
      const src = sansCommentaires(readFileSync(fichier, 'utf8'))
      if (src.includes('Économie/Emploi')) contrevenants.push(fichier)
    }
    expect(contrevenants).toEqual([])
  })
})
