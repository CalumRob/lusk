/**
 * Frontière de l'acquisition partagée des Cellules (#1366 Q6 amendé, #1540) :
 * hors du module partagé (`src/cellules/`), aucun code de l'app n'appelle les
 * lectures de valeurs de la couche v2 (`ressource`, `ressourcePourCibles`).
 * Seuls la couche elle-même (`src/donnees/`) et ses propres tests y touchent.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

const srcRoot = existsSync(resolve(process.cwd(), 'src/cellules'))
  ? resolve(process.cwd(), 'src')
  : resolve(process.cwd(), 'app/src')

const ALLOWED_FILES = new Set([
  // The layer's own tests exercise its direct value reads.
  'src/__tests__/donnees-v2.spec.ts',
])
const ALLOWED_DIRECTORIES = ['src/donnees/', 'src/cellules/']

function sourceFiles(directory: string): string[] {
  let entries: import('node:fs').Dirent[]
  try { entries = readdirSync(directory, { withFileTypes: true }) }
  catch { return [] }
  return entries.flatMap((entry) => {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.(?:ts|tsx|vue)$/.test(entry.name) ? [path] : []
  })
}

const toPosix = (path: string): string => path.split(sep).join('/')

function fromDonnees(sourceFile: string, specifier: string): boolean {
  if (specifier === '@/donnees' || specifier.startsWith('@/donnees/')) return true
  if (!specifier.startsWith('.')) return false
  const target = toPosix(relative(srcRoot, resolve(sourceFile, '..', specifier)))
  return target === 'donnees' || target.startsWith('donnees/')
}

const IMPORT_RE = /\b(?:import|export)\s+(?:type\s+)?([\s\S]*?)\bfrom\s+['"]([^'"]+)['"]/g

function valueReadNamesIn(sourceFile: string): string[] {
  const text = readFileSync(sourceFile, 'utf8')
  const imported: string[] = []
  for (const match of text.matchAll(IMPORT_RE)) {
    const clause = match[1] ?? ''
    const specifier = match[2] ?? ''
    if (!fromDonnees(sourceFile, specifier)) continue
    if (/\*\s+as\b/.test(clause)) imported.push('*')
    for (const name of clause.matchAll(/\b(ressourcePourCibles|ressource)\b/g)) {
      imported.push(name[1]!)
    }
  }
  return imported
}

describe('cellules — frontière de l’acquisition partagée', () => {
  it('seul le module partagé (et la couche) appelle ressource / ressourcePourCibles', () => {
    const offenders = sourceFiles(srcRoot).flatMap((file) => {
      const rel = `src/${toPosix(relative(srcRoot, file))}`
      if (ALLOWED_FILES.has(rel)) return []
      if (ALLOWED_DIRECTORIES.some((directory) => rel.startsWith(directory))) return []
      const names = valueReadNamesIn(file)
      return names.length ? [`${rel}: ${names.join(', ')}`] : []
    })
    expect(offenders).toEqual([])
  })
})
