import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  actifsMapLibreWorker,
  copierMapLibreWorkerEnBuild,
} from '../../scripts/copy-maplibre-worker-build'

function racineApp(): string {
  // Racine de app/ (contient package.json et node_modules).
  const url = new URL('../../', import.meta.url)
  if (url.protocol === 'file:') return fileURLToPath(url)
  // Vitest/Vite sert les modules via /@fs/ en dev transform.
  const p = decodeURIComponent(url.pathname).replace(/^\/@fs\//, '/')
  return p.match(/^\/[A-Za-z]:\//) ? p.slice(1) : p
}

describe('copier-maplibre-worker-en-build', () => {
  it('résout les deux fichiers worker de maplibre-gl depuis le paquet installé', () => {
    const actifs = actifsMapLibreWorker(racineApp())

    expect(actifs).toHaveLength(2)
    expect(actifs.map((a) => a.nomFichier)).toEqual([
      'maplibre-gl-worker.mjs',
      'maplibre-gl-shared.mjs',
    ])

    for (const actif of actifs) {
      expect(actif.source.length).toBeGreaterThan(0)
    }

    // Le worker importe le module partagé par son nom exact — les deux doivent
    // être servis côte à côte sous ces noms (sinon 404 -> index.html en SPA).
    const worker = actifs.find((a) => a.nomFichier === 'maplibre-gl-worker.mjs')
    expect(String(worker?.source)).toContain('maplibre-gl-shared.mjs')
  })

  it('expose un plugin Vite de build qui émet les actifs dans le dossier assets', () => {
    const plugin = copierMapLibreWorkerEnBuild()
    expect(plugin.name).toBe('copier-maplibre-worker-build')
    expect(plugin.apply).toBe('build')
    expect(typeof plugin.generateBundle).toBe('function')
  })

  it('émet les deux actifs avec un nom de fichier exact (pas de hash)', () => {
    const plugin = copierMapLibreWorkerEnBuild()
    const emis: Array<{ fileName: string; source: string | Uint8Array }> = []
    const contexte = {
      emitFile(actif: { type: 'asset'; fileName: string; source: string | Uint8Array }) {
        emis.push({ fileName: actif.fileName, source: actif.source })
      },
    }

    // Simule le cycle de vie Vite : configResolved puis generateBundle.
    // @ts-expect-error appel direct du hook pour le test unitaire
    plugin.configResolved({ root: racineApp(), build: { assetsDir: 'assets' } })
    // @ts-expect-error appel direct du hook pour le test unitaire
    plugin.generateBundle.call(contexte)

    expect(emis.map((a) => a.fileName).sort()).toEqual([
      'assets/maplibre-gl-shared.mjs',
      'assets/maplibre-gl-worker.mjs',
    ])
    const worker = emis.find((a) => a.fileName.endsWith('maplibre-gl-worker.mjs'))
    expect(String(worker?.source)).toContain('maplibre-gl-shared.mjs')
  })
})
