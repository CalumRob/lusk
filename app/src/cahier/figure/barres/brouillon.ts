/**
 * Le brouillon de la toile de Barres (#1369, groupes #1452) : les mutations que
 * l'auteur fait (ajouter, empiler, retirer, déplacer, rattacher) et le verrou
 * d'unité.
 *
 * Fonctions pures sur la part Barres de la spec : la toile les lit, les tests
 * les couvrent, et rien n'est réécrit ailleurs. La part est normalisée par la
 * couture de `types.ts` (`normaliserPartBarres`) à chaque entrée : un ancien
 * document plat entre ici et ressort en groupes singletons, id et `labels`
 * préservés.
 */

import { celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { DiscoveryResource } from '@/atelier/types'

import { figureSansUniteLabel, figureUniteDifferenteLabel, figureUniteDifferenteSansUniteLabel } from '../../content'
import type {
  FigureBarDropGesture, FigureBarGroup, FigureBarPlacement, FigureBarSegment, FigureBarsSpec,
  FigureTerritoryBinding, FigureTerritorySource,
} from './types'
import {
  FIGURE_BAR_PLACEMENT_DEFAUT, cleCibleSegment, groupesDesBarres, idBarre, idGroupe, normaliserPartBarres,
  parserCibleSegment, sousBarres,
} from './types'
import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import type { FiltreSpecData } from '../core/filtreNotions'
import { copierSource, sourceDeBinding } from '../core/generateur'
import { alphaStockee } from '../core/alpha'
import type { FigureCell, FigureLevel } from '../types'

/** Un changement de la part Barres depuis la boîte à outils ; un emplacement `null` retire SON repère. */
export type ChangementBarres = Partial<Omit<FigureBarsSpec, 'reperes'>> & {
  reperes?: Partial<Record<FigureRepereAxis, FigureRepere | null>>
}

/** L'axe de mesure d'une orientation : Colonnes → y, Lignes → x (#1369 r15). */
const axeDeMesure = (orientation: FigureBarsSpec['orientation']): FigureRepereAxis =>
  orientation === 'colonnes' ? 'y' : 'x'

/**
 * Donne un id écrit à chaque sous-barre et chaque groupe qui n'en a pas
 * (anciens documents, formes plates) : la couture `normaliserPartBarres`.
 * Dès qu'une barre est touchée, son identité survit à tout réordonnancement.
 */
export function assurerIdsBarres(spec: FigureBarsSpec): FigureBarsSpec {
  return normaliserPartBarres(spec)
}

/** Applique un changement de la boîte à outils à la part Barres. */
export function changerBarres(spec: FigureBarsSpec, change: ChangementBarres): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const { reperes: changementReperes, ...reste } = change
  const next: FigureBarsSpec = { ...base, ...reste, bars: reste.bars ?? base.bars }
  const emplacements: Partial<Record<FigureRepereAxis, FigureRepere>> = { ...(base.reperes ?? {}) }
  // Le repère suit l'axe de mesure : un changement d'orientation déplace le
  // repère dans l'emplacement de la nouvelle mesure, valeur et libellé gardés.
  if (change.orientation && change.orientation !== base.orientation) {
    const ancienAxe = axeDeMesure(base.orientation)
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
  return {
    bars: [], orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel',
    percentScale: false, nameSource: 'cellule',
  }
}

/** Le segment par défaut d'une Cellule : le territoire du Cahier. */
export function segmentDe(cell: FigureCell): FigureBarSegment {
  return { cell, territory: { kind: 'cahier' } }
}

/** Tous les id écrits d'une part normalisée (groupes et sous-barres). */
function idsEcrits(spec: FigureBarsSpec): Set<string> {
  const pris = new Set<string>()
  for (const sous of sousBarres(spec)) {
    pris.add(idBarre(sous.barre, sous.indexPlat))
    pris.add(idGroupe(sous.groupe, sous.indexGroupe))
  }
  return pris
}

/** Un id de sous-barre neuf, unique dans la Figure (groupes compris). */
function nouvelIdBarre(spec: FigureBarsSpec): string {
  const pris = idsEcrits(spec)
  let candidat = `barre-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  while (pris.has(candidat)) candidat = `${candidat}-x`
  return candidat
}

/** Un id de groupe neuf, unique dans la Figure (sous-barres comprises). */
function nouvelIdGroupe(spec: FigureBarsSpec): string {
  const pris = idsEcrits(spec)
  let candidat = `groupe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  while (pris.has(candidat)) candidat = `${candidat}-x`
  return candidat
}

/** La place (groupe, sous-barre) d'une sous-barre nommée par son id, ou null. */
function localiser(spec: FigureBarsSpec, barId: string): { indexGroupe: number; indexBarre: number } | null {
  const plats = sousBarres(spec)
  const trouvee = plats.find((sous) => idBarre(sous.barre, sous.indexPlat) === barId)
  return trouvee ? { indexGroupe: trouvee.indexGroupe, indexBarre: trouvee.indexBarre } : null
}

/** Les groupes d'une part normalisée, en copies prêtes à muter. */
function groupesCopies(spec: FigureBarsSpec): FigureBarGroup[] {
  return spec.bars.map((groupe) => ({ ...groupe, barres: [...groupe.barres] }))
}

/**
 * Un groupe redevenu singleton perd son libellé de créneau (#1452 revue) : le
 * libellé écrit primant sur le nom de la barre, un singleton libellé serait
 * inchangeable (l'édition d'un singleton nomme sa barre). Le créneau retombe
 * sur le nom de sa dernière sous-barre.
 */
function sansLibelleSiSingleton(groupe: FigureBarGroup): FigureBarGroup {
  if (groupe.barres.length !== 1 || !groupe.libelle) return groupe
  const suivant: FigureBarGroup = { ...groupe }
  delete suivant.libelle
  return suivant
}

/** Ajoute une barre comme NOUVEAU groupe à la fin de l'axe, avec des id stables neufs (#1452). */
export function ajouterBarre(spec: FigureBarsSpec, segment: FigureBarSegment): FigureBarsSpec {
  return ajouterBarreSegments(spec, [segment])
}

/**
 * Ajoute une barre comme NOUVEAU groupe à la fin de l'axe, portant TOUS ses
 * segments dans l'ordre donné (#1574) : l'ajout multiple reste une seule
 * écriture de la part Barres.
 */
export function ajouterBarreSegments(spec: FigureBarsSpec, segments: readonly FigureBarSegment[]): FigureBarsSpec {
  if (!segments.length) return spec
  const base = assurerIdsBarres(spec)
  return {
    ...base,
    bars: [...base.bars, { id: nouvelIdGroupe(base), barres: [{ id: nouvelIdBarre(base), segments: [...segments] }] }],
  }
}

/** Ajoute une sous-barre DANS le groupe nommé par son id (#1452, le geste « dans le groupe »). */
export function ajouterBarreDansGroupe(spec: FigureBarsSpec, groupeId: string, segment: FigureBarSegment): FigureBarsSpec {
  return ajouterBarreSegmentsDansGroupe(spec, groupeId, [segment])
}

/** Ajoute une sous-barre portant TOUS ses segments dans le groupe nommé par son id (#1574). */
export function ajouterBarreSegmentsDansGroupe(
  spec: FigureBarsSpec,
  groupeId: string,
  segments: readonly FigureBarSegment[],
): FigureBarsSpec {
  if (!segments.length) return spec
  const base = assurerIdsBarres(spec)
  const index = base.bars.findIndex((groupe, i) => idGroupe(groupe, i) === groupeId)
  if (index < 0) return spec
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === index
      ? { ...groupe, barres: [...groupe.barres, { id: nouvelIdBarre(base), segments: [...segments] }] }
      : groupe)),
  }
}

/** Empile un segment sur la sous-barre nommée par son id. */
export function empilerSegment(spec: FigureBarsSpec, barId: string, segment: FigureBarSegment): FigureBarsSpec {
  return empilerSegments(spec, barId, [segment])
}

/** Empile TOUS les segments sur la sous-barre nommée par son id, dans l'ordre donné (#1574). */
export function empilerSegments(
  spec: FigureBarsSpec,
  barId: string,
  segments: readonly FigureBarSegment[],
): FigureBarsSpec {
  if (!segments.length) return spec
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === lieu.indexGroupe
      ? {
        ...groupe,
        barres: groupe.barres.map((barre, j) => (j === lieu.indexBarre ? { ...barre, segments: [...barre.segments, ...segments] } : barre)),
      }
      : groupe)),
  }
}

/**
 * Retire un segment de la sous-barre nommée par son id ; retirer le dernier
 * segment retire la sous-barre, et un groupe vidé part avec elle (#1452).
 */
export function retirerSegment(spec: FigureBarsSpec, barId: string, segmentIndex: number): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  const bars = base.bars
    .map((groupe, i) => (i === lieu.indexGroupe
      ? sansLibelleSiSingleton({
        ...groupe,
        barres: groupe.barres
          .map((barre, j) => (j === lieu.indexBarre ? { ...barre, segments: barre.segments.filter((_, k) => k !== segmentIndex) } : barre))
          .filter((barre) => barre.segments.length > 0),
      })
      : groupe))
    .filter((groupe) => groupe.barres.length > 0)
  const next: FigureBarsSpec = { ...base, bars }
  // Le nom écrit d'une barre retirée part avec elle.
  const resteLaBarre = sousBarres(next).some((sous) => sous.barre.id === barId)
  if (base.labels?.[barId] && !resteLaBarre) {
    const labels = { ...base.labels }
    delete labels[barId]
    if (Object.keys(labels).length) next.labels = labels
    else delete next.labels
  }
  return next
}

/**
 * Écrit (ou rend à l'auto) le nom d'une sous-barre, par son id (#1369) : `null`
 * ou un blanc retire la surcharge, la barre retrouve son nom automatique.
 */
export function definirLibelleBarre(spec: FigureBarsSpec, barId: string, libelle: string | null): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  if (!localiser(base, barId)) return spec
  const labels = { ...(base.labels ?? {}) }
  const texte = libelle?.trim()
  if (texte) labels[barId] = texte
  else delete labels[barId]
  const next: FigureBarsSpec = { ...base }
  if (Object.keys(labels).length) next.labels = labels
  else delete next.labels
  return next
}

/**
 * Écrit (ou rend à l'auto) le libellé du CRÉNEAU d'un groupe, par son id
 * (#1452) : distinct des noms de sous-barres. `null` ou un blanc rend la
 * première sous-barre maîtresse du nom du créneau.
 */
export function definirLibelleGroupe(spec: FigureBarsSpec, groupeId: string, libelle: string | null): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const index = base.bars.findIndex((groupe, i) => idGroupe(groupe, i) === groupeId)
  if (index < 0) return spec
  const texte = libelle?.trim()
  return {
    ...base,
    bars: base.bars.map((groupe, i) => {
      if (i !== index) return groupe
      const suivant: FigureBarGroup = { ...groupe }
      if (texte) suivant.libelle = texte
      else delete suivant.libelle
      return suivant
    }),
  }
}

/** Pose, retire ou rend au défaut de la figure la surcharge `showName` d'une unité (#1564). */
function avecNomVisible<T extends { showName?: boolean }>(unite: T, visible: boolean | null): T {
  const suivant = { ...unite }
  if (visible === null) delete suivant.showName
  else suivant.showName = visible
  return suivant
}

/**
 * Affiche ou masque le nom d'une sous-barre (#1564), par son id : `null`
 * retire la surcharge (la barre suit le défaut de la figure). La surcharge
 * d'une barre prime sur le défaut de la figure.
 */
export function definirNomVisibleBarre(spec: FigureBarsSpec, barId: string, visible: boolean | null): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  const actuelle = base.bars[lieu.indexGroupe]!.barres[lieu.indexBarre]!
  if ((actuelle.showName ?? undefined) === (visible ?? undefined)) return base
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === lieu.indexGroupe
      ? {
        ...groupe,
        barres: groupe.barres.map((barre, j) => (j === lieu.indexBarre ? avecNomVisible(barre, visible) : barre)),
      }
      : groupe)),
  }
}

/**
 * Affiche ou masque le libellé d'un créneau (#1564), par son id : `null`
 * retire la surcharge (le créneau suit le défaut de la figure).
 */
export function definirNomVisibleGroupe(spec: FigureBarsSpec, groupeId: string, visible: boolean | null): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const index = base.bars.findIndex((groupe, i) => idGroupe(groupe, i) === groupeId)
  if (index < 0) return spec
  const actuel = base.bars[index]!
  if ((actuel.showName ?? undefined) === (visible ?? undefined)) return base
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === index ? avecNomVisible(groupe, visible) : groupe)),
  }
}

/** Une copie profonde du filtre stocké : barres et figure ne partagent jamais un objet. */
function copieFiltre(filtre: FiltreSpecData): FiltreSpecData {
  return JSON.parse(JSON.stringify(filtre)) as FiltreSpecData
}

/**
 * Écrit un brouillon de filtre sur CHAQUE SEGMENT désigné par sa clé
 * `barId::rang` (#1488) : une copie profonde par segment. Un brouillon sans
 * condition retire le filtre des segments choisis (même règle que la figure).
 */
export function appliquerFiltreSegments(
  spec: FigureBarsSpec,
  cles: readonly string[],
  filtre: FiltreSpecData,
): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const choisis = new Set(cles)
  if (!choisis.size) return spec
  const avecCondition = Object.keys(filtre.conditions ?? {}).length > 0
  return {
    ...base,
    bars: base.bars.map((groupe, indexGroupe) => {
      const barres = groupe.barres.map((barre, indexBarre) => {
        const barId = idBarre(barre, indexPlatBarre(base, indexGroupe, indexBarre))
        const segments = barre.segments.map((segment, segmentIndex) => {
          if (!choisis.has(cleCibleSegment(barId, segmentIndex))) return segment
          if (avecCondition) return { ...segment, filtre: copieFiltre(filtre) }
          if (segment.filtre === undefined) return segment
          const suivant = { ...segment }
          delete suivant.filtre
          return suivant
        })
        return segments.every((segment, i) => segment === barre.segments[i]) ? barre : { ...barre, segments }
      })
      return barres.every((barre, i) => barre === groupe.barres[i]) ? groupe : { ...groupe, barres }
    }),
  }
}

/** La place écrite globale d'une sous-barre (en parcourant les groupes dans l'ordre). */
function indexPlatBarre(spec: FigureBarsSpec, indexGroupe: number, indexBarre: number): number {
  let plat = 0
  for (let i = 0; i < indexGroupe; i++) plat += spec.bars[i]!.barres.length
  return plat + indexBarre
}

/** Retire le filtre du seul SEGMENT désigné par sa clé `barId::rang` (#1488). */
export function retirerFiltreSegment(spec: FigureBarsSpec, cle: string): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const cible = parserCibleSegment(cle)
  const lieu = cible ? localiser(base, cible.barId) : null
  if (!cible || !lieu) return spec
  const barre = base.bars[lieu.indexGroupe]!.barres[lieu.indexBarre]!
  if (barre.segments[cible.segmentIndex]?.filtre === undefined) return spec
  return {
    ...base,
    bars: base.bars.map((g, i) => (i === lieu.indexGroupe
      ? {
        ...g,
        barres: g.barres.map((b, j) => (j !== lieu.indexBarre
          ? b
          : {
            ...b,
            segments: b.segments.map((segment, k) => {
              if (k !== cible.segmentIndex) return segment
              const suivant = { ...segment }
              delete suivant.filtre
              return suivant
            }),
          })),
      }
      : g)),
  }
}

/**
 * Écrit l'alpha (%) d'un SEGMENT de la sous-barre nommée par son id (#1489) :
 * 0–100, jamais automatique ; 100 s'écrit absent (pleine couleur).
 */
export function definirAlphaSegment(
  spec: FigureBarsSpec,
  barId: string,
  segmentIndex: number,
  alpha: number,
): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  const barre = base.bars[lieu.indexGroupe]!.barres[lieu.indexBarre]!
  if (!barre.segments[segmentIndex]) return spec
  const valeur = alphaStockee(alpha)
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === lieu.indexGroupe
      ? {
        ...groupe,
        barres: groupe.barres.map((b, j) => {
          if (j !== lieu.indexBarre) return b
          return {
            ...b,
            segments: b.segments.map((segment, k) => {
              if (k !== segmentIndex) return segment
              const suivant: FigureBarSegment = { ...segment }
              if (valeur === undefined) delete suivant.alpha
              else suivant.alpha = valeur
              return suivant
            }),
          }
        }),
      }
      : groupe)),
  }
}

/**
 * Dégage une sous-barre de son groupe (#1452, le geste du panneau sur téléphone) :
 * elle devient un groupe singleton juste après son ancien groupe.
 */
export function degagerBarre(spec: FigureBarsSpec, barId: string): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  const groupe = base.bars[lieu.indexGroupe]!
  if (groupe.barres.length < 2) return spec
  const barre = groupe.barres[lieu.indexBarre]!
  const bars = groupesCopies(base)
  bars[lieu.indexGroupe]!.barres.splice(lieu.indexBarre, 1)
  bars[lieu.indexGroupe] = sansLibelleSiSingleton(bars[lieu.indexGroupe]!)
  bars.splice(lieu.indexGroupe + 1, 0, { id: nouvelIdGroupe(base), barres: [barre] })
  return { ...base, bars }
}

/** Déplace un groupe (places écrites), par indices de groupes. */
export function deplacerBarre(spec: FigureBarsSpec, from: number, to: number): FigureBarsSpec {
  if (from === to || !spec.bars[from] || !spec.bars[to]) return spec
  const base = assurerIdsBarres(spec)
  const bars = [...base.bars]
  const [groupe] = bars.splice(from, 1)
  bars.splice(to, 0, groupe!)
  return { ...base, bars }
}

/** Le geste complet d'un glisser déposé (#1452), avec l'ordre dessiné des groupes pour partir du dessin. */
interface GlisserBarreSpec extends FigureBarDropGesture {
  /** Les id des groupes dans l'ordre DESSINÉ (sous tri) : le glisser repart de là et bascule son niveau en manuel (#1490). */
  ordreDessineGroupes: readonly string[]
  /**
   * Les id des sous-barres dans l'ordre DESSINÉ (#1490) : sous un tri des
   * sous-barres, le geste repart aussi du dessin À L'INTÉRIEUR des créneaux —
   * sans quoi « dessin [a, b] écrit [b, a], glisser a après b » serait un
   * non-événement au lieu du passage en manuel.
   */
  ordreDessineBarres?: readonly string[]
}

/**
 * Applique un glisser déposé dans la toile (#1452) — une seule écriture, au
 * dépôt. Règles (la géométrie vient de la toile, la composition d'ici) :
 *
 * - centre d'un autre créneau : la sous-barre y entre, DEUXIÈME — la première
 *   sous-barre du créneau visé le reste (le libellé du créneau ne change pas) ;
 * - centre de son propre créneau (≥ 2 sous-barres) : réordonne dans le groupe,
 *   avant/après la sous-barre visée selon le côté du dépôt ;
 * - bord avant/après d'un autre créneau : le créneau de la sous-barre glisse
 *   là (déplacé entier si singleton, dégagé en singleton sinon) ;
 * - bord de son propre créneau (≥ 2) : la sous-barre se dégage juste avant/après ;
 * - hors figure (avant/après) : singleton en tête/queue de l'axe (dégagé si besoin).
 *
 * La réorganisation bascule en « manuel » le SEUL niveau concerné (#1490) :
 * le centre d'un créneau règle les sous-barres (tri des sous-barres manuel),
 * les bords et l'extérieur déplacent les créneaux (tri des créneaux manuel) ;
 * l'autre niveau garde son tri. Un dépôt qui ne change rien rend la spec
 * d'entrée telle quelle.
 */
export function appliquerGlisserBarre(spec: FigureBarsSpec, glisse: GlisserBarreSpec): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const parId = new Map(base.bars.map((groupe, i) => [idGroupe(groupe, i), groupe]))
  const vus = new Set<string>()
  const ordonnees: FigureBarGroup[] = []
  for (const id of glisse.ordreDessineGroupes) {
    const groupe = parId.get(id)
    if (groupe && !vus.has(id)) { ordonnees.push(groupe); vus.add(id) }
  }
  for (const [i, groupe] of base.bars.entries()) {
    const id = idGroupe(groupe, i)
    if (!vus.has(id)) ordonnees.push(groupe)
  }
  const groupes = ordonnees.map((groupe) => ({ ...groupe, barres: [...groupe.barres] }))
  // Sous tri interne (#1490), l'écriture part de l'ordre DESSINÉ des sous-barres
  // (celui que la toile montre) ; toute sous-barre inconnue de cet ordre garde sa
  // place écrite relative à la fin.
  if (glisse.ordreDessineBarres?.length) {
    const rang = new Map(glisse.ordreDessineBarres.map((id, i) => [id, i]))
    for (const groupe of groupes) {
      groupe.barres = groupe.barres
        .map((barre, i) => ({ barre, i, rang: rang.get(barre.id ?? '') }))
        .sort((a, b) => {
          if (a.rang !== undefined && b.rang !== undefined) return a.rang - b.rang
          if (a.rang !== undefined) return -1
          if (b.rang !== undefined) return 1
          return a.i - b.i
        })
        .map(({ barre }) => barre)
    }
  }
  const instantane = JSON.stringify(groupes)
  const indexGroupeDe = (groupeId: string | null): number =>
    groupeId === null ? -1 : groupes.findIndex((groupe) => groupe.id === groupeId)
  const lieuSource = (): { indexGroupe: number; indexBarre: number } | null => {
    const indexGroupe = groupes.findIndex((groupe) => groupe.barres.some((barre) => barre.id === glisse.barId))
    if (indexGroupe < 0) return null
    return { indexGroupe, indexBarre: groupes[indexGroupe]!.barres.findIndex((barre) => barre.id === glisse.barId) }
  }
  const source = lieuSource()
  if (!source) return spec
  const barreGlissee = groupes[source.indexGroupe]!.barres[source.indexBarre]!
  const sourceSingleton = groupes[source.indexGroupe]!.barres.length === 1
  /** Retire la sous-barre glissée de son groupe ; un groupe singleton dégagé garde son objet (et son libellé). */
  const extraire = (): FigureBarGroup => {
    const groupeSource = groupes[source.indexGroupe]!
    groupeSource.barres.splice(source.indexBarre, 1)
    if (!groupeSource.barres.length) groupes.splice(source.indexGroupe, 1)
    return groupeSource
  }
  const nouveauSingleton = (): FigureBarGroup => ({ id: nouvelIdGroupe(base), barres: [barreGlissee] })

  if (glisse.zone === 'hors-avant' || glisse.zone === 'hors-apres') {
    if (sourceSingleton) {
      const seul = groupes[source.indexGroupe]!
      if ((glisse.zone === 'hors-avant' && source.indexGroupe === 0)
        || (glisse.zone === 'hors-apres' && source.indexGroupe === groupes.length - 1)) return spec
      groupes.splice(source.indexGroupe, 1)
      if (glisse.zone === 'hors-avant') groupes.unshift(seul)
      else groupes.push(seul)
    } else {
      extraire()
      if (glisse.zone === 'hors-avant') groupes.unshift(nouveauSingleton())
      else groupes.push(nouveauSingleton())
    }
  } else if (glisse.zone === 'avant' || glisse.zone === 'apres') {
    const cible = indexGroupeDe(glisse.groupeCibleId)
    if (cible < 0) return spec
    const avant = glisse.zone === 'avant'
    if (cible === source.indexGroupe) {
      // Bord de son propre créneau : singleton = rien à faire ; sinon on se dégage à côté.
      if (sourceSingleton) return spec
      const groupeSource = groupes[source.indexGroupe]!
      groupeSource.barres.splice(source.indexBarre, 1)
      groupes.splice(avant ? source.indexGroupe : source.indexGroupe + 1, 0, nouveauSingleton())
    } else if (sourceSingleton) {
      const seul = groupes[source.indexGroupe]!
      groupes.splice(source.indexGroupe, 1)
      const vers = indexGroupeDe(glisse.groupeCibleId)
      groupes.splice(avant ? vers : vers + 1, 0, seul)
    } else {
      extraire()
      const vers = indexGroupeDe(glisse.groupeCibleId)
      groupes.splice(avant ? vers : vers + 1, 0, nouveauSingleton())
    }
  } else {
    // Centre d'un créneau.
    const cible = indexGroupeDe(glisse.groupeCibleId)
    if (cible < 0) return spec
    if (cible === source.indexGroupe) {
      if (sourceSingleton || !glisse.barreCibleId || glisse.barreCibleId === glisse.barId) return spec
      const groupe = groupes[source.indexGroupe]!
      if (!groupe.barres.some((barre) => barre.id === glisse.barreCibleId)) return spec
      groupe.barres.splice(source.indexBarre, 1)
      const vers = groupe.barres.findIndex((barre) => barre.id === glisse.barreCibleId)
      groupe.barres.splice(glisse.cote === 'apres' ? vers + 1 : vers, 0, barreGlissee)
    } else {
      extraire()
      const vers = indexGroupeDe(glisse.groupeCibleId)
      const groupeCible = groupes[vers]!
      groupeCible.barres.splice(Math.min(1, groupeCible.barres.length), 0, barreGlissee)
    }
  }
  // Un groupe que le geste a laissé singleton perd son libellé de créneau (#1452 revue).
  for (let i = 0; i < groupes.length; i++) groupes[i] = sansLibelleSiSingleton(groupes[i]!)
  if (JSON.stringify(groupes) === instantane) return spec
  // Le geste centre réordonne les sous-barres d'un créneau ; les bords et
  // l'extérieur déplacent les créneaux — seul ce niveau-là passe en manuel.
  if (glisse.zone === 'centre') return { ...base, bars: groupes, sortSousBarres: 'manuel' }
  return { ...base, bars: groupes, sort: 'manuel' }
}

/** Un segment réassigné perd son placement de générateur s'il change de nature. */
function segmentAvecTerritoire(segment: FigureBarSegment, territory: FigureTerritoryBinding): FigureBarSegment {
  const suivant: FigureBarSegment = { ...segment, territory }
  if (territory.kind !== 'generator') delete suivant.placement
  return suivant
}

/** Fixe le territoire d'un segment de la sous-barre nommée par son id (Cahier ou territoire choisi). */
export function definirTerritoire(
  spec: FigureBarsSpec,
  barId: string,
  segmentIndex: number,
  territory: FigureTerritoryBinding,
): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === lieu.indexGroupe
      ? {
        ...groupe,
        barres: groupe.barres.map((barre, j) => (j === lieu.indexBarre
          ? {
            ...barre,
            segments: barre.segments.map((segment, k) => (k === segmentIndex ? segmentAvecTerritoire(segment, territory) : segment)),
          }
          : barre)),
      }
      : groupe)),
  }
}

function memeSource(a: FigureTerritorySource, b: FigureTerritorySource): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'cahier') return true
  return b.kind === 'fixed' && a.type === b.type && a.id === b.id
}

function memeTerritoire(a: FigureTerritoryBinding, b: FigureTerritoryBinding): boolean {
  if (a.kind === 'generator' || b.kind === 'generator') {
    return a.kind === 'generator' && b.kind === 'generator' && a.level === b.level && memeSource(a.source, b.source)
  }
  return memeSource(a, b)
}

function copieBinding(territory: FigureTerritoryBinding): FigureTerritoryBinding {
  return territory.kind === 'generator'
    ? { kind: 'generator', source: copierSource(territory.source), level: territory.level }
    : copierSource(territory)
}

interface OptionsDevelopperSegment {
  level: FigureLevel
  placement?: FigureBarPlacement
  source?: FigureTerritorySource
}

/**
 * Développe un segment en générateur (#1487) : la source (celle du segment,
 * ou celle fournie) et le niveau membre explicite sont écrits ensemble, le
 * placement Barres vit sur le segment (défaut : dans le créneau).
 */
export function developperSegment(
  spec: FigureBarsSpec,
  barId: string,
  segmentIndex: number,
  options: OptionsDevelopperSegment,
): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  const segment = base.bars[lieu.indexGroupe]!.barres[lieu.indexBarre]!.segments[segmentIndex]
  if (!segment) return spec
  const source = options.source ?? sourceDeBinding(segment.territory)
  const placement = options.placement ?? segment.placement ?? FIGURE_BAR_PLACEMENT_DEFAUT
  const territory: FigureTerritoryBinding = {
    kind: 'generator',
    source: copierSource(source),
    level: options.level,
  }
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === lieu.indexGroupe
      ? {
        ...groupe,
        barres: groupe.barres.map((barre, j) => (j === lieu.indexBarre
          ? {
            ...barre,
            segments: barre.segments.map((s, k) => (k === segmentIndex ? { ...s, territory, placement } : s)),
          }
          : barre)),
      }
      : groupe)),
  }
}

/** Replie un segment générateur sur son binding source unique (#1487) ; sans générateur, spec inchangée. */
export function replierSegment(spec: FigureBarsSpec, barId: string, segmentIndex: number): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const lieu = localiser(base, barId)
  if (!lieu) return spec
  const segment = base.bars[lieu.indexGroupe]!.barres[lieu.indexBarre]!.segments[segmentIndex]
  if (!segment || segment.territory.kind !== 'generator') return spec
  const suivant: FigureBarSegment = { ...segment, territory: copierSource(segment.territory.source) }
  delete suivant.placement
  return {
    ...base,
    bars: base.bars.map((groupe, i) => (i === lieu.indexGroupe
      ? {
        ...groupe,
        barres: groupe.barres.map((barre, j) => (j === lieu.indexBarre
          ? { ...barre, segments: barre.segments.map((s, k) => (k === segmentIndex ? suivant : s)) }
          : barre)),
      }
      : groupe)),
  }
}

/**
 * Fixe le territoire de TOUS les segments de TOUTES les sous-barres nommées
 * (#1453, geste collectif de la toile) en une seule écriture : les barres hors
 * sélection ne bougent pas ; une spec inchangée est rendue telle quelle.
 */
export function definirTerritoireBarres(
  spec: FigureBarsSpec,
  barIds: readonly string[],
  territory: FigureTerritoryBinding,
): FigureBarsSpec {
  const base = assurerIdsBarres(spec)
  const choisis = new Set(barIds)
  if (!choisis.size) return spec
  let change = false
  const bars = base.bars.map((groupe, indexGroupe) => {
    let groupeChange = false
    const barres = groupe.barres.map((barre, indexBarre) => {
      const id = idBarre(barre, indexPlatBarre(base, indexGroupe, indexBarre))
      if (!choisis.has(id)) return barre
      let barreChange = false
      const segments = barre.segments.map((segment) => {
        if (memeTerritoire(segment.territory, territory)) return segment
        barreChange = true
        return segmentAvecTerritoire(segment, copieBinding(territory))
      })
      if (!barreChange) return barre
      change = true
      groupeChange = true
      return { ...barre, segments }
    })
    return groupeChange ? { ...groupe, barres } : groupe
  })
  return change ? { ...base, bars } : spec
}

/** L'unité verrouillée : celle du premier segment de la première sous-barre du premier groupe. */
export function uniteVerrouillee(
  spec: FigureBarsSpec | null | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  if (!spec) return null
  const premier = groupesDesBarres(spec)[0]?.barres[0]?.segments[0]
  if (!premier) return null
  return celluleUnit(resourceForCell(discovery, premier.cell.resource), premier.cell)
}

/**
 * La raison d'un indicateur grisé : son unité diffère de celle de la première
 * sous-barre. « Sans unité déclarée » est sa propre classe d'unité (#1369) : une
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
