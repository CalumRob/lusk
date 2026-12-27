// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createServer as creerServeurTcp } from 'node:net'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { build, resolveConfig } from 'vite'

import {
  enregistrerDansDepot,
  lireFichiersDepot,
  manifesteDepot,
  POINT_ENTREE_DEPOT,
  publierDepotEnBuild,
  type ModulePublicationDepot,
} from '../../scripts/depot-publie'
import * as publication from '../cahier/publication'
import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '../cahier/cahier'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function repertoireTemporaire(nom = 'depot-'): string {
  const parent = path.join(os.tmpdir(), 'lusk-depot-test')
  mkdirSync(parent, { recursive: true })
  const root = mkdtempSync(path.join(parent, nom))
  dirs.push(root)
  return root
}

const IDENTITE = 'b'.repeat(64)

function cahierFixture(): Cahier {
  const resultat = parseCahier({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-fixture',
    title: 'Habitat',
    pages: [{
      id: 'p1',
      title: 'Page',
      document: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contenu répété pour la compression. '.repeat(40) }] }],
      },
    }],
    territoire: { type: 'commune', id: '35238', nom: 'Rennes' },
  })
  if (!resultat.ok) throw new Error('fixture invalide')
  return resultat.cahier
}

function racineApp(): string {
  return fileURLToPath(new URL('../../', import.meta.url))
}

async function buildAvecDepot(root: string, depot: string, outDir = 'out'): Promise<string> {
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><html><script type="module" src="/entry.js"></script></html>')
  writeFileSync(path.join(root, 'entry.js'), 'document.body.textContent = "built"')
  const sortieCible = path.resolve(root, outDir)
  await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'silent',
    plugins: [publierDepotEnBuild(depot, racineApp())],
    build: { outDir, emptyOutDir: false },
  })
  return sortieCible
}

describe('depot-publie — émission au build (#1279)', () => {
  it('émet chaque fichier sous son identité, sa copie compressée et le manifeste', async () => {
    const root = repertoireTemporaire()
    const depot = path.join(root, 'publies')
    mkdirSync(depot, { recursive: true })
    const identiteReelle = await publication.identiteContenu(cahierFixture())
    const source = `${JSON.stringify(cahierFixture(), null, 2)}\n`
    writeFileSync(path.join(depot, `${identiteReelle}.json`), source)
    const sortie = await buildAvecDepot(root, depot)

    expect(readFileSync(path.join(sortie, 'cahiers', `${identiteReelle}.json`), 'utf8')).toBe(source)
    const compresse = readFileSync(path.join(sortie, 'cahiers', `${identiteReelle}.json.gz`))
    expect(compresse.byteLength).toBeLessThan(Buffer.byteLength(source))
    expect(gunzipSync(compresse).toString('utf8')).toBe(source)
    expect(JSON.parse(readFileSync(path.join(sortie, 'cahiers', 'index.json'), 'utf8'))).toEqual([
      { identite: identiteReelle, titre: 'Habitat', modele: false },
    ])
  })

  it('un répertoire absent publie un manifeste vide, sans échouer', async () => {
    const root = repertoireTemporaire()
    const sortie = await buildAvecDepot(root, path.join(root, 'absent'))
    expect(JSON.parse(readFileSync(path.join(sortie, 'cahiers', 'index.json'), 'utf8'))).toEqual([])
    expect(readdirSync(path.join(sortie, 'cahiers'))).toEqual(['index.json'])
  })

  it('refuse bruyamment un fichier mal nommé ou un JSON illisible', async () => {
    const root = repertoireTemporaire()
    const depot = path.join(root, 'publies')
    mkdirSync(depot, { recursive: true })
    writeFileSync(path.join(depot, 'habitat.json'), '{}')
    await expect(buildAvecDepot(root, depot)).rejects.toThrow(/mal nommé/)

    const root2 = repertoireTemporaire()
    const depot2 = path.join(root2, 'publies')
    mkdirSync(depot2, { recursive: true })
    writeFileSync(path.join(depot2, `${IDENTITE}.json`), '{pas du json')
    await expect(buildAvecDepot(root2, depot2)).rejects.toThrow(/illisible/)
  })

  it('le build lui-même refuse un schéma invalide, une Formule en Modèle et une identité mensongère', async () => {
    const cas = async (nomFichier: string, contenu: unknown, motif: RegExp) => {
      const root = repertoireTemporaire()
      const depot = path.join(root, 'publies')
      mkdirSync(depot, { recursive: true })
      writeFileSync(path.join(depot, nomFichier), JSON.stringify(contenu))
      await expect(buildAvecDepot(root, depot)).rejects.toThrow(motif)
    }
    const cahier = cahierFixture()
    // Schéma invalide (version inconnue).
    await cas(`${'c'.repeat(64)}.json`, { ...cahier, schemaVersion: 99 }, /invalide.*schemaVersion/)
    // Formule dans un Modèle (territoire ouvert).
    await cas(`${'d'.repeat(64)}.json`, {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'c-modele', title: 'Modèle', territoire: null,
      pages: [{
        id: 'p1', title: 'P',
        document: {
          type: 'doc',
          content: [{
            type: 'figure',
            attrs: {
              spec: {
                prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
                encodings: { x: { formula: { expression: 'A / B' } } }, display: {}, texts: {},
              },
            },
          }],
        },
      }],
    }, /formule-modele/)
    // Cahier valide sous un nom qui n'est pas son identité.
    await cas(`${'e'.repeat(64)}.json`, cahier, /identité mensongère/)
  }, 60_000)

  it('lit le dépôt trié par identité et compose le manifeste', () => {
    const depot = repertoireTemporaire()
    const autre = 'a'.repeat(64)
    writeFileSync(path.join(depot, `${IDENTITE}.json`), JSON.stringify({ title: 'B', territoire: null }))
    writeFileSync(path.join(depot, `${autre}.json`), JSON.stringify({ title: 'A' }))
    writeFileSync(path.join(depot, 'README.md'), 'ignoré')
    const fichiers = lireFichiersDepot(depot)
    expect(fichiers.map((fichier) => fichier.identite)).toEqual([autre, IDENTITE])
    expect(JSON.parse(manifesteDepot(fichiers))).toEqual([
      { identite: autre, titre: 'A', modele: true },
      { identite: IDENTITE, titre: 'B', modele: true },
    ])
  })

  it('un vite build nu (config réelle) refuse un fichier invalide du dépôt', () => {
    // La porte est dans l'émetteur : aucun pas vitest préalable ne masque un
    // fichier que le plugin laisserait passer. Échec en buildStart, avant
    // le bundling — rapide.
    const racine = racineApp()
    const depot = path.join(repertoireTemporaire(), 'publies')
    mkdirSync(depot, { recursive: true })
    writeFileSync(path.join(depot, `${'f'.repeat(64)}.json`), JSON.stringify({ schemaVersion: 99, id: 'c', title: 'T', pages: [] }))
    const resultat = spawnSync(process.execPath, [
      path.join(racine, 'node_modules', 'vite', 'bin', 'vite.js'),
      'build', '--outDir', path.join(repertoireTemporaire(), 'out-cli'), '--emptyOutDir',
    ], { cwd: racine, encoding: 'utf8', env: { ...process.env, LUSK_DEPOT_DIR: depot, NODE_ENV: 'production' } })
    expect(resultat.status).not.toBe(0)
    expect(`${resultat.stdout}${resultat.stderr}`).toMatch(/invalide/)
  }, 60_000)

  it('Vite réserve le plugin d’écriture au serve et l’émission au build', async () => {
    const configFile = path.resolve('vite.config.ts')
    for (const command of ['serve', 'build'] as const) {
      const config = await resolveConfig({ configFile }, command)
      const noms = config.plugins.map((plugin) => plugin.name)
      expect(noms.includes('depot-publie-dev'), command).toBe(command === 'serve')
      expect(noms.includes('depot-publie-build'), command).toBe(command === 'build')
    }
  })
})

describe('depot-publie — enregistrement en développement (#1279)', () => {
  const modulePublication = publication as unknown as ModulePublicationDepot

  it('écrit le JSON lisible sous l’identité calculée du contenu', async () => {
    const depot = path.join(repertoireTemporaire(), 'cahiers')
    const cahier = cahierFixture()
    const resultat = await enregistrerDansDepot(depot, modulePublication, JSON.parse(JSON.stringify(cahier)))
    expect(resultat.statut).toBe(200)
    const identite = await publication.identiteContenu(cahier)
    expect(resultat.corps).toMatchObject({ identite, modele: false })
    expect(resultat.corps.chemin).toBe(path.resolve(depot, `${identite}.json`))
    const chemin = path.join(depot, `${identite}.json`)
    expect(existsSync(chemin)).toBe(true)
    const relu = JSON.parse(readFileSync(chemin, 'utf8')) as Cahier
    expect(await publication.identiteContenu(relu)).toBe(identite)
    expect(readFileSync(chemin, 'utf8')).toContain('\n  "schemaVersion"')
  })

  it('éditer un fichier publié garde la version précédente joignable par son identité', async () => {
    const depot = path.join(repertoireTemporaire(), 'cahiers')
    const premiereVersion = cahierFixture()
    const premiere = await enregistrerDansDepot(depot, modulePublication, premiereVersion)
    const versionEditee = parseCahier({ ...premiereVersion, title: 'Habitat, version éditée' })
    if (!versionEditee.ok) throw new Error('fixture éditée invalide')
    const second = await enregistrerDansDepot(depot, modulePublication, versionEditee.cahier)
    expect(second.corps.identite).not.toBe(premiere.corps.identite)
    expect(readdirSync(depot).sort()).toEqual([
      `${premiere.corps.identite}.json`,
      `${second.corps.identite}.json`,
    ].sort())
    const ancienneVersion = JSON.parse(readFileSync(path.join(depot, `${premiere.corps.identite}.json`), 'utf8')) as Cahier
    expect(await publication.identiteContenu(ancienneVersion)).toBe(premiere.corps.identite)
  })

  it('réenregistrer le même contenu garde la même identité, sans doublon', async () => {
    const depot = path.join(repertoireTemporaire(), 'cahiers')
    const cahier = cahierFixture()
    const premier = await enregistrerDansDepot(depot, modulePublication, cahier)
    const second = await enregistrerDansDepot(depot, modulePublication, cahier)
    expect(second.corps.identite).toBe(premier.corps.identite)
    expect(readdirSync(depot)).toEqual([`${premier.corps.identite}.json`])
  })

  it('refuse une Formule dans un Modèle et un Cahier invalide, sans rien écrire', async () => {
    const depot = path.join(repertoireTemporaire(), 'cahiers')
    const modeleFormule = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'c1', title: 'M', territoire: null,
      pages: [{
        id: 'p1', title: 'P',
        document: {
          type: 'doc',
          content: [{
            type: 'figure',
            attrs: {
              spec: {
                prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
                encodings: { x: { formula: { expression: 'A / B' } } }, display: {}, texts: {},
              },
            },
          }],
        },
      }],
    }
    const refuse = await enregistrerDansDepot(depot, modulePublication, modeleFormule)
    expect(refuse.statut).toBe(422)
    expect(refuse.corps.raison).toBe('formule-modele')
    const invalide = await enregistrerDansDepot(depot, modulePublication, { schemaVersion: 99 })
    expect(invalide.statut).toBe(422)
    expect(existsSync(depot)).toBe(false)
  })

  it('le dev server seul expose l’enregistrement et la lecture des fichiers', async () => {
    // Le vrai CLI `vite`, comme `npm run dev`, mais le dépôt est injecté par
    // LUSK_DEPOT_DIR vers un répertoire temporaire : un run interrompu ne
    // laisse jamais de fichier dans l'arbre source. Le setup global
    // remplace fetch par un 404 : on le retire pour parler au vrai serveur.
    vi.unstubAllGlobals()
    const racineApp = fileURLToPath(new URL('../../', import.meta.url))
    const depotTemporaire = path.join(repertoireTemporaire(), 'cahiers')
    const cahier = cahierFixture()
    const identiteAttendue = await publication.identiteContenu(cahier)
    const fichierFixture = path.join(depotTemporaire, `${identiteAttendue}.json`)

    const port = await new Promise<number>((resolve, reject) => {
      const sonde = creerServeurTcp()
      sonde.listen(0, '127.0.0.1', () => {
        const adresse = sonde.address() as { port: number }
        sonde.close(() => resolve(adresse.port))
      })
      sonde.on('error', reject)
    })
    const base = `http://127.0.0.1:${port}`
    const processus: ChildProcess = spawn(
      process.execPath,
      [path.join(racineApp, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
      { cwd: racineApp, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LUSK_DEPOT_DIR: depotTemporaire } },
    )
    let sortieProcessus = ''
    processus.stdout?.on('data', (morceau: Buffer) => { sortieProcessus += morceau.toString() })
    processus.stderr?.on('data', (morceau: Buffer) => { sortieProcessus += morceau.toString() })
    processus.on('error', (erreur) => { sortieProcessus += `\nerreur de lancement : ${erreur.message}` })
    try {
      const limite = Date.now() + 20_000
      for (;;) {
        if (processus.exitCode !== null) throw new Error(`le dev server s’est arrêté (${processus.exitCode}) : ${sortieProcessus}`)
        try {
          const sondeReponse = await fetch(`${base}/cahiers/index.json`)
          if (sondeReponse.ok) break
        } catch { /* le serveur démarre */ }
        if (Date.now() > limite) throw new Error(`le dev server ne répond pas (racine ${racineApp}, port ${port}) : ${sortieProcessus}`)
        await new Promise((resolve) => setTimeout(resolve, 250))
      }

      const post = await fetch(`${base}/__lusk/depot/cahiers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cahier),
      })
      expect(post.status).toBe(200)
      const corps = await post.json() as { identite: string; modele: boolean }
      expect(corps.identite).toBe(identiteAttendue)
      expect(corps.modele).toBe(false)
      expect(existsSync(fichierFixture)).toBe(true)

      const lu = await fetch(`${base}/cahiers/${corps.identite}.json`)
      expect(lu.status).toBe(200)
      expect(await lu.json()).toEqual(JSON.parse(JSON.stringify(cahier)))

      const manifeste = await fetch(`${base}/cahiers/index.json`)
      const liste = await manifeste.json() as Array<{ identite: string }>
      expect(liste.some((entree) => entree.identite === corps.identite)).toBe(true)

      const refuse = await fetch(`${base}/__lusk/depot/cahiers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ schemaVersion: 99 }),
      })
      expect(refuse.status).toBe(422)

      const absent = await fetch(`${base}/cahiers/${'c'.repeat(64)}.json`)
      expect(absent.status).toBe(404)
    } finally {
      processus.kill()
      rmSync(fichierFixture, { force: true })
    }
  }, 60_000)
})

describe('depot-publie — aucun chemin d’écriture en production (#1279)', () => {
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

  /**
   * Un vrai `vite build` (CLI) d'une fixture qui importe le chargeur réel :
   * en production, la branche DEV est morte et le composant, son libellé et
   * le point d'entrée sortent du bundle. (L'API `build()` sous vitest ne
   * définit pas DEV de la même façon — vérifié pendant #1279.)
   */
  function buildCliGardeDepot(): string {
    const racineApp = fileURLToPath(new URL('../../', import.meta.url))
    const aPosix = (chemin: string) => chemin.replaceAll('\\', '/')
    const root = repertoireTemporaire('garde-')
    const chargeur = aPosix(path.join(racineApp, 'src', 'cahier', 'chargerComposantDepot.ts'))
    writeFileSync(path.join(root, 'index.html'), '<!doctype html><html><script type="module" src="/entry.js"></script></html>')
    writeFileSync(path.join(root, 'entry.js'), `import { composantEnregistrerDepot } from '${chargeur}'\nglobalThis.__composantDepot = composantEnregistrerDepot\n`)
    const config = path.join(root, 'fixture.config.mjs')
    writeFileSync(config, [
      `import vue from '${aPosix(path.join(racineApp, 'node_modules', '@vitejs', 'plugin-vue', 'dist', 'index.mjs'))}'`,
      `export default { plugins: [vue()], resolve: { alias: { '@': '${aPosix(path.join(racineApp, 'src'))}', vue: '${aPosix(path.join(racineApp, 'node_modules', 'vue'))}' } } }`,
      '',
    ].join('\n'))
    const sortie = path.resolve(root, 'out')
    // NODE_ENV=production explicite : sans lui, le worker vitest
    // (NODE_ENV=test) ferait définir DEV à vrai par Vite dans le build.
    execFileSync(process.execPath, [
      path.join(racineApp, 'node_modules', 'vite', 'bin', 'vite.js'),
      'build', root, '--config', config, '--outDir', sortie, '--emptyOutDir',
    ], { cwd: racineApp, stdio: 'pipe', env: { ...process.env, NODE_ENV: 'production' } })
    return sortie
  }

  it('un build de production ne contient ni le point d’entrée ni le libellé d’enregistrement', () => {
    const textes = textesDuDist(buildCliGardeDepot())
    expect(textes).not.toContain(POINT_ENTREE_DEPOT)
    expect(textes).not.toContain('Enregistrer dans le dépôt')
  }, 60_000)
})
