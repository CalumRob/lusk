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

import { mkdirSync, writeFileSync } from 'node:fs'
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
  requests: { layer: 0, values: [], resources: [] },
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
function lireRessourceBrute (id) {
  if (!cacheBrut.has(id)) cacheBrut.set(id, getJson(`/api/v2/values/${encodeURIComponent(id)}`))
  return cacheBrut.get(id)
}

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
  const { acquerirMobiliteV2 } = await server.ssrLoadModule('/src/fiche/mobilite/donneesMobiliteV2.ts')
  const { resolveMobiliteThemeContent } = await server.ssrLoadModule('/src/fiche/content/themeContent.ts')
  const { echelleUnite } = await server.ssrLoadModule('/src/comparaison/loi.ts')
  const { reference, catalogue } = await server.ssrLoadModule('/src/donnees/index.ts')

  const rawReference = await getJson('/api/v2/targets/tous_territoires')
  const rawCatalogue = await getJson('/api/v2/catalogue')
  if (!rawReference || !Array.isArray(rawReference.members)) throw new Error('Référence v2 brute invalide.')
  if (!rawCatalogue || !Array.isArray(rawCatalogue.resources)) throw new Error('Catalogue v2 brut invalide.')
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
      const { facts, resolution } = acquisition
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

      const indicators = facts.mobility.indicators
      const parCle = new Map(indicators.map((f) => [`${f.key}|${f.detail ?? ''}`, f]))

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
          const referenceAttendue = statAttendue.value !== null && eligiblesEffectifs.length >= 2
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
          const rankAttendu = attendu !== null && eligiblesEffectifs.length >= 2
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
      if (resolution.comparaison && groupe.length >= 2) {
        rapport.totals.comparisons += 1
        if (!comparaisonCourbe) {
          verifier(false, tag, { kind: 'curve_comparison_missing' })
        } else {
          // Vérifie chaque point de la courbe comparée (échantillon dense : tous les points).
          for (const cle of clesDuree) {
            const rowIndex = trouverLigne(rawCourbe, { duree: cle })
            if (rowIndex < 0) continue
            const stat = statistiqueGroupeIndependante(rawCourbe, rowIndex, groupe, { duree: cle }, echelleCourbe, positionOfficielle)
            const eligibles = positionOfficielle !== null
              ? groupe.filter((pos) => cellulePropreIndependante(rawCourbe, rawCourbe.rows[rowIndex], pos, echelleCourbe) !== null)
              : (stat.eligibles ?? [])
            const point = comparaisonCourbe.points.find((p) => p.detail === cle)
            if (stat.value === null || eligibles.length < 2) {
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
        const content = resolveMobiliteThemeContent(facts, undefined, { accesV2Indisponible: true })
        rapport.totals.contents += 1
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
  const parId = rapport.requests.values.map((url) => url.split('/').pop())
  const doublonsId = parId.filter((id, index, all) => all.indexOf(id) !== index)
  verifier(apiAutres.length === 0, 'requests', { kind: 'non_v2_request', urls: apiAutres })
  verifier(doublons.length === 0 && doublonsId.length === 0, 'requests', {
    kind: 'duplicate_resource_read', duplicates: [...new Set([...doublons, ...doublonsId])],
  })
  verifier(rapport.requests.values.every((url) => !url.includes('?')), 'requests', {
    kind: 'unexpected_filter_whole_resources_only',
  })

  mkdirSync(dirname(outFile), { recursive: true })
  writeFileSync(outFile, `${JSON.stringify(rapport, null, 2)}\n`, 'utf8')
  console.log('')
  console.log(`TOTAL targets: ${rapport.totals.targets} — PASS ${rapport.totals.targetsPassed} / FAIL ${rapport.totals.targetsFailed} (${rapport.totals.checks} checks)`)
  console.log(`Facts ${rapport.totals.facts}, comparisons ${rapport.totals.comparisons}, ranks ${rapport.totals.ranks}, curve points ${rapport.totals.curvePoints}, markers ${rapport.totals.markers}, contents ${rapport.totals.contents}`)
  console.log(`Layer requests: ${rapport.requests.layer} (${rapport.requests.resources.length} resources, one read each)`)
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

/* --------------------------------------------------------------- helpers used above */

function approximationListe (observe, attendu) {
  if (!Array.isArray(observe) && !ArrayBuffer.isView(observe)) return false
  if (observe.length !== attendu.length) return false
  return [...observe].every((v, i) => v === attendu[i])
}

function membersId (membre) {
  return membre.territory_id
}
