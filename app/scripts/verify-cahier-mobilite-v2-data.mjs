/**
 * Acceptance data check for the Mobilité Cahier v2 cutover (#1505).
 *
 * Opt-in — NOT part of `npm test`. Reads a running API v2 at LUSK_V2_ORIGIN
 * (default http://127.0.0.1:18089) and drives the REAL acquisition
 * (`app/src/fiche/mobilite/donneesMobiliteV2.ts`): the layer (`app/src/donnees/`)
 * and the law (`app/src/comparaison/loi.ts`). Every value, comparison reference,
 * rank, curve point, marker and source stamp is compared with an independent
 * recomputation from the raw API JSON (never with the law's aggregation helpers).
 * The built Cahier content (`resolveMobiliteThemeContent`) is cross-checked so
 * each figure plots the served facts and never a raw technical identifier.
 *
 * Run from app/:
 *   npm run verify:cahier-mobilite-v2-data
 * Environment:
 *   LUSK_V2_ORIGIN (default http://127.0.0.1:18089)
 *   LUSK_VERIFY_OUT (default E:\Temp\opencode\wave1\verify-1505\; a .json path accepted)
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createServer } from 'vite'

const appRoot = process.cwd()
const origin = (process.env.LUSK_V2_ORIGIN ?? 'http://127.0.0.1:18089').replace(/\/+$/u, '')
const outSetting = process.env.LUSK_VERIFY_OUT ?? 'E:\\Temp\\opencode\\wave1\\verify-1505\\'
const outFile = /\.json$/iu.test(outSetting)
  ? resolve(outSetting)
  : resolve(join(outSetting, 'rapport.json'))

const rawFetch = globalThis.fetch.bind(globalThis)
const layerRequests = []
const rapport = {
  script: 'verify-cahier-mobilite-v2-data',
  origin,
  generatedAt: new Date().toISOString(),
  totals: {
    targets: 0, targetsPassed: 0, targetsFailed: 0,
    checks: 0, failures: 0,
    facts: 0, comparisons: 0, ranks: 0, curvePoints: 0, markers: 0, contents: 0,
  },
  targets: [],
  failures: [],
  requests: { layer: 0, values: [], resources: [], scenarios: null },
}

/** Version du catalogue par ressource : chaque URL de valeurs porte `version=`. */
const versionParRessource = new Map()
function urlValeur (id, params = []) {
  const tous = [...params]
  const version = versionParRessource.get(id)
  if (version !== undefined) tous.push(`version=${encodeURIComponent(version)}`)
  return `/api/v2/values/${encodeURIComponent(id)}${tous.length ? `?${tous.join('&')}` : ''}`
}
function parametresUrl (url) {
  return [...new URL(url, 'http://lusk.test').searchParams.keys()]
}

/* --------------------------------------------------------------- raw API / fetch seam */

globalThis.fetch = (input, init) => {
  const texte = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input)
  if (texte.startsWith('/')) {
    layerRequests.push(texte)
    return rawFetch(`${origin}${texte}`, init)
  }
  return rawFetch(input, init)
}

async function getJson (chemin) {
  const reponse = await rawFetch(`${origin}${chemin}`, { headers: { accept: 'application/json' } })
  if (!reponse.ok) {
    const corps = await reponse.text().catch(() => '')
    throw new Error(`GET ${chemin} -> HTTP ${reponse.status} ${corps.slice(0, 200)}`)
  }
  return reponse.json()
}

function approxEgal (attendu, observe) {
  if (typeof attendu !== 'number' || !Number.isFinite(attendu)) return false
  if (typeof observe !== 'number' || !Number.isFinite(observe)) return false
  return Math.abs(attendu - observe) <= 1e-9 * Math.max(1, Math.abs(attendu))
}

const cacheBrut = new Map()
function lireRessourceBrute (id, options = {}) {
  const params = []
  for (const cible of options.cibles ?? []) params.push(`cibles=${encodeURIComponent(cible)}`)
  if (options.typequ) params.push(`typequ=${encodeURIComponent(options.typequ)}`)
  const query = params.length ? `?${params.join('&')}` : ''
  const cle = `${id}${query}`
  if (!cacheBrut.has(cle)) cacheBrut.set(cle, getJson(`/api/v2/values/${encodeURIComponent(id)}${query}`))
  return cacheBrut.get(cle)
}

const HORIZONS_AEDAR = ['5', '10', '15', '20']
const MODES_SYNTHESE_AEDAR = ['walk', 'transit', 'bike_lts2', 'bike_lts4', 'car']
const STATS_DISTRIBUTION_AEDAR = ['min', 'decile1', 'decile2', 'decile3', 'decile4',
  'decile5', 'decile6', 'decile7', 'decile8', 'decile9', 'max']
const TYPEQU_INITIAL = 'B207'
const HORIZON_PART = '15'

/* --------------------------------------------------------------- independent raw helpers */

function memesCoordonnees (a = {}, b = {}) {
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && a[k] === b[k])
}

function trouverLigne (raw, coordonnees) {
  return raw.rows.findIndex((ligne) => memesCoordonnees(ligne.coordinate, coordonnees))
}

function composanteValide (numerateur, denominateur) {
  return typeof numerateur === 'number' && Number.isFinite(numerateur) &&
    typeof denominateur === 'number' && Number.isFinite(denominateur) && denominateur > 0
}

/** Independent own cell: raw fraction/values × unit scale; null when not a value. */
function cellulePropreIndependante (raw, row, position, echelle) {
  const statut = row.statuses[position]
  if (statut !== 'measured') return null
  if (raw.descriptor.composable) {
    const n = row.numerators?.[position]
    const d = row.denominators?.[position]
    if (!composanteValide(n, d)) return null
    const v = (n / d) * echelle
    return Number.isFinite(v) ? v : null
  }
  const brute = row.values?.[position]
  if (typeof brute !== 'number' || !Number.isFinite(brute)) return null
  const v = brute * echelle
  return Number.isFinite(v) ? v : null
}

function combinaisonDuDescripteur (descripteur, coordonnees) {
  const declaration = descripteur.combinaison
  if (typeof declaration === 'string') return declaration
  if (declaration && typeof declaration === 'object' && !Array.isArray(declaration)) {
    const cles = Object.keys(declaration)
    const axe = (descripteur.axes ?? []).find((candidat) =>
      candidat.keys.length === cles.length &&
      candidat.keys.every((cle) => Object.prototype.hasOwnProperty.call(declaration, cle)))
    if (!axe) throw new Error(`combinaison sans axe correspondant pour ${descripteur.resource_id}`)
    const cle = coordonnees[axe.name]
    if (typeof cle !== 'string' || !Object.prototype.hasOwnProperty.call(declaration, cle)) {
      throw new Error(`combinaison sans clé ${axe.name} pour ${descripteur.resource_id}`)
    }
    return declaration[cle]
  }
  throw new Error(`combinaison absente pour ${descripteur.resource_id}`)
}

function membresEligiblesComposante (row, indices) {
  const retenus = []
  for (const index of indices) {
    if (row.statuses[index] !== 'measured') continue
    const n = row.numerators?.[index]
    const d = row.denominators?.[index]
    if (!composanteValide(n, d)) continue
    retenus.push({ n, d })
  }
  return retenus
}

function membresEligiblesValeur (row, indices) {
  const retenus = []
  for (const index of indices) {
    if (row.statuses[index] !== 'measured') continue
    const v = row.values?.[index]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    retenus.push(v)
  }
  return retenus
}

/** Independent group statistic (official shortcut, pooled mean or declared Combinaison). */
function statistiqueGroupeIndependante (raw, rowIndex, indices, coordonnees, echelle, positionOfficielle) {
  if (positionOfficielle !== null) {
    const row = raw.rows[rowIndex]
    return { value: cellulePropreIndependante(raw, row, positionOfficielle, echelle), eligibles: null }
  }
  const row = raw.rows[rowIndex]
  if (raw.descriptor.composable) {
    const retenus = membresEligiblesComposante(row, indices)
    if (!retenus.length) return { value: null, eligibles: [] }
    let sn = 0
    let sd = 0
    for (const { n, d } of retenus) { sn += n; sd += d }
    if (!Number.isFinite(sn) || !Number.isFinite(sd) || sd <= 0) return { value: null, eligibles: [] }
    const value = (sn / sd) * echelle
    return { value: Number.isFinite(value) ? value : null, eligibles: indices.filter((index) => {
      if (row.statuses[index] !== 'measured') return false
      const n = row.numerators?.[index]
      const d = row.denominators?.[index]
      return composanteValide(n, d) && Number.isFinite((n / d) * echelle)
    }) }
  }
  const valeurs = membresEligiblesValeur(row, indices)
  const eligibles = indices.filter((index) => {
    if (row.statuses[index] !== 'measured') return false
    const v = row.values?.[index]
    return typeof v === 'number' && Number.isFinite(v)
  })
  if (!valeurs.length) return { value: null, eligibles }
  const combinaison = combinaisonDuDescripteur(raw.descriptor, coordonnees)
  let brut
  switch (combinaison) {
    case 'somme': brut = valeurs.reduce((s, v) => s + v, 0); break
    case 'minimum': brut = Math.min(...valeurs); break
    case 'maximum': brut = Math.max(...valeurs); break
    case 'moyenne_des_valeurs': brut = valeurs.reduce((s, v) => s + v, 0) / valeurs.length; break
    default: throw new Error(`combinaison inconnue : ${combinaison}`)
  }
  const value = Number.isFinite(brut) ? brut * echelle : null
  return { value, eligibles }
}

function kindAttendu (descripteur, coordonnees) {
  if (descripteur.composable) return 'moyenne_poolee'
  const comb = combinaisonDuDescripteur(descripteur, coordonnees)
  if (comb === 'somme') return 'somme'
  if (comb === 'minimum') return 'minimum'
  if (comb === 'maximum') return 'maximum'
  if (comb === 'moyenne_des_valeurs') return 'moyenne_des_valeurs'
  throw new Error(`combinaison inconnue : ${comb}`)
}

function sourcesCelluleBrutes (raw, row, position) {
  const indexJeu = row.source_set_indexes?.[position]
  const jeu = indexJeu ? raw.descriptor.source_sets[indexJeu - 1] : undefined
  if (!jeu) return []
  return jeu.map((indexSource) => raw.descriptor.sources[indexSource - 1]).filter(Boolean)
}

function sourceDeCelluleBrute (raw, row, position) {
  return sourcesCelluleBrutes(raw, row, position)[0] ?? null
}

function cleSourceBrute (source) {
  return [source.source_id, source.vintage_id, source.observation_date ?? '', source.publication_date ?? ''].join('\u0000')
}

function signatureSourceBrute (source) {
  return JSON.stringify({
    source: (source.attribution ?? '').trim(),
    version: source.vintage_id ?? '',
    referenceDate: source.observation_date ?? null,
    publicationDate: source.publication_date ?? null,
    licence: source.license ?? null,
    url: (source.url ?? '').trim() || null,
  })
}

function signatureSourceContenu (source) {
  return JSON.stringify({
    source: source.source ?? '',
    version: source.version ?? '',
    referenceDate: source.referenceDate ?? null,
    publicationDate: source.publicationDate ?? null,
    licence: source.licence ?? null,
    url: source.url ?? null,
  })
}

function sourcesUniquesCellule (raw, row, position) {
  const attendues = []
  const vues = new Set()
  for (const source of sourcesCelluleBrutes(raw, row, position)) {
    const cle = cleSourceBrute(source)
    if (vues.has(cle)) continue
    vues.add(cle)
    attendues.push(signatureSourceBrute(source))
  }
  return attendues
}

function collecterFaits (valeur, faits = [], vus = new Set()) {
  if (!valeur || typeof valeur !== 'object' || vus.has(valeur)) return faits
  vus.add(valeur)
  if (Array.isArray(valeur)) {
    for (const item of valeur) collecterFaits(item, faits, vus)
    return faits
  }
  if (typeof valeur.key === 'string' && typeof valeur.unit === 'string' &&
      typeof valeur.availability === 'string' && ('sourceLineage' in valeur || 'provenance' in valeur)) {
    faits.push(valeur)
    return faits
  }
  for (const enfant of Object.values(valeur)) {
    if (enfant && typeof enfant === 'object') collecterFaits(enfant, faits, vus)
  }
  return faits
}

function attributionAfficheeAedar (source) {
  const attribution = (source.attribution ?? '').trim()
  return {
    label: attribution.toUpperCase().includes('AEDAR') ? 'AEDAR' : attribution || 'Source',
    version: source.vintage_id ?? '',
    url: (source.url ?? '').trim(),
    credit: source.license ?? null,
    sourceId: source.source_id,
    licence: source.license ?? '',
    referenceDate: source.observation_date ?? null,
    publicationDate: source.publication_date ?? null,
  }
}

function attributionAffichee (source) {
  if (!source) return null
  const attribution = source.attribution?.trim() ?? ''
  return attribution.toUpperCase().includes('AEDAR') ? 'AEDAR' : (attribution || 'Source')
}

function positionsEligiblesIndependantes (raw, rowIndex, groupe, echelle, positionOfficielle, stat) {
  const row = raw.rows[rowIndex]
  if (positionOfficielle !== null) {
    return groupe.filter((pos) => cellulePropreIndependante(raw, row, pos, echelle) !== null)
  }
  return stat?.eligibles ?? []
}

function rangIndependant (raw, rowIndex, positions, focalPos, echelle) {
  const row = raw.rows[rowIndex]
  const propre = cellulePropreIndependante(raw, row, focalPos, echelle)
  const valeurs = positions
    .map((pos) => cellulePropreIndependante(raw, row, pos, echelle))
    .filter((v) => typeof v === 'number' && Number.isFinite(v))
  if (propre === null) return null
  const meilleurs = valeurs.filter((v) => v > propre).length
  const egaux = valeurs.filter((v) => v === propre).length
  return { position: meilleurs + 1, size: valeurs.length, ties: egaux > 1 ? egaux : null }
}

/* --------------------------------------------------------------- membership & official shortcut */

function cleMembre (m) { return `${m.territory_type}:${m.territory_id}` }

function membresDuMemeNiveau (membres, type) {
  return membres
    .map((membre, position) => ({ membre, position }))
    .filter(({ membre }) => membre.territory_type === type)
}

function indexOfficiels (membres) {
  const communes = membres
    .map((membre, position) => ({ membre, position }))
    .filter(({ membre }) => membre.territory_type === 'commune')
  const cle = (positions) => [...positions].sort((a, b) => a - b).join(',')
  const parCommunePositions = new Map()
  const ajouter = (positions, positionOfficielle) => {
    if (!positions.length) return
    const k = cle(positions)
    if (!parCommunePositions.has(k)) parCommunePositions.set(k, positionOfficielle)
  }
  const nombreRegions = membres.filter((m) => m.territory_type === 'region').length
  membres.forEach((membre, position) => {
    if (membre.territory_type === 'epci') {
      ajouter(communes.filter(({ membre: c }) => c.epci_id === membre.territory_id).map(({ position: p }) => p), position)
    } else if (membre.territory_type === 'departement') {
      ajouter(communes.filter(({ membre: c }) => c.department_id === membre.territory_id).map(({ position: p }) => p), position)
    } else if (membre.territory_type === 'region' && nombreRegions === 1) {
      ajouter(communes.map(({ position: p }) => p), position)
    }
  })
  return parCommunePositions
}

function positionOfficielleDuGroupe (membres, officiels, groupe) {
  if (!groupe.length) return null
  if (groupe.length === 1) {
    const membre = membres[groupe[0]]
    if (membre && ['epci', 'departement', 'region'].includes(membre.territory_type)) return groupe[0]
  }
  if (!groupe.every((position) => membres[position]?.territory_type === 'commune')) return null
  return officiels.get([...groupe].sort((a, b) => a - b).join(',')) ?? null
}

function groupeAttendu (membres, focalPos, demande) {
  const focal = membres[focalPos]
  if (!focal) return { kind: null, groupe: [] }
  if (focal.territory_type === 'region') return { kind: null, groupe: [] }
  if (demande === '') return { kind: null, groupe: [] }
  if (typeof demande === 'string' && !['densite', 'bretagne', 'epci', 'littoral'].includes(demande)) {
    // membres tapés canoniques `type:id,type:id`
    const ids = demande.split(',').map((item) => {
      const [type, ...reste] = item.split(':')
      return `${type}:${reste.join(':')}`
    })
    const positions = ids
      .map((cle) => membres.findIndex((membre) => cleMembre(membre) === cle))
      .filter((position) => position >= 0)
    positions.sort((a, b) => a - b)
    return { kind: positions.length ? 'selection' : null, groupe: [...new Set(positions)] }
  }
  if (focal.territory_type === 'commune') {
    const preset = demande ?? (focal.epci_id ? 'epci' : 'bretagne')
    if (preset === 'epci') {
      const groupe = focal.epci_id
        ? membres.map((m, p) => (m.territory_type === 'commune' && m.epci_id === focal.epci_id ? p : -1)).filter((p) => p >= 0)
        : membresDuMemeNiveau(membres, 'commune').map(({ position }) => position)
      return { kind: 'communes-epci', groupe }
    }
    if (preset === 'bretagne') {
      return {
        kind: 'communes-bretagne',
        groupe: membres.map((m, p) => (m.territory_type === 'commune' ? p : -1)).filter((p) => p >= 0),
      }
    }
    if (preset === 'densite') {
      return {
        kind: 'communes-densite',
        groupe: focal.density_class_code
          ? membres.map((m, p) => (m.territory_type === 'commune' && m.density_class_code === focal.density_class_code ? p : -1)).filter((p) => p >= 0)
          : [],
      }
    }
    if (preset === 'littoral') {
      return {
        kind: 'communes-littoral',
        groupe: (focal.littoral_code === 'C' || focal.littoral_code === 'NC')
          ? membres.map((m, p) => (m.territory_type === 'commune' && m.littoral_code === focal.littoral_code ? p : -1)).filter((p) => p >= 0)
          : [],
      }
    }
  }
  if (focal.territory_type === 'epci' || focal.territory_type === 'departement') {
    return {
      kind: focal.territory_type === 'epci' ? 'epcis-bretagne' : 'departements-bretagne',
      groupe: membresDuMemeNiveau(membres, focal.territory_type).map(({ position }) => position),
    }
  }
  return { kind: null, groupe: [] }
}

/* --------------------------------------------------------------- fact mapping (internal key -> v2) */

function definitions () {
  const out = []
  const add = (key, resource, detail, coordinates) => out.push({ key, resource, detail, coordinates })
  add('voitures_menage', 'voitures_menage', 'sans_voiture', { voitures: 'sans_voiture' })
  add('voitures_menage', 'voitures_menage', 'une_voiture', { voitures: 'une_voiture' })
  add('voitures_menage', 'voitures_menage', 'deux_plus', { voitures: 'deux_plus' })
  add('surface_reseaux_routiers', 'surface_reseaux_routiers', null, {})
  for (const mode of ['t', 'b', 'c']) add('reseaux_par_habitant', 'reseaux_par_habitant', `${mode}_km_1000`, { mode })
  for (const mode of ['t', 'b', 'c']) add('reseaux', 'reseaux', `${mode}_longueur`, { mode })
  for (const mesure of ['protege', 'partage']) add('offre_cyclable', 'offre_cyclable_par_habitant', `${mesure}_km_1000`, { mesure })
  for (const mesure of ['protege', 'partage']) add('offre_cyclable', 'offre_cyclable', `${mesure}_longueur`, { mesure })
  for (const id of [
    'places_stationnement_velo_1000', 'places_stationnement_voiture_1000', 'stationnement_velo_par_voiture',
    'bornes_recharge', 'bornes_recharge_1000', 'stations_service', 'stations_service_1000',
    'bornes_ev_par_station_service', 'offre_tc',
  ]) add(id, id, null, {})
  return out
}

/* --------------------------------------------------------------- main */

const server = await createServer({
  configFile: resolve(appRoot, 'vite.config.ts'),
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  logLevel: 'error',
})
let codeSortie = 0

try {
  await server.listen()
  const { acquerirMobiliteV2, declarationsMobiliteV2, resoudreMobiliteV2 } =
    await server.ssrLoadModule('/src/fiche/mobilite/donneesMobiliteV2.ts')
  const { acquerirAedarV2, appliquerSectionsAedarV2, chargerDetailExplorateurV2,
    declarationsPage1Aedar, construireSectionsAedarV2 } =
    await server.ssrLoadModule('/src/fiche/mobilite/aedarMobiliteV2.ts')
  const { libelleCleV2 } = await server.ssrLoadModule('/src/contenu/libellesV2.ts')
  const { resolveMobiliteThemeContent } = await server.ssrLoadModule('/src/fiche/content/themeContent.ts')
  const { echelleUnite } = await server.ssrLoadModule('/src/comparaison/loi.ts')
  const { reference, catalogue } = await server.ssrLoadModule('/src/donnees/index.ts')
  const { acquireCelluleRefs, prefetchCelluleRefs } = await server.ssrLoadModule('/src/cellules/index.ts')

  const rawReference = await getJson('/api/v2/targets/tous_territoires')
  const rawCatalogue = await getJson('/api/v2/catalogue')
  if (!rawReference || !Array.isArray(rawReference.members)) throw new Error('Référence v2 brute invalide.')
  if (!rawCatalogue || !Array.isArray(rawCatalogue.resources)) throw new Error('Catalogue v2 brut invalide.')
  for (const entree of rawCatalogue.resources) {
    const id = entree?.resource_id ?? entree?.descriptor?.resource_id
    if (typeof id === 'string' && typeof entree?.content_hash === 'string') {
      versionParRessource.set(id, entree.content_hash)
    }
  }
  const referenceLue = await reference()
  const catalogueLue = await catalogue()
  if (referenceLue.version !== rawReference.reference_version ||
      catalogueLue.referenceVersion !== rawCatalogue.reference_version) {
    throw new Error('La couche v2 ne lit pas la même référence que l’API brute.')
  }
  rapport.referenceVersion = rawReference.reference_version
  const membres = rawReference.members
  const positionParCle = new Map(membres.map((m, index) => [cleMembre(m), index]))
  const officiels = indexOfficiels(membres)

  // Cibles : Rennes (ou première commune), son EPCI, son département, la région.
  const communeRef = membres.find((m) => m.territory_type === 'commune' && m.territory_id === '35238') ??
    membres.find((m) => m.territory_type === 'commune')
  if (!communeRef) throw new Error('Aucune commune dans la référence brute.')
  const epciRef = membres.find((m) => m.territory_type === 'epci' && m.territory_id === communeRef.epci_id) ??
    membres.find((m) => m.territory_type === 'epci')
  const deptRef = membres.find((m) => m.territory_type === 'departement' && m.territory_id === communeRef.department_id) ??
    membres.find((m) => m.territory_type === 'departement')
  const regionRef = membres.find((m) => m.territory_type === 'region')
  const cibles = [
    { type: 'commune', id: communeRef.territory_id },
    ...(epciRef ? [{ type: 'epci', id: epciRef.territory_id }] : []),
    ...(deptRef ? [{ type: 'departement', id: deptRef.territory_id }] : []),
    ...(regionRef ? [{ type: 'region', id: regionRef.territory_id }] : []),
  ]
  rapport.targetsSampled = cibles

  const definitionsFact = definitions()
  const ressourcesNecessaires = new Set([
    ...definitionsFact.map((def) => def.resource),
    'raccordement_courbe',
  ])
  const bruts = new Map()
  for (const id of ressourcesNecessaires) bruts.set(id, await lireRessourceBrute(id))

  // Les demeures canoniques testées : défaut, densité, littoral, bretagne, vide, membres.
  function demandesPour (cible) {
    const focalPos = positionParCle.get(`${cible.type}:${cible.id}`)
    const focal = membres[focalPos]
    const demandes = [undefined]
    if (cible.type === 'commune') {
      if (focal.density_class_code) demandes.push('densite')
      if (focal.littoral_code === 'C' || focal.littoral_code === 'NC') demandes.push('littoral')
      demandes.push('bretagne')
    } else if (cible.type === 'epci' || cible.type === 'departement') {
      demandes.push('bretagne')
    }
    demandes.push('')
    const autre = membres.find((m) => m.territory_type === cible.type && m.territory_id !== cible.id)
    if (autre && cible.type !== 'region') {
      demandes.push(`${cible.type}:${cible.id},${cible.type}:${autre.territory_id}`)
    }
    return demandes
  }

  function echec (target, details) {
    rapport.totals.failures += 1
    rapport.failures.push({ target, ...details })
  }
  function verifier (condition, target, details) {
    rapport.totals.checks += 1
    if (!condition) echec(target, details)
  }

  for (const cible of cibles) {
    const focalCle = `${cible.type}:${cible.id}`
    const focalPos = positionParCle.get(focalCle)
    const resultatCible = { target: focalCle, checks: 0, comparisons: 0, failures: 0 }
    const targetLabel = focalCle
    const demandes = demandesPour(cible)
    for (const demande of demandes) {
      const avantEchecs = rapport.totals.failures
      let acquisition
      try {
        acquisition = await acquerirMobiliteV2({
          type: cible.type, id: cible.id, demandeComparaison: demande,
          reference: referenceLue, catalogue: catalogueLue,
        })
      } catch (erreur) {
        echec(targetLabel, { kind: 'acquisition_error', demande, message: String(erreur?.message ?? erreur) })
        continue
      }
      const { facts, resolution, cible: cibleAcquise, focalPos: focalPosAcquise } = acquisition
      verifier(focalPosAcquise === focalPos, targetLabel, {
        kind: 'acquisition_focal_position', expected: focalPos, actual: focalPosAcquise,
      })
      const comparaisonAttendue = groupeAttendu(membres, focalPos, demande)
      const compare = demande === undefined ? 'defaut' : demande === '' ? 'vide' : demande
      const tag = `${targetLabel} [${compare}]`

      // Portée résolue
      if (comparaisonAttendue.kind === null) {
        verifier(resolution.comparaison === null, tag, { kind: 'scope_should_be_absent' })
      } else {
        verifier(resolution.comparaison !== null, tag, { kind: 'scope_missing', expected: comparaisonAttendue.kind })
        if (resolution.comparaison) {
          verifier(resolution.comparaison.scope.kind === comparaisonAttendue.kind, tag, {
            kind: 'scope_kind_mismatch', expected: comparaisonAttendue.kind, actual: resolution.comparaison.scope.kind,
          })
          const label = resolution.comparaison.scope.label
          verifier(typeof label === 'string' && label.trim().length > 0 && label !== resolution.comparaison.scope.kind &&
            !/^[a-z0-9_]+$/u.test(label), tag, { kind: 'scope_label_not_human', label })
          verifier(approximationListe(resolution.comparaison.groupe, comparaisonAttendue.groupe), tag, {
            kind: 'group_mismatch', expected: comparaisonAttendue.groupe, actual: [...resolution.comparaison.groupe],
          })
        }
      }
      const groupe = comparaisonAttendue.groupe
      const positionOfficielle = resolution.comparaison
        ? positionOfficielleDuGroupe(membres, officiels, groupe)
        : null

      // ---- page 1 AEDAR : synthèses entières, part par cibles, Bac à sable
      let aedar = null
      try {
        aedar = await acquerirAedarV2({
          reference: referenceLue,
          catalogue: catalogueLue,
          cible: cibleAcquise,
          focalPos,
          comparaison: resolution.comparaison,
          territory: facts.territory,
        })
      } catch (erreur) {
        echec(tag, { kind: 'aedar_acquisition_error', message: String(erreur?.message ?? erreur) })
      }
      verifier(aedar !== null, tag, { kind: 'aedar_acquisition_missing' })
      const contentBase = resolveMobiliteThemeContent(facts, undefined, { accesV2Indisponible: aedar === null })
      const contentCahier = aedar
        ? appliquerSectionsAedarV2(contentBase, aedar, { status: 'ready', legend: null })
        : contentBase
      if (aedar) {
        rapport.totals.contents += 1
        await verifierAedarPage({
          tag, cible, focalCle, focalPos, groupe, positionOfficielle, resolution,
          aedar, content: contentCahier, verifier, demande, libelleCleV2, echelleUnite,
          chargerDetailExplorateurV2,
        })
      }

      const indicators = facts.mobility.indicators
      const parCle = new Map(indicators.map((f) => [`${f.key}|${f.detail ?? ''}`, f]))
      const definitionsParCle = new Map(definitionsFact.map((def) =>
        [`${def.key}|${def.detail ?? ''}`, def]))
      const definitionPourFact = (fact) => {
        if (fact.key === 'raccordement_courbe') {
          return { resource: 'raccordement_courbe', coordinates: { duree: fact.detail } }
        }
        if (fact.key === 'raccordement_tc') {
          return { resource: 'raccordement_courbe', coordinates: { duree: 't0090' } }
        }
        return definitionsParCle.get(`${fact.key}|${fact.detail ?? ''}`) ?? null
      }
      const sourcesAttenduesPourFaits = (faitsFigure) => {
        const attendues = []
        const vues = new Set()
        for (const fact of faitsFigure) {
          const def = definitionPourFact(fact)
          if (!def) return { attendues, inconnu: `${fact.key}|${fact.detail ?? ''}` }
          const raw = bruts.get(def.resource)
          if (!raw) return { attendues, inconnu: def.resource }
          const rowIndex = trouverLigne(raw, def.coordinates)
          if (rowIndex < 0) continue
          const row = raw.rows[rowIndex]
          for (const source of sourcesCelluleBrutes(raw, row, focalPos)) {
            const cle = cleSourceBrute(source)
            if (vues.has(cle)) continue
            vues.add(cle)
            attendues.push(signatureSourceBrute(source))
          }
        }
        return { attendues, inconnu: null }
      }
      const verifierSourcesFigure = (nomFigure, sourcesObservees, faitsFigure) => {
        const { attendues, inconnu } = sourcesAttenduesPourFaits(faitsFigure)
        verifier(inconnu === null, tag, {
          kind: 'figure_source_fact_unmapped', figure: nomFigure, inconnu,
        })
        const attenduesTriees = [...attendues].sort()
        const observeesTriees = (sourcesObservees ?? []).map(signatureSourceContenu).sort()
        verifier(JSON.stringify(observeesTriees) === JSON.stringify(attenduesTriees), tag, {
          kind: 'figure_sources_mismatch', figure: nomFigure,
          expected: attenduesTriees, actual: observeesTriees,
        })
        for (const source of sourcesObservees ?? []) {
          verifier(source.source === '' || source.source !== source.id, tag, {
            kind: 'figure_source_raw_id', figure: nomFigure, source: source.source, id: source.id,
          })
        }
      }

      // ---- sources créditées : chaque figure == les jeux de sources des cellules lues
      {
        const unitsSources = contentCahier.units
        const reseauxFigure = unitsSources[1]?.sections?.find((section) => section.evidence?.kind === 'mobilite-networks')
        if (reseauxFigure?.evidence?.kind === 'mobilite-networks') {
          verifierSourcesFigure('reseaux — cartes + longueur du réseau par habitant',
            reseauxFigure.evidence.sources, collecterFaits(reseauxFigure.evidence))
        } else {
          verifier(false, tag, { kind: 'figure_sources_networks_missing' })
        }
        const paireFigure = unitsSources[1]?.sections?.find((section) =>
          section.evidence?.kind === 'mobilite-stationnement-ravitaillement')
        if (paireFigure?.evidence?.kind === 'mobilite-stationnement-ravitaillement') {
          for (const column of paireFigure.evidence.columns) {
            const nom = column.key === 'stationnement'
              ? 'stationnement — places vélo et voiture'
              : 'ravitaillement — bornes et stations-service'
            verifierSourcesFigure(nom, column.sources, collecterFaits(column))
          }
        } else {
          verifier(false, tag, { kind: 'figure_sources_paired_missing' })
        }
        const couvertureFigure = unitsSources[2]?.sections?.find((section) =>
          section.evidence?.kind === 'mobilite-share')
        if (couvertureFigure?.evidence?.kind === 'mobilite-share') {
          verifierSourcesFigure('couverture du territoire — part près d’un arrêt',
            couvertureFigure.evidence.sources, collecterFaits(couvertureFigure.evidence))
        } else {
          verifier(false, tag, { kind: 'figure_sources_share_missing' })
        }
        const courbeFigure = unitsSources[2]?.sections?.find((section) =>
          section.evidence?.kind === 'mobilite-raccordement')
        if (courbeFigure?.evidence?.kind === 'mobilite-raccordement') {
          verifierSourcesFigure('visiter la Bretagne — courbe et repère',
            courbeFigure.evidence.sources, collecterFaits(courbeFigure.evidence))
        } else {
          verifier(false, tag, { kind: 'figure_sources_curve_missing' })
        }
      }

      // ---- faits (tous les faits acquis, plus le marqueur et la courbe)
      for (const def of definitionsFact) {
        const raw = bruts.get(def.resource)
        const rowIndex = trouverLigne(raw, def.coordinates)
        verifier(rowIndex >= 0, tag, { kind: 'raw_row_absent', resource: def.resource, coordinates: def.coordinates })
        if (rowIndex < 0) continue
        const row = raw.rows[rowIndex]
        const echelle = echelleUnite(raw.descriptor.unit)
        const attendu = cellulePropreIndependante(raw, row, focalPos, echelle)
        const observe = parCle.get(`${def.key}|${def.detail ?? ''}`)
        rapport.totals.facts += 1
        if (!observe) {
          verifier(false, tag, { kind: 'fact_absent', key: def.key, detail: def.detail })
          continue
        }
        if (attendu === null) {
          verifier(observe.value === null && observe.availability !== 'complete', tag, {
            kind: 'value_should_be_null', key: def.key, detail: def.detail, actual: observe.value,
            status: row.statuses[focalPos],
          })
        } else {
          verifier(approxEgal(attendu, observe.value), tag, {
            kind: 'value_mismatch', key: def.key, detail: def.detail, expected: attendu, actual: observe.value,
          })
          verifier(observe.availability === 'complete', tag, {
            kind: 'availability_mismatch', key: def.key, detail: def.detail, availability: observe.availability,
          })
        }
        // Libellés lecteur : jamais l'identifiant technique
        verifier(typeof observe.label === 'string' && observe.label.length > 0 && observe.label !== observe.key, tag, {
          kind: 'label_is_technical', key: def.key, label: observe.label,
        })
        if (observe.detail !== null) {
          verifier(typeof observe.detailLabel === 'string' && observe.detailLabel !== observe.detail, tag, {
            kind: 'detail_label_is_technical', key: def.key, detail: observe.detail, detailLabel: observe.detailLabel,
          })
        }
        // Provenance : lecture exacte du jeu de sources de la cellule
        const indexJeu = row.source_set_indexes[focalPos]
        const jeu = indexJeu ? raw.descriptor.source_sets[indexJeu - 1] : undefined
        const source = raw.descriptor.sources[(jeu?.[0] ?? 1) - 1]
        if (!source) {
          verifier(observe.provenance === null, tag, { kind: 'provenance_should_be_null', key: def.key, detail: def.detail })
        } else {
          const attribution = source.attribution?.trim() ?? ''
          verifier(observe.provenance?.sourceId === source.source_id, tag, {
            kind: 'provenance_source_id', key: def.key, detail: def.detail,
            expected: source.source_id, actual: observe.provenance?.sourceId,
          })
          verifier(observe.provenance?.source === attribution, tag, {
            kind: 'provenance_source_name', key: def.key, detail: def.detail,
            expected: attribution, actual: observe.provenance?.source,
          })
          verifier(observe.provenance?.version === source.vintage_id, tag, {
            kind: 'provenance_version', key: def.key, detail: def.detail,
          })
          verifier(observe.provenance?.referenceDate === source.observation_date, tag, {
            kind: 'provenance_reference_date', key: def.key, detail: def.detail,
          })
          verifier(observe.provenance?.publicationDate === source.publication_date, tag, {
            kind: 'provenance_publication_date', key: def.key, detail: def.detail,
          })
          verifier(observe.provenance?.source !== source.source_id || attribution === source.source_id, tag, {
            kind: 'provenance_raw_id_visible', key: def.key, source: observe.provenance?.source,
          })
        }
        const ligneAttendue = sourcesUniquesCellule(raw, row, focalPos)
        const ligneObservee = (observe.sourceLineage ?? []).map(signatureSourceContenu)
        verifier(JSON.stringify(ligneObservee) === JSON.stringify(ligneAttendue), tag, {
          kind: 'provenance_lineage_mismatch', key: def.key, detail: def.detail,
          expected: ligneAttendue, actual: ligneObservee,
        })
        // Référence et rang de groupe
        if (groupe.length > 0) {
          const statAttendue = statistiqueGroupeIndependante(
            raw, rowIndex, groupe, def.coordinates, echelle, positionOfficielle,
          )
          const eligiblesEffectifs = positionOfficielle !== null
            ? groupe.filter((pos) => cellulePropreIndependante(raw, row, pos, echelle) !== null)
            : (statAttendue.eligibles ?? [])
          const referenceObservee = observe.comparison?.reference ?? null
          const attributRank = observe.comparison?.rank ?? null
          const referenceAttendue = statAttendue.value !== null
          if (referenceAttendue) {
            rapport.totals.comparisons += 1
            verifier(referenceObservee !== null, tag, {
              kind: 'reference_missing', key: def.key, detail: def.detail,
            })
            if (referenceObservee) {
              verifier(approxEgal(statAttendue.value, referenceObservee.value), tag, {
                kind: 'reference_value_mismatch', key: def.key, detail: def.detail,
                expected: statAttendue.value, actual: referenceObservee.value,
              })
              verifier(referenceObservee.kind === kindAttendu(raw.descriptor, def.coordinates), tag, {
                kind: 'reference_kind_mismatch', key: def.key, detail: def.detail,
                expected: kindAttendu(raw.descriptor, def.coordinates), actual: referenceObservee.kind,
              })
              const idsAttendus = [...new Set(eligiblesEffectifs.map((pos) => membersId(membres[pos])))].sort()
              const idsObserves = [...(referenceObservee.eligibleMembers ?? [])].sort()
              verifier(JSON.stringify(idsAttendus) === JSON.stringify(idsObserves), tag, {
                kind: 'eligible_members_mismatch', key: def.key, detail: def.detail,
                expected: idsAttendus, actual: idsObserves,
              })
            }
          } else {
            verifier(referenceObservee === null, tag, {
              kind: 'reference_should_be_null', key: def.key, detail: def.detail,
              actual: referenceObservee,
            })
          }
          const rankAttendu = attendu !== null && eligiblesEffectifs.length >= 1
          if (rankAttendu) {
            const valeursMembres = eligiblesEffectifs
              .map((pos) => cellulePropreIndependante(raw, row, pos, echelle))
              .filter((v) => typeof v === 'number')
            const direction = observe.comparison?.direction
            const meilleurs = valeursMembres.filter((v) =>
              direction === 'moins-est-mieux' ? v < attendu : v > attendu).length
            const egaux = valeursMembres.filter((v) => v === attendu).length
            rapport.totals.ranks += 1
            verifier(attributRank !== null && attributRank.position === meilleurs + 1 &&
              attributRank.size === valeursMembres.length &&
              (egaux > 1 ? attributRank.ties === egaux : attributRank.ties == null || attributRank.ties === 1), tag, {
              kind: 'rank_mismatch', key: def.key, detail: def.detail,
              expected: { position: meilleurs + 1, size: valeursMembres.length, egaux },
              actual: attributRank,
            })
          } else {
            verifier(attributRank === null, tag, {
              kind: 'rank_should_be_null', key: def.key, detail: def.detail, actual: attributRank,
            })
          }
        } else {
          verifier(observe.comparison === null, tag, { kind: 'comparison_should_be_null', key: def.key, detail: def.detail })
        }
      }

      // ---- courbe, contrat, marqueur
      const rawCourbe = bruts.get('raccordement_courbe')
      const axeDuree = rawCourbe.descriptor.axes.find((axe) => axe.name === 'duree')
      const contract = facts.mobility.trajectoryContract
      const clesDuree = axeDuree?.keys ?? []
      verifier(contract && contract.axisValues.length === clesDuree.length &&
        contract.axisValues.every((cle, i) => cle === clesDuree[i]) &&
        contract.comparisonPoint === 't0090' &&
        contract.axisNumericValues.every((min, i) => i === 0 || min > contract.axisNumericValues[i - 1]), tag, {
        kind: 'trajectory_contract_mismatch', expectedCount: clesDuree.length, actual: contract && contract.axisValues.length,
      })
      const echelleCourbe = echelleUnite(rawCourbe.descriptor.unit)
      const pointsCourbe = indicators.filter((f) => f.key === 'raccordement_courbe')
      verifier(pointsCourbe.length === clesDuree.length, tag, {
        kind: 'curve_points_count_mismatch', expected: clesDuree.length, actual: pointsCourbe.length,
      })
      for (const cle of clesDuree) {
        const rowIndex = trouverLigne(rawCourbe, { duree: cle })
        if (rowIndex < 0) { verifier(false, tag, { kind: 'curve_raw_row_absent', cle }); continue }
        const row = rawCourbe.rows[rowIndex]
        const attendu = cellulePropreIndependante(rawCourbe, row, focalPos, echelleCourbe)
        const point = pointsCourbe.find((f) => f.detail === cle)
        rapport.totals.curvePoints += 1
        if (!point) { verifier(false, tag, { kind: 'curve_point_absent', cle }); continue }
        if (attendu === null) {
          verifier(point.value === null, tag, { kind: 'curve_point_should_be_null', cle, actual: point.value })
        } else {
          verifier(approxEgal(attendu, point.value), tag, {
            kind: 'curve_point_value_mismatch', cle, expected: attendu, actual: point.value,
          })
        }
      }
      const marqueur = parCle.get('raccordement_tc|')
      const rowT0090 = trouverLigne(rawCourbe, { duree: 't0090' })
      if (rowT0090 >= 0) {
        const attenduMarqueur = cellulePropreIndependante(rawCourbe, rawCourbe.rows[rowT0090], focalPos, echelleCourbe)
        rapport.totals.markers += 1
        verifier(marqueur !== undefined && (attenduMarqueur === null ? marqueur.value === null : approxEgal(attenduMarqueur, marqueur.value)), tag, {
          kind: 'marker_value_mismatch', expected: attenduMarqueur, actual: marqueur?.value,
        })
        verifier(marqueur?.label === 'Population bretonne jointe en 90 minutes en transports en commun', tag, {
          kind: 'marker_label_mismatch', actual: marqueur?.label,
        })
        verifier(marqueur?.detail === null, tag, { kind: 'marker_detail_mismatch', actual: marqueur?.detail })
      }
      verifier(!indicators.some((f) => f.key === 'raccordement_reference'), tag, {
        kind: 'retired_raccordement_reference_present',
      })

      // Comparaison de trajectoire
      const comparaisonCourbe = facts.mobility.selectedTrajectoryComparison
      if (resolution.comparaison && groupe.length > 0) {
        rapport.totals.comparisons += 1
        if (!comparaisonCourbe) {
          verifier(false, tag, { kind: 'curve_comparison_missing' })
        } else {
          // Vérifie chaque point de la courbe comparée (échantillon dense : tous les points).
          for (const cle of clesDuree) {
            const rowIndex = trouverLigne(rawCourbe, { duree: cle })
            if (rowIndex < 0) continue
            const stat = statistiqueGroupeIndependante(rawCourbe, rowIndex, groupe, { duree: cle }, echelleCourbe, positionOfficielle)
            const point = comparaisonCourbe.points.find((p) => p.detail === cle)
            if (stat.value === null) {
              verifier(!point, tag, { kind: 'curve_comparison_point_unexpected', cle, value: point?.value })
            } else {
              verifier(point && approxEgal(stat.value, point.value), tag, {
                kind: 'curve_comparison_value_mismatch', cle, expected: stat.value, actual: point?.value,
              })
            }
          }
          verifier(comparaisonCourbe.selectedMemberCount === groupe.length, tag, {
            kind: 'curve_comparison_member_count', expected: groupe.length, actual: comparaisonCourbe.selectedMemberCount,
          })
          const zeroTotal = Object.values(comparaisonCourbe.modelZeroReasonCounts).reduce((s, n) => s + n, 0)
          verifier(zeroTotal === 0, tag, { kind: 'curve_comparison_model_zero_counts', counts: comparaisonCourbe.modelZeroReasonCounts })
        }
      } else if (demande === '' || cible.type === 'region') {
        verifier(comparaisonCourbe === null, tag, { kind: 'curve_comparison_should_be_null' })
      }

      // ---- contenu du Cahier : les figures tracent les faits et aucun id cru
      if (demande === undefined || demande === 'densite') {
        const content = contentCahier
        const units = content.units
        verifier(units.map((u) => u.key).join(',') === 'acces-aux-services,partage-de-lespace-public,offre-transports-commun', tag, {
          kind: 'content_units_mismatch', units: units.map((u) => u.key),
        })
        const reseauxSection = units[1]?.sections?.[0]
        if (reseauxSection?.evidence?.kind === 'mobilite-networks') {
          for (const category of reseauxSection.evidence.figure.categories) {
            const mode = category.key === 'walkTransit' ? 't' : category.key === 'bike' ? 'b' : 'c'
            const raw = bruts.get('reseaux_par_habitant')
            const rowIndex = trouverLigne(raw, { mode })
            const attendu = rowIndex < 0 ? null : cellulePropreIndependante(raw, raw.rows[rowIndex], focalPos, echelleUnite(raw.descriptor.unit))
            verifier(attendu === null ? category.value.fact.value === null : approxEgal(attendu, category.value.fact.value), tag, {
              kind: 'figure_network_value_mismatch', category: category.key, expected: attendu, actual: category.value.fact.value,
            })
          }
          for (const source of reseauxSection.evidence.sources) {
            verifier(source.source === '' || source.source !== source.id, tag, {
              kind: 'figure_source_raw_id', source: source.source, id: source.id,
            })
          }
        } else {
          verifier(false, tag, { kind: 'figure_networks_missing' })
        }
        const partage = units[1]
        const stationnement = partage?.sections?.[1]
        if (stationnement?.evidence?.kind === 'mobilite-stationnement-ravitaillement') {
          const [parking, ravitaillement] = stationnement.evidence.columns
          const velo = parCle.get('places_stationnement_velo_1000|')
          const voiture = parCle.get('places_stationnement_voiture_1000|')
          const bornes = parCle.get('bornes_recharge_1000|')
          const stations = parCle.get('stations_service_1000|')
          verifier(parking?.bars.categories[0]?.value.fact.value === velo?.value &&
            parking?.bars.categories[1]?.value.fact.value === voiture?.value &&
            ravitaillement?.bars.categories[0]?.value.fact.value === bornes?.value &&
            ravitaillement?.bars.categories[1]?.value.fact.value === stations?.value, tag, {
            kind: 'figure_paired_value_mismatch',
          })
        } else {
          verifier(false, tag, { kind: 'figure_paired_missing' })
        }
        const shareSection = units[2]?.sections?.[0]
        if (shareSection?.evidence?.kind === 'mobilite-share') {
          const tc = parCle.get('offre_tc|')
          verifier(shareSection.evidence.value.fact.value === tc?.value, tag, {
            kind: 'figure_share_value_mismatch', expected: tc?.value, actual: shareSection.evidence.value.fact.value,
          })
        } else {
          verifier(false, tag, { kind: 'figure_share_missing' })
        }
        const curveSection = units[2]?.sections?.[1]
        if (curveSection?.evidence?.kind === 'mobilite-raccordement') {
          verifier(curveSection.evidence.points.length === clesDuree.length, tag, {
            kind: 'figure_curve_points_count', actual: curveSection.evidence.points.length,
          })
          verifier(curveSection.evidence.markerValue?.fact.value === marqueur?.value, tag, {
            kind: 'figure_curve_marker_mismatch',
          })
          verifier(curveSection.evidence.trajectory !== null, tag, { kind: 'figure_curve_trajectory_missing' })
        } else {
          verifier(false, tag, { kind: 'figure_curve_missing' })
        }
        const json = JSON.stringify(content)
        for (const interdit of ['undefined', 'NaN', 'raccordement_reference']) {
          verifier(!json.includes(interdit), tag, { kind: 'content_forbidden_value', value: interdit })
        }
      }

      resultatCible.checks = rapport.totals.checks
      if (rapport.totals.failures > avantEchecs) resultatCible.failures += 1
    }
    rapport.totals.targets += 1
    if (resultatCible.failures === 0) rapport.totals.targetsPassed += 1
    else rapport.totals.targetsFailed += 1
    rapport.targets.push(resultatCible)
    console.log(`${resultatCible.failures ? 'FAIL' : 'PASS'} ${focalCle} — checks=${rapport.totals.checks} failures=${resultatCible.failures}`)
  }

  // Audit des requêtes de la couche : uniquement /api/v2, une lecture par ressource.
  const apiAutres = layerRequests.filter((url) => !url.startsWith('/api/v2/'))
  rapport.requests.layer = layerRequests.length
  rapport.requests.values = layerRequests.filter((url) => url.startsWith('/api/v2/values/'))
  rapport.requests.resources = [...new Set(rapport.requests.values)]
  const doublons = rapport.requests.values.filter((url, index, all) => all.indexOf(url) !== index)
  verifier(apiAutres.length === 0, 'requests', { kind: 'non_v2_request', urls: apiAutres })
  verifier(doublons.length === 0, 'requests', {
    kind: 'duplicate_resource_read', duplicates: [...new Set(doublons)],
  })
  const paramKey = (url, cle) => new URL(url, 'http://lusk.test').searchParams.get(cle)
  const partUrls = rapport.requests.values.filter((url) => url.startsWith('/api/v2/values/aedar_part'))
  const moyUrls = rapport.requests.values.filter((url) => url.startsWith('/api/v2/values/aedar_moyenne'))
  const distUrls = rapport.requests.values.filter((url) => url.startsWith('/api/v2/values/aedar_distribution'))
  verifier(partUrls.length > 0 && partUrls.every((url) =>
    url.startsWith('/api/v2/values/aedar_part?cibles=') && !url.includes('typequ=') &&
    paramKey(url, 'horizon') === HORIZON_PART), 'requests', {
    kind: 'aedar_part_not_by_cibles', urls: partUrls,
  })
  const filtreTypequAttendu = (url) => {
    const params = parametresUrl(url)
    if (params.length === 1 && params[0] === 'version') return true
    return paramKey(url, 'typequ') === TYPEQU_INITIAL &&
      params.every((cle) => ['cibles', 'typequ', 'version'].includes(cle))
  }
  verifier(moyUrls.length > 0 && moyUrls.every((url) => filtreTypequAttendu(url, 'aedar_moyenne')), 'requests', {
    kind: 'aedar_moyenne_filter_unexpected', urls: moyUrls,
  })
  verifier(distUrls.length > 0 && distUrls.every((url) => filtreTypequAttendu(url, 'aedar_distribution')), 'requests', {
    kind: 'aedar_distribution_filter_unexpected', urls: distUrls,
  })
  // Toute URL de valeurs porte le fingerprint du catalogue et seuls les
  // paramètres déclarés (cibles, axe filtré, version) apparaissent.
  const versionsManquantes = layerRequests.filter((url) => url.startsWith('/api/v2/values/') &&
    (paramKey(url, 'version') === null || paramKey(url, 'version') !== versionParRessource.get(
      decodeURIComponent(url.split('/')[4].split('?')[0]))))
  verifier(versionsManquantes.length === 0, 'requests', {
    kind: 'value_read_missing_version', urls: versionsManquantes,
  })
  const valeursFiltrees = rapport.requests.values.filter((url) => parametresUrl(url).some((cle) =>
    cle !== 'version'))
  const filtresInattendus = valeursFiltrees.filter((url) => {
    const params = parametresUrl(url)
    const id = decodeURIComponent(url.split('/')[4].split('?')[0])
    if (id === 'aedar_part') return !params.every((cle) => ['cibles', 'horizon', 'version'].includes(cle))
    if (id === 'aedar_moyenne' || id === 'aedar_distribution') {
      return !params.every((cle) => ['cibles', 'typequ', 'version'].includes(cle))
    }
    return !params.every((cle) => cle === 'version')
  })
  verifier(filtresInattendus.length === 0, 'requests', {
    kind: 'unexpected_resource_filter', urls: filtresInattendus,
  })
  verifier(moyUrls.some((url) => url === urlValeur('aedar_moyenne', [`typequ=${TYPEQU_INITIAL}`])) ||
    distUrls.some((url) => url === urlValeur('aedar_distribution', [`typequ=${TYPEQU_INITIAL}`])), 'requests', {
    kind: 'aedar_whole_compare_reads_missing', moyUrls, distUrls,
  })

  // ---- preuve cellules/ + listes de requêtes page 1 vs cahier entier (#1544)
  const fichiersCahier = [
    'src/fiche/mobilite/donneesMobiliteV2.ts',
    'src/fiche/mobilite/aedarMobiliteV2.ts',
    'src/views/TerritoireView.vue',
  ]
  const lecturesDirectes = fichiersCahier.filter((chemin) => {
    const source = readFileSync(resolve(appRoot, chemin), 'utf8')
    return /\b(?:ressource|ressourcePourCibles)\s*\(/u.test(source)
  })
  verifier(lecturesDirectes.length === 0, 'cellules', {
    kind: 'direct_layer_read_in_cahier', fichiers: lecturesDirectes,
  })
  const cleScenario = cleMembre(communeRef)
  const cibleScenario = referenceLue.parCle.get(cleScenario)
  const resolutionScenario = resoudreMobiliteV2(referenceLue, 'commune', communeRef.territory_id, undefined)
  if (!cibleScenario || !resolutionScenario.cible) throw new Error('Cible de scénario absente de la référence.')
  const declarationsPage1 = declarationsPage1Aedar({
    reference: referenceLue,
    catalogue: catalogueLue,
    cible: cibleScenario,
    comparaison: resolutionScenario.comparaison,
    horizon: 15,
  })
  const declarationsPages = declarationsMobiliteV2({
    reference: referenceLue,
    catalogue: catalogueLue,
    resolution: resolutionScenario,
  })
  const avecFetchNeuf = async (fn) => {
    const urls = []
    const precedente = globalThis.fetch
    globalThis.fetch = (input, init) => {
      const texte = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input)
      if (texte.startsWith('/')) {
        urls.push(texte)
        return rawFetch(`${origin}${texte}`, init)
      }
      return rawFetch(input, init)
    }
    try {
      await fn()
    } finally {
      globalThis.fetch = precedente
    }
    return urls
  }
  const urlsPage1 = await avecFetchNeuf(async () => {
    await acquireCelluleRefs(declarationsPage1)
  })
  const urlsCahierEntier = await avecFetchNeuf(async () => {
    await acquireCelluleRefs(declarationsPage1)
    await prefetchCelluleRefs([...declarationsPages.partage, ...declarationsPages.transit])
  })
  const valeursPage1 = urlsPage1.filter((url) => url.startsWith('/api/v2/values/'))
  const metadonneesPage1 = urlsPage1.filter((url) => !url.startsWith('/api/v2/values/'))
  const attenduPage1 = [
    urlValeur('aedar_diversite'),
    urlValeur('aedar_volume'),
    urlValeur('aedar_part', [`cibles=${encodeURIComponent(cleScenario)}`, `horizon=${HORIZON_PART}`]),
    urlValeur('aedar_moyenne'),
    urlValeur('aedar_distribution'),
    urlValeur('aedar_moyenne', [`typequ=${TYPEQU_INITIAL}`]),
    urlValeur('aedar_distribution', [`typequ=${TYPEQU_INITIAL}`]),
  ]
  const valeursPage1Triees = [...valeursPage1].sort()
  const attenduPage1Trie = [...attenduPage1].sort()
  verifier(JSON.stringify(valeursPage1Triees) === JSON.stringify(attenduPage1Trie), 'requests', {
    kind: 'page1_request_list_unexpected', expected: attenduPage1Trie, actual: valeursPage1Triees,
  })
  verifier(metadonneesPage1.length === 2 &&
    metadonneesPage1.includes('/api/v2/catalogue') &&
    metadonneesPage1.some((url) => url.startsWith('/api/v2/targets/tous_territoires?version=')), 'requests', {
    kind: 'page1_metadata_requests_unexpected', meta: metadonneesPage1,
  })
  const ressourcesPages = [...new Set([...declarationsPages.partage, ...declarationsPages.transit]
    .map((lecture) => lecture.cell.resource))].sort()
  const urlsAjoutees = urlsCahierEntier.filter((url) => !urlsPage1.includes(url))
  const attenduAutres = [...new Set(ressourcesPages.map((id) => urlValeur(id)))].sort()
  const urlsAjouteesTriees = [...new Set(urlsAjoutees)].sort()
  verifier(ressourcesPages.length === 16 && urlsAjoutees.length === 16 &&
    JSON.stringify(urlsAjouteesTriees) === JSON.stringify(attenduAutres), 'requests', {
    kind: 'prefetched_page_requests_unexpected', expected: attenduAutres, actual: urlsAjouteesTriees,
  })
  verifier(urlsCahierEntier.length === urlsPage1.length + 16, 'requests', {
    kind: 'whole_cahier_request_count', page1: urlsPage1.length, total: urlsCahierEntier.length,
  })
  const urlGaufre = urlValeur('aedar_part', [
    `cibles=${encodeURIComponent(cleScenario)}`, `horizon=${HORIZON_PART}`,
  ])
  verifier(valeursPage1.includes(urlGaufre) && paramKey(urlGaufre, 'horizon') === HORIZON_PART &&
    !valeursPage1.some((url) => url.startsWith('/api/v2/values/aedar_part?') && paramKey(url, 'horizon') !== HORIZON_PART),
  'requests', {
    kind: 'waffle_horizon_url_missing', expected: urlGaufre, actual: valeursPage1,
  })
  rapport.requests.scenarios = {
    target: cleScenario,
    page1: {
      http: urlsPage1,
      metadata: metadonneesPage1,
      values: valeursPage1,
      lectureLogiqueCount: 5,
      refusedWholeRetries: [urlValeur('aedar_moyenne'), urlValeur('aedar_distribution')]
        .filter((url) => valeursPage1.includes(url)),
    },
    wholeCahier: {
      http: urlsCahierEntier,
      values: urlsCahierEntier.filter((url) => url.startsWith('/api/v2/values/')),
      prefetched: urlsAjoutees,
      prefetchedCount: urlsAjoutees.length,
    },
  }

  mkdirSync(dirname(outFile), { recursive: true })
  writeFileSync(outFile, `${JSON.stringify(rapport, null, 2)}\n`, 'utf8')
  console.log('')
  console.log(`TOTAL targets: ${rapport.totals.targets} — PASS ${rapport.totals.targetsPassed} / FAIL ${rapport.totals.targetsFailed} (${rapport.totals.checks} checks)`)
  console.log(`Facts ${rapport.totals.facts}, comparisons ${rapport.totals.comparisons}, ranks ${rapport.totals.ranks}, curve points ${rapport.totals.curvePoints}, markers ${rapport.totals.markers}, contents ${rapport.totals.contents}`)
  console.log(`Layer requests: ${rapport.requests.layer} (${rapport.requests.resources.length} distinct value URLs)`)
  const scenarios = rapport.requests.scenarios
  if (scenarios) {
    console.log(`Page 1 first paint: ${scenarios.page1.http.length} HTTP = ${scenarios.page1.metadata.length} meta + ${scenarios.page1.values.length} value URLs (${scenarios.page1.lectureLogiqueCount} logical reads, ${scenarios.page1.refusedWholeRetries.length} whole reads refused 413 once)`)
    console.log(`Whole cahier: ${scenarios.wholeCahier.http.length} HTTP = page 1 + ${scenarios.wholeCahier.prefetchedCount} prefetched value reads`)
  }
  console.log(`Failures: ${rapport.totals.failures}`)
  console.log(`Report: ${outFile}`)
  codeSortie = rapport.totals.failures > 0 ? 1 : 0
} catch (erreur) {
  console.error(erreur instanceof Error ? erreur.stack ?? erreur.message : String(erreur))
  codeSortie = 1
} finally {
  globalThis.fetch = rawFetch
  await server.close()
}
process.exitCode = codeSortie

/* ------------------------------------------------------- page 1 AEDAR (#1505) */

function cleCoord (coordonnees) {
  return Object.keys(coordonnees).sort().map((cle) => `${cle}=${coordonnees[cle]}`).join('|')
}

function indexLignesBrutes (raw) {
  const index = new Map()
  raw.rows.forEach((row, position) => index.set(cleCoord(row.coordinate), position))
  return index
}

function comparaisonIndependante (raw, rowIndex, coordonnees, propre, focalPos, groupe, positionOfficielle, echelle) {
  if (!groupe.length) return { reference: null, rang: null, positions: [] }
  const stat = statistiqueGroupeIndependante(raw, rowIndex, groupe, coordonnees, echelle, positionOfficielle)
  const positions = positionsEligiblesIndependantes(raw, rowIndex, groupe, echelle, positionOfficielle, stat)
  const reference = stat.value
  const rang = propre !== null && positions.length >= 1
    ? rangIndependant(raw, rowIndex, positions, focalPos, echelle)
    : null
  return { reference, rang, positions }
}

function rangCorrespond (observe, attendu) {
  if (attendu === null) return observe === null || observe === undefined
  if (!observe) return false
  const tiesOk = attendu.ties !== null ? observe.ties === attendu.ties : (observe.ties == null || observe.ties === 1)
  return observe.position === attendu.position && observe.size === attendu.size && tiesOk
}

function partialSourceContents (...sources) {
  const vus = new Set()
  return sources.filter((source) => {
    if (!source) return false
    const cle = `${source.source_id}|${source.vintage_id}`
    if (vus.has(cle)) return false
    vus.add(cle)
    return true
  })
}

async function verifierAedarPage (ctx) {
  const { tag, cible, focalCle, focalPos, groupe, positionOfficielle, resolution, aedar, content, verifier, demande, libelleCleV2, echelleUnite, chargerDetailExplorateurV2 } = ctx
  const rawDiv = await lireRessourceBrute('aedar_diversite')
  const rawVol = await lireRessourceBrute('aedar_volume')
  const rawPart = await lireRessourceBrute('aedar_part', { cibles: [focalCle] })
  const urlPartAttendue = urlValeur('aedar_part', [
    `cibles=${encodeURIComponent(focalCle)}`,
    `horizon=${HORIZON_PART}`,
  ])
  verifier(layerRequests.includes(urlPartAttendue), tag, {
    kind: 'aedar_part_cibles_read_missing', expected: urlPartAttendue,
  })
  verifier(Array.isArray(rawPart.targets) && rawPart.targets.length === 1 && rawPart.targets[0] === focalCle, tag, {
    kind: 'aedar_part_raw_targets_mismatch', actual: rawPart.targets,
  })
  verifier(rawPart.rows.every((row) => row.statuses.length === 1 && row.numerators.length === 1), tag, {
    kind: 'aedar_part_cibles_not_single_target',
  })
  verifier(layerRequests.includes(urlValeur('aedar_diversite')) &&
    layerRequests.includes(urlValeur('aedar_volume')), tag, { kind: 'aedar_summaries_whole_read_missing' })

  const units = content.units
  verifier(units.map((unit) => unit.key).join(',') ===
    'acces-aux-services,partage-de-lespace-public,offre-transports-commun', tag, {
    kind: 'content_units_mismatch', units: units.map((unit) => unit.key),
  })
  const sections = units[0]?.sections ?? []
  verifier(sections.map((section) => section.key).join(',') ===
    'aedar-car-overview,aedar-diversity-loss,aedar-access,aedar-equipment-profile,aedar-equipment-explorer', tag, {
    kind: 'aedar_sections_mismatch', sections: sections.map((section) => section.key),
  })
  const overview = sections.find((section) => section.key === 'aedar-car-overview')
  const access = sections.find((section) => section.key === 'aedar-access')
  const profile = sections.find((section) => section.key === 'aedar-equipment-profile')
  const explorer = sections.find((section) => section.key === 'aedar-equipment-explorer')
  verifier(overview?.evidence?.kind === 'aedar-car-overview' &&
    access?.evidence?.kind === 'aedar-access' &&
    profile?.evidence?.kind === 'aedar-equipment-profile' &&
    explorer?.evidence?.kind === 'aedar-equipment-explorer', tag, { kind: 'aedar_section_evidence_missing' })
  if (overview?.evidence?.kind !== 'aedar-car-overview' ||
      access?.evidence?.kind !== 'aedar-access' ||
      profile?.evidence?.kind !== 'aedar-equipment-profile' ||
      explorer?.evidence?.kind !== 'aedar-equipment-explorer') return

  // Provenance des figures de la page 1 : chaque source affichée est la
  // source du jeu de la cellule lue (aucun identifiant technique en libellé).
  const verifierSourceFigureAedar = (nomFigure, sourceObservee, raw, rowIndex, position) => {
    if (rowIndex < 0 || !raw?.rows?.[rowIndex]) {
      verifier(false, tag, { kind: 'aedar_figure_source_row_absent', figure: nomFigure })
      return
    }
    const attendues = [...new Map(sourcesCelluleBrutes(raw, raw.rows[rowIndex], position)
      .map((source) => [cleSourceBrute(source), attributionAfficheeAedar(source)])).values()]
    if (attendues.length !== 1) {
      verifier(false, tag, {
        kind: 'aedar_figure_source_ambiguous', figure: nomFigure,
        expected: attendues.map((source) => source.sourceId),
      })
      return
    }
    const observee = sourceObservee
      ? {
        label: sourceObservee.label,
        version: sourceObservee.version,
        url: sourceObservee.url,
        credit: sourceObservee.credit ?? null,
        sourceId: sourceObservee.sourceId,
        licence: sourceObservee.licence ?? '',
        referenceDate: sourceObservee.referenceDate ?? null,
        publicationDate: sourceObservee.publicationDate ?? null,
      }
      : null
    verifier(JSON.stringify(observee) === JSON.stringify(attendues[0]), tag, {
      kind: 'aedar_figure_source_mismatch', figure: nomFigure,
      expected: attendues[0], actual: observee,
    })
    verifier(observee === null || observee.label === '' || observee.label !== observee.sourceId, tag, {
      kind: 'aedar_figure_source_raw_id', figure: nomFigure, label: observee?.label,
    })
  }
  const diversiteRows = rawDiv.rows
  verifierSourceFigureAedar('aperçu voiture — cartes et scalaires', overview.evidence.sources?.[0] ?? null, rawDiv, 0, focalPos)
  verifierSourceFigureAedar('perte de diversité — cartes', sections.find((section) =>
    section.key === 'aedar-diversity-loss')?.evidence?.sources?.[0] ?? null, rawDiv, 0, focalPos)
  verifierSourceFigureAedar('accès aux services — rampes', access.evidence.sources?.[0] ?? null, rawDiv, 0, focalPos)
  verifierSourceFigureAedar('profil des équipements — gaufre', profile.evidence.sources?.[0] ?? null, rawPart, 0, 0)
  verifierSourceFigureAedar('bac à sable — exploration TYPEQU', explorer.evidence.sources?.[0] ?? null, rawPart, 0, 0)
  verifier(diversiteRows.length > 0, tag, { kind: 'aedar_source_raw_rows_empty' })

  const introJson = JSON.stringify(units[0]?.introduction ?? [])
  verifier(!introJson.includes('ne sont pas disponibles sur la nouvelle couche'), tag, {
    kind: 'aedar_unavailable_note_still_present',
  })
  verifier(introJson.includes('Base permanente'), tag, { kind: 'aedar_page_intro_missing' })

  // Provenance lisible : l'attribution du descripteur, jamais son identifiant.
  const sourceDiv = sourceDeCelluleBrute(rawDiv, rawDiv.rows[0], focalPos)
  const sourceVol = sourceDeCelluleBrute(rawVol, rawVol.rows[0], focalPos)
  const attributionAttendue = attributionAffichee(sourceDiv ?? sourceVol)
  const sourceAcces = access.evidence.sources?.[0] ?? null
  verifier(sourceAcces?.label === attributionAttendue, tag, {
    kind: 'aedar_source_label_mismatch', expected: attributionAttendue, actual: sourceAcces?.label,
  })
  verifier(sourceAcces?.sourceId === (sourceDiv ?? sourceVol)?.source_id, tag, {
    kind: 'aedar_source_id_mismatch',
  })
  verifier(sourceAcces?.label !== sourceAcces?.sourceId, tag, {
    kind: 'aedar_source_raw_id_visible', label: sourceAcces?.label,
  })
  verifier(sourceAcces?.url === ((sourceDiv ?? sourceVol)?.url ?? '').trim(), tag, {
    kind: 'aedar_source_url_mismatch', expected: (sourceDiv ?? sourceVol)?.url, actual: sourceAcces?.url,
  })
  verifier(partialSourceContents(sourceDiv, sourceVol).every((source) =>
    content.sourceRegister.some((entry) => entry.id === source.source_id &&
      entry.source === (source.attribution?.trim() ?? '') && entry.version === source.vintage_id)), tag, {
    kind: 'aedar_source_register_missing',
  })

  // Aperçu voiture : scalaires 15 min voiture + référence/rang par la loi.
  const echelleDiv = echelleUnite(rawDiv.descriptor.unit)
  const echelleVol = echelleUnite(rawVol.descriptor.unit)
  const rowDiv15 = trouverLigne(rawDiv, { horizon: '15', mode: 'car' })
  const rowVol15 = trouverLigne(rawVol, { horizon: '15', mode: 'car' })
  const scalaires = new Map(overview.evidence.scalars.map((scalar) => [scalar.key, scalar]))
  for (const [cle, raw, rowIndex, coordonnees, echelle] of [
    ['meanDiversity', rawDiv, rowDiv15, { horizon: '15', mode: 'car' }, echelleDiv],
    ['meanVolume', rawVol, rowVol15, { horizon: '15', mode: 'car' }, echelleVol],
  ]) {
    const observe = scalaires.get(cle)
    if (!observe || rowIndex < 0) {
      verifier(false, tag, { kind: 'aedar_overview_scalar_missing', key: cle })
      continue
    }
    const propre = cellulePropreIndependante(raw, raw.rows[rowIndex], focalPos, echelle)
    rapport.totals.facts += 1
    verifier(propre === null ? observe.value === null : approxEgal(propre, observe.value), tag, {
      kind: 'aedar_overview_value_mismatch', key: cle, expected: propre, actual: observe.value,
    })
    const attendu = comparaisonIndependante(raw, rowIndex, coordonnees, propre, focalPos, groupe, positionOfficielle, echelle)
    if (groupe.length > 0 && resolution.comparaison) {
      if (attendu.reference === null) {
        verifier(observe.reference === null, tag, { kind: 'aedar_overview_reference_should_be_null', key: cle })
      } else {
        rapport.totals.comparisons += 1
        verifier(observe.reference !== null && approxEgal(attendu.reference, observe.reference?.value), tag, {
          kind: 'aedar_overview_reference_mismatch', key: cle, expected: attendu.reference, actual: observe.reference,
        })
      }
      const rangObserve = observe.rank != null
        ? { position: observe.rank, size: observe.rankSize, ties: observe.rankTies ?? null }
        : null
      if (attendu.rang) rapport.totals.ranks += 1
      verifier(rangCorrespond(rangObserve, attendu.rang), tag, {
        kind: 'aedar_overview_rank_mismatch', key: cle, expected: attendu.rang, actual: rangObserve,
      })
      verifier(attendu.rang !== null ? observe.rankDirection === 'high' : observe.rankDirection == null, tag, {
        kind: 'aedar_overview_rank_direction_mismatch', key: cle, expected: 'high', actual: observe.rankDirection,
      })
    } else {
      verifier(observe.reference === null && observe.rank == null, tag, {
        kind: 'aedar_overview_comparison_should_be_null', key: cle,
      })
    }
  }

  // Rampes diversité / volume : chaque mode × horizon + références et rangs.
  const rampes = new Map(access.evidence.ramps.map((ramp) => [ramp.rampKey, ramp]))
  verifier(access.evidence.ramps.map((ramp) => ramp.rampKey).join(',') === 'diversity,volume', tag, {
    kind: 'aedar_ramps_mismatch',
  })
  for (const [rampKey, raw, echelle] of [['diversity', rawDiv, echelleDiv], ['volume', rawVol, echelleVol]]) {
    const ramp = rampes.get(rampKey)
    if (!ramp) { verifier(false, tag, { kind: 'aedar_ramp_missing', rampKey }); continue }
    for (const mode of MODES_SYNTHESE_AEDAR) {
      for (const [horizonIndex, horizon] of HORIZONS_AEDAR.entries()) {
        const rowIndex = trouverLigne(raw, { horizon, mode })
        const coordonnees = { horizon, mode }
        const propre = rowIndex >= 0 ? cellulePropreIndependante(raw, raw.rows[rowIndex], focalPos, echelle) : null
        const observe = ramp.territory[mode]?.[horizonIndex] ?? null
        rapport.totals.facts += 1
        verifier(propre === null ? observe === null : approxEgal(propre, observe), tag, {
          kind: 'aedar_ramp_value_mismatch', rampKey, mode, horizon, expected: propre, actual: observe,
        })
        if (groupe.length > 0 && resolution.comparaison) {
          const attendu = rowIndex >= 0
            ? comparaisonIndependante(raw, rowIndex, coordonnees, propre, focalPos, groupe, positionOfficielle, echelle)
            : { reference: null, rang: null }
          const refObserve = ramp.reference?.[mode]?.[horizonIndex] ?? null
          if (attendu.reference === null) {
            verifier(refObserve === null, tag, { kind: 'aedar_ramp_reference_should_be_null', rampKey, mode, horizon })
          } else {
            rapport.totals.comparisons += 1
            verifier(refObserve !== null && approxEgal(attendu.reference, refObserve), tag, {
              kind: 'aedar_ramp_reference_mismatch', rampKey, mode, horizon, expected: attendu.reference, actual: refObserve,
            })
          }
          const rangObserve = ramp.referenceRanks?.[mode]?.[horizonIndex] ?? null
          if (attendu.rang) rapport.totals.ranks += 1
          verifier(rangCorrespond(rangObserve, attendu.rang), tag, {
            kind: 'aedar_ramp_rank_mismatch', rampKey, mode, horizon, expected: attendu.rang, actual: rangObserve,
          })
        } else {
          verifier((ramp.reference?.[mode]?.[horizonIndex] ?? null) === null &&
            (ramp.referenceRanks?.[mode]?.[horizonIndex] ?? null) === null, tag, {
            kind: 'aedar_ramp_comparison_should_be_null', rampKey, mode, horizon,
          })
        }
      }
    }
  }

  // Gaufre : faits par cibles, parts fractionnaires et libellés v2.
  const partDescriptor = rawPart.descriptor
  const typequKeys = partDescriptor.axes.find((axe) => axe.name === 'typequ')?.keys ?? []
  verifier(profile.evidence.facts.length === typequKeys.length, tag, {
    kind: 'aedar_profile_facts_count', expected: typequKeys.length, actual: profile.evidence.facts.length,
  })
  const faitsParTypequ = new Map(profile.evidence.facts.map((fact) => [fact.typequ, fact]))
  const echellePart = echelleUnite(partDescriptor.unit)
  const sourcePart = sourceDeCelluleBrute(rawPart, rawPart.rows[0], 0)
  const sourceProfil = profile.evidence.sources?.[0] ?? null
  verifier(sourceProfil?.label === attributionAffichee(sourcePart), tag, {
    kind: 'aedar_profile_source_label_mismatch', actual: sourceProfil?.label,
  })
  verifier(sourceProfil?.label !== sourceProfil?.sourceId, tag, {
    kind: 'aedar_profile_source_raw_id_visible',
  })
  if (demande === undefined) {
    const indexPart = indexLignesBrutes(rawPart)
    for (const typequ of typequKeys) {
      const fact = faitsParTypequ.get(typequ)
      if (!fact) { verifier(false, tag, { kind: 'aedar_profile_fact_absent', typequ }); continue }
      verifier(fact.typequ_label === libelleCleV2('aedar_part', 'typequ', typequ), tag, {
        kind: 'aedar_profile_label_mismatch', typequ, expected: libelleCleV2('aedar_part', 'typequ', typequ), actual: fact.typequ_label,
      })
      verifier(fact.typequ_label.length > 0 && fact.typequ_label !== typequ, tag, {
        kind: 'aedar_profile_label_technical', typequ, label: fact.typequ_label,
      })
      for (const horizon of HORIZONS_AEDAR) {
        for (const mode of MODES_SYNTHESE_AEDAR) {
          const rowIndex = indexPart.get(cleCoord({ typequ, horizon, mode }))
          const propre = rowIndex === undefined ? null : cellulePropreIndependante(rawPart, rawPart.rows[rowIndex], 0, echellePart)
          // La gaufre ne lit que l'horizon choisi (15 min par défaut) : les
          // autres horizons restent absents, jamais recopiés.
          const attendu = horizon === HORIZON_PART && propre !== null ? propre / echellePart : null
          const observe = fact.measures[`count_${horizon}_${mode}_share`] ?? null
          rapport.totals.facts += 1
          verifier(attendu === null ? observe === null : approxEgal(attendu, observe), tag, {
            kind: 'aedar_profile_share_mismatch', typequ, horizon, mode, expected: attendu, actual: observe,
          })
        }
      }
    }
  }

  // Bac à sable : détail TYPEQU (par cibles sans groupe, entier filtré avec groupe).
  const meta = explorer.evidence.v2Aedar
  verifier(meta && meta.focal.type === cible.type && meta.focal.id === cible.id && meta.focalPosition === focalPos, tag, {
    kind: 'aedar_explorer_meta_focal_mismatch',
  })
  const groupeAttenduMeta = resolution.comparaison ? [...resolution.comparaison.groupe] : null
  verifier(JSON.stringify(meta?.group ?? null) === JSON.stringify(groupeAttenduMeta), tag, {
    kind: 'aedar_explorer_meta_group_mismatch', expected: groupeAttenduMeta, actual: meta?.group,
  })
  const compare = resolution.comparaison !== null && groupe.length > 0
  const rawMoy = compare
    ? await lireRessourceBrute('aedar_moyenne', { typequ: TYPEQU_INITIAL })
    : await lireRessourceBrute('aedar_moyenne', { cibles: [focalCle], typequ: TYPEQU_INITIAL })
  const rawDist = compare
    ? await lireRessourceBrute('aedar_distribution', { typequ: TYPEQU_INITIAL })
    : await lireRessourceBrute('aedar_distribution', { cibles: [focalCle], typequ: TYPEQU_INITIAL })
  const urlMoyAttendue = compare
    ? urlValeur('aedar_moyenne', [`typequ=${TYPEQU_INITIAL}`])
    : urlValeur('aedar_moyenne', [`cibles=${encodeURIComponent(focalCle)}`, `typequ=${TYPEQU_INITIAL}`])
  const urlDistAttendue = compare
    ? urlValeur('aedar_distribution', [`typequ=${TYPEQU_INITIAL}`])
    : urlValeur('aedar_distribution', [`cibles=${encodeURIComponent(focalCle)}`, `typequ=${TYPEQU_INITIAL}`])
  verifier(layerRequests.includes(urlMoyAttendue), tag, { kind: 'aedar_explorer_moyenne_read_missing', expected: urlMoyAttendue })
  verifier(layerRequests.includes(urlDistAttendue), tag, { kind: 'aedar_explorer_distribution_read_missing', expected: urlDistAttendue })
  if (!compare) {
    verifier(Array.isArray(rawMoy.targets) && rawMoy.targets.length === 1 && rawMoy.targets[0] === focalCle &&
      Array.isArray(rawDist.targets) && rawDist.targets.length === 1 && rawDist.targets[0] === focalCle, tag, {
      kind: 'aedar_explorer_cibles_raw_targets_mismatch',
    })
  }
  const detail = await chargerDetailExplorateurV2(meta, TYPEQU_INITIAL)
  const positionMoy = compare ? focalPos : 0
  const positionDist = compare ? focalPos : 0
  const echelleMoy = echelleUnite(rawMoy.descriptor.unit)
  const echelleDist = echelleUnite(rawDist.descriptor.unit)
  const sourceMoy = sourceDeCelluleBrute(rawMoy, rawMoy.rows[0], positionMoy)
  verifier(detail.fact.typequ === TYPEQU_INITIAL &&
    detail.fact.typequ_label === libelleCleV2('aedar_moyenne', 'typequ', TYPEQU_INITIAL) &&
    detail.fact.typequ_label !== TYPEQU_INITIAL, tag, {
    kind: 'aedar_explorer_label_mismatch', label: detail.fact.typequ_label,
  })
  verifier(detail.fact.source_id === sourceMoy?.source_id &&
    detail.fact.attribution === (sourceMoy?.attribution?.trim() ?? '') &&
    detail.fact.source_url === (sourceMoy?.url?.trim() ?? '') &&
    detail.fact.vintage_id === sourceMoy?.vintage_id, tag, {
    kind: 'aedar_explorer_source_mismatch',
  })
  const indexMoy = indexLignesBrutes(rawMoy)
  const indexDist = indexLignesBrutes(rawDist)
  const cellulesParCle = new Map((detail.comparison?.cells ?? []).map((cell) => [`${cell.typequ ?? ''}|${cell.measure}`, cell]))
  if (compare) {
    verifier(detail.comparison !== null && detail.comparison.label === meta.comparisonLabel, tag, {
      kind: 'aedar_explorer_comparison_label_mismatch',
    })
  } else {
    verifier(detail.comparison === null, tag, { kind: 'aedar_explorer_comparison_should_be_null' })
  }
  const verifierMesure = (raw, index, coordonnees, cleMesure, position, echelle, kind) => {
    const rowIndex = index.get(cleCoord(coordonnees))
    const propre = rowIndex === undefined ? null : cellulePropreIndependante(raw, raw.rows[rowIndex], position, echelle)
    const observe = detail.fact.measures[cleMesure] ?? null
    rapport.totals.facts += 1
    verifier(propre === null ? observe === null : approxEgal(propre, observe), tag, {
      kind: `${kind}_value_mismatch`, cle: cleMesure, expected: propre, actual: observe,
    })
    if (!compare) return
    const attendu = rowIndex === undefined
      ? { reference: null, rang: null }
      : comparaisonIndependante(raw, rowIndex, coordonnees, propre, focalPos, groupe, positionOfficielle, echelle)
    const cellule = cellulesParCle.get(`${TYPEQU_INITIAL}|${cleMesure}`)
    const refObservee = cellule?.group_value ?? null
    if (attendu.reference === null) {
      verifier(refObservee === null, tag, { kind: `${kind}_reference_should_be_null`, cle: cleMesure })
    } else {
      rapport.totals.comparisons += 1
      verifier(refObservee !== null && approxEgal(attendu.reference, refObservee), tag, {
        kind: `${kind}_reference_mismatch`, cle: cleMesure, expected: attendu.reference, actual: refObservee,
      })
    }
    const rangObserve = cellule && cellule.rank != null
      ? { position: cellule.rank, size: cellule.rank_size, ties: cellule.rank_ties ?? null }
      : null
    if (attendu.rang) rapport.totals.ranks += 1
    verifier(rangCorrespond(rangObserve, attendu.rang), tag, {
      kind: `${kind}_rank_mismatch`, cle: cleMesure, expected: attendu.rang, actual: rangObserve,
    })
    verifier(cellule?.direction === 'high', tag, {
      kind: `${kind}_direction_mismatch`, cle: cleMesure, actual: cellule?.direction,
    })
  }
  for (const horizon of HORIZONS_AEDAR) {
    for (const mode of MODES_SYNTHESE_AEDAR) {
      verifierMesure(rawMoy, indexMoy, { typequ: TYPEQU_INITIAL, horizon, mode },
        `count_${horizon}_${mode}_mean`, positionMoy, echelleMoy, 'aedar_explorer_mean')
      for (const statistique of STATS_DISTRIBUTION_AEDAR) {
        verifierMesure(rawDist, indexDist, { typequ: TYPEQU_INITIAL, horizon, mode, statistique },
          `count_${horizon}_${mode}_${statistique}`, positionDist, echelleDist, 'aedar_explorer_distribution')
      }
    }
  }
}

/* --------------------------------------------------------------- helpers used above */

function approximationListe (observe, attendu) {
  if (!Array.isArray(observe) && !ArrayBuffer.isView(observe)) return false
  if (observe.length !== attendu.length) return false
  return [...observe].every((v, i) => v === attendu[i])
}

function membersId (membre) {
  return membre.territory_id
}
