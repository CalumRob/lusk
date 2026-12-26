import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import path from 'node:path'

import type { Plugin, ViteDevServer } from 'vite'
import type { ServerResponse } from 'node:http'
import type { Connect } from 'vite'

/**
 * Le dépôt des Cahiers publiés (#1279, ADR-0051 décision 10) : des JSON
 * lisibles dans la couche contenu de l'app (`src/contenu/cahiers/`), nommés
 * par leur identité de contenu, servis compressés au build.
 *
 * Ce module ne connaît que le système de fichiers. La validation de schéma
 * (ADR-0052) vit dans `src/cahier/publication.ts` : au build, elle est la
 * porte `cahier-depot-validation.spec.ts` que `npm run build` exécute avant
 * Vite (le bundling de la config ne résout pas l'alias `@/` des modules de
 * l'app) ; en développement, le serveur charge le même module par
 * `ssrLoadModule` pour valider avant d'écrire.
 */

export const POINT_ENTREE_DEPOT = '/__lusk/depot/cahiers'
const TAILLE_MAX_CORPS = 2_000_000
const MOTIF_IDENTITE = /^[0-9a-f]{64}$/
const MOTIF_FICHIER_DEPOT = /^([0-9a-f]{64})\.json$/

export interface FichierDepot {
  identite: string
  /** Le contenu exact du fichier du dépôt, tel qu'on le sert. */
  source: string
  titre: string
  modele: boolean
}

function erreurDepot(message: string): Error {
  return new Error(`[depot-publie] ${message}`)
}

/**
 * Lit le dépôt : un fichier par identité. Tout `.json` mal nommé ou
 * illisible fait échouer bruyamment plutôt que de publier à moitié.
 */
export function lireFichiersDepot(repertoire: string): FichierDepot[] {
  if (!existsSync(repertoire)) return []
  const fichiers: FichierDepot[] = []
  for (const nom of readdirSync(repertoire).sort()) {
    if (!nom.endsWith('.json')) continue
    const correspondance = MOTIF_FICHIER_DEPOT.exec(nom)
    if (!correspondance) {
      throw erreurDepot(`fichier mal nommé « ${nom} » dans ${repertoire} : l’identité (64 caractères hexadécimaux) fait le nom du fichier`)
    }
    const identite = correspondance[1]!
    const source = readFileSync(path.join(repertoire, nom), 'utf8')
    let brut: unknown
    try {
      brut = JSON.parse(source)
    } catch {
      throw erreurDepot(`JSON illisible dans le fichier du dépôt « ${nom} »`)
    }
    const record = (typeof brut === 'object' && brut !== null ? brut : {}) as Record<string, unknown>
    fichiers.push({
      identite,
      source,
      titre: typeof record.title === 'string' ? record.title : '',
      modele: !record.territoire,
    })
  }
  return fichiers.sort((a, b) => (a.identite < b.identite ? -1 : a.identite > b.identite ? 1 : 0))
}

/** Le manifeste servi : les identités présentes, leur titre et leur nature. */
export function manifesteDepot(fichiers: readonly FichierDepot[]): string {
  return `${JSON.stringify(fichiers.map((fichier) => ({ identite: fichier.identite, titre: fichier.titre, modele: fichier.modele })), null, 2)}\n`
}

/* ------------------------------------------------------------ côté build */

/**
 * Émet chaque fichier du dépôt sous `/cahiers/<identité>.json`, sa copie
 * compressée `.gz` pour le service, et le manifeste `/cahiers/index.json`.
 * La validation de schéma est la porte du build (voir l'en-tête).
 */
export function publierDepotEnBuild(repertoire: string): Plugin {
  return {
    name: 'depot-publie-build',
    apply: 'build',
    generateBundle() {
      const fichiers = lireFichiersDepot(repertoire)
      for (const fichier of fichiers) {
        this.emitFile({ type: 'asset', fileName: `cahiers/${fichier.identite}.json`, source: fichier.source })
        this.emitFile({ type: 'asset', fileName: `cahiers/${fichier.identite}.json.gz`, source: gzipSync(fichier.source) })
      }
      this.emitFile({ type: 'asset', fileName: 'cahiers/index.json', source: manifesteDepot(fichiers) })
    },
  }
}

/* -------------------------------------------------------- côté dev server */

/** La surface du module de publication que le dev server emploie. */
export interface ModulePublicationDepot {
  validerCahierPublie(valeur: unknown): { ok: true; cahier: unknown } | { ok: false; raison: string; detail: string }
  identiteContenu(cahier: never): Promise<string>
  estModele(cahier: never): boolean
}

export interface ResultatEnregistrement {
  statut: number
  corps: Record<string, unknown>
}

/**
 * Le cœur de l'enregistrement, testable sans serveur : valide avec la loi
 * du Cahier publié, puis écrit le JSON lisible sous son identité. Le nom du
 * fichier vient du contenu calculé ici, jamais du corps de la requête.
 */
export async function enregistrerDansDepot(
  repertoire: string,
  modulePublication: ModulePublicationDepot,
  brut: unknown,
): Promise<ResultatEnregistrement> {
  const validation = modulePublication.validerCahierPublie(brut)
  if (!validation.ok) {
    return { statut: 422, corps: { erreur: validation.detail, raison: validation.raison } }
  }
  const cahier = validation.cahier as never
  const identite = await modulePublication.identiteContenu(cahier)
  mkdirSync(repertoire, { recursive: true })
  writeFileSync(path.join(repertoire, `${identite}.json`), `${JSON.stringify(validation.cahier, null, 2)}\n`, 'utf8')
  return {
    statut: 200,
    corps: {
      identite,
      chemin: `app/src/contenu/cahiers/${identite}.json`,
      modele: modulePublication.estModele(cahier),
    },
  }
}

function repondreJson(res: ServerResponse, statut: number, corps: Record<string, unknown>): void {
  res.statusCode = statut
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(corps))
}

async function lireCorps(req: Connect.IncomingMessage): Promise<string> {
  const morceaux: Buffer[] = []
  let taille = 0
  for await (const morceau of req) {
    const tampon = morceau as Buffer
    taille += tampon.length
    if (taille > TAILLE_MAX_CORPS) throw erreurDepot('corps trop volumineux')
    morceaux.push(tampon)
  }
  return Buffer.concat(morceaux).toString('utf8')
}

/**
 * Le serveur de développement seul : l'enregistrement dans le dépôt
 * (`POST /__lusk/depot/cahiers`, validé avant écriture) et la lecture des
 * fichiers publiés (`GET /cahiers/<identité>.json`). Aucun de ces chemins
 * n'existe dans le build de production.
 */
export function servirDepotEnDev(repertoire: string): Plugin {
  let modulePublication: ModulePublicationDepot | null = null
  async function chargerModule(serveur: ViteDevServer): Promise<ModulePublicationDepot> {
    if (!modulePublication) {
      modulePublication = await serveur.ssrLoadModule('/src/cahier/publication.ts') as unknown as ModulePublicationDepot
    }
    return modulePublication
  }
  return {
    name: 'depot-publie-dev',
    apply: 'serve',
    configureServer(serveur) {
      serveur.middlewares.use((req, res, suivant) => {
        void (async () => {
          const url = (req.url ?? '').split('?')[0]!
          if (req.method === 'POST' && url === POINT_ENTREE_DEPOT) {
            try {
              const texte = await lireCorps(req)
              let brut: unknown
              try {
                brut = JSON.parse(texte)
              } catch {
                repondreJson(res, 400, { erreur: 'JSON illisible' })
                return
              }
              const resultat = await enregistrerDansDepot(repertoire, await chargerModule(serveur), brut)
              repondreJson(res, resultat.statut, resultat.corps)
            } catch (erreur) {
              repondreJson(res, 500, { erreur: erreur instanceof Error ? erreur.message : 'erreur inconnue' })
            }
            return
          }
          const correspondance = /^\/cahiers\/(index|[0-9a-f]{64})\.json$/.exec(url)
          if (req.method === 'GET' && correspondance) {
            try {
              const fichiers = lireFichiersDepot(repertoire)
              const nom = correspondance[1]!
              const source = nom === 'index'
                ? manifesteDepot(fichiers)
                : fichiers.find((fichier) => fichier.identite === nom)?.source
              if (source === undefined) {
                res.statusCode = 404
                res.setHeader('Content-Type', 'text/plain; charset=utf-8')
                res.end('Cahier publié introuvable')
                return
              }
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
              res.setHeader('Content-Length', Buffer.byteLength(source))
              res.end(source)
            } catch (erreur) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'text/plain; charset=utf-8')
              res.end(erreur instanceof Error ? erreur.message : 'erreur inconnue')
            }
            return
          }
          suivant()
        })()
      })
    },
  }
}
