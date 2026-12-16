/**
 * Noyau partagé des contrôles de données v2 (#1504, #1506).
 *
 * Les scripts `verify-atelier-v2-data.mjs` et `verify-carte-v2-data.mjs`
 * driver chacun l'acquisition réelle de leur écran contre une API v2 locale
 * et comparent les faits lus à une lecture brute indépendante de l'API.
 * Ce module porte le noyau commun : tirage déterministe, seam de fetch qui
 * résout les chemins relatifs `/api/v2` vers l'origine locale, lecture brute
 * mise en cache, géométrie indépendante (membres éligibles, valeur brute ×
 * échelle, Combinaison) et échantillonnage des coordonnées.
 *
 * Ajouté pour #1506 sans changer le contrat du script de l'Atelier : les
 * fonctions et leurs résultats sont identiques à ceux qu'il portait.
 */

import { resolve } from 'node:path'
import { createServer } from 'vite'

/* --------------------------------------------------------------- deterministic sampling */

export function creerAlea (graine) {
  let a = graine >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function tirerUn (items, alea) {
  return items[Math.floor(alea() * items.length)]
}

export function tirerSansRemise (items, nombre, alea) {
  const pool = [...items]
  const out = []
  while (out.length < nombre && pool.length) {
    const index = Math.floor(alea() * pool.length)
    out.push(pool.splice(index, 1)[0])
  }
  return out
}

/* --------------------------------------------------------------- raw API / fetch seam */

export function analyserRequete (chemin, origin = 'http://127.0.0.1') {
  const url = new URL(chemin, origin)
  const version = url.searchParams.get('version')
  // `version` is the fingerprint pinning the URL (#1543), never a coordinate
  // filter: expose it separately so filter checks see only axis parameters.
  return {
    path: url.pathname,
    params: [...url.searchParams.entries()].filter(([cle]) => cle !== 'version'),
    ...(version === null ? {} : { version }),
  }
}

export function cheminValeurs (id, typequ) {
  const base = `/api/v2/values/${encodeURIComponent(id)}`
  return typequ ? `${base}?typequ=${encodeURIComponent(typequ)}` : base
}

/**
 * Installe le seam de fetch : les chemins relatifs de la couche de données
 * (`/api/v2/...`) sont résolus contre `origin`. Retourne le client brut
 * (fetch d'origine, GET JSON, lecture d'une ressource mise en cache) sans
 * changer aucun chemin de code de production. Le script restaure
 * `globalThis.fetch = rawFetch` à la fin.
 */
export function installerFetchV2 (origin, layerRequests) {
  const brut = globalThis.fetch.bind(globalThis)
  const cacheBrut = new Map()

  globalThis.fetch = (input, init) => {
    const texte = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input)
    if (texte.startsWith('/')) {
      layerRequests.push(texte)
      return brut(`${origin}${texte}`, init)
    }
    return brut(input, init)
  }

  async function getJson (chemin) {
    const reponse = await brut(`${origin}${chemin}`, { headers: { accept: 'application/json' } })
    if (!reponse.ok) {
      const corps = await reponse.text().catch(() => '')
      throw new Error(`GET ${chemin} -> HTTP ${reponse.status} ${corps.slice(0, 200)}`)
    }
    return reponse.json()
  }

  function lireRessourceBrute (id, typequ) {
    const cle = `${id}|${typequ ?? ''}`
    if (!cacheBrut.has(cle)) cacheBrut.set(cle, getJson(cheminValeurs(id, typequ)))
    return cacheBrut.get(cle)
  }

  return { rawFetch: brut, getJson, cheminValeurs, lireRessourceBrute }
}

/* --------------------------------------------------------------- independent geometry and statistics */

export function memesCoordonnees (a = {}, b = {}) {
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && a[k] === b[k])
}

export function trouverLigneBrute (rawResource, coordonnees) {
  return rawResource.rows.findIndex((ligne) => memesCoordonnees(ligne.coordinate, coordonnees))
}

export function approxEgal (attendu, observe) {
  if (typeof attendu !== 'number' || !Number.isFinite(attendu)) return false
  if (typeof observe !== 'number' || !Number.isFinite(observe)) return false
  return Math.abs(attendu - observe) <= 1e-9 * Math.max(1, Math.abs(attendu))
}

export function combinaisonIndependante (descripteur, coordonnees) {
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

export function membresEligiblesComposante (rawRow, indices) {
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

export function membresEligiblesValeur (rawRow, indices) {
  const retenus = []
  for (const index of indices) {
    if (rawRow.statuses[index] !== 'measured') continue
    const valeur = rawRow.values?.[index]
    if (typeof valeur !== 'number' || !Number.isFinite(valeur)) continue
    retenus.push(valeur)
  }
  return retenus
}

export function valeurPropreIndependante (rawResource, rawRow, position, echelle) {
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
export function statistiqueIndependante (rawResource, rawRow, indices, coordonnees, echelle) {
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

export function echantillonnerCoordonnees (descripteur, alea) {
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

/* --------------------------------------------------------------- vite SSR server */

export async function demarrerServeurVite (appRoot) {
  return createServer({
    configFile: resolve(appRoot, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'error',
  })
}
