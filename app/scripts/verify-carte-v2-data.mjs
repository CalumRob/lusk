/**
 * Acceptance data check for the map v2 cutover (#1506).
 *
 * Opt-in — NOT part of `npm test`. It reads a running API v2 at LUSK_V2_ORIGIN
 * (default http://127.0.0.1:18090) and drives the map's REAL acquisition path:
 * `acquerirCarte` (`app/src/carte/donneesCarte.ts`) over the app data layer
 * (`app/src/donnees/`) and the one law (`app/src/comparaison/loi.ts`). The core
 * (fetch seam, raw reads, independent geometry, coordinate sampling) is shared
 * with the Atelier check (`scripts/lib/v2-data-check-core.mjs`).
 *
 * For each of the 44 catalogue resources, one valid coordinate is drawn
 * (respecting `valid_combinations`); at every level the map offers (communes,
 * EPCI, départements — one coordinate at each filled level), every territory's
 * map value is compared with the raw API value × unit scale, its status is
 * compared with the raw status, and its competition rank is compared with an
 * independent recomputation (1 = highest value, ties share the rank and the
 * next rank skips). AEDAR resources must be requested only for the chosen
 * facility type (`?typequ=`) and never whole.
 *
 * Run from app/:
 *   npm run verify:carte-v2-data
 * Environment:
 *   LUSK_V2_ORIGIN (default http://127.0.0.1:18090)
 *   LUSK_VERIFY_SEED (default 1506)
 *   LUSK_VERIFY_OUT (default E:\Temp\opencode\wave1\verify-1506\; a .json path is accepted)
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import {
  analyserRequete, approxEgal, creerAlea, demarrerServeurVite, echantillonnerCoordonnees,
  installerFetchV2, trouverLigneBrute, valeurPropreIndependante,
} from './lib/v2-data-check-core.mjs'

const appRoot = process.cwd()
const origin = (process.env.LUSK_V2_ORIGIN ?? 'http://127.0.0.1:18090').replace(/\/+$/u, '')
const seed = Number(process.env.LUSK_VERIFY_SEED ?? 1506) >>> 0
const outSetting = process.env.LUSK_VERIFY_OUT ?? 'E:\\Temp\\opencode\\wave1\\verify-1506\\'
const outFile = /\.json$/iu.test(outSetting)
  ? resolve(outSetting)
  : resolve(join(outSetting, 'rapport.json'))

const layerRequests = []
const { rawFetch, getJson, lireRessourceBrute } = installerFetchV2(origin, layerRequests)
const rng = creerAlea(seed)

const rapport = {
  script: 'verify-carte-v2-data',
  origin,
  seed,
  generatedAt: new Date().toISOString(),
  totals: {
    resources: 0, passed: 0, failed: 0, valueChecks: 0, rankChecks: 0,
    focalChecks: 0, failures: 0,
  },
  resources: [],
  failures: [],
}

/** Independent raw values (unit-scaled) of one level, aligned to rawReference members of that type. */
function valeursNiveauIndependantes (rawResource, rawRow, positions, echelle) {
  return positions.map(({ position }) => {
    if (rawRow.statuses[position] !== 'measured') return { statut: rawRow.statuses[position], valeur: null }
    return {
      statut: 'measured',
      valeur: valeurPropreIndependante(rawResource, rawRow, position, echelle),
    }
  })
}

function rangCompetitionIndependant (valeurs, index) {
  const mienne = valeurs[index]
  if (typeof mienne !== 'number' || !Number.isFinite(mienne)) return null
  let position = 1
  let exAequo = 0
  let eligibles = 0
  for (const candidate of valeurs) {
    if (typeof candidate !== 'number' || !Number.isFinite(candidate)) continue
    eligibles += 1
    if (candidate > mienne) position += 1
    if (candidate === mienne) exAequo += 1
  }
  return { position, exAequo, taille: eligibles }
}

const server = await demarrerServeurVite(appRoot)
let codeSortie = 0

try {
  await server.listen()
  const {
    acquerirCarte, coordonneesValides, modelesRessourcesCarte, NIVEAUX_CARTE,
    rangDansNiveau, TYPE_TERRITOIRE_NIVEAU,
  } = await server.ssrLoadModule('/src/carte/donneesCarte.ts')
  const { echelleUnite } = await server.ssrLoadModule('/src/comparaison/loi.ts')
  const { catalogue, reference } = await server.ssrLoadModule('/src/donnees/index.ts')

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
  if (referenceLue.membres.length !== rawReference.members.length) {
    throw new Error('La référence lue n’a pas la taille de la référence brute.')
  }
  for (let index = 0; index < rawReference.members.length; index += 1) {
    const brut = rawReference.members[index]
    const lu = referenceLue.membres[index]
    if (lu.type !== brut.territory_type || lu.id !== brut.territory_id) {
      throw new Error(`Ordre de référence divergent à la position ${index}.`)
    }
  }
  const modeles = modelesRessourcesCarte(catalogueLue)
  rapport.referenceVersion = rawReference.reference_version
  rapport.resourceCount = rawCatalogue.resources.length

  const positionsParNiveau = {}
  for (const niveau of NIVEAUX_CARTE) {
    const type = TYPE_TERRITOIRE_NIVEAU[niveau]
    positionsParNiveau[niveau] = rawReference.members
      .map((membre, position) => ({ id: membre.territory_id, position, type: membre.territory_type }))
      .filter((membre) => membre.type === type)
  }

  for (const entreeCatalogue of rawCatalogue.resources) {
    const descripteur = entreeCatalogue.descriptor
    const id = descripteur.resource_id
    const ressource = modeles.find((candidat) => candidat.id === id)
    const resultatRessource = {
      resource: id,
      coordinates: null,
      levels: [],
      checks: 0,
      rankChecks: 0,
      requests: [],
      failures: [],
      status: 'PASS',
    }
    const echecsRessource = (details) => {
      resultatRessource.failures.push(details)
      rapport.failures.push({ kind: 'resource', resource: id, ...details })
      rapport.totals.failures += 1
    }

    try {
      if (!ressource) throw new Error('Ressource absente des modèles de la carte.')
      const plan = echantillonnerCoordonnees(descripteur, rng)
      const coordonnees = plan.samples[0]
      resultatRessource.coordinates = coordonnees
      if (!coordonneesValides(ressource, coordonnees)) {
        echecsRessource({ kind: 'invalid_coordinate', coordinate: coordonnees })
      }
      const aTypequ = (descripteur.axes ?? []).some((axe) => axe.name === 'typequ')
      const typequ = aTypequ ? plan.typequ : null
      const rawResource = await lireRessourceBrute(id, typequ)
      const echelle = echelleUnite(rawResource.descriptor.unit)
      const rawRowIndex = trouverLigneBrute(rawResource, coordonnees)
      if (rawRowIndex < 0) {
        echecsRessource({ kind: 'raw_row_absent', coordinate: coordonnees })
      } else {
        const rawRow = rawResource.rows[rawRowIndex]
        const acquise = await acquerirCarte({ ressource, coordonnees, reference: referenceLue })

        const niveauxAttendus = NIVEAUX_CARTE.filter((niveau) =>
          valeursNiveauIndependantes(rawResource, rawRow, positionsParNiveau[niveau], echelle)
            .some((cellule) => cellule.statut === 'measured' && cellule.valeur !== null))
        const niveauxRemplisMap = [...acquise.niveauxRemplis].sort()
        if (JSON.stringify(niveauxRemplisMap) !== JSON.stringify([...niveauxAttendus].sort())) {
          echecsRessource({
            kind: 'filled_levels_mismatch',
            expected: [...niveauxAttendus].sort(), actual: niveauxRemplisMap,
          })
        }
        resultatRessource.levels = niveauxAttendus

        for (const niveau of NIVEAUX_CARTE) {
          const niveauLu = acquise.lignes[niveau]
          const positions = positionsParNiveau[niveau]
          const attendus = valeursNiveauIndependantes(rawResource, rawRow, positions, echelle)
          const valeursBrutes = attendus.map((cellule) => cellule.valeur)
          const rempli = niveauxAttendus.includes(niveau)
          if (niveauLu.remplies !== rempli) {
            echecsRessource({ kind: 'level_filled_flag_mismatch', level: niveau, expected: rempli, actual: niveauLu.remplies })
          }
          if (!rempli) continue

          positions.forEach(({ id: idTerritoire, position }, index) => {
            const celluleMap = niveauLu.cellules.get(idTerritoire)
            const statutBrut = rawRow.statuses[position]
            const attendu = attendus[index]
            resultatRessource.checks += 1
            rapport.totals.valueChecks += 1
            if (!celluleMap) {
              echecsRessource({ kind: 'value_absent', level: niveau, target: idTerritoire })
              return
            }
            if (celluleMap.statut !== statutBrut) {
              echecsRessource({
                kind: 'status_mismatch', level: niveau, target: idTerritoire,
                expected: statutBrut, actual: celluleMap.statut,
              })
            }
            if (statutBrut !== 'measured') {
              if (celluleMap.valeur !== null) {
                echecsRessource({
                  kind: 'missing_not_null', level: niveau, target: idTerritoire,
                  status: statutBrut, actual: celluleMap.valeur,
                  ...(celluleMap.valeur === 0 ? { missingZero: true } : {}),
                })
              }
              return
            }
            if (attendu.valeur === null) {
              if (celluleMap.valeur !== null) {
                echecsRessource({ kind: 'value_absent_but_actual', level: niveau, target: idTerritoire, actual: celluleMap.valeur })
              }
            } else if (!approxEgal(attendu.valeur, celluleMap.valeur)) {
              echecsRessource({
                kind: 'value_mismatch', level: niveau, target: idTerritoire,
                expected: attendu.valeur, actual: celluleMap.valeur,
              })
            }
          })

          // Competition ranks from the law vs an independent recomputation over the level.
          positions.forEach(({ id: idTerritoire }, index) => {
            const rangIndependant = rangCompetitionIndependant(valeursBrutes, index)
            const rangMap = rangDansNiveau(niveauLu, idTerritoire)
            resultatRessource.rankChecks += 1
            rapport.totals.rankChecks += 1
            if (rangIndependant === null) {
              if (rangMap !== null) {
                echecsRessource({ kind: 'rank_not_null', level: niveau, target: idTerritoire, actual: rangMap })
              }
              return
            }
            if (rangMap === null || rangMap.position !== rangIndependant.position ||
                rangMap.exAequo !== rangIndependant.exAequo || rangMap.taille !== rangIndependant.taille) {
              echecsRessource({
                kind: 'rank_mismatch', level: niveau, target: idTerritoire,
                expected: rangIndependant, actual: rangMap,
              })
            }
          })

          // Explicit focal rank check: the first measured territory of the level.
          const focal = positions.find((_membre, index) =>
            typeof valeursBrutes[index] === 'number' && Number.isFinite(valeursBrutes[index]))
          if (focal) {
            const index = positions.findIndex((membre) => membre.id === focal.id)
            const rangIndependant = rangCompetitionIndependant(valeursBrutes, index)
            const rangMap = rangDansNiveau(niveauLu, focal.id)
            rapport.totals.focalChecks += 1
            if (!rangIndependant || !rangMap || rangMap.position !== rangIndependant.position ||
                rangMap.exAequo !== rangIndependant.exAequo || rangMap.taille !== rangIndependant.taille) {
              echecsRessource({
                kind: 'focal_rank_mismatch', level: niveau, focal: focal.id,
                expected: rangIndependant, actual: rangMap,
              })
            }
          }
        }

        // The layer must have fetched only the chosen coordinate's facility type for AEDAR.
        const prefixe = `/api/v2/values/${encodeURIComponent(id)}`
        const requetes = layerRequests
          .map((chemin) => ({ chemin, ...analyserRequete(chemin, origin) }))
          .filter((requete) => requete.path === prefixe)
          // An oversized resource tries the whole read once (typed 413 pre-flight)
          // before its filtered read; the report checks the filtered request URL.
          .filter((requete) => !aTypequ || requete.params.length > 0)
        resultatRessource.requests = requetes.map((requete) => requete.chemin)
        if (requetes.length !== 1) {
          echecsRessource({ kind: 'request_count', expected: 1, actual: requetes.length, requests: resultatRessource.requests })
        }
        for (const requete of requetes) {
          if (requete.version !== entreeCatalogue.content_hash) {
            echecsRessource({
              kind: 'version_mismatch', request: requete.chemin,
              expectedVersion: entreeCatalogue.content_hash,
              actualVersion: requete.version ?? null,
            })
          }
        }
        for (const requete of requetes) {
          if (aTypequ) {
            const cles = requete.params.map(([cle]) => cle)
            const valeur = requete.params.find(([cle]) => cle === 'typequ')?.[1]
            if (cles.length !== 1 || cles[0] !== 'typequ' || valeur !== typequ) {
              echecsRessource({
                kind: 'typequ_request_mismatch', request: requete.chemin,
                expectedTypequ: typequ,
              })
            }
          } else if (requete.params.length !== 0) {
            echecsRessource({ kind: 'unexpected_filter', request: requete.chemin })
          }
        }
      }
    } catch (erreur) {
      echecsRessource({
        kind: 'acquisition_error',
        message: erreur instanceof Error ? erreur.message : String(erreur),
      })
    }

    resultatRessource.status = resultatRessource.failures.length ? 'FAIL' : 'PASS'
    rapport.totals.resources += 1
    if (resultatRessource.status === 'PASS') rapport.totals.passed += 1
    else rapport.totals.failed += 1
    rapport.resources.push(resultatRessource)
    console.log(`${resultatRessource.status} ${id} — checks=${resultatRessource.checks}` +
      ` ranks=${resultatRessource.rankChecks} levels=${resultatRessource.levels.join(',') || '-'}` +
      `${resultatRessource.requests.length ? ` requests=${resultatRessource.requests.join(' ')}` : ''}` +
      `${resultatRessource.failures.length ? ` failures=${resultatRessource.failures.length}` : ''}`)
    for (const echec of resultatRessource.failures.slice(0, 5)) {
      console.log(`  ! ${echec.kind}: ${JSON.stringify(echec)}`)
    }
  }

  mkdirSync(dirname(outFile), { recursive: true })
  writeFileSync(outFile, `${JSON.stringify(rapport, null, 2)}\n`, 'utf8')

  console.log('')
  console.log(`TOTAL resources: ${rapport.totals.resources} — PASS ${rapport.totals.passed} / FAIL ${rapport.totals.failed}` +
    ` (${rapport.totals.valueChecks} value checks, ${rapport.totals.rankChecks} rank checks, ${rapport.totals.focalChecks} focal checks)`)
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
