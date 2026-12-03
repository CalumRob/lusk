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

function fichiersSource(directory: string): string[] {
  let entries: import('node:fs').Dirent[]
  try { entries = readdirSync(directory, { withFileTypes: true }) }
  catch { return [] }
  return entries.flatMap((entry) => {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      // les tests épinglent le rendu, ils ne définissent pas le nom pour l'app
      if (entry.name === '__tests__') return []
      return fichiersSource(path)
    }
    if (path === PROPRIETAIRE) return []
    if (/\.spec\.[cm]?tsx?$/.test(entry.name) || /\.test\.[cm]?tsx?$/.test(entry.name)) return []
    return /\.(ts|vue|js|mjs)$/.test(entry.name) ? [path] : []
  })
}

function tousFichiersSource(directory: string): string[] {
  let entries: import('node:fs').Dirent[]
  try { entries = readdirSync(directory, { withFileTypes: true }) }
  catch { return [] }
  return entries.flatMap((entry) => {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) return tousFichiersSource(path)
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

describe('noms de thèmes — NOMS_THEMES est le seul propriétaire (#1292)', () => {
  it('couvre exactement les six thèmes canoniques', () => {
    expect([...THEMES_CANONIQUES].sort()).toEqual(Object.keys(NOMS_THEMES).sort())
  })

  it('renomme le thème économie « Économie » (jamais « Économie/Emploi »)', () => {
    expect(NOMS_THEMES.economie).toBe('Économie')
  })

  it('aucun autre module de l’app ne définit un nom d’affichage de thème', () => {
    const contrevenants: string[] = []
    for (const fichier of fichiersSource(srcRoot)) {
      const src = sansCommentaires(readFileSync(fichier, 'utf8'))
      for (const litteral of litterauxChaines(src)) {
        if (NOMS_INTERDITS.has(litteral)) contrevenants.push(`${fichier}: ${litteral}`)
      }
    }
    expect(contrevenants).toEqual([])
  })

  it('« Économie/Emploi » a disparu des modules et tests de l’app (comments historiques exclus)', () => {
    const contrevenants: string[] = []
    for (const fichier of tousFichiersSource(srcRoot)) {
      if (fichier.endsWith('noms-themes-owner.spec.ts')) continue // ce garde nomme le nom retiré
      const src = sansCommentaires(readFileSync(fichier, 'utf8'))
      if (src.includes('Économie/Emploi')) contrevenants.push(fichier)
    }
    expect(contrevenants).toEqual([])
  })
})
