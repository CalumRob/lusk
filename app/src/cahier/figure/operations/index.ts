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
import { avecSousTitreActiveSiFiltreAjoute } from '../core/filtre'
import { appliquerFiltreSegments, changerBarres, type ChangementBarres } from '../barres/brouillon'
import { changerCourbe, type ChangementCourbe } from '../courbe/brouillon'
import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import type { CahierFigureSpec, FigureColourSource, FigureColours, FigureDisplay, FigureEncoding, FigureLevel } from '../types'
import { FIGURE_ENCODINGS } from '../types'
import { descripteurMarqueOptionnel } from './registreMarques'

export type { ChangementBarres, ChangementCourbe }

/** Changement d'échelle / catégories de la Couleur (partagé avec specAvecCouleurs). */
export type ChangementCouleurs = {
  scale?: FigureColours['scale'] | null
  categories?: Record<string, string> | null
}

/**
 * La Cohérence de figure (CONTEXT.md « Cohérence de figure ») : les règles
 * qui dépendent du avant → après, appliquées une seule fois par commit.
 * - Couleur Cellule changée : les couleurs héritées sont purgées (même
 *   Cellule re-choisie = couleurs conservées).
 * - Filtre gagné (figure ou segment) : le sous-titre s'active ; un filtre
 *   déjà présent ne force pas le sous-titre.
 * `avant` null = nouvelle figure.
 */
export function commettreFigure(
  avant: CahierFigureSpec | null,
  apres: CahierFigureSpec,
): CahierFigureSpec {
  return avecSousTitreActiveSiFiltreAjoute(avant, specApresEditionFigure(avant, apres))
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

/** Retire le filtre de figure entier (les filtres de segments restent). */
export function retirerFiltre(spec: CahierFigureSpec): CahierFigureSpec {
  const suivant: CahierFigureSpec = { ...spec }
  delete suivant.filtre
  return suivant
}

/**
 * Pose ou retire un encodage (Cellule ou attribut de reference).
 */
export function definirEncodage(
  spec: CahierFigureSpec,
  encoding: FigureEncoding,
  source: FigureColourSource | null,
): CahierFigureSpec {
  if (!source) return specSansEncodage(spec, encoding)
  const encodings = { ...spec.encodings } as Record<string, FigureColourSource | undefined>
  encodings[encoding] = source
  return { ...spec, encodings: encodings as CahierFigureSpec['encodings'] }
}

/**
 * Change le niveau de la figure et ne garde que les encodages valides au niveau cible.
 */
export function definirNiveau(
  spec: CahierFigureSpec,
  level: FigureLevel,
  estValide: (source: FigureColourSource) => boolean = () => true,
): CahierFigureSpec {
  const encodings: Record<string, FigureColourSource | undefined> = {}
  for (const encoding of FIGURE_ENCODINGS) {
    const source = spec.encodings[encoding] as FigureColourSource | undefined
    if (source && estValide(source)) encodings[encoding] = source
  }
  return {
    ...spec,
    rows: { kind: 'level', level },
    encodings: encodings as CahierFigureSpec['encodings'],
  }
}

/** Pose ou retire le filtre de figure. */
export function definirFiltre(spec: CahierFigureSpec, filtre: import('../core/filtre').FiltreSpecData | null): CahierFigureSpec {
  if (!filtre || !filtre.conditions || Object.keys(filtre.conditions).length === 0) {
    const next = { ...spec }
    delete next.filtre
    return next
  }
  return { ...spec, filtre: JSON.parse(JSON.stringify(filtre)) as import('../core/filtre').FiltreSpecData }
}

/** Applique des filtres par segment (cles stables `barId::rang`) sur la part barres. */
export function appliquerFiltresSegments(
  spec: CahierFigureSpec,
  filtres: Record<string, import('../core/filtre').FiltreSpecData | null>,
): CahierFigureSpec {
  if (!spec.bars) return spec
  let bars = spec.bars
  for (const [cle, filtre] of Object.entries(filtres)) {
    bars = appliquerFiltreSegments(bars, [cle], filtre ?? { conditions: {}, expression: '', auto: true })
  }
  return { ...spec, bars }
}

/** Change le prereglage dans la meme marque (l'identite de marque ne change pas). */
export function changerPrereglage(spec: CahierFigureSpec, prereglageId: string): CahierFigureSpec {
  return { ...spec, prereglage: prereglageId }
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
