/**
 * La présentation des axes d'une Figure (#1611) : lecture, écriture,
 * validation et formatage partagés.
 *
 * Une seule source pour les réglages d'axes (graduations, étiquettes, format
 * des étiquettes, étiquettes inclinées, renommages des libellés de catégorie,
 * Étendue des axes numériques #1612)
 * vit dans `spec.axes` (x / y). Les champs historiques par marque
 * (`bars.inclineLabels`, `courbe.inclineLabels`, `bars.labels`,
 * `groupe.libelle`) restent lus en migration ; toute écriture unifiée les
 * retire, pour ne jamais laisser deux vérités vivantes.
 *
 * Module pur : aucun Vue, aucun Tiptap, aucune I/O.
 */
import { formaterNombreFR } from '@/payload/selectors'
import { isRecord } from '@/payload/semanticRows'

import type {
  CahierFigureSpec, FigureAxisFormat, FigureAxisKey, FigureAxisKind,
  FigureAxisPresentation, FigureAxisPresentationResolue,
} from './types'
import { FIGURE_AXIS_FORMATS } from './types'

/**
 * Le minimum lisible d'une spec pour les axes : la forme stockée comme la
 * forme résolue (#1654) le portent — les lecteurs d'axes ne regardent ni
 * les encodages ni les filtres.
 */
export interface SpecLisibleAxes {
  mark: CahierFigureSpec['mark']
  axes?: CahierFigureSpec['axes']
  bars?: { orientation?: string; inclineLabels?: boolean; labels?: Record<string, string> }
  courbe?: { inclineLabels?: boolean }
}

export interface FigureAxeApplicable {
  axe: FigureAxisKey
  kind: FigureAxisKind
}

/** Les axes qu'une marque porte, dans l'ordre d'affichage : catégories puis valeurs. */
export function axesApplicables(spec: SpecLisibleAxes | null | undefined): FigureAxeApplicable[] {
  if (!spec) return []
  switch (spec.mark) {
    case 'point':
      return [{ axe: 'x', kind: 'numerique' }, { axe: 'y', kind: 'numerique' }]
    case 'line':
      return [{ axe: 'x', kind: 'categorie' }, { axe: 'y', kind: 'numerique' }]
    case 'bar':
      return spec.bars?.orientation === 'lignes'
        ? [{ axe: 'y', kind: 'categorie' }, { axe: 'x', kind: 'numerique' }]
        : [{ axe: 'x', kind: 'categorie' }, { axe: 'y', kind: 'numerique' }]
    default:
      return []
  }
}

/** L'axe des catégories de la marque, ou null si la marque n'en a pas. */
export function axeCategorie(spec: SpecLisibleAxes | null | undefined): FigureAxisKey | null {
  return axesApplicables(spec).find((entree) => entree.kind === 'categorie')?.axe ?? null
}

/** Les réglages bruts d'un axe dans la spec. */
export function reglagesAxe(spec: SpecLisibleAxes, axe: FigureAxisKey): FigureAxisPresentation {
  return spec.axes?.[axe] ?? {}
}

/** Le format d'étiquettes est-il une valeur fermée connue ? */
export function formatAxeValide(valeur: unknown): valeur is FigureAxisFormat {
  return typeof valeur === 'string' && (FIGURE_AXIS_FORMATS as readonly string[]).includes(valeur)
}

/**
 * L'inclinaison des étiquettes d'un axe de catégories : le réglage partagé
 * prime ; à défaut, l'ancien champ de la marque (migration en lecture).
 */
export function resoudreInclineLabels(spec: SpecLisibleAxes, axeCategorieAxe: FigureAxisKey): boolean {
  const reglage = reglagesAxe(spec, axeCategorieAxe).inclineLabels
  if (typeof reglage === 'boolean') return reglage
  if (spec.mark === 'bar') return spec.bars?.inclineLabels === true
  if (spec.mark === 'line') return spec.courbe?.inclineLabels === true
  return false
}

/** Longueur maximale d'un libellé de catégorie renommé (même borne que le schéma). */
export const LONGUEUR_MAX_LIBELLE_CATEGORIE = 120

/** Nettoie une carte de renommages : clés non vides, valeurs non vides et dans la borne du schéma. */
export function nettoyerRenommages(valeur: unknown): Record<string, string> {
  if (!isRecord(valeur)) return {}
  const propres: Record<string, string> = {}
  for (const [cle, libelle] of Object.entries(valeur)) {
    if (typeof libelle !== 'string') continue
    const texte = libelle.trim()
    if (cle && texte && texte.length <= LONGUEUR_MAX_LIBELLE_CATEGORIE) propres[cle] = texte
  }
  return propres
}

/** Les renommages de catégories écrits dans la source partagée. */
export function renommagesAxe(spec: SpecLisibleAxes, axe: FigureAxisKey): Record<string, string> {
  return nettoyerRenommages(reglagesAxe(spec, axe).labelOverrides)
}

/** La présentation résolue d'un axe numérique (graduations, étiquettes, format). */
export function resoudrePresentationNumerique(
  spec: SpecLisibleAxes,
  axe: FigureAxisKey,
): FigureAxisPresentationResolue {
  const reglage = reglagesAxe(spec, axe)
  const etendue = etendueAxe(spec, axe)
  return {
    ticksVisible: reglage.ticks !== false,
    labelsVisible: reglage.labels !== false,
    format: formatAxeValide(reglage.format) ? reglage.format : 'auto',
    inclineLabels: false,
    ...etendue,
  }
}

/* ---------------------------------------------------------- Étendue (#1612) */

/** L'Étendue écrite par l'auteur pour un axe : bornes finies seulement. */
export interface EtendueAxe {
  minimum?: number
  maximum?: number
}

/** Les bornes d'étendue écrites d'un axe (une borne non finie est ignorée). */
export function etendueAxe(spec: SpecLisibleAxes, axe: FigureAxisKey): EtendueAxe {
  const reglage = reglagesAxe(spec, axe)
  const etendue: EtendueAxe = {}
  if (typeof reglage.minimum === 'number' && Number.isFinite(reglage.minimum)) etendue.minimum = reglage.minimum
  if (typeof reglage.maximum === 'number' && Number.isFinite(reglage.maximum)) etendue.maximum = reglage.maximum
  return etendue
}

/** Une Étendue écrite porte-t-elle au moins une borne ? (loi unique, #1612). */
export function etenduePresente(etendue: EtendueAxe): boolean {
  return etendue.minimum !== undefined || etendue.maximum !== undefined
}

/** Le domaine réellement dessiné, et si l'Étendue écrite a dû être ignorée. */
export interface DomaineEtendueResolu {
  minimum: number
  maximum: number
  /**
   * Vrai quand une Étendue écrite ne laisse aucun domaine dessiné (min ≥ max,
   * seule ou contre le domaine naturel — les données ont pu rétrécir depuis
   * l'écriture) : le domaine naturel s'applique entier, et le dialogue le dit
   * au lieu de prétendre la borne appliquée (#1612 retour).
   */
  etendueIgnoree?: boolean
}

/**
 * Le domaine réellement dessiné : le domaine naturel dérivé, borné par
 * l'Étendue auteur quand elle est écrite. Une étendue qui inverse l'axe
 * (min ≥ max, seule ou contre le naturel) retombe sur le naturel entier :
 * jamais une échelle cassée, jamais une borne appliquée à moitié — et
 * `etendueIgnoree` le dit, pour que modèle, dialogue et rendu parlent du
 * même domaine réellement appliqué.
 */
export function resoudreDomaineEtendue(
  naturel: { minimum: number; maximum: number },
  etendue: EtendueAxe,
): DomaineEtendueResolu {
  const minimum = etendue.minimum ?? naturel.minimum
  const maximum = etendue.maximum ?? naturel.maximum
  if (!(minimum < maximum)) {
    return {
      minimum: naturel.minimum,
      maximum: naturel.maximum,
      ...(etenduePresente(etendue) ? { etendueIgnoree: true } : {}),
    }
  }
  return { minimum, maximum }
}

/** Une valeur tombe-t-elle hors du domaine dessiné ? (loi unique, #1612). */
export function valeurHorsDomaine(
  valeur: number,
  domaine: { minimum: number; maximum: number },
): boolean {
  return valeur < domaine.minimum || valeur > domaine.maximum
}

/**
 * Les valeurs tombant sous / sur l'étendue dessinée, par côté.
 *
 * Seules les valeurs données comptent : un repère hors étendue n'est pas une
 * valeur tracée — il n'est ni compté ni dessiné (#1612 retour), jamais plaqué
 * au bord comme s'il valait la borne.
 */
export function compterHorsEtendue(
  valeurs: readonly (number | null)[],
  domaine: { minimum: number; maximum: number },
): { bas: number; haut: number } {
  let bas = 0
  let haut = 0
  for (const valeur of valeurs) {
    if (valeur === null || !Number.isFinite(valeur)) continue
    if (valeur < domaine.minimum) bas += 1
    else if (valeurHorsDomaine(valeur, domaine)) haut += 1
  }
  return { bas, haut }
}

/**
 * Lit une borne tapée par l'auteur : espaces (y compris les espaces fines
 * françaises) et virgule décimale acceptés. Vide = `undefined` (la borne
 * disparaît, le naturel reprend) ; illisible = `null`.
 */
export function parserBorneEtendue(texte: string): number | undefined | null {
  // `\s` couvre aussi les espaces fines/insécables françaises.
  const propre = texte.replace(/\s/g, '')
  if (!propre) return undefined
  // Le format visé est le décimal tapé (virgule ou point) : `Number()` seul
  // accepterait aussi « 0x10 » et « 1e3 », qui ne sont pas une borne tapée.
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(propre)) return null
  const valeur = Number(propre.replace(',', '.'))
  return Number.isFinite(valeur) ? valeur : null
}

/** La présentation résolue d'un axe de catégories (étiquettes, inclinaison). */
export function resoudrePresentationCategorie(
  spec: SpecLisibleAxes,
  axe: FigureAxisKey,
): FigureAxisPresentationResolue {
  const reglage = reglagesAxe(spec, axe)
  return {
    ticksVisible: true,
    labelsVisible: reglage.labels !== false,
    format: 'auto',
    inclineLabels: resoudreInclineLabels(spec, axe),
  }
}

/** La présentation résolue d'un axe selon sa nature pour la marque. */
export function resoudrePresentationAxe(
  spec: SpecLisibleAxes,
  axe: FigureAxisKey,
  kind: FigureAxisKind,
): FigureAxisPresentationResolue {
  return kind === 'numerique'
    ? resoudrePresentationNumerique(spec, axe)
    : resoudrePresentationCategorie(spec, axe)
}

/**
 * Le formatage d'une étiquette d'axe sur la loi unique des nombres français.
 * `auto` garde la précision demandée par le calcul des graduations ; les
 * formats explicites ne changent que la présentation de la même valeur.
 */
export function formaterEtiquetteAxe(
  valeur: number,
  format: FigureAxisFormat,
  decimalesMax = 1,
): string {
  switch (format) {
    case 'milliers':
      return formaterNombreFR(valeur / 1000)
    case 'decimales1':
      return formaterNombreFR(valeur, 1, { minimumFractionDigits: 1 })
    case 'pourcentage':
      return `${formaterNombreFR(valeur * 100, 1)} %`
    default:
      return formaterNombreFR(valeur, decimalesMax)
  }
}

/** Changement de présentation d'un axe (source partagée). */
export type ChangementPresentationAxe = Partial<Omit<FigureAxisPresentation, 'labelOverrides'>>

/** Retire le champ historique d'inclinaison de la part de la marque (migration d'écriture). */
function sansInclinaisonHistorique(spec: CahierFigureSpec): CahierFigureSpec {
  let next = spec
  if (next.bars && 'inclineLabels' in next.bars) {
    const { inclineLabels: _ancien, ...bars } = next.bars
    next = { ...next, bars }
  }
  if (next.courbe && 'inclineLabels' in next.courbe) {
    const { inclineLabels: _ancien, ...courbe } = next.courbe
    next = { ...next, courbe }
  }
  return next
}

/**
 * Écrit la présentation d'un axe dans la source partagée. Les champs absents
 * ou `undefined` sont retirés ; un réglage d'inclinaison retire l'ancien champ
 * de la marque pour ne pas laisser deux réglages vivants.
 */
export function definirPresentationAxe(
  spec: CahierFigureSpec,
  axe: FigureAxisKey,
  changement: ChangementPresentationAxe & { labelOverrides?: Record<string, string> | null },
): CahierFigureSpec {
  const actuel: Record<string, unknown> = { ...reglagesAxe(spec, axe) }
  for (const [cle, valeur] of Object.entries(changement)) {
    if (cle === 'labelOverrides') {
      const propres = nettoyerRenommages(valeur)
      if (Object.keys(propres).length) actuel.labelOverrides = propres
      else delete actuel.labelOverrides
      continue
    }
    if (valeur === undefined) delete actuel[cle]
    else actuel[cle] = valeur
  }
  const axes: Record<string, unknown> = { ...(spec.axes ?? {}) }
  if (Object.keys(actuel).length) axes[axe] = actuel
  else delete axes[axe]
  let next: CahierFigureSpec = { ...spec }
  if (Object.keys(axes).length) next.axes = axes as CahierFigureSpec['axes']
  else delete next.axes
  if (changement.inclineLabels !== undefined) next = sansInclinaisonHistorique(next)
  return next
}

/** Retire, pour une clé de catégorie, les anciennes surcharges Barres (écriture unifiée). */
function sansAncienneSurchargeBarres(spec: CahierFigureSpec, cle: string): CahierFigureSpec {
  if (!spec.bars) return spec
  const bars = spec.bars
  let barsSuivants = bars
  if (bars.labels && cle in bars.labels) {
    const labels = { ...bars.labels }
    delete labels[cle]
    const suivant = { ...barsSuivants }
    if (Object.keys(labels).length) suivant.labels = labels
    else delete suivant.labels
    barsSuivants = suivant
  }
  let groupesChangés = false
  const groupes = barsSuivants.bars.map((groupe, index) => {
    const id = groupe.id?.trim() ? groupe.id : `groupe-${index}`
    if (id !== cle || !('libelle' in groupe) || groupe.libelle === undefined) return groupe
    groupesChangés = true
    const suivant = { ...groupe }
    delete (suivant as { libelle?: string }).libelle
    return suivant
  })
  if (!groupesChangés) return barsSuivants === bars ? spec : { ...spec, bars: barsSuivants }
  return { ...spec, bars: { ...barsSuivants, bars: groupes } }
}

/**
 * Renomme (ou rend à l'auto) un libellé de catégorie dans la source partagée.
 * Les anciennes surcharges Barres de la même clé sont retirées : la source
 * partagée est la seule vérité, et les chemins historiques la lisent aussi.
 */
export function renommerCategorieFigure(
  spec: CahierFigureSpec,
  axe: FigureAxisKey,
  cle: string,
  libelle: string | null,
): CahierFigureSpec {
  const clePropre = cle.trim()
  if (!clePropre) return spec
  const renommages = { ...renommagesAxe(spec, axe) }
  const texte = libelle?.trim()
  // La borne du schéma est appliquée ici aussi : jamais de surcharge invalide.
  if (texte && texte.length > LONGUEUR_MAX_LIBELLE_CATEGORIE) return spec
  if (texte) renommages[clePropre] = texte
  else delete renommages[clePropre]
  let next = definirPresentationAxe(spec, axe, {
    labelOverrides: Object.keys(renommages).length ? renommages : null,
  })
  next = sansAncienneSurchargeBarres(next, clePropre)
  return next
}

/* ---------------------------------------------------- Catégories d'un axe */

export interface FigureCategorieAxe {
  cle: string
  libelle: string
  autoLibelle: string
  renomme: boolean
}

/**
 * Les libellés de catégories d'un axe composé, dans leur ordre dessiné, avec
 * leur clé de renommage (source partagée). Barres : id de créneau, ou id de
 * sous-barre pour un créneau singleton sans libellé propre ; Courbe : valeur
 * d'axe déclarée.
 */
export function categoriesAxe(
  spec: CahierFigureSpec,
  axe: FigureAxisKey,
  modele: {
    bars?: { groupes: readonly { id: string; name: string; defaultName?: string; customLabel?: boolean; barres: readonly { id?: string; key?: string; customLabel?: boolean; defaultName?: string }[] }[] }
    courbe?: { axisValues: readonly string[]; axisLabels: readonly string[]; axisAutoLabels?: readonly string[] }
  } | null | undefined,
): FigureCategorieAxe[] {
  if (!modele) return []
  if (spec.mark === 'bar' && modele.bars) {
    return modele.bars.groupes.map((groupe) => {
      const singletonSansLibelle = groupe.barres.length === 1 && !groupe.customLabel
      const premiere = groupe.barres[0]
      const cle = singletonSansLibelle
        ? (premiere?.id ?? premiere?.key ?? groupe.id)
        : groupe.id
      return {
        cle,
        libelle: groupe.name,
        autoLibelle: groupe.defaultName ?? groupe.name,
        renomme: Boolean(singletonSansLibelle ? premiere?.customLabel : groupe.customLabel),
      }
    })
  }
  if (spec.mark === 'line' && modele.courbe) {
    const overrides = renommagesAxe(spec, axe)
    return modele.courbe.axisValues.map((valeur, index) => {
      const libelle = modele.courbe!.axisLabels[index] ?? valeur
      return {
        cle: valeur,
        libelle,
        autoLibelle: modele.courbe!.axisAutoLabels?.[index] ?? valeur,
        renomme: Boolean(overrides[valeur]?.trim()),
      }
    })
  }
  return []
}

/* ------------------------------------------------------------ Validation */

/**
 * Valide la forme fermée de `spec.axes` (#1611). Retourne le chemin d'erreur
 * relatif à la figure (`axes.x.format`…), ou null.
 */
export function axesPresentationInvalidPath(value: unknown): string | null {
  if (!isRecord(value)) return 'axes'
  for (const cle of Object.keys(value)) {
    if (cle !== 'x' && cle !== 'y') return 'axes'
  }
  for (const axe of ['x', 'y'] as const) {
    const bloc = value[axe]
    if (bloc === undefined) continue
    if (!isRecord(bloc)) return `axes.${axe}`
    const cles = Object.keys(bloc)
    if (cles.some((cle) => !['ticks', 'labels', 'format', 'inclineLabels', 'labelOverrides', 'minimum', 'maximum'].includes(cle))) {
      return `axes.${axe}`
    }
    for (const champ of ['minimum', 'maximum'] as const) {
      const borne = bloc[champ]
      if (borne !== undefined && (typeof borne !== 'number' || !Number.isFinite(borne))) {
        return `axes.${axe}.${champ}`
      }
    }
    if (typeof bloc.minimum === 'number' && typeof bloc.maximum === 'number' && !(bloc.minimum < bloc.maximum)) {
      return `axes.${axe}`
    }
    for (const champ of ['ticks', 'labels', 'inclineLabels'] as const) {
      if (bloc[champ] !== undefined && typeof bloc[champ] !== 'boolean') return `axes.${axe}.${champ}`
    }
    if (bloc.format !== undefined && !formatAxeValide(bloc.format)) return `axes.${axe}.format`
    if (bloc.labelOverrides !== undefined) {
      if (!isRecord(bloc.labelOverrides)) return `axes.${axe}.labelOverrides`
      for (const [cle, libelle] of Object.entries(bloc.labelOverrides)) {
        if (!cle || typeof libelle !== 'string' || libelle.trim() === ''
          || libelle.length > LONGUEUR_MAX_LIBELLE_CATEGORIE) {
          return `axes.${axe}.labelOverrides`
        }
      }
    }
  }
  return null
}

