/**
 * Les lois de noms des unités de Figure — Barres (#1452), Courbes (#1471) —
 * et la résolution du nom affiché d'une unité écrite (#1488) : un seul
 * propriétaire pour le préfixe commun, le suffixe de territoire sur les
 * doublons, la propagation d'un nom écrit de générateur à ses membres, et
 * jamais l'id brut d'une barre dans un libellé lecteur.
 */

import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'

import type { FigureDiscoveryResource } from '../discovery'
import type { FigureBarNameSource } from '../barres/types'
import {
  idBarre, sousBarres, type FigureBarGroupLike, type FigureBarLike, type FigureBarsModel,
} from '../barres/types'
import { idSerie, type FigureCourbeModel, type FigureCourbeSpec } from '../courbe/types'

/**
 * Le préfixe commun, mot à mot, d'une liste de libellés : la part partagée
 * d'un axe. Vide quand un seul libellé ou aucun mot commun. Les séparateurs
 * de fin (`—`, `·`, `,`, `:`) ne font pas partie de la part partagée.
 */
export function prefixeCommun(labels: readonly string[]): string {
  const propres = labels.map((label) => label.trim()).filter(Boolean)
  if (propres.length < 2) return ''
  const mots = propres.map((label) => label.split(/\s+/))
  const premier = mots[0]!
  let n = 0
  while (n < premier.length && mots.every((liste) => liste[n] === premier[n])) n += 1
  return n ? premier.slice(0, n).join(' ').replace(/[\s·—–,:-]+$/, '') : ''
}

/** Le libellé sans son préfixe partagé, séparateurs de tête retirés (vide si tout était partagé). */
function resteSansPrefixe(label: string, prefixe: string): string {
  if (!prefixe || !label.startsWith(prefixe)) return label
  return label.slice(prefixe.length).replace(/^[\s·—–,:-]+/, '').trim()
}

/** Le libellé sans son préfixe partagé, séparateurs de tête retirés. */
export function sansPrefixe(label: string, prefixe: string): string {
  return resteSansPrefixe(label, prefixe) || label
}

/**
 * Longueur maximale d'un nom de barre ou de série affiché sur le dessin : au-delà,
 * le libellé est tronqué avec une ellipse sur tous les rendus (aperçu, page,
 * lecteur), quel que soit l'espace disponible (#1564).
 */
export const LONGUEUR_MAX_LIBELLE = 30

/**
 * Tronque un libellé affiché à `max` caractères, ellipse comprise. Le nom
 * complet reste porté par le modèle (infobulle, légende, lecture).
 */
export function tronquerLibelle(texte: string, max: number = LONGUEUR_MAX_LIBELLE): string {
  if (max <= 0) return ''
  if (texte.length <= max) return texte
  if (max === 1) return '…'
  return `${texte.slice(0, max - 1).trimEnd()}…`
}

interface EntreeNom {
  nom: string
  territoire?: string | null
  /** Le nom vient du parent générateur : les doublons se distinguent par le territoire, quel que soit `nameSource`. */
  etiquetteHeritee?: boolean
}

/**
 * Applique la loi de noms existante à une liste, dans l'ordre :
 * part commune (source Cellule seulement) puis suffixe de territoire réservé
 * aux seuls doublons. Un nom hérité d'un parent générateur reste distingué par
 * le territoire même en source Territoire, sinon plusieurs lignes membres
 * porteraient exactement le même libellé.
 */
export function resoudreNoms(
  entrees: readonly EntreeNom[],
  nameSource: FigureBarNameSource,
): { noms: string[]; prefixe: string } {
  const noms = entrees.map((entree) => entree.nom)
  const prefixe = nameSource === 'cellule' ? prefixeCommun(noms) : ''
  if (prefixe) {
    const restes = noms.map((nom) => resteSansPrefixe(nom, prefixe))
    // Quand TOUS les noms se réduisent à la part commune (même indicateur et
    // mêmes coordonnées), ce qui distingue les barres est leur territoire :
    // la part commune reste au titre, jamais répétée devant chaque territoire.
    const tousPartages = restes.every((reste) => reste.length === 0)
    for (let i = 0; i < noms.length; i += 1) {
      const reste = restes[i]!
      if (reste) {
        noms[i] = reste
      } else if (tousPartages) {
        const territoire = entrees[i]?.territoire?.trim()
        if (territoire) noms[i] = territoire
      }
    }
  }
  const occurrences = new Map<string, number>()
  for (const nom of noms) occurrences.set(nom, (occurrences.get(nom) ?? 0) + 1)
  for (let i = 0; i < entrees.length; i += 1) {
    const entree = entrees[i]!
    const nom = noms[i]!
    const territoire = entree.territoire?.trim()
    if ((occurrences.get(nom) ?? 0) > 1 && territoire && nom !== territoire
      && (nameSource === 'cellule' || entree.etiquetteHeritee)) {
      noms[i] = `${nom} · ${territoire}`
    }
  }
  return { noms, prefixe }
}

interface UniteModeleNommable {
  id?: string
  key?: string
  name?: string
  defaultName?: string
  generatedBy?: string
  territory?: { nom?: string } | null
}

interface NomUniteResolu {
  nom: string
  nomAutomatique: string
}

/**
 * Le nom affiché d'une unité écrite (sous-barre ou série) : son libellé écrit
 * s'il existe, sinon le nom automatique du modèle — de l'unité elle-même ou,
 * pour un générateur développé (absent du modèle déployé), la part commune
 * (`sharedName`) ou à défaut le libellé de sa Cellule parente — jamais le nom
 * d'un membre ni son id.
 */
function resoudreNomUnite(
  id: string,
  labelEcrit: string | undefined | null,
  modele: readonly UniteModeleNommable[] | null | undefined,
  options: { repli?: string; libelleCellule?: string; nomPartage?: string } = {},
): NomUniteResolu {
  const label = labelEcrit?.trim() ?? ''
  const unites = modele ?? []
  const directe = unites.find((unite) => (unite.id ?? unite.key) === id)
  const membres = unites.filter((unite) => unite.generatedBy === id)
  const nomDirect = directe ? (directe.name?.trim() || directe.defaultName?.trim() || '') : ''
  const autoDirect = directe ? (directe.defaultName?.trim() || directe.name?.trim() || '') : ''
  const libelle = options.libelleCellule?.trim() ?? ''
  const autoGenere = !directe && membres.length > 0
    ? (options.nomPartage?.trim() || libelle)
    : ''
  const nomAutomatique = autoDirect || autoGenere || ''
  const nom = label || nomDirect || autoGenere || libelle || options.repli?.trim() || ''
  return { nom, nomAutomatique: nomAutomatique || nom }
}

function libelleCellule(
  cell: { resource: string; coordinates: Record<string, string> } | undefined,
  discovery: readonly FigureDiscoveryResource[] | undefined,
): string {
  if (!cell || !discovery?.length) return ''
  return celluleTexte(resourceForCell(discovery, cell.resource), cell).trim()
}

/**
 * Un nom d'unité est-il dessiné ? La surcharge de l'unité prime sur le défaut
 * de la figure (#1564).
 */
export function nomUniteAffiche(showName: boolean | undefined, defaut: boolean): boolean {
  return showName ?? defaut
}

/**
 * Le libellé d'un créneau est-il dessiné ? La surcharge du créneau prime ;
 * à défaut, une barre du créneau qui porte une surcharge la porte au créneau
 * quand elle le nomme (créneau singleton, ou toutes ses barres d'accord).
 */
export function nomGroupeAffiche(
  groupe: { showName?: boolean; barres: readonly { showName?: boolean }[] },
  defaut: boolean,
): boolean {
  if (groupe.showName !== undefined) return groupe.showName
  const barres = groupe.barres
  if (barres.length) {
    const premier = barres[0]?.showName
    if (premier !== undefined && (barres.length === 1 || barres.every((barre) => barre.showName === premier))) {
      return premier
    }
  }
  return defaut
}

export function nomBarreEcrite<S extends { cell: { resource: string; coordinates: Record<string, string> } }>(
  spec: { bars: readonly (FigureBarLike<S> | FigureBarGroupLike<S>)[]; labels?: Record<string, string> },
  modele: FigureBarsModel | null | undefined,
  barId: string,
  options: {
    discovery?: readonly FigureDiscoveryResource[]
    repli?: string
    /** Les renommages partagés (`spec.axes[catégorie].labelOverrides`) : prioritaires sur l'ancien `bars.labels`. */
    overrides?: Readonly<Record<string, string>>
  } = {},
): NomUniteResolu {
  const sous = sousBarres(spec).find((entree) => idBarre(entree.barre, entree.indexPlat) === barId)
  const labelEcrit = options.overrides?.[barId]?.trim() || spec.labels?.[barId]
  return resoudreNomUnite(barId, labelEcrit, modele?.bars, {
    repli: options.repli,
    libelleCellule: libelleCellule(sous?.barre.segments[0]?.cell, options.discovery),
    nomPartage: modele?.sharedName,
  })
}

export function nomSerieEcrite(
  spec: FigureCourbeSpec,
  modele: FigureCourbeModel | null | undefined,
  serieId: string,
  options: { discovery?: readonly FigureDiscoveryResource[]; repli?: string } = {},
): NomUniteResolu {
  const serie = spec.series.find((candidate, index) => idSerie(candidate, index) === serieId)
  return resoudreNomUnite(serieId, spec.labels?.[serieId], modele?.series, {
    repli: options.repli,
    libelleCellule: libelleCellule(serie?.cell, options.discovery),
    nomPartage: modele?.sharedName,
  })
}
