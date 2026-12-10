/**
 * Le brouillon de la toile de Barres (#1369) : les mutations que l'auteur
 * fait (ajouter, empiler, retirer, déplacer, rattacher) et le verrou d'unité.
 *
 * Fonctions pures sur la part Barres de la spec : la toile les lit, les tests
 * les couvrent, et rien n'est réécrit ailleurs.
 */

import { celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { DiscoveryResource } from '@/atelier/types'

import { figureSansUniteLabel, figureUniteDifferenteLabel, figureUniteDifferenteSansUniteLabel } from '../../content'
import type { FigureBar, FigureBarSegment, FigureBarsSpec, FigureTerritoryBinding } from './types'
import { idBarre } from './types'
import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import type { FigureCell } from '../types'

/** Un changement de la part Barres depuis la boîte à outils ; un emplacement `null` retire SON repère. */
export type ChangementBarres = Partial<Omit<FigureBarsSpec, 'reperes'>> & {
  reperes?: Partial<Record<FigureRepereAxis, FigureRepere | null>>
}

/** L'axe de mesure d'une orientation : Colonnes → y, Lignes → x (#1369 r15). */
const axeDeMesure = (orientation: FigureBarsSpec['orientation']): FigureRepereAxis =>
  orientation === 'colonnes' ? 'y' : 'x'

/** Applique un changement de la boîte à outils à la part Barres. */
export function changerBarres(spec: FigureBarsSpec, change: ChangementBarres): FigureBarsSpec {
  const { reperes: changementReperes, ...reste } = change
  const next: FigureBarsSpec = { ...spec, ...reste }
  const emplacements: Partial<Record<FigureRepereAxis, FigureRepere>> = { ...(spec.reperes ?? {}) }
  // Le repère suit l'axe de mesure : un changement d'orientation déplace le
  // repère dans l'emplacement de la nouvelle mesure, valeur et libellé gardés.
  if (change.orientation && change.orientation !== spec.orientation) {
    const ancienAxe = axeDeMesure(spec.orientation)
    const nouvelAxe = axeDeMesure(change.orientation)
    const ancien = emplacements[ancienAxe]
    if (ancien) {
      emplacements[nouvelAxe] = { ...ancien, axis: nouvelAxe }
      delete emplacements[ancienAxe]
    }
  }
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

/** La part Barres d'une nouvelle Figure : vide, en colonnes, dans l'ordre de l'auteur. */
export function barresVides(): FigureBarsSpec {
  return { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' }
}

/** Le segment par défaut d'une Cellule : le territoire du Cahier. */
export function segmentDe(cell: FigureCell): FigureBarSegment {
  return { cell, territory: { kind: 'cahier' } }
}

/** Un id de barre neuf, unique dans la Figure. */
function nouvelIdBarre(spec: FigureBarsSpec): string {
  const pris = new Set(spec.bars.map((barre, index) => idBarre(barre, index)))
  let candidat = `barre-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  while (pris.has(candidat)) candidat = `${candidat}-x`
  return candidat
}

/**
 * Donne un id écrit à chaque barre qui n'en a pas (anciens documents) : dès
 * qu'une barre est touchée, son identité survit à tout réordonnancement.
 */
export function assurerIdsBarres(spec: FigureBarsSpec): FigureBarsSpec {
  const pris = new Set(
    spec.bars.map((barre) => barre.id?.trim()).filter((id): id is string => Boolean(id)),
  )
  let change = false
  const bars = spec.bars.map((barre, index) => {
    if (barre.id?.trim()) return barre
    change = true
    const derive = idBarre(barre, index)
    let candidate = derive
    let suffixe = 2
    while (pris.has(candidate)) candidate = `${derive}-${suffixe++}`
    pris.add(candidate)
    return { ...barre, id: candidate }
  })
  return change ? { ...spec, bars } : spec
}

/** La place écrite d'une barre nommée par son id, ou -1. */
function indexDeBarre(spec: FigureBarsSpec, barId: string): number {
  return spec.bars.findIndex((barre, index) => idBarre(barre, index) === barId)
}

/** Ajoute une barre à la fin de l'axe, avec un id stable neuf. */
export function ajouterBarre(spec: FigureBarsSpec, segment: FigureBarSegment): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  return { ...base, bars: [...base.bars, { id: nouvelIdBarre(base), segments: [segment] }] }
}

/** Empile un segment sur la barre nommée par son id. */
export function empilerSegment(spec: FigureBarsSpec, barId: string, segment: FigureBarSegment): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const index = indexDeBarre(base, barId)
  if (index < 0) return spec
  return {
    ...base,
    bars: base.bars.map((barre, i) => (i === index ? { ...barre, segments: [...barre.segments, segment] } : barre)),
  }
}

/** Retire un segment de la barre nommée par son id ; retirer le dernier retire la barre. */
export function retirerSegment(spec: FigureBarsSpec, barId: string, segmentIndex: number): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const index = indexDeBarre(base, barId)
  if (index < 0) return spec
  const bars = base.bars
    .map((barre, i) => (i === index ? { ...barre, segments: barre.segments.filter((_, j) => j !== segmentIndex) } : barre))
    .filter((barre) => barre.segments.length > 0)
  const next: FigureBarsSpec = { ...base, bars }
  // Le nom écrit d'une barre retirée part avec elle.
  if (base.labels?.[barId] && !bars.some((barre) => barre.id === barId)) {
    const labels = { ...base.labels }
    delete labels[barId]
    if (Object.keys(labels).length) next.labels = labels
    else delete next.labels
  }
  return next
}

/**
 * Écrit (ou rend à l'auto) le nom d'une barre, par son id (#1369) : `null` ou
 * un blanc retire la surcharge, la barre retrouve son nom automatique.
 */
export function definirLibelleBarre(spec: FigureBarsSpec, barId: string, libelle: string | null): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  if (indexDeBarre(base, barId) < 0) return spec
  const labels = { ...(base.labels ?? {}) }
  const texte = libelle?.trim()
  if (texte) labels[barId] = texte
  else delete labels[barId]
  const next: FigureBarsSpec = { ...base }
  if (Object.keys(labels).length) next.labels = labels
  else delete next.labels
  return next
}

/** Déplace une barre (la poignée de glisser-déposer), par places écrites. */
export function deplacerBarre(spec: FigureBarsSpec, from: number, to: number): FigureBarsSpec {
  if (from === to || !spec.bars[from] || !spec.bars[to]) return spec
  const base = assurerIdsBarres(spec)
  const bars = [...base.bars]
  const [barre] = bars.splice(from, 1)
  bars.splice(to, 0, barre!)
  return { ...base, bars }
}

/**
 * Glisser une barre dessinée, sous un tri comme en ordre manuel : la Figure
 * passe en « Ordre manuel », l'ordre alors dessiné devient l'ordre écrit, et
 * la barre glissée prend la place de la barre visée. Tout se nomme par id :
 * ni la place dessinée ni la place écrite ne servent d'identité.
 */
export function deplacerBarreParIds(
  spec: FigureBarsSpec,
  ordreDessine: readonly string[],
  barId: string,
  cibleId: string,
): FigureBarsSpec {
  if (barId === cibleId) return spec
  const base = assurerIdsBarres(spec)
  const parId = new Map(base.bars.map((barre, index) => [idBarre(barre, index), barre]))
  if (!parId.has(barId) || !parId.has(cibleId)) return spec
  const vus = new Set<string>()
  const ordonnees: FigureBar[] = []
  for (const id of ordreDessine) {
    const barre = parId.get(id)
    if (barre && !vus.has(id)) { ordonnees.push(barre); vus.add(id) }
  }
  for (const [index, barre] of base.bars.entries()) {
    const id = idBarre(barre, index)
    if (!vus.has(id)) ordonnees.push(barre)
  }
  const de = ordonnees.findIndex((barre) => barre.id === barId)
  const vers = ordonnees.findIndex((barre) => barre.id === cibleId)
  if (de < 0 || vers < 0) return spec
  const [barre] = ordonnees.splice(de, 1)
  ordonnees.splice(vers, 0, barre!)
  return { ...base, bars: ordonnees, sort: 'manuel' }
}

/** Fixe le territoire d'un segment de la barre nommée par son id (Cahier ou territoire choisi). */
export function definirTerritoire(
  spec: FigureBarsSpec,
  barId: string,
  segmentIndex: number,
  territory: FigureTerritoryBinding,
): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const index = indexDeBarre(base, barId)
  if (index < 0) return spec
  return {
    ...base,
    bars: base.bars.map((barre, i) => (i === index
      ? { ...barre, segments: barre.segments.map((segment, j) => (j === segmentIndex ? { ...segment, territory } : segment)) }
      : barre)),
  }
}

/** L'unité verrouillée : celle du premier segment de la première barre. */
export function uniteVerrouillee(
  spec: FigureBarsSpec | null | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  const premier = spec?.bars[0]?.segments[0]
  if (!premier) return null
  return celluleUnit(resourceForCell(discovery, premier.cell.resource), premier.cell)
}

/**
 * La raison d'un indicateur grisé : son unité diffère de celle de la première
 * barre. « Sans unité déclarée » est sa propre classe d'unité (#1369) : une
 * figure sans unité n'accepte que des Cellules sans unité, une figure avec
 * unité refuse les sans-unité ; une figure vide accepte les deux. Le verrou
 * lit la découverte, jamais la valeur lue.
 *
 * TEMPORAIRE jusqu'à ce que v2 déclare les unités (ADR-0053, #1378) : AEDAR
 * mélange des parts et des durées dans son « sans unité », que ce verrou ne
 * sait pas distinguer d'ici là.
 */
export function raisonUniteDifferente(
  verrouillee: string | null,
  unite: string | null,
  figureVide = false,
): string | null {
  if (unite === verrouillee) return null
  if (figureVide) return null
  if (verrouillee === null) return figureUniteDifferenteSansUniteLabel()
  if (unite === null) return figureSansUniteLabel(verrouillee)
  return figureUniteDifferenteLabel(verrouillee)
}

/** L'unité d'un indicateur à son point par défaut (ce que la liste montre). */
export function uniteIndicateur(
  resource: DiscoveryResource | undefined,
  resourceId: string,
  defaultPoint: Record<string, string> | null | undefined,
): string | null {
  if (!resource) return null
  return celluleUnit(resource, { resource: resourceId, coordinates: defaultPoint ?? {} })
}
