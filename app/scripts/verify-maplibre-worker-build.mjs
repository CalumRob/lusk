import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const FICHIERS = ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']

/**
 * Vérifie que le build de production contient les actifs worker MapLibre
 * résolus à l'exécution par le chunk carte (#1214). Retourne la liste des
 * problèmes (vide = OK).
 */
export function verifierActifsMapLibreWorker(dirActifs) {
  const problemes = []
  for (const nom of FICHIERS) {
    const chemin = path.join(dirActifs, nom)
    if (!existsSync(chemin)) {
      problemes.push(`actif manquant: ${chemin}`)
    }
  }

  const worker = path.join(dirActifs, 'maplibre-gl-worker.mjs')
  if (existsSync(worker)) {
    const source = readFileSync(worker, 'utf8')
    if (!source.includes('./maplibre-gl-shared.mjs')) {
      problemes.push(`le worker ne référence plus ./maplibre-gl-shared.mjs: ${worker}`)
    }
  }

  return problemes
}

export function verifierActifsMapLibreWorkerOuEchouer(dirActifs) {
  const problemes = verifierActifsMapLibreWorker(dirActifs)
  if (problemes.length > 0) {
    const message = [
      '[verify-maplibre-worker-build] build carte cassé (#1214): actifs worker MapLibre manquants ou invalides.',
      ...problemes.map((p) => `- ${p}`),
      'Le chunk carte résout le worker par new URL("./maplibre-gl-worker.mjs", import.meta.url); sans ces fichiers nginx sert index.html.',
    ].join('\n')
    throw new Error(message)
  }
  return { ok: true, dirActifs, fichiers: [...FICHIERS] }
}

function estPointEntree() {
  const argv1 = process.argv[1]
  if (!argv1) return false
  return import.meta.url === pathToFileURL(argv1).href
}

if (estPointEntree()) {
  const dirActifs = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(process.cwd(), 'dist/assets')
  try {
    const resultat = verifierActifsMapLibreWorkerOuEchouer(dirActifs)
    console.log(`[verify-maplibre-worker-build] OK: ${resultat.fichiers.join(', ')} présents dans ${resultat.dirActifs}`)
  } catch (erreur) {
    console.error(erreur instanceof Error ? erreur.message : String(erreur))
    process.exitCode = 1
  }
}
