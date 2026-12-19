import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'

const FICHIERS_WORKER = ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs'] as const

export interface ActifMapLibreWorker {
  nomFichier: (typeof FICHIERS_WORKER)[number]
  source: Buffer
}

/**
 * Résout les fichiers worker de MapLibre depuis le paquet installé dans
 * `racineApp`. Les deux fichiers doivent être servis côte à côte sous leur nom
 * exact : le worker importe `./maplibre-gl-shared.mjs` et le chunk construit
 * résout le worker par `new URL('./maplibre-gl-worker.mjs', import.meta.url)`.
 */
export function actifsMapLibreWorker(racineApp: string): ActifMapLibreWorker[] {
  // Résolution via le paquet installé (pas de chemin utilisateur codé en dur).
  // On ancre le require sur le package.json de l'app pour suivre la résolution
  // Node normale, avec repli sur node_modules/ direct.
  let dist: string
  try {
    const require = createRequire(path.join(racineApp, 'package.json'))
    const paquet = require.resolve('maplibre-gl/package.json')
    dist = path.join(path.dirname(paquet), 'dist')
  } catch {
    dist = path.join(racineApp, 'node_modules', 'maplibre-gl', 'dist')
  }
  return FICHIERS_WORKER.map((nomFichier) => ({
    nomFichier,
    source: readFileSync(path.join(dist, nomFichier)),
  }))
}

/**
 * Émet les actifs worker de MapLibre dans le bundle de production. Sans ça,
 * Vite/Rollup ne détecte pas la référence `new URL(\`./${t}\`, import.meta.url)`
 * de maplibre-gl (nom de fichier dynamique) et le worker manque dans dist/ :
 * nginx sert alors index.html en fallback SPA et la carte reste vide (#1214).
 */
export function copierMapLibreWorkerEnBuild(): Plugin {
  let racine = ''
  let dirActifs = 'assets'
  return {
    name: 'copier-maplibre-worker-build',
    apply: 'build',
    configResolved(config: ResolvedConfig) {
      racine = config.root
      dirActifs = config.build.assetsDir
    },
    generateBundle() {
      for (const actif of actifsMapLibreWorker(racine)) {
        this.emitFile({
          type: 'asset',
          fileName: path.posix.join(dirActifs, actif.nomFichier),
          source: actif.source,
        })
      }
    },
  }
}
