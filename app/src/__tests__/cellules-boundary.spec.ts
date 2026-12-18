/**
 * Frontière de l'acquisition partagée des Cellules (#1366 Q6 amendé, #1540) :
 * hors de la couche (`src/donnees/`) et de l'unique fichier d'acquisition
 * partagée (`src/cellules/acquisition.ts`), aucun code de l'app n'appelle ni
 * ne ré-exporte les lectures de valeurs de la couche v2 (`ressource`,
 * `ressourcePourCibles`), ni ne les importe dynamiquement.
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
  // The layer's background-decoder tests exercise its direct value reads.
  'src/__tests__/donnees-decoder-worker.spec.ts',
  // The one shared acquisition reading is allowed to call the layer.
  'src/cellules/acquisition.ts',
])
const ALLOWED_DIRECTORIES = ['src/donnees/']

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

const STATIC_RE = /\b(?:import|export)\s+(?:type\s+)?([\s\S]*?)\bfrom\s+['"]([^'"]+)['"]/g
const DYNAMIC_RE = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g

function offendingNamesIn(text: string, sourceFile: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(STATIC_RE)) {
    const clause = match[1] ?? ''
    const specifier = match[2] ?? ''
    if (!fromDonnees(sourceFile, specifier)) continue
    if (/\*/.test(clause)) found.push('*')
    for (const name of clause.matchAll(/\b(ressourcePourCibles|ressource)\b/g)) {
      found.push(name[1]!)
    }
  }
  for (const match of text.matchAll(DYNAMIC_RE)) {
    const specifier = match[1] ?? ''
    if (fromDonnees(sourceFile, specifier)) found.push(`import('${specifier}')`)
  }
  return found
}

describe('cellules — frontière de l’acquisition partagée', () => {
  it('seul le module partagé (et la couche) appelle ou ré-exporte ressource / ressourcePourCibles', () => {
    const offenders = sourceFiles(srcRoot).flatMap((file) => {
      const rel = `src/${toPosix(relative(srcRoot, file))}`
      if (ALLOWED_FILES.has(rel)) return []
      if (ALLOWED_DIRECTORIES.some((directory) => rel.startsWith(directory))) return []
      const names = offendingNamesIn(readFileSync(file, 'utf8'), file)
      return names.length ? [`${rel}: ${names.join(', ')}`] : []
    })
    expect(offenders).toEqual([])
  })

  it('détecte import dynamique, import nommé et ré-export depuis la couche', () => {
    const file = resolve(srcRoot, '__tests__', 'synthetic.ts')
    const glue = (...parts: string[]) => parts.join('')
    const importDynamique = glue('import', '(', "'", '@/donnees', "'", ')')
    const code = [
      glue('const m = ', importDynamique),
      glue('export { ', 'ressource', 'PourCibles', ' } ', 'from', " '", '@/donnees', "'"),
      glue('export * ', 'from', " '", '@/donnees', "'"),
      glue('import { ', 'ressource', ' as r } ', 'from', " '", '@/donnees', "'"),
    ].join('\n')
    expect(offendingNamesIn(code, file).sort()).toEqual([
      importDynamique,
      '*',
      'ressource',
      'ressourcePourCibles',
    ].sort())
  })
})
