/**
 * Frontière du graphe Cahier Mobilité v2 (#1505).
 *
 * Le Cahier (page Territoire) ne doit atteindre aucun client sémantique v1
 * (`aedarApiClient`, `aedarComparisonClient`, `themeAcquisition`,
 * `semanticResourceClient`) par un import de valeur statique ou dynamique. La
 * lecture v2 passe par `donnees/` ; les branches v1 laissées pour #1507 vivent
 * hors de ce graphe (adaptateur enregistré par l'enveloppe v1 seulement).
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import ts from 'typescript'

const srcRoot = existsSync(resolve(process.cwd(), 'src/fiche/mobilite'))
  ? resolve(process.cwd(), 'src')
  : resolve(process.cwd(), 'app/src')

const FORBIDDEN = ['aedarApiClient', 'aedarComparisonClient', 'themeAcquisition', 'semanticResourceClient']

function scriptSource(path: string, source: string): string {
  if (extname(path) !== '.vue') return source
  return [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gu)].map((match) => match[1] ?? '').join('\n')
}

function resolves(file: string): boolean {
  try { return statSync(file).isFile() } catch { return false }
}

function resolveSpecifier(from: string, specifier: string): string | null {
  let base: string
  if (specifier.startsWith('@/')) base = resolve(srcRoot, specifier.slice(2))
  else if (specifier.startsWith('.')) base = resolve(dirname(from), specifier)
  else return null
  const candidates = [
    base, `${base}.ts`, `${base}.vue`, `${base}.tsx`,
    resolve(base, 'index.ts'), resolve(base, 'index.vue'),
  ]
  return candidates.find(resolves) ?? null
}

function isTypeOnlyImport(declaration: ts.ImportDeclaration): boolean {
  const clause = declaration.importClause
  if (!clause) return false
  if (clause.isTypeOnly) return true
  if (clause.name || clause.namedBindings?.kind === ts.SyntaxKind.NamespaceImport) return false
  const named = clause.namedBindings
  return named?.kind === ts.SyntaxKind.NamedImports
    && named.elements.length > 0
    && named.elements.every((element) => element.isTypeOnly)
}

function isTypeOnlyExport(declaration: ts.ExportDeclaration): boolean {
  if (declaration.isTypeOnly) return true
  if (declaration.exportClause?.kind === ts.SyntaxKind.NamedExports) {
    const elements = declaration.exportClause.elements
    return elements.length > 0 && elements.every((element) => element.isTypeOnly)
  }
  return false
}

/** Runtime static import edges (value imports/re-exports) of one file. */
function runtimeImports(path: string): string[] {
  const text = readFileSync(path, 'utf8')
  const source = ts.createSourceFile(path, scriptSource(path, text), ts.ScriptTarget.Latest, true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : path.endsWith('.vue') ? ts.ScriptKind.TS : ts.ScriptKind.TS)
  const out: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)
      && !isTypeOnlyImport(node)) {
      out.push(node.moduleSpecifier.text)
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)
      && !isTypeOnlyExport(node)) {
      out.push(node.moduleSpecifier.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return out
}

function reachableFrom(roots: readonly string[]): Set<string> {
  const seen = new Set<string>()
  const queue = roots.map((root) => resolve(srcRoot, root)).filter(resolves)
  while (queue.length) {
    const file = queue.shift()!
    if (seen.has(file)) continue
    seen.add(file)
    for (const specifier of runtimeImports(file)) {
      const resolved = resolveSpecifier(file, specifier)
      if (!resolved || seen.has(resolved)) continue
      if (/\.(css|json)$/u.test(resolved)) continue
      queue.push(resolved)
    }
  }
  return seen
}

describe('Cahier Mobilité v2 — frontière des clients sémantiques v1 (#1505)', () => {
  it('le graphe du Cahier n’atteint aucun client sémantique v1', () => {
    const reachable = reachableFrom(['views/TerritoireView.vue', 'fiche/mobilite/ProductionMobiliteV2.vue'])
    expect(reachable.size).toBeGreaterThan(20)
    const offenders = [...reachable]
      .map((file) => relative(srcRoot, file).replaceAll('\\', '/'))
      .filter((relativePath) => FORBIDDEN.some((name) => relativePath.includes(name)))
    expect(offenders).toEqual([])
  })

  it('le Bac à sable et les sections AEDAR restent hors des clients v1', () => {
    const reachable = reachableFrom(['fiche/prototype/AedarEquipmentExplorerCahier.vue', 'fiche/content/aedarAccessSection.ts'])
    for (const file of reachable) {
      const relativePath = relative(srcRoot, file).replaceAll('\\', '/')
      expect(FORBIDDEN.some((name) => relativePath.includes(name)), relativePath).toBe(false)
    }
  })
})
