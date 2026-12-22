/**
 * Opérations de figure : les seules transformations nommées d'une
 * `CahierFigureSpec` (ADR-0058, #1519). Chaque changement de figure passe
 * par une opération puis par `commettreFigure` au moment du commit.
 *
 * Les opérations sont pures (pas de composant, pas d'I/O). Elles ne
 * connaissent pas l'éditeur ; l'écrivain de l'éditeur les compose avec
 * `commettreFigure`.
 */
import { specAvecCouleurs, specSansEncodage, specApresEditionFigure } from '../couleurFigure'
import {
  axeCategorie, definirPresentationAxe as appliquerPresentationAxe, renommerCategorieFigure,
  type ChangementPresentationAxe,
} from '../axesPresentation'
import { definirEspacementFigure } from '../espacement'
import type { FigureSpacing } from '../types'
import { memeSourceFigure } from '../core/source'
import {
  appliquerFiltreSegments, barresVides, changerBarres, definirNomVisibleBarre, definirNomVisibleGroupe,
  type ChangementBarres,
} from '../barres/brouillon'
import { changerCourbe, courbeVide, type ChangementCourbe } from '../courbe/brouillon'
import { anneauVide, appliquerFiltrePartsAnneau } from '../anneau/brouillon'
import type { FigureBarsSpec } from '../barres/types'
import type { FigureCourbeSpec } from '../courbe/types'
import type { FigureAnneauSpec } from '../anneau/types'
import type { FiltreSpecData } from '../core/filtre'
import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import type { FigurePrereglage } from '../prereglages'
import type {
  CahierFigureSpec, FigureAxisKey, FigureColours, FigureColourSource, FigureDisplay, FigureEncoding, FigureLevel,
} from '../types'
import { displayedByDefault } from '../types'
import { compositionMarqueOptionnelle } from '../core/registreCompositions'
import { descripteurMarqueOptionnel } from './registreMarques'

export type { ChangementBarres, ChangementCourbe }
export type { ChangementPresentationAxe }

/** Change un réglage de présentation d'un axe (source partagée `spec.axes`). */
export function definirPresentationAxe(
  spec: CahierFigureSpec,
  axe: 'x' | 'y',
  changement: ChangementPresentationAxe,
): CahierFigureSpec {
  return appliquerPresentationAxe(spec, axe, changement)
}

/** Change la densité d'espacement interne de la Figure (#1613, source partagée `spec.spacing`). */
export function definirEspacement(
  spec: CahierFigureSpec,
  espacement: FigureSpacing,
): CahierFigureSpec {
  return definirEspacementFigure(spec, espacement)
}

/** Renomme un libellé de catégorie (ou le rend à l'auto avec `null`). */
export function definirLibelleCategorie(
  spec: CahierFigureSpec,
  axe: 'x' | 'y',
  cle: string,
  libelle: string | null,
): CahierFigureSpec {
  return renommerCategorieFigure(spec, axe, cle, libelle)
}


/** Changement d'échelle / catégories de la Couleur (partagé avec specAvecCouleurs). */
export type ChangementCouleurs = {
  scale?: FigureColours['scale'] | null
  categories?: Record<string, string> | null
}

function estFiltreVide(filtre: CahierFigureSpec['filtre'] | null | undefined): boolean {
  return !filtre || Object.keys(filtre.conditions ?? {}).length === 0
}

/**
 * Un filtre sans aucune condition est l'absence de filtre (ADR-0058 amendement 2026-12-16).
 */
function sansFiltreVide(spec: CahierFigureSpec): CahierFigureSpec {
  if (!spec.filtre) return spec
  if (!estFiltreVide(spec.filtre)) return spec
  const next: CahierFigureSpec = { ...spec }
  delete next.filtre
  return next
}

const PARTS_MARQUE = ['bars', 'courbe', 'anneau'] as const

/**
 * Une figure ne porte que la part de sa marque (ADR-0058 amendement 2026-12-16) :
 * la part gardée vient du descripteur de composition de la marque, jamais
 * d'une liste `mark` dupliquée ici.
 */
function sansPartEtrangere(spec: CahierFigureSpec): CahierFigureSpec {
  const partGardee = compositionMarqueOptionnelle(spec.mark)?.part
  const aPartEtrangere = PARTS_MARQUE.some((part) => part !== partGardee && spec[part] !== undefined)
  const aReperesEtrangers = spec.mark !== 'point' && spec.reperes !== undefined
  if (!aPartEtrangere && !aReperesEtrangers) return spec
  const next: CahierFigureSpec = { ...spec }
  for (const part of PARTS_MARQUE) {
    if (part !== partGardee) delete next[part]
  }
  if (spec.mark !== 'point') delete next.reperes
  return next
}

/**
 * Nuage : le repère d'un axe survit si et seulement si la Cellule de cet axe
 * est inchangée (ADR-0058 amendement 2026-12-16). Un spec de dialogue qui
 * omet `reperes` ne perd donc pas les repères des axes inchangés ; un axe
 * dont la Cellule change perd le sien. Barres/Courbe gardent leurs repères
 * dans leur propre part (`bars.reperes` / `courbe.reperes`), portée intacte
 * par le brouillon — cette règle ne s'applique qu'aux repères de Nuage.
 */
function normaliserReperesNuage(
  avant: CahierFigureSpec | null,
  apres: CahierFigureSpec,
): CahierFigureSpec {
  if (apres.mark !== 'point') return apres
  const avantReperes = avant?.reperes
  // Propriété `reperes` absente = le dialogue n'a pas porté les repères (à restaurer).
  // Propriété `reperes` définie (même vide) = état explicite d'une opération repère.
  const reperesExplicites = apres.reperes !== undefined
  const apresReperes = apres.reperes
  if (!avantReperes && !reperesExplicites) return apres
  const resultat: Partial<Record<FigureRepereAxis, FigureRepere>> = {}
  for (const axe of ['x', 'y'] as const) {
    const axeInchange = memeSourceFigure(avant?.encodings?.[axe] ?? null, apres.encodings?.[axe] ?? null)
    const repere = !axeInchange
      ? undefined
      : (reperesExplicites ? apresReperes?.[axe] : (avantReperes?.[axe] ?? apresReperes?.[axe]))
    if (repere) resultat[axe] = repere
  }
  const next: CahierFigureSpec = { ...apres }
  if (Object.keys(resultat).length) next.reperes = resultat as CahierFigureSpec['reperes']
  else delete next.reperes
  return next
}

/**
 * La Cohérence de figure (CONTEXT.md « Cohérence de figure ») : les règles
 * qui dépendent du avant → après, appliquées une seule fois par commit.
 * - Couleur Cellule changée ou retirée : l'échelle et les catégories vont ;
 *   la couleur du repère (mark) reste. Même Cellule re-choisie : tout conservé.
 * - Axe (x/y) de Nuage dont la Cellule change : son repère va ; les autres restent.
 * - Filtre sans condition = pas de filtre (normalisé). Un filtre gagné ne
 *   touche aucun drapeau d'affichage : le sous-titre est un nœud du document
 *   dont la présence est la vérité (#1607).
 * - Une seule part par marque (`bars` pour bar, `courbe` pour line).
 * `avant` null = nouvelle figure.
 */
export function commettreFigure(
  avant: CahierFigureSpec | null,
  apres: CahierFigureSpec,
): CahierFigureSpec {
  const normalise = sansPartEtrangere(sansFiltreVide(apres))
  const avecCouleurs = specApresEditionFigure(avant, normalise)
  return echangerAxesBarres(avant, normaliserReperesNuage(avant, avecCouleurs))
}

/**
 * Échange les blocs d'axes x ↔ y : les réglages suivent leur rôle
 * (catégories ↔ valeurs) quand l'orientation d'une Figure de Barres change.
 * Loi unique, partagée par le commit (`echangerAxesBarres`) et la
 * réinitialisation de présentation.
 */
function echangerBlocsAxes(
  axes: NonNullable<CahierFigureSpec['axes']> | undefined,
): NonNullable<CahierFigureSpec['axes']> | undefined {
  if (!axes) return undefined
  const echanges: NonNullable<CahierFigureSpec['axes']> = {}
  if (axes.y) echanges.x = axes.y
  if (axes.x) echanges.y = axes.x
  return Object.keys(echanges).length ? echanges : undefined
}

/**
 * L'orientation dont les blocs `spec.axes` portent le repère dans le brouillon
 * d'un dialogue de données : le dialogue garde les axes de l'orientation
 * d'origine jusqu'au commit, où `commettreFigure` les échange si l'orientation
 * change. Une figure neuve, sans origine, écrit dans son repère courant.
 */
export function orientationAxesBrouillon(
  brouillon: CahierFigureSpec,
  origine: CahierFigureSpec | null | undefined,
): FigureBarsSpec['orientation'] | null {
  if (brouillon.mark !== 'bar' || !brouillon.bars) return null
  if (origine?.mark === 'bar' && origine.bars) return origine.bars.orientation
  return brouillon.bars.orientation
}

/**
 * L'axe des catégories dans le repère où un brouillon écrit ses blocs `axes`
 * (même loi que `orientationAxesBrouillon`). Une Figure de Barres y range ses
 * catégories selon l'orientation de ce repère ; les autres marques sur `x`.
 */
export function axeCategorieRepereBrouillon(
  brouillon: CahierFigureSpec,
  origine: CahierFigureSpec | null | undefined,
): FigureAxisKey | null {
  const repere = orientationAxesBrouillon(brouillon, origine)
  if (!repere) return axeCategorie(brouillon)
  return repere === 'lignes' ? 'y' : 'x'
}

/**
 * La spec d'un brouillon de dialogue dont les blocs `axes` sont ramenés dans le
 * repère de son orientation courante : toutes les lectures du brouillon
 * (aperçu composé, champ de renommage) voient ainsi un seul repère, celui que
 * le commit persistera. Les écritures du brouillon gardent le repère d'origine
 * (`orientationAxesBrouillon`), que `commettreFigure` échange une seule fois.
 */
export function brouillonEnRepereCourant(
  brouillon: CahierFigureSpec,
  origine: CahierFigureSpec | null | undefined,
): CahierFigureSpec {
  if (brouillon.mark !== 'bar' || !brouillon.bars || !brouillon.axes) return brouillon
  const repere = orientationAxesBrouillon(brouillon, origine)
  if (!repere || repere === brouillon.bars.orientation) return brouillon
  const axes = echangerBlocsAxes(brouillon.axes)
  const next: CahierFigureSpec = { ...brouillon }
  if (axes) next.axes = axes
  else delete next.axes
  return next
}

/**
 * Barres : changer d'orientation échange l'axe des catégories et l'axe des
 * valeurs (#1611). Les réglages d'axes écrits pour l'orientation précédente
 * suivent leur rôle (catégories ↔ valeurs) au lieu de devenir orphelins.
 */
function echangerAxesBarres(
  avant: CahierFigureSpec | null,
  apres: CahierFigureSpec,
): CahierFigureSpec {
  if (apres.mark !== 'bar' || !apres.axes || avant?.mark !== 'bar' || !avant.bars) return apres
  const orientationAvant = avant.bars.orientation
  const orientationApres = apres.bars?.orientation
  if (!orientationApres || orientationAvant === orientationApres) return apres
  const axes = echangerBlocsAxes(apres.axes)
  const next: CahierFigureSpec = { ...apres }
  if (axes) next.axes = axes
  else delete next.axes
  return next
}

/** Change la couleur du repère (série unique). */
export function definirCouleurMarque(
  spec: CahierFigureSpec,
  couleur: string | null,
): CahierFigureSpec {
  const colours: FigureColours = { ...(spec.colours ?? {}) }
  if (couleur) colours.mark = couleur
  else delete colours.mark
  const next: CahierFigureSpec = { ...spec }
  if (Object.keys(colours).length === 0) delete next.colours
  else next.colours = colours
  return next
}

/** Change la couleur d'une catégorie de la Couleur. */
export function definirCouleurCategorie(
  spec: CahierFigureSpec,
  cle: string,
  couleur: string | null,
): CahierFigureSpec {
  const colours: FigureColours = { ...(spec.colours ?? {}) }
  const categories: Record<string, string> = { ...(colours.categories ?? {}) }
  if (couleur) categories[cle] = couleur
  else delete categories[cle]
  if (Object.keys(categories).length === 0) delete colours.categories
  else colours.categories = categories
  const next: CahierFigureSpec = { ...spec }
  if (Object.keys(colours).length === 0) delete next.colours
  else next.colours = colours
  return next
}

/** Écrit (ou retire) l'échelle / les catégories d'une Couleur. */
export function definirCouleurs(spec: CahierFigureSpec, changement: ChangementCouleurs): CahierFigureSpec {
  return specAvecCouleurs(spec, changement)
}

/** Retire une variable (et, pour Couleur, les couleurs qui la décrivent). */
export function retirerEncodage(spec: CahierFigureSpec, encodage: FigureEncoding): CahierFigureSpec {
  return specSansEncodage(spec, encodage)
}

/** Active ou coupe un drapeau d'affichage. */
export function definirAffichage(
  spec: CahierFigureSpec,
  cle: keyof FigureDisplay,
  valeur: boolean,
): CahierFigureSpec {
  return { ...spec, display: { ...spec.display, [cle]: valeur } }
}

/** Affiche ou masque tous les noms de barres de la figure (#1564). */
export function definirNomsVisibles(spec: CahierFigureSpec, visible: boolean): CahierFigureSpec {
  return definirAffichage(spec, 'names', visible)
}

/** Affiche ou masque le nom d'une barre (#1564) ; `null` rend au défaut de la figure. */
export function definirNomBarreVisible(
  spec: CahierFigureSpec,
  barId: string,
  visible: boolean | null,
): CahierFigureSpec {
  if (spec.mark !== 'bar' || !spec.bars) return spec
  const bars = definirNomVisibleBarre(spec.bars, barId, visible)
  return bars === spec.bars ? spec : { ...spec, bars }
}

/** Affiche ou masque le libellé d'un créneau (#1564) ; `null` rend au défaut de la figure. */
export function definirNomGroupeVisible(
  spec: CahierFigureSpec,
  groupeId: string,
  visible: boolean | null,
): CahierFigureSpec {
  if (spec.mark !== 'bar' || !spec.bars) return spec
  const bars = definirNomVisibleGroupe(spec.bars, groupeId, visible)
  return bars === spec.bars ? spec : { ...spec, bars }
}

/** Retire le filtre de figure entier (les filtres de segments restent). */
export function retirerFiltre(spec: CahierFigureSpec): CahierFigureSpec {
  const suivant: CahierFigureSpec = { ...spec }
  delete suivant.filtre
  return suivant
}

/** Pose ou retire le repère d'un axe (null = retrait). Marque inconnue : no-op. */
export function definirRepere(
  spec: CahierFigureSpec,
  axe: FigureRepereAxis,
  repere: FigureRepere | null,
): CahierFigureSpec {
  const descripteur = descripteurMarqueOptionnel(spec.mark)
  if (!descripteur) return spec
  return descripteur.definirRepere(spec, axe, repere)
}

/** Lit le repère d'un axe. Marque inconnue : undefined. */
export function repereDe(spec: CahierFigureSpec, axe: FigureRepereAxis): FigureRepere | undefined {
  return descripteurMarqueOptionnel(spec.mark)?.repereDe(spec, axe)
}

/** Change la part Barres au niveau de la spec (no-op si pas une barre). */
export function changerPartieBarres(spec: CahierFigureSpec, changement: ChangementBarres): CahierFigureSpec {
  if (!spec.bars) return spec
  return { ...spec, bars: changerBarres(spec.bars, changement) }
}

/** Change la part Courbe au niveau de la spec (no-op si pas une courbe). */
export function changerPartieCourbe(spec: CahierFigureSpec, changement: ChangementCourbe): CahierFigureSpec {
  if (!spec.courbe) return spec
  return { ...spec, courbe: changerCourbe(spec.courbe, changement) }
}

/** Remplace la part Barres de la spec (no-op si pas une barre). */
export function definirPartieBarres(spec: CahierFigureSpec, bars: FigureBarsSpec): CahierFigureSpec {
  if (spec.mark !== 'bar' || !spec.bars) return spec
  return { ...spec, bars }
}

/** Remplace la part Courbe de la spec (no-op si pas une courbe). */
export function definirPartieCourbe(spec: CahierFigureSpec, courbe: FigureCourbeSpec): CahierFigureSpec {
  if (spec.mark !== 'line' || !spec.courbe) return spec
  return { ...spec, courbe }
}

/** Remplace la part Anneau de la spec (no-op si pas un anneau). */
export function definirPartieAnneau(spec: CahierFigureSpec, anneau: FigureAnneauSpec): CahierFigureSpec {
  if (spec.mark !== 'arc' || !spec.anneau) return spec
  return { ...spec, anneau }
}

/**
 * Applique un brouillon de filtre sur des segments nommés (spec-level, ADR-0058).
 * No-op si pas une barre. Une copie profonde par segment (délégué à barres/brouillon).
 */
export function appliquerFiltreSegmentsBarres(
  spec: CahierFigureSpec,
  cles: readonly string[],
  filtre: FiltreSpecData,
): CahierFigureSpec {
  if (spec.mark !== 'bar' || !spec.bars) return spec
  return { ...spec, bars: appliquerFiltreSegments(spec.bars, cles, filtre) }
}

/**
 * Applique des brouillons de filtre aux parts Anneau désignées par leur clé
 * `anneauId::rang` (opération nommée, comme aux Barres).
 */
export function appliquerFiltresPartsAnneau(
  spec: CahierFigureSpec,
  filtres: Readonly<Record<string, FiltreSpecData>>,
): CahierFigureSpec {
  if (spec.mark !== 'arc' || !spec.anneau) return spec
  let anneau = spec.anneau
  for (const [sourceKey, filtre] of Object.entries(filtres)) {
    anneau = appliquerFiltrePartsAnneau(anneau, [sourceKey], filtre)
  }
  return anneau === spec.anneau ? spec : { ...spec, anneau }
}

/** Pose une valeur d'encodage (Cellule ou référence) sur la figure. */
export function definirEncodage(
  spec: CahierFigureSpec,
  encodage: FigureEncoding,
  valeur: FigureColourSource,
): CahierFigureSpec {
  return { ...spec, encodings: { ...spec.encodings, [encodage]: valeur } }
}

/** Change le niveau des lignes de la figure. */
export function definirNiveau(spec: CahierFigureSpec, niveau: FigureLevel): CahierFigureSpec {
  return { ...spec, rows: { kind: 'level', level: niveau } }
}

/** Change le Préréglage porté par la figure (id + marque), sans toucher au reste. */
export function changerPrereglage(spec: CahierFigureSpec, prereglage: FigurePrereglage): CahierFigureSpec {
  return { ...spec, prereglage: prereglage.id, mark: prereglage.mark }
}

/**
 * Report d'un changement de marque (ADR-0058 décision 8) : copie dans le
 * brouillon cible le niveau, le filtre, les textes, l'affichage, les alignements
 * et les couleurs du brouillon source. Les Cellules, repères et la part de marque
 * du brouillon cible restent les siens.
 */
export function reporterVersMarque(cible: CahierFigureSpec, source: CahierFigureSpec): CahierFigureSpec {
  const next: CahierFigureSpec = {
    ...cible,
    rows: { kind: 'level', level: source.rows.level },
    display: { ...source.display },
    texts: { ...source.texts },
  }
  if (source.alignments) next.alignments = { ...source.alignments }
  else delete next.alignments
  if (source.colours) next.colours = { ...source.colours }
  else delete next.colours
  if (source.axes) next.axes = JSON.parse(JSON.stringify(source.axes)) as CahierFigureSpec['axes']
  else delete next.axes
  if (source.spacing) next.spacing = source.spacing
  else delete next.spacing
  if (source.filtre) next.filtre = JSON.parse(JSON.stringify(source.filtre)) as CahierFigureSpec['filtre']
  else delete next.filtre
  return next
}

/** Pose ou retire le filtre de figure (absence = retrait). */
export function definirFiltreFigure(
  spec: CahierFigureSpec,
  filtre: CahierFigureSpec['filtre'] | null,
): CahierFigureSpec {
  if (filtre == null || estFiltreVide(filtre)) return retirerFiltre(spec)
  return { ...spec, filtre: JSON.parse(JSON.stringify(filtre)) as NonNullable<CahierFigureSpec['filtre']> }
}

/**
 * Réinitialise la PRÉSENTATION d'une Figure (#1608) : seuls les réglages des
 * dimensions Textes / Axes / Mise en page / Couleurs / Style reviennent à
 * leurs défauts. Les données (encodages, Cellules, filtres, tris, structure
 * des parts), les textes écrits (`spec.texts`, noms de catégories/barres/
 * groupes), les repères, `percentScale` et les références restent intacts.
 * La présence des nœuds de texte est du ressort de l'écrivain de l'éditeur
 * (même transaction annulable).
 */
export function reinitialiserPresentationFigure(spec: CahierFigureSpec): CahierFigureSpec {
  const next: CahierFigureSpec = {
    ...spec,
    display: displayedByDefault(),
  }
  // Mise en page / Couleurs / Espacement (#1613) : les défauts sont l'absence.
  delete next.alignments
  delete next.colours
  delete next.spacing
  const orientationBarresAvant = next.bars?.orientation
  const orientationBarresApres = next.bars ? barresVides().orientation : null
  // Axes (#1611) : les réglages de présentation reviennent aux défauts ; les
  // renommages de libellés de catégorie sont du contenu écrit par l'auteur et
  // restent — et suivent leur rôle si l'orientation des Barres revient à
  // « colonnes » (même loi d'échange que le commit).
  if (next.axes) {
    const axes: NonNullable<CahierFigureSpec['axes']> = {}
    for (const axe of ['x', 'y'] as const) {
      const bloc = next.axes[axe]
      if (!bloc) continue
      const renommages = bloc.labelOverrides && Object.keys(bloc.labelOverrides).length
        ? { ...bloc.labelOverrides }
        : null
      if (renommages) axes[axe] = { labelOverrides: renommages }
    }
    const axesFinaux = orientationBarresAvant && orientationBarresApres
      && orientationBarresAvant !== orientationBarresApres
      ? echangerBlocsAxes(axes)
      : axes
    if (axesFinaux && Object.keys(axesFinaux).length) next.axes = axesFinaux
    else delete next.axes
  }
  if (next.bars) {
    const defauts = barresVides()
    const orientationAvant = next.bars.orientation
    const orientationApres = defauts.orientation
    let reperes = next.bars.reperes
    // Le repère suit l'axe de mesure, comme dans `changerBarres` : il reste
    // ainsi dessiné sur les colonnes par défaut.
    if (reperes && orientationAvant !== orientationApres) {
      const ancienAxe = orientationAvant === 'colonnes' ? 'y' : 'x'
      const nouvelAxe = orientationApres === 'colonnes' ? 'y' : 'x'
      const ancien = reperes[ancienAxe]
      if (ancien) {
        reperes = { [nouvelAxe]: { ...ancien, axis: nouvelAxe } }
      }
    }
    const bars = {
      ...next.bars,
      orientation: orientationApres,
      nameSource: defauts.nameSource,
      ...(reperes ? { reperes } : {}),
      bars: next.bars.bars.map((groupe) => {
        const { showName: _showGroupe, ...groupeSansDrapeau } = groupe
        return {
          ...groupeSansDrapeau,
          barres: groupe.barres.map((barre) => {
            const { showName: _showBarre, ...barreSansDrapeau } = barre
            return barreSansDrapeau
          }),
        }
      }),
    }
    delete bars.inclineLabels
    delete bars.barWidth
    if (!reperes) delete bars.reperes
    next.bars = bars
  }
  if (next.courbe) {
    const courbe = { ...next.courbe, nameSource: courbeVide().nameSource }
    delete courbe.inclineLabels
    next.courbe = courbe
  }
  if (next.anneau) {
    next.anneau = { ...next.anneau, echelle: anneauVide().echelle }
  }
  return next
}
