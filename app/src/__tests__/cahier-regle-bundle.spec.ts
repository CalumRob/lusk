// @vitest-environment node
/**
 * Aucun éditeur de Règle dans le bundle de production (#1655, ADR-0060
 * décision 3) : même garde que le dépôt (#1279) — un vrai `vite build` CLI
 * d’une fixture qui importe le chargeur réel ; en production la branche DEV
 * est morte et ni le panneau, ni ses libellés d’édition n’entrent dans le
 * bundle. L’évaluation des Règles, elle, reste livrée (Cahier publié).
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

function textesDuDist(sortie: string): string {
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

describe('règle — aucun éditeur de Règle dans le bundle de production (#1655)', () => {
  it('un build production du chargeur réel ne contient ni le panneau ni ses libellés d’édition', () => {
    const racineApp = fileURLToPath(new URL('../../', import.meta.url))
    const aPosix = (chemin: string) => chemin.replaceAll('\\', '/')
    const root = mkdtempSync(path.join(tmpdir(), 'garde-regle-'))
    const chargeur = aPosix(path.join(racineApp, 'src', 'cahier', 'chargerComposantConditionsPage.ts'))
    writeFileSync(path.join(root, 'index.html'), '<!doctype html><html><script type="module" src="/entry.js"></script></html>')
    writeFileSync(path.join(root, 'entry.js'), `import { composantConditionsPage } from '${chargeur}'\nglobalThis.__composantRegle = composantConditionsPage\n`)
    const config = path.join(root, 'fixture.config.mjs')
    writeFileSync(config, [
      `import vue from '${aPosix(path.join(racineApp, 'node_modules', '@vitejs', 'plugin-vue', 'dist', 'index.mjs'))}'`,
      `export default { plugins: [vue()], resolve: { alias: { '@': '${aPosix(path.join(racineApp, 'src'))}', vue: '${aPosix(path.join(racineApp, 'node_modules', 'vue'))}' } } }`,
      '',
    ].join('\n'))
    const sortie = path.resolve(root, 'out')
    execFileSync(process.execPath, [
      path.join(racineApp, 'node_modules', 'vite', 'bin', 'vite.js'),
      'build', root, '--config', config, '--outDir', sortie, '--emptyOutDir',
    ], { cwd: racineApp, stdio: 'pipe', env: { ...process.env, NODE_ENV: 'production' } })
    const textes = textesDuDist(sortie)
    expect(textes).not.toContain('data-conditions-page-appliquer')
    expect(textes).not.toContain('data-regle-modele-ouvrir')
    expect(textes).not.toContain('La page ne paraît')
    expect(textes).not.toContain('Retirer la règle de cette page')
    expect(textes).not.toContain('PanneauConditionsPage')
  }, 60_000)
})
