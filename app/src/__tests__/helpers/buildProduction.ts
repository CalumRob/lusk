/**
 * Production-build helpers for the bundle guards (node environment only) :
 * one real `vite build` of the app entry, and the text of its dist. Shared
 * by the guards that must prove dev-only code never reaches the bundle —
 * a fixture importing only a loader would miss a static-import leak from
 * the views, so these build the REAL entry (#1655 revue).
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function textesDuDist(sortie: string): string {
  const textes: string[] = []
  const parcours = (dossier: string): void => {
    for (const entree of readdirSync(dossier, { withFileTypes: true })) {
      const chemin = path.join(dossier, entree.name)
      if (entree.isDirectory()) parcours(chemin)
      else textes.push(readFileSync(chemin, 'utf8'))
    }
  }
  parcours(sortie)
  return textes.join('\n')
}

/**
 * Un vrai `vite build` (CLI) de l’app, en production explicite
 * (`NODE_ENV=production` : sans lui, un worker vitest ferait définir DEV à
 * vrai). Rend le dossier `dist` produit, hors dépôt.
 */
export function buildAppProduction(): string {
  const racineApp = fileURLToPath(new URL('../../../', import.meta.url))
  const sortie = path.join(mkdtempSync(path.join(tmpdir(), 'lusk-build-prod-')), 'dist')
  execFileSync(process.execPath, [
    path.join(racineApp, 'node_modules', 'vite', 'bin', 'vite.js'),
    'build', racineApp, '--outDir', sortie, '--emptyOutDir',
  ], { cwd: racineApp, stdio: 'pipe', env: { ...process.env, NODE_ENV: 'production' } })
  return sortie
}
