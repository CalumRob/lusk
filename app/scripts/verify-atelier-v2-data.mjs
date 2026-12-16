/**
 * Acceptance data check for the Atelier v2 cutover (#1504).
 *
 * Opt-in — NOT part of `npm test`. It reads a running API v2 at LUSK_V2_ORIGIN
 * (default http://127.0.0.1:18087) and drives the Atelier's REAL acquisition
 * path: the app data layer (`app/src/donnees/`), the law
 * (`app/src/comparaison/loi.ts`), `app/src/atelier/acquisition.ts` and the
 * Cahier filter recomputation (`app/src/cahier/figure/core/filtre.ts`).
 *
 * The layer already takes its fetch from globalThis.fetch (its session cache is
 * keyed by fetch identity); this script installs a small surrounding fetch that
 * resolves the layer's relative /api/v2 paths against LUSK_V2_ORIGIN — no
 * production code path is changed. Independent expected values are read
 * directly from the raw API JSON and recomputed here (not with the law's
 * aggregation functions): pooled Σnum/Σden × unit scale, somme/min/max and
 * mean_des_valeurs × unit scale.
 *
 * Run from app/:
 *   npm run verify:atelier-v2-data
 * Environment:
 *   LUSK_V2_ORIGIN (default http://127.0.0.1:18087)
 *   LUSK_VERIFY_SEED (default 1504)
 *   LUSK_VERIFY_OUT (default E:\Temp\opencode\wave1\verify-1504\; a .json path is accepted)
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createServer } from 'vite'

const appRoot = process.cwd()
const origin = (process.env.LUSK_V2_ORIGIN ?? 'http://127.0.0.1:18087').replace(/\/+$/u, '')
const seed = Number(process.env.LUSK_VERIFY_SEED ?? 1504) >>> 0
const outSetting = process.env.LUSK_VERIFY_OUT ?? 'E:\\Temp\\opencode\\wave1\\verify-1504\\'
const outFile = /\.json$/iu.test(outSetting)
  ? resolve(outSetting)
  : resolve(join(outSetting, 'rapport.json'))

const rawFetch = globalThis.fetch.bind(globalThis)
const layerRequests = []
const cacheBrut = new Map()
const rapport = {
  script: 'verify-atelier-v2-data',
  origin,
  seed,
  generatedAt: new Date().toISOString(),
  totals: {
    resources: 0, passed: 0, failed: 0, valueChecks: 0, failures: 0,
    cohortChecks: 0, cohortPassed: 0, cohortFailed: 0,
  },
  resources: [],
  cohorts: [],
  failures: [],
}

/* --------------------------------------------------------------- deterministic sampling */

function creerAlea (graine) {
  let a = graine >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rng = creerAlea(seed)

function tirerUn (items, alea) {
  return items[Math.floor(alea() * items.length)]
}

function tirerSansRemise (items, nombre, alea) {
  const pool = [...items]
  const out = []
  while (out.length < nombre && pool.length) {
    const index = Math.floor(alea() * pool.length)
    out.push(pool.splice(index, 1)[0])
  }
  return out
}

/* --------------------------------------------------------------- raw API / fetch seam */

function analyserRequete (chemin) {
  const url = new URL(chemin, origin)
  return { path: url.pathname, params: [...url.searchParams.entries()] }
}

// The layer's session cache keys on `globalThis.fetch`; the browser uses its
// same-origin fetch, while Node's fetch needs an absolute origin for `/api/v2`.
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

function cheminValeurs (id, typequ) {
  const base = `/api/v2/values/${encodeURIComponent(id)}`
  return typequ ? `${base}?typequ=${encodeURIComponent(typequ)}` : base
}

function lireRessourceBrute (id, typequ) {
  const cle = `${id}|${typequ ?? ''}`
  if (!cacheBrut.has(cle)) cacheBrut.set(cle, getJson(cheminValeurs(id, typequ)))
  return cacheBrut.get(cle)
}

/* --------------------------------------------------------------- independent geometry and statistics */

function memesCoordonnees (a = {}, b = {}) {
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && a[k] === b[k])
}

function trouverLigneBrute (rawResource, coordonnees) {
  return rawResource.rows.findIndex((ligne) => memesCoordonnees(ligne.coordinate, coordonnees))
}

function approxEgal (attendu, observe) {
  if (typeof attendu !== 'number' || !Number.isFinite(attendu)) return false
  if (typeof observe !== 'number' || !Number.isFinite(observe)) return false
  return Math.abs(attendu - observe) <= 1e-9 * Math.max(1, Math.abs(attendu))
}

function combinaisonIndependante (descripteur, coordonnees) {
  const declaration = descripteur.combinaison
  if (typeof declaration === 'string') return declaration
  if (declaration && typeof declaration === 'object' && !Array.isArray(declaration)) {
    const cles = Object.keys(declaration)
    const axe = (descripteur.axes ?? []).find((candidat) =>
      candidat.keys.length === cles.length &&
      candidat.keys.every((cle) => Object.prototype.hasOwnProperty.call(declaration, cle)))
    if (!axe) throw new Error(`combinaison sans axe correspondant pour ${descripteur.resource_id}`)
    const cle = coordonnees[axe.name]
    const valeur = cle !== undefined && Object.prototype.hasOwnProperty.call(declaration, cle)
      ? declaration[cle] : undefined
    if (typeof valeur !== 'string') throw new Error(`combinaison sans clé ${axe.name} pour ${descripteur.resource_id}`)
    return valeur
  }
  throw new Error(`combinaison absente pour ${descripteur.resource_id}`)
}

function membresEligiblesComposante (rawRow, indices) {
  const retenus = []
  for (const index of indices) {
    if (rawRow.statuses[index] !== 'measured') continue
    const numerateur = rawRow.numerators?.[index]
    const denominateur = rawRow.denominators?.[index]
    if (typeof numerateur !== 'number' || !Number.isFinite(numerateur) ||
        typeof denominateur !== 'number' || !Number.isFinite(denominateur) || denominateur <= 0) continue
    retenus.push({ numerateur, denominateur })
  }
  return retenus
}

function membresEligiblesValeur (rawRow, indices) {
  const retenus = []
  for (const index of indices) {
    if (rawRow.statuses[index] !== 'measured') continue
    const valeur = rawRow.values?.[index]
    if (typeof valeur !== 'number' || !Number.isFinite(valeur)) continue
    retenus.push(valeur)
  }
  return retenus
}

function valeurPropreIndependante (rawResource, rawRow, position, echelle) {
  if (rawRow.statuses[position] !== 'measured') return null
  if (rawResource.descriptor.composable) {
    const numerateur = rawRow.numerators?.[position]
    const denominateur = rawRow.denominators?.[position]
    if (typeof numerateur !== 'number' || !Number.isFinite(numerateur) ||
        typeof denominateur !== 'number' || !Number.isFinite(denominateur) || denominateur <= 0) return null
    const ratio = numerateur / denominateur
    const resultat = ratio * echelle
    return Number.isFinite(resultat) ? resultat : null
  }
  const valeur = rawRow.values?.[position]
  if (typeof valeur !== 'number' || !Number.isFinite(valeur)) return null
  const resultat = valeur * echelle
  return Number.isFinite(resultat) ? resultat : null
}

/** Independent statistic from raw API arrays; scale is the published unit scale. */
function statistiqueIndependante (rawResource, rawRow, indices, coordonnees, echelle) {
  const descripteur = rawResource.descriptor
  if (descripteur.composable) {
    const retenus = membresEligiblesComposante(rawRow, indices)
    if (!retenus.length) return null
    let sommeNumerateurs = 0
    let sommeDenominateurs = 0
    for (const { numerateur, denominateur } of retenus) {
      sommeNumerateurs += numerateur
      sommeDenominateurs += denominateur
    }
    if (!Number.isFinite(sommeNumerateurs) || !Number.isFinite(sommeDenominateurs) || sommeDenominateurs <= 0) return null
    const ratio = sommeNumerateurs / sommeDenominateurs
    const resultat = ratio * echelle
    return Number.isFinite(resultat) ? resultat : null
  }
  const valeurs = membresEligiblesValeur(rawRow, indices)
  if (!valeurs.length) return null
  const combinaison = combinaisonIndependante(descripteur, coordonnees)
  let brut
  switch (combinaison) {
    case 'somme':
      brut = valeurs.reduce((somme, valeur) => somme + valeur, 0)
      break
    case 'minimum':
      brut = Math.min(...valeurs)
      break
    case 'maximum':
      brut = Math.max(...valeurs)
      break
    case 'moyenne_des_valeurs':
      brut = valeurs.reduce((somme, valeur) => somme + valeur, 0) / valeurs.length
      break
    default:
      throw new Error(`combinaison inconnue : ${combinaison}`)
  }
  if (!Number.isFinite(brut)) return null
  const resultat = brut * echelle
  return Number.isFinite(resultat) ? resultat : null
}

/* --------------------------------------------------------------- coordinate sampling */

function echantillonnerCoordonnees (descripteur, alea) {
  const axes = descripteur.axes ?? []
  if (!axes.length) return { typequ: null, samples: [{}] }
  const aTypequ = axes.some((axe) => axe.name === 'typequ')
  const blocs = Array.isArray(descripteur.valid_combinations) && descripteur.valid_combinations.length
    ? descripteur.valid_combinations : null
  let typequ = null
  let blocsRetenus = blocs
  if (aTypequ) {
    const axeTypequ = axes.find((axe) => axe.name === 'typequ')
    const bruts = blocs
      ? [...new Set(blocs.flatMap((bloc) => Array.isArray(bloc.typequ) ? bloc.typequ : []))]
      : [...axeTypequ.keys]
    const sansEnsemble = bruts.length > 1 ? bruts.filter((cle) => cle !== 'ensemble') : bruts
    const candidats = sansEnsemble.length ? sansEnsemble : bruts
    typequ = tirerUn(candidats, alea)
    if (blocs) {
      const filtres = blocs.filter((bloc) => !Array.isArray(bloc.typequ) || bloc.typequ.includes(typequ))
      if (filtres.length) blocsRetenus = filtres
    }
  } else if (blocs) {
    blocsRetenus = [tirerUn(blocs, alea)]
  }
  const clesParAxe = new Map()
  for (const axe of axes) {
    if (aTypequ && axe.name === 'typequ') {
      clesParAxe.set(axe.name, [typequ])
      continue
    }
    let cles = [...axe.keys]
    if (blocsRetenus && blocsRetenus.length) {
      const union = []
      for (const bloc of blocsRetenus) {
        for (const cle of Array.isArray(bloc[axe.name]) ? bloc[axe.name] : []) {
          if (!union.includes(cle)) union.push(cle)
        }
      }
      if (union.length) cles = union
    }
    clesParAxe.set(axe.name, cles)
  }
  const construire = (choisir) => {
    const coordonnees = {}
    for (const axe of axes) {
      const cles = clesParAxe.get(axe.name)
      coordonnees[axe.name] = aTypequ && axe.name === 'typequ' ? typequ : choisir(cles)
    }
    return coordonnees
  }
  const premier = construire((cles) => cles[0])
  const aleatoire = construire((cles) => cles[Math.floor(alea() * cles.length)])
  const samples = [premier]
  if (JSON.stringify(aleatoire) !== JSON.stringify(premier)) samples.push(aleatoire)
  return { typequ, samples }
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
  const { acquireCelluleRefs } = await server.ssrLoadModule('/src/atelier/acquisition.ts')
  const { decouverteDepuisCatalogue, territoiresDepuisReference } = await server.ssrLoadModule('/src/atelier/decouverteV2.ts')
  const { indexCohorts } = await server.ssrLoadModule('/src/cahier/figure/core/cohortes.ts')
  const { analyserFiltrePourCible, recalculerValeurSurPassants } = await server.ssrLoadModule('/src/cahier/figure/core/filtre.ts')
  const { echelleUnite, statistiqueCohorteRessource } = await server.ssrLoadModule('/src/comparaison/loi.ts')
  const { catalogue, reference, ressource } = await server.ssrLoadModule('/src/donnees/index.ts')

  const rawReference = await getJson('/api/v2/targets/tous_territoires')
  const rawCatalogue = await getJson('/api/v2/catalogue')
  if (!rawReference || !Array.isArray(rawReference.members)) throw new Error('Référence v2 brute invalide.')
  if (!rawCatalogue || !Array.isArray(rawCatalogue.resources)) throw new Error('Catalogue v2 brut invalide.')
  if (rawReference.reference_version !== rawCatalogue.reference_version) {
    throw new Error(`Référence et catalogue bruts divergents : ${rawReference.reference_version} vs ${rawCatalogue.reference_version}`)
  }
  const referenceLue = await reference()
  const catalogueLue = await catalogue()
  if (referenceLue.version !== rawReference.reference_version || catalogueLue.referenceVersion !== rawCatalogue.reference_version) {
    throw new Error('La couche v2 ne lit pas la même référence que l’API brute.')
  }
  const territoires = territoiresDepuisReference(referenceLue)
  const discovery = decouverteDepuisCatalogue(catalogueLue)
  rapport.referenceVersion = rawReference.reference_version
  rapport.resourceCount = rawCatalogue.resources.length

  const membresBruts = rawReference.members
  const positionParCle = new Map(membresBruts.map((membre, index) =>
    [`${membre.territory_type}:${membre.territory_id}`, index]))

  const communesCibles = tirerSansRemise(
    membresBruts.filter((membre) => membre.territory_type === 'commune'), 5, rng,
  )
  const epcisCibles = tirerSansRemise(
    membresBruts.filter((membre) => membre.territory_type === 'epci'), 2, rng,
  )
  const departementsCibles = tirerSansRemise(
    membresBruts.filter((membre) => membre.territory_type === 'departement'), 1, rng,
  )
  const regionsCibles = membresBruts.filter((membre) => membre.territory_type === 'region')
  if (!communesCibles.length || !epcisCibles.length || !departementsCibles.length || !regionsCibles.length) {
    throw new Error('La référence brute ne porte pas les niveaux cibles attendus.')
  }
  const ciblesParNiveau = [
    { level: 'commune', cibles: communesCibles },
    { level: 'epci', cibles: epcisCibles },
    { level: 'departement', cibles: departementsCibles },
    { level: 'region', cibles: [regionsCibles[0]] },
  ]
  rapport.targets = {
    communes: communesCibles.map((membre) => membre.territory_id),
    epcis: epcisCibles.map((membre) => membre.territory_id),
    departements: departementsCibles.map((membre) => membre.territory_id),
    regions: [regionsCibles[0].territory_id],
  }

  const plansParRessource = new Map()

  /* ------------------------------------------- every catalogue resource */

  for (const entreeCatalogue of rawCatalogue.resources) {
    const descripteur = entreeCatalogue.descriptor
    const id = descripteur.resource_id
    const plan = echantillonnerCoordonnees(descripteur, rng)
    plansParRessource.set(id, plan)
    const resultatRessource = {
      resource: id,
      typequ: plan.typequ,
      coordinates: plan.samples,
      checks: 0,
      requests: [],
      failures: [],
      status: 'PASS',
    }
    const echecsRessource = (details) => {
      resultatRessource.failures.push(details)
      rapport.failures.push({ kind: 'resource', resource: id, ...details })
      rapport.totals.failures += 1
    }

    let rawResource
    let echelle
    try {
      rawResource = await lireRessourceBrute(id, plan.typequ)
      echelle = echelleUnite(rawResource.descriptor.unit)
    } catch (erreur) {
      echecsRessource({ kind: 'raw_read', message: erreur instanceof Error ? erreur.message : String(erreur) })
    }

    if (rawResource) {
      for (const coordonnees of plan.samples) {
        const rawRowIndex = trouverLigneBrute(rawResource, coordonnees)
        if (rawRowIndex < 0) {
          echecsRessource({ kind: 'raw_row_absent', coordinate: coordonnees })
          continue
        }
        const rawRow = rawResource.rows[rawRowIndex]
        const cell = { resource: id, coordinates: coordonnees }
        let cohortes
        try {
          cohortes = await acquireCelluleRefs(ciblesParNiveau.map(({ level }) => ({ cell, level })))
        } catch (erreur) {
          echecsRessource({
            kind: 'acquisition_error', coordinate: coordonnees,
            message: erreur instanceof Error ? erreur.message : String(erreur),
          })
          continue
        }
        for (const { level, cibles } of ciblesParNiveau) {
          const cohort = cohortes.find((candidat) => candidat.level === level)
          if (!cohort) {
            echecsRessource({ kind: 'cohort_absent', coordinate: coordonnees, level })
            continue
          }
          if (cohort.availability.status !== 'available') {
            echecsRessource({
              kind: 'cohort_unavailable', coordinate: coordonnees, level,
              availability: cohort.availability,
            })
            continue
          }
          for (const cible of cibles) {
            const idCible = cible.territory_id
            const observe = cohort.values.find((valeur) =>
              valeur.territory === idCible && valeur.type === level)
            resultatRessource.checks += 1
            rapport.totals.valueChecks += 1
            if (!observe) {
              echecsRessource({
                kind: 'cohort_value_absent', coordinate: coordonnees, level, target: idCible,
              })
              continue
            }
            const position = positionParCle.get(`${level}:${idCible}`)
            const statutBrut = rawRow.statuses[position]
            const idCoordonnee = `coordinate=${JSON.stringify(coordonnees)} level=${level} target=${idCible}`
            if (observe.status !== statutBrut) {
              echecsRessource({
                kind: 'status_mismatch', id: idCoordonnee,
                expected: statutBrut, actual: observe.status,
              })
            }
            if (statutBrut !== 'measured') {
              if (observe.value !== null) {
                echecsRessource({
                  kind: 'missing_not_null', id: idCoordonnee,
                  status: statutBrut, actual: observe.value,
                  ...(observe.value === 0 ? { missingZero: true } : {}),
                })
              }
              continue
            }
            let attendu
            try {
              attendu = valeurPropreIndependante(rawResource, rawRow, position, echelle)
            } catch (erreur) {
              echecsRessource({
                kind: 'independent_value_error', id: idCoordonnee,
                message: erreur instanceof Error ? erreur.message : String(erreur),
              })
              continue
            }
            if (attendu === null) {
              if (observe.value !== null) {
                echecsRessource({
                  kind: 'value_absent_but_actual', id: idCoordonnee, actual: observe.value,
                })
              }
            } else if (!approxEgal(attendu, observe.value)) {
              echecsRessource({
                kind: 'value_mismatch', id: idCoordonnee,
                expected: attendu, actual: observe.value,
                relativeError: typeof observe.value === 'number' && Number.isFinite(observe.value)
                  ? Math.abs(observe.value - attendu) / Math.max(1, Math.abs(attendu))
                  : null,
              })
            }
          }
        }
      }

      const prefixe = `/api/v2/values/${encodeURIComponent(id)}`
      const requetesRessource = layerRequests
        .map((chemin) => ({ chemin, ...analyserRequete(chemin) }))
        .filter((requete) => requete.path === prefixe)
      resultatRessource.requests = requetesRessource.map((requete) => requete.chemin)
      if (plan.typequ !== null) {
        if (!requetesRessource.length) {
          echecsRessource({ kind: 'typequ_request_absent', expectedTypequ: plan.typequ })
        }
        for (const requete of requetesRessource) {
          const cles = requete.params.map(([cle]) => cle)
          const valeur = requete.params.find(([cle]) => cle === 'typequ')?.[1]
          if (cles.length !== 1 || cles[0] !== 'typequ' || valeur !== plan.typequ) {
            echecsRessource({
              kind: 'typequ_request_mismatch', request: requete.chemin,
              expectedTypequ: plan.typequ,
            })
          }
        }
      } else {
        for (const requete of requetesRessource) {
          if (requete.params.length !== 0) {
            echecsRessource({ kind: 'unexpected_filter', request: requete.chemin })
          }
        }
      }
    }

    resultatRessource.status = resultatRessource.failures.length ? 'FAIL' : 'PASS'
    rapport.totals.resources += 1
    if (resultatRessource.status === 'PASS') rapport.totals.passed += 1
    else rapport.totals.failed += 1
    rapport.resources.push(resultatRessource)
    console.log(`${resultatRessource.status} ${id} — checks=${resultatRessource.checks}` +
      `${plan.typequ ? ` typequ=${plan.typequ}` : ''}` +
      `${resultatRessource.failures.length ? ` failures=${resultatRessource.failures.length}` : ''}`)
    for (const echec of resultatRessource.failures.slice(0, 5)) {
      console.log(`  ! ${echec.kind}: ${JSON.stringify(echec)}`)
    }
  }

  /* ------------------------------------------- cohortes / filtered cohorts / official shortcut */

  const descripteursBruts = new Map(rawCatalogue.resources.map((entree) =>
    [entree.descriptor.resource_id, entree.descriptor]))
  const echelleDe = async (id, typequ) => echelleUnite((await lireRessourceBrute(id, typequ)).descriptor.unit)
  const ajouterCohorte = (nom, details) => {
    const valide = details.pass
    const entree = { name: nom, status: valide ? 'PASS' : 'FAIL', ...details }
    rapport.cohorts.push(entree)
    rapport.totals.cohortChecks += 1
    if (valide) rapport.totals.cohortPassed += 1
    else {
      rapport.totals.cohortFailed += 1
      rapport.totals.failures += 1
      rapport.failures.push({ kind: 'cohort', name: nom, ...details })
    }
    console.log(`${entree.status} cohort: ${nom}` +
      `${typeof entree.atelier === 'number' ? ` — atelier=${entree.atelier} attendu=${entree.independant}` : ''}` +
      `${valide ? '' : ` ${JSON.stringify(details)}`}`)
  }

  const verifierCohorteAav = async () => {
    const id = 'part_passoires'
    const coordonnees = {}
    const rawResource = await lireRessourceBrute(id, null)
    const rawRowIndex = trouverLigneBrute(rawResource, coordonnees)
    if (rawRowIndex < 0) throw new Error('ligne brute absente pour la cohorte AAV')
    const rawRow = rawResource.rows[rawRowIndex]
    const echelle = echelleUnite(rawResource.descriptor.unit)
    const cell = { resource: id, coordinates: coordonnees }
    const cohortes = await acquireCelluleRefs([{ cell, level: 'aav' }])
    const cohort = cohortes[0]
    const aavs = tirerSansRemise(
      membresBruts.filter((membre) => membre.territory_type === 'aav'), membresBruts.length, rng,
    )
    for (const aav of aavs) {
      const indices = membresBruts
        .map((membre, index) => ({ membre, index }))
        .filter(({ membre }) => membre.territory_type === 'commune' && membre.aav_id === aav.territory_id)
        .map(({ index }) => index)
      if (!indices.length) continue
      const attendu = statistiqueIndependante(rawResource, rawRow, indices, coordonnees, echelle)
      const observe = cohort?.values.find((valeur) => valeur.territory === aav.territory_id)
      if (attendu === null || !observe || observe.value === null) continue
      const pass = approxEgal(attendu, observe.value) && observe.status === 'measured'
      ajouterCohorte('AAV — agrégat poolé (part_passoires)', {
        pass, aav: aav.territory_id, members: indices.length,
        atelier: observe.value, independant: attendu,
        atelierStatus: observe.status,
      })
      return
    }
    ajouterCohorte('AAV — agrégat poolé (part_passoires)', {
      pass: false, reason: 'aucune AAV avec une valeur mesurée',
    })
  }

  const verifierCohorteFiltre = async ({ nom, resourceId, coordonnees, filtre, selectionIndependante, targetDeptId }) => {
    const plan = plansParRessource.get(resourceId)
    const typequ = plan?.typequ ?? null
    const rawResource = await lireRessourceBrute(resourceId, typequ)
    const rawRowIndex = trouverLigneBrute(rawResource, coordonnees)
    if (rawRowIndex < 0) throw new Error(`ligne brute absente pour ${resourceId}`)
    const rawRow = rawResource.rows[rawRowIndex]
    const echelle = echelleUnite(rawResource.descriptor.unit)
    const cell = { resource: resourceId, coordinates: coordonnees }
    const cohortes = await acquireCelluleRefs([{ cell, level: 'commune' }])
    const contexte = {
      reference: territoires,
      cohorts: indexCohorts(cohortes),
      discovery,
      territoireFocal: null,
    }
    const cible = territoires.find((t) => t.type === 'departement' && t.territoire === targetDeptId)
    if (!cible) throw new Error(`département ${targetDeptId} absent des Territoires`)
    const analyse = analyserFiltrePourCible(filtre, cible, 'barres', contexte)
    const atelier = recalculerValeurSurPassants(cell, analyse, contexte)
    const indices = membresBruts
      .map((membre, index) => ({ membre, index }))
      .filter(({ membre }) => selectionIndependante(membre))
      .map(({ index }) => index)
    const attendu = statistiqueIndependante(rawResource, rawRow, indices, coordonnees, echelle)
    const pass = atelier.valeur === null
      ? attendu === null
      : attendu !== null && approxEgal(attendu, atelier.valeur)
    ajouterCohorte(nom, {
      pass, resource: resourceId, coordinate: coordonnees, department: targetDeptId,
      passants: analyse.passants.length, members: indices.length,
      atelier: atelier.valeur, independant: attendu,
      atelierRaison: atelier.raison,
    })
    return { attendu, rawResource, rawRow, coordonnees, echelle }
  }

  const filtreReference = (attribut, valeurs) => ({
    kind: 'predicat',
    source: { kind: 'reference', attribut, niveau: 'commune' },
    condition: { kind: 'dans', valeurs },
  })

  try {
    await verifierCohorteAav()
  } catch (erreur) {
    ajouterCohorte('AAV — agrégat poolé (part_passoires)', {
      pass: false, error: erreur instanceof Error ? erreur.message : String(erreur),
    })
  }

  const deptCible = departementsCibles[0]
  const deptId = deptCible.territory_id
  const prixCell = { resource: 'prix_m2', coordinates: plansParRessource.get('prix_m2')?.samples[0] ?? {} }
  const codesDensite = [...new Set(
    membresBruts.filter((membre) => membre.territory_type === 'commune' &&
      membre.department_id === deptId && membre.density_class_code).map((membre) => membre.density_class_code),
  )].sort()
  let codeDensite = codesDensite[0] ?? '7'
  try {
    const rawPrix = await lireRessourceBrute('prix_m2', null)
    const rawRowIndex = trouverLigneBrute(rawPrix, prixCell.coordinates)
    const rawRow = rawPrix.rows[rawRowIndex]
    const echelle = echelleUnite(rawPrix.descriptor.unit)
    for (const code of codesDensite) {
      const indices = membresBruts
        .map((membre, index) => ({ membre, index }))
        .filter(({ membre }) => membre.territory_type === 'commune' &&
          membre.department_id === deptId && membre.density_class_code === code)
        .map(({ index }) => index)
      if (statistiqueIndependante(rawPrix, rawRow, indices, prixCell.coordinates, echelle) !== null) {
        codeDensite = code
        break
      }
    }
  } catch { /* le contrôle ci-dessous signale l'échec */ }
  try {
    await verifierCohorteFiltre({
      nom: `classe de densité ${codeDensite} — valeur moyenne_des_valeurs (prix_m2)`,
      resourceId: 'prix_m2',
      coordonnees: prixCell.coordinates,
      filtre: filtreReference('classe-densite', [codeDensite]),
      targetDeptId: deptId,
      selectionIndependante: (membre) => membre.territory_type === 'commune' &&
        membre.department_id === deptId && membre.density_class_code === codeDensite,
    })
  } catch (erreur) {
    ajouterCohorte(`classe de densité ${codeDensite} — valeur moyenne_des_valeurs (prix_m2)`, {
      pass: false, error: erreur instanceof Error ? erreur.message : String(erreur),
    })
  }

  try {
    await verifierCohorteFiltre({
      nom: 'cohorte filtrée composable — littoral (part_passoires)',
      resourceId: 'part_passoires',
      coordonnees: {},
      filtre: filtreReference('littoral', ['C']),
      targetDeptId: deptId,
      selectionIndependante: (membre) => membre.territory_type === 'commune' &&
        membre.department_id === deptId && membre.littoral_code === 'C',
    })
  } catch (erreur) {
    ajouterCohorte('cohorte filtrée composable — littoral (part_passoires)', {
      pass: false, error: erreur instanceof Error ? erreur.message : String(erreur),
    })
  }

  const consoCell = {
    resource: 'conso_enaf_annuel',
    coordinates: plansParRessource.get('conso_enaf_annuel')?.samples[0] ?? {},
  }
  try {
    await verifierCohorteFiltre({
      nom: 'cohorte filtrée valeur somme — littoral (conso_enaf_annuel)',
      resourceId: 'conso_enaf_annuel',
      coordonnees: consoCell.coordinates,
      filtre: filtreReference('littoral', ['C']),
      targetDeptId: deptId,
      selectionIndependante: (membre) => membre.territory_type === 'commune' &&
        membre.department_id === deptId && membre.littoral_code === 'C',
    })
  } catch (erreur) {
    ajouterCohorte('cohorte filtrée valeur somme — littoral (conso_enaf_annuel)', {
      pass: false, error: erreur instanceof Error ? erreur.message : String(erreur),
    })
  }

  const planAedar = plansParRessource.get('aedar_distribution')
  const descripteurAedar = descripteursBruts.get('aedar_distribution')
  if (planAedar && descripteurAedar) {
    const cles = Object.fromEntries(descripteurAedar.axes.map((axe) => [axe.name, axe.keys[0]]))
    const typequAedar = planAedar.typequ
    for (const statistique of ['min', 'max']) {
      const coordonnees = { ...cles, typequ: typequAedar, statistique }
      const nom = `cohorte filtrée valeur ${statistique === 'min' ? 'minimum' : 'maximum'} — littoral (aedar_distribution)`
      try {
        await verifierCohorteFiltre({
          nom,
          resourceId: 'aedar_distribution',
          coordonnees,
          filtre: filtreReference('littoral', ['C']),
          targetDeptId: deptId,
          selectionIndependante: (membre) => membre.territory_type === 'commune' &&
            membre.department_id === deptId && membre.littoral_code === 'C',
        })
      } catch (erreur) {
        ajouterCohorte(nom, {
          pass: false, error: erreur instanceof Error ? erreur.message : String(erreur),
        })
      }
    }
  }

  // Official-level shortcut: a commune cohort equal to an EPCI reads the EPCI's
  // own published value via the law (never the pooled member sum).
  try {
    const id = 'part_passoires'
    const coordonnees = {}
    const rawResource = await lireRessourceBrute(id, null)
    const rawRowIndex = trouverLigneBrute(rawResource, coordonnees)
    const rawRow = rawResource.rows[rawRowIndex]
    const echelle = echelleUnite(rawResource.descriptor.unit)
    const ressourceLue = await ressource(id)
    const ligneIndex = ressourceLue.lignes.findIndex((ligne) =>
      ressourceLue.descripteur.axes.every((axe) => ligne.coordonnees[axe.name] === coordonnees[axe.name]))
    const epcis = tirerSansRemise(
      membresBruts.filter((membre) => membre.territory_type === 'epci'), membresBruts.length, rng,
    )
    let verifie = false
    for (const epci of epcis) {
      const position = positionParCle.get(`epci:${epci.territory_id}`)
      if (rawRow.statuses[position] !== 'measured') continue
      let propre
      if (rawResource.descriptor.composable) {
        const numerateur = rawRow.numerators?.[position]
        const denominateur = rawRow.denominators?.[position]
        if (typeof numerateur !== 'number' || !Number.isFinite(numerateur) ||
            typeof denominateur !== 'number' || !Number.isFinite(denominateur) || denominateur <= 0) continue
        propre = numerateur / denominateur
      } else {
        propre = rawRow.values?.[position]
      }
      if (typeof propre !== 'number' || !Number.isFinite(propre)) continue
      const cohorte = {
        niveau: 'commune',
        criteres: [{ kind: 'appartenance', attribut: 'epci', valeurs: [epci.territory_id] }],
      }
      const resultat = statistiqueCohorteRessource(ressourceLue, ligneIndex, cohorte, { reference: referenceLue })
      const attendu = propre * echelle
      const pass = resultat.valeur !== null && approxEgal(attendu, resultat.valeur)
      ajouterCohorte(`raccourci officiel — EPCI ${epci.territory_id} lit sa propre valeur`, {
        pass, resource: id, epci: epci.territory_id,
        atelier: resultat.valeur, independant: attendu,
      })
      verifie = true
      break
    }
    if (!verifie) {
      ajouterCohorte('raccourci officiel — EPCI lit sa propre valeur', {
        pass: false, resource: id, reason: 'aucun EPCI avec une valeur mesurée',
      })
    }
  } catch (erreur) {
    ajouterCohorte('raccourci officiel — EPCI lit sa propre valeur', {
      pass: false, error: erreur instanceof Error ? erreur.message : String(erreur),
    })
  }

  rapport.totals.passedResources = rapport.totals.passed
  rapport.totals.failedResources = rapport.totals.failed
  mkdirSync(dirname(outFile), { recursive: true })
  writeFileSync(outFile, `${JSON.stringify(rapport, null, 2)}\n`, 'utf8')

  console.log('')
  console.log(`TOTAL resources: ${rapport.totals.resources} — PASS ${rapport.totals.passed} / FAIL ${rapport.totals.failed} (${rapport.totals.valueChecks} value checks)`)
  console.log(`TOTAL cohorts: ${rapport.totals.cohortChecks} — PASS ${rapport.totals.cohortPassed} / FAIL ${rapport.totals.cohortFailed}`)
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
