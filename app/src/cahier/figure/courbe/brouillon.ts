/**
 * Le brouillon de la toile de Courbe (#1471) : les mutations que l'auteur fait
 * (ajouter, retirer, déplacer, changer la Cellule, rattacher, alpha,
 * nommer) et les DEUX verrous de la Figure — l'axe et l'unité.
 *
 * Fonctions pures sur la part Courbe de la spec : la toile les lit, les tests
 * les couvrent, et rien n'est réécrit ailleurs. L'axe est stocké par le NOM de
 * sa coordonnée déclarée, jamais par une position ; il est établi par la
 * première série puis verrouillé tant qu'une série existe.
 *
 * Le verrou d'unité est celui des Barres (`raisonUniteDifferente`) : un seul
 * mécanisme, deux verrous. Le verrou d'axe ajoute sa propre raison nommée.
 */

import { celluleCoordinateName, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { DiscoveryResource } from '@/atelier/types'

import {
  FIGURE_DETAIL_FALLBACK_LABEL, figureAxeDifferentLabel,
  figureCourbeCoordonneeSansValeursLabel, figureCourbeSansCoordonneeLabel,
} from '../../content'
import type { FigureTerritoryBinding, FigureTerritorySource } from '../barres/types'
import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import { copierSource, sourceDeBinding } from '../core/generateur'
import { alphaStockee } from '../core/alpha'
import type { FigureCell, FigureLevel } from '../types'
import type { FigureCourbeSerie, FigureCourbeSpec } from './types'
import { idSerie } from './types'

/** Un changement de la part Courbe depuis la boîte à outils ; un emplacement `null` retire SON repère. */
export type ChangementCourbe = Partial<Omit<FigureCourbeSpec, 'reperes'>> & {
  reperes?: Partial<Record<FigureRepereAxis, FigureRepere | null>>
}

/** La part Courbe d'une nouvelle Figure : vide, nommée et colorée par la Cellule. */
export function courbeVide(): FigureCourbeSpec {
  return { series: [], nameSource: 'cellule', colourSource: 'cellule' }
}

/** La série par défaut d'une Cellule : le territoire du Cahier. */
export function serieDe(cell: FigureCell, territory: FigureTerritoryBinding = { kind: 'cahier' }): FigureCourbeSerie {
  return { cell, territory }
}

/**
 * Le NOM de la coordonnée d'axe d'une série : la seule coordonnée déclarée par
 * la ressource que la Cellule ne fixe pas. `null` quand la ressource est
 * inconnue, n'est pas une Cellule, ou quand zéro ou plusieurs coordonnées
 * restent libres — jamais une devinette.
 */
export function axeDeSerie(
  serie: FigureCourbeSerie,
  discovery: readonly DiscoveryResource[],
): string | null {
  const resource = resourceForCell(discovery, serie.cell.resource)
  const declarees = resource?.cellule?.coordinates ?? []
  if (!declarees.length) return null
  const fixes = new Set(Object.keys(serie.cell.coordinates))
  const libres = declarees.map((coordinate) => coordinate.name).filter((name) => !fixes.has(name))
  return libres.length === 1 ? libres[0]! : null
}

/**
 * L'axe verrouillé de la Figure : celui écrit dans la spec, sinon celui que la
 * première série désigne (documents sans `axe`). Aucune série = aucun axe.
 */
export function axeVerrouille(
  spec: FigureCourbeSpec | null | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  if (!spec) return null
  const ecrit = spec.axe?.trim()
  if (ecrit) return ecrit
  const premiere = spec.series[0]
  return premiere ? axeDeSerie(premiere, discovery) : null
}

/** La coordonnée déclarée de l'axe pour une ressource, ou undefined. */
export function coordonneeAxe(
  resource: DiscoveryResource | undefined,
  axe: string | null,
) {
  if (!resource || !axe) return undefined
  return resource.cellule?.coordinates.find((coordinate) => coordinate.name === axe)
}

/** L'unité de l'axe (celle de ses valeurs déclarées), ou null. */
export function uniteAxe(
  resource: DiscoveryResource | undefined,
  axe: string | null,
): string | null {
  return coordonneeAxe(resource, axe)?.values[0]?.unit ?? null
}

/** L'intitulé lecteur de la coordonnée d'axe : déclaré par la ressource (ou l'app), sinon son nom. */
export function libelleAxe(
  resource: DiscoveryResource | undefined,
  axe: string | null,
): string | null {
  if (!axe) return null
  const declare = celluleCoordinateName(resource, axe)
  return declare && declare !== FIGURE_DETAIL_FALLBACK_LABEL ? declare : axe
}

/**
 * La Cellule d'un point : la Cellule de la série, sa coordonnée d'axe fixée à
 * une valeur déclarée. Toutes les autres coordonnées restent celles de la série.
 */
export function celluleDeSerie(serie: FigureCourbeSerie, axe: string, valeur: string): FigureCell {
  return {
    resource: serie.cell.resource,
    coordinates: { ...serie.cell.coordinates, [axe]: valeur },
  }
}

/**
 * L'unité d'une série : celle de sa Cellule une fois l'axe fixé à sa première
 * valeur déclarée (un profil peut changer d'unité selon sa bande), sinon celle
 * de la ressource. Jamais l'unité d'une autre coordonnée.
 */
export function uniteSerie(
  serie: FigureCourbeSerie,
  discovery: readonly DiscoveryResource[],
  axe?: string | null,
): string | null {
  const resource = resourceForCell(discovery, serie.cell.resource)
  const axeResolu = axe ?? axeDeSerie(serie, discovery)
  const premiereValeur = coordonneeAxe(resource, axeResolu)?.values[0]?.value
  const cell = axeResolu && premiereValeur !== undefined
    ? celluleDeSerie(serie, axeResolu, premiereValeur)
    : serie.cell
  return celluleUnit(resource, cell)
}

/** L'unité verrouillée de la Figure : celle de sa première série. */
export function uniteCourbeVerrouillee(
  spec: FigureCourbeSpec | null | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  const premiere = spec?.series[0]
  if (!premiere) return null
  return uniteSerie(premiere, discovery, axeVerrouille(spec, discovery))
}

/**
 * La raison d'une ressource inéligible à une figure de type Courbes, avant les
 * verrous : il faut au moins une coordonnée déclarée, et chacune doit offrir
 * au moins une valeur. Un axe sans valeur ne trace aucun point ; un indicateur
 * sans coordonnée n'a rien à suivre. `null` = la ressource peut servir.
 */
export function raisonCourbeIneligible(
  resource: DiscoveryResource | undefined,
): string | null {
  if (!resource) return null
  const coordonnees = resource.cellule?.coordinates ?? []
  if (!coordonnees.length) return figureCourbeSansCoordonneeLabel()
  const vide = coordonnees.find((coordonnee) => !(coordonnee.values?.length))
  if (vide) {
    const libelle = celluleCoordinateName(resource, vide.name)
    return figureCourbeCoordonneeSansValeursLabel(
      libelle && libelle !== FIGURE_DETAIL_FALLBACK_LABEL ? libelle : vide.name,
    )
  }
  return null
}

/**
 * La raison d'une Cellule grisée par le verrou d'AXE : la ressource ne déclare
 * pas la coordonnée que la courbe suit. Une Figure sans série (ou sans axe
 * encore) n'a rien verrouillé : tout est accepté. Le verrou lit la découverte,
 * jamais la valeur lue — même mécanisme que le verrou d'unité des Barres.
 */
export function raisonAxeDifferent(
  axe: string | null,
  axeLibelle: string | null,
  resource: DiscoveryResource | undefined,
  figureVide = false,
): string | null {
  if (!axe || figureVide) return null
  if (coordonneeAxe(resource, axe)) return null
  return figureAxeDifferentLabel(axeLibelle ?? axe)
}

/** Les id écrits de toutes les séries (aucun doublon, ordre écrit). */
function idsEcrits(spec: FigureCourbeSpec): Set<string> {
  return new Set(spec.series.map((serie, index) => idSerie(serie, index)))
}

/** Un id de série neuf, unique dans la Figure. */
function nouvelIdSerie(spec: FigureCourbeSpec): string {
  const pris = idsEcrits(spec)
  let candidat = `serie-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  while (pris.has(candidat)) candidat = `${candidat}-x`
  return candidat
}

/**
 * Donne un id écrit à chaque série qui n'en a pas : l'identité survit à tout
 * réordonnancement. Idempotente ; la spec d'entrée revient telle quelle quand
 * rien ne manque.
 */
export function assurerIdsCourbe(spec: FigureCourbeSpec): FigureCourbeSpec {
  const pris = new Set<string>()
  let change = false
  const series = spec.series.map((serie, index) => {
    const ecrit = serie.id?.trim() ? serie.id : null
    if (ecrit && !pris.has(ecrit)) {
      pris.add(ecrit)
      return serie
    }
    change = true
    const derive = idSerie(serie, index)
    let candidat = derive
    let suffixe = 2
    while (pris.has(candidat)) candidat = `${derive}-${suffixe++}`
    pris.add(candidat)
    return { ...serie, id: candidat }
  })
  return change ? { ...spec, series } : spec
}

/**
 * Ajoute une série en fin de liste et ÉCRIT l'axe : celui déjà verrouillé, ou
 * celui que la série apporte (`axe`, choisi par l'auteur au premier choix).
 */
export function ajouterSerie(spec: FigureCourbeSpec, serie: FigureCourbeSerie, axe: string): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  const next: FigureCourbeSpec = {
    ...base,
    series: [...base.series, { ...serie, id: nouvelIdSerie(base) }],
  }
  if (!base.axe?.trim() && axe.trim()) next.axe = axe.trim()
  return next
}

/** Retire une série par son id ; la dernière série partie, l'axe redevient libre. */
export function retirerSerie(spec: FigureCourbeSpec, serieId: string): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  const series = base.series.filter((serie, index) => idSerie(serie, index) !== serieId)
  if (series.length === base.series.length) return spec
  const next: FigureCourbeSpec = { ...base, series }
  if (!series.length) delete next.axe
  if (base.labels?.[serieId]) {
    const labels = { ...base.labels }
    delete labels[serieId]
    if (Object.keys(labels).length) next.labels = labels
    else delete next.labels
  }
  return next
}

/** Déplace une série d'un cran (-1 monte, +1 descend) ; aux extrémités, rien ne bouge. */
export function deplacerSerie(spec: FigureCourbeSpec, serieId: string, delta: -1 | 1): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  const index = base.series.findIndex((serie, i) => idSerie(serie, i) === serieId)
  if (index < 0) return spec
  const cible = index + delta
  if (cible < 0 || cible >= base.series.length) return spec
  const series = [...base.series]
  const [deplacee] = series.splice(index, 1)
  series.splice(cible, 0, deplacee!)
  return { ...base, series }
}

/** Change la Cellule d'une série (l'axe et l'unité restent ceux de la Figure). */
export function definirCelluleSerie(spec: FigureCourbeSpec, serieId: string, cell: FigureCell): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  if (!base.series.some((serie, i) => idSerie(serie, i) === serieId)) return spec
  return {
    ...base,
    series: base.series.map((serie, i) => (idSerie(serie, i) === serieId ? { ...serie, cell } : serie)),
  }
}

/** Fixe le rattachement territorial d'une série (Cahier ou territoire choisi). */
export function definirTerritoireSerie(
  spec: FigureCourbeSpec,
  serieId: string,
  territory: FigureTerritoryBinding,
): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  if (!base.series.some((serie, i) => idSerie(serie, i) === serieId)) return spec
  return {
    ...base,
    series: base.series.map((serie, i) => (idSerie(serie, i) === serieId ? { ...serie, territory } : serie)),
  }
}

export interface OptionsDevelopperSerie {
  level: FigureLevel
  source?: FigureTerritorySource
}

/**
 * Développe une série en génératrice (#1487) : source + niveau membre explicite.
 * La série garde sa Cellule, son id, son alpha ; la Courbe n'a pas de placement.
 */
export function developperSerie(
  spec: FigureCourbeSpec,
  serieId: string,
  options: OptionsDevelopperSerie,
): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  const index = base.series.findIndex((serie, i) => idSerie(serie, i) === serieId)
  if (index < 0) return spec
  const serie = base.series[index]!
  const source = options.source ?? sourceDeBinding(serie.territory)
  const territory: FigureTerritoryBinding = {
    kind: 'generator',
    source: copierSource(source),
    level: options.level,
  }
  return {
    ...base,
    series: base.series.map((s, i) => (i === index ? { ...s, territory } : s)),
  }
}

/** Replie une série génératrice sur son binding source unique (#1487) ; sans générateur, spec inchangée. */
export function replierSerie(spec: FigureCourbeSpec, serieId: string): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  const index = base.series.findIndex((serie, i) => idSerie(serie, i) === serieId)
  if (index < 0) return spec
  const serie = base.series[index]!
  if (serie.territory.kind !== 'generator') return spec
  const source = copierSource(serie.territory.source)
  return {
    ...base,
    series: base.series.map((s, i) => (i === index ? { ...s, territory: copierSource(source) } : s)),
  }
}

/**
 * Écrit l'alpha (%) d'une série (#1489) : 0–100, jamais automatique ; 100
 * s'écrit absent (pleine couleur).
 */
export function definirAlphaSerie(spec: FigureCourbeSpec, serieId: string, alpha: number): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  if (!base.series.some((serie, i) => idSerie(serie, i) === serieId)) return spec
  const valeur = alphaStockee(alpha)
  return {
    ...base,
    series: base.series.map((serie, i) => {
      if (idSerie(serie, i) !== serieId) return serie
      const suivant: FigureCourbeSerie = { ...serie }
      if (valeur === undefined) delete suivant.alpha
      else suivant.alpha = valeur
      return suivant
    }),
  }
}

/** Écrit (ou rend à l'auto) le nom d'une série, par son id : `null` ou un blanc retire la surcharge. */
export function definirLibelleSerie(
  spec: FigureCourbeSpec,
  serieId: string,
  libelle: string | null,
): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  if (!base.series.some((serie, i) => idSerie(serie, i) === serieId)) return spec
  const labels = { ...(base.labels ?? {}) }
  const texte = libelle?.trim()
  if (texte) labels[serieId] = texte
  else delete labels[serieId]
  const next: FigureCourbeSpec = { ...base }
  if (Object.keys(labels).length) next.labels = labels
  else delete next.labels
  return next
}

/** Applique un changement de la boîte à outils à la part Courbe. */
export function changerCourbe(spec: FigureCourbeSpec, change: ChangementCourbe): FigureCourbeSpec {
  const base = assurerIdsCourbe(spec)
  const { reperes: changementReperes, ...reste } = change
  const next: FigureCourbeSpec = { ...base, ...reste, series: reste.series ?? base.series }
  const emplacements: Partial<Record<FigureRepereAxis, FigureRepere>> = { ...(base.reperes ?? {}) }
  if (changementReperes) {
    for (const [axe, repere] of Object.entries(changementReperes) as Array<[FigureRepereAxis, FigureRepere | null | undefined]>) {
      if (repere) emplacements[axe] = repere
      else delete emplacements[axe]
    }
  }
  if (Object.keys(emplacements).length) next.reperes = emplacements
  else delete next.reperes
  return next
}
