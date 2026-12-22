/**
 * Les échelles de couleur d'une Figure (#1336, refondues en chaînes d'arrêts
 * #1391 / ADR-0055) : la barre de la boîte à outils, la légende de la Figure
 * et le remplissage des points lisent tous les mêmes couleurs par
 * `couleursEchelle` : une seule source, jamais deux valeurs divergentes.
 *
 * Une échelle numérique est une chaîne ordonnée d'arrêts (au plus 5 en
 * séquentielle, exactement 3 en divergente : bas, centre, haut), composée
 * d'atomes acceptés (`@/couleurs/atomes`) ou de couleurs libres. Le kind est
 * explicite sur la chaîne ; les identifiants historiques (`terracotta`,
 * `indigo`, `vert-bleu`, `ambre`, `corail-*`, `personnalise`) se résolvent
 * en chaînes équivalentes à la lecture — seuls les bouts pâles changent
 * (le lavis invisible devient le niveau pâle), les forts sont inchangés et
 * le centre historique des divergentes reste le zéro clair des cartes.
 * Le centre par défaut d'une divergente *nouvelle* est le gris chaud des
 * atomes.
 *
 * Les ensembles catégoriels sont les cinq jeux acceptés du module des
 * atomes ; aucun n'est réservé à un type d'encodage (#1387 §4).
 */

import {
  ANCRE_CORAIL_VOITURE,
  ANCRE_MARQUE,
  COULEUR_CENTRE_DEFAUT,
  COULEUR_ZERO_CLAIR,
  ENSEMBLES_CATEGORIELS,
  atomeForte,
  atomePale,
  valeurAtome,
} from '@/couleurs/atomes'
import type { FigureColourScale, FigureColourScaleKind } from './types'

interface PresetEchelleCouleur {
  id: string
  label: string
  kind: FigureColourScaleKind
  /** 2 teintes (séquentielle) ou 3 (divergente : bas, milieu, haut). */
  colors: readonly string[]
}

/** La chaîne d'arrêts explicite, forme stockée par le sélecteur (#1391). */
export const PRESET_CHAINE = 'chaine'

/** L'identifiant historique des teintes libres, encore lu en migration. */
export const PRESET_PERSONNALISE = 'personnalise'

/** Au plus 5 arrêts en séquentielle (le sélecteur plafonne là). */
export const MAX_ARRETS_SEQUENTIELLE = 5

function atome(familleId: string, niveau: 'pale' | 'forte'): string {
  const valeur = valeurAtome(familleId, niveau)
  if (!valeur) throw new RangeError(`Atome inconnu : ${familleId}-${niveau}`)
  return valeur
}

/** La chaîne historique d'un thème : pâle relevé → forte inchangée. */
function chaineTheme(familleTheme: string): [string, string] {
  return [atome(familleTheme, 'pale'), atome(familleTheme, 'forte')]
}

/** Le pôle négatif historique des divergentes : le fort du corail. */
const POLE_CORAL_FORT = atomeForte(ANCRE_CORAIL_VOITURE)

/**
 * Les préréglages historiques, conservés comme table de migration : leurs
 * couleurs sont les chaînes équivalentes résolues depuis les atomes.
 * Le sélecteur ne les propose plus ; ils ne servent qu'à lire l'existant.
 */
const PRESETS_ECHELLES_SEQUENTIELLES: readonly PresetEchelleCouleur[] = [
  { id: 'terracotta', label: 'Terracotta', kind: 'sequentielle', colors: chaineTheme('habitat') },
  { id: 'indigo', label: 'Indigo', kind: 'sequentielle', colors: chaineTheme('demographie') },
  { id: 'vert-bleu', label: 'Vert-bleu', kind: 'sequentielle', colors: chaineTheme('mobilite') },
  { id: 'ambre', label: 'Ambre', kind: 'sequentielle', colors: chaineTheme('economie') },
]

/** Les divergentes historiques : corail fort, zéro clair historique, fort du thème. */
const PRESETS_ECHELLES_DIVERGENTES: readonly PresetEchelleCouleur[] = [
  { id: 'corail-indigo', label: 'Corail ↔ Indigo', kind: 'divergente', colors: [POLE_CORAL_FORT, COULEUR_ZERO_CLAIR, atome('demographie', 'forte')] },
  { id: 'corail-terracotta', label: 'Corail ↔ Terracotta', kind: 'divergente', colors: [POLE_CORAL_FORT, COULEUR_ZERO_CLAIR, atome('habitat', 'forte')] },
  { id: 'corail-vert-bleu', label: 'Corail ↔ Vert-bleu', kind: 'divergente', colors: [POLE_CORAL_FORT, COULEUR_ZERO_CLAIR, atome('mobilite', 'forte')] },
]

export const PRESETS_ECHELLES: readonly PresetEchelleCouleur[] = [
  ...PRESETS_ECHELLES_SEQUENTIELLES,
  ...PRESETS_ECHELLES_DIVERGENTES,
]

/** Les identifiants historiques encore admis par le schéma fermé (migration). */
export const IDS_PRESETS_HISTORIQUES: readonly string[] = PRESETS_ECHELLES.map((p) => p.id)

/** Les identifiants admis par le schéma fermé du document. */
export const IDS_PRESETS_ECHELLES: readonly string[] = [
  PRESET_CHAINE, PRESET_PERSONNALISE, ...IDS_PRESETS_HISTORIQUES,
]

/** Les nombres de classes offerts par le sélecteur (défaut : 5 ; ∞ = continu, porté par le mode). */
export const CLASSES_ECHELLE = [3, 4, 5, 6, 7, 8, 9, 10] as const

/** L'échelle affichée quand l'auteur n'en a pas encore choisi une : Marque pâle → forte. */
export const ECHELLE_COULEUR_DEFAUT: FigureColourScale = {
  preset: PRESET_CHAINE,
  kind: 'sequentielle',
  mode: 'classes',
  classes: 5,
  colors: [atomePale(ANCRE_MARQUE), atomeForte(ANCRE_MARQUE)],
}

export function presetEchelle(id: string | undefined): PresetEchelleCouleur | undefined {
  return PRESETS_ECHELLES.find((preset) => preset.id === id)
}

/**
 * Le type d'une échelle : le kind explicite d'abord, puis le préréglage
 * historique, puis (forme `personnalise` ancienne, sans kind) 3 teintes =
 * divergente, sinon séquentielle.
 */
export function typeEchelle(scale: FigureColourScale): FigureColourScaleKind {
  return typeEchelleDepuisPreset(scale.preset, scale.colors, scale.kind)
}

/** Le type d'une échelle depuis son seul préréglage (schéma du document) : l'unique règle. */
export function typeEchelleDepuisPreset(
  preset: string,
  colors?: readonly unknown[],
  kind?: unknown,
): FigureColourScaleKind {
  if (kind === 'sequentielle' || kind === 'divergente') return kind
  const p = presetEchelle(preset)
  if (p) return p.kind
  return (colors?.length ?? 0) >= 3 ? 'divergente' : 'sequentielle'
}

/** Les teintes de l'échelle : ses arrêts, ou la chaîne migrée du préréglage historique. */
export function couleursEchelle(scale: FigureColourScale): readonly string[] {
  if (scale.colors?.length) return scale.colors
  const preset = presetEchelle(scale.preset)
  if (preset) return preset.colors
  return ECHELLE_COULEUR_DEFAUT.colors!
}

/**
 * Une échelle complète et résolue : les défauts comblent ce que le document
 * ne porte pas, et toute forme historique est migrée en chaîne explicite
 * (`preset: 'chaine'`, kind et arrêts portés). C'est la résolution à la
 * lecture : l'Aperçu et la boîte à outils lisent la même chaîne.
 */
export function echelleEffective(scale: FigureColourScale | null | undefined): FigureColourScale {
  const base = scale ?? ECHELLE_COULEUR_DEFAUT
  const kind = typeEchelle(base)
  const colors = [...couleursEchelle(base)]
  return {
    preset: PRESET_CHAINE,
    kind,
    mode: base.mode ?? ECHELLE_COULEUR_DEFAUT.mode,
    classes: ((CLASSES_ECHELLE as readonly number[]).includes(base.classes) ? base.classes : ECHELLE_COULEUR_DEFAUT.classes) as FigureColourScale['classes'],
    colors,
    ...(kind === 'divergente' ? { center: base.center ?? { kind: 'milieu' as const } } : {}),
  }
}

/** Les arrêts ordonnés d'une échelle résolue, pour le sélecteur. */
export function teintesDeLaChaine(scale: FigureColourScale): string[] {
  return [...couleursEchelle(echelleEffective(scale))]
}

/**
 * Le milieu effectif d'une divergente, en valeur affichée :
 * le milieu de l'étendue par défaut (décision du propriétaire), zéro ou la
 * valeur saisie. Une séquentielle n'a pas de milieu.
 */
export function milieuEchelle(scale: FigureColourScale, min: number, max: number): number | null {
  if (!estDivergente(scale)) return null
  const center = scale.center
  if (!center || center.kind === 'milieu') return (min + max) / 2
  if (center.kind === 'zero') return 0
  return Number.isFinite(center.value) ? center.value : 0
}

export function estDivergente(scale: FigureColourScale): boolean {
  return typeEchelle(scale) === 'divergente'
}

/**
 * Une chaîne explicite : arrêts ordonnés, kind porté. Le centre n'existe
 * que pour une divergente (conservé de la base, milieu par défaut).
 */
export function echelleAvecArrets(
  colors: readonly string[],
  kind: FigureColourScaleKind,
  base?: FigureColourScale | null,
): FigureColourScale {
  const previous = base ?? ECHELLE_COULEUR_DEFAUT
  return {
    preset: PRESET_CHAINE,
    kind,
    mode: previous.mode,
    classes: previous.classes,
    colors: [...colors],
    ...(kind === 'divergente' ? { center: previous.center ?? { kind: 'milieu' as const } } : {}),
  }
}

/**
 * Le même élan, autre kind (#1391) : séquentielle → divergente garde les
 * premier/dernier arrêts comme bas/haut et insère le gris chaud au centre ;
 * divergente → séquentielle retire le centre.
 */
export function echelleAvecKind(kind: FigureColourScaleKind, base: FigureColourScale): FigureColourScale {
  const effective = echelleEffective(base)
  if (effective.kind === kind) return effective
  const colors = couleursEchelle(effective)
  const first = colors[0]!
  const last = colors[colors.length - 1]!
  return kind === 'divergente'
    ? echelleAvecArrets([first, COULEUR_CENTRE_DEFAUT, last], 'divergente', effective)
    : echelleAvecArrets([first, last], 'sequentielle', effective)
}

/* --------------------------------------------------- ensembles catégoriels */

export interface PresetPaletteCategorielle {
  id: string
  /** Le libellé technique du sélecteur, porté en `aria-label` (rangée sans nom visible). */
  label: string
  colors: readonly string[]
}

/** Les cinq ensembles catégoriels acceptés, ceux du module des atomes. */
export const PRESETS_PALETTES_CATEGORIELLES: readonly PresetPaletteCategorielle[] =
  ENSEMBLES_CATEGORIELS.map((ensemble) => ({
    id: ensemble.id,
    label: ensemble.ariaLabel,
    colors: ensemble.colors,
  }))

/**
 * L'ensemble catégoriel que les couleurs des catégories reproduisent, ou null.
 * Une seule règle pour le contour d'un ensemble et le résumé des Couleurs.
 */
export function paletteCategorielleAppliquee(
  categories: readonly { color: string }[],
): PresetPaletteCategorielle | null {
  if (!categories.length) return null
  return PRESETS_PALETTES_CATEGORIELLES.find((preset) =>
    preset.colors.length > 0 && categories.every((categorie, index) =>
      categorie.color.toLowerCase() === preset.colors[index % preset.colors.length]!.toLowerCase()),
  ) ?? null
}

/**
 * Les couleurs par catégorie d'un ensemble catégoriel appliqué : la i-e
 * catégorie prend la i-e couleur de l'ensemble, en cyclant. Une seule règle
 * d'écriture, partagée par le dialogue Présentation et les variantes rapides
 * de la boîte à outils (#1614) — `{ scale: null, categories }` à l'émission.
 */
export function categoriesPourPalette(
  categories: readonly { key: string }[],
  preset: PresetPaletteCategorielle,
): Record<string, string> {
  const categoriesColors: Record<string, string> = {}
  categories.forEach((categorie, index) => {
    categoriesColors[categorie.key] = preset.colors[index % preset.colors.length]!
  })
  return categoriesColors
}

/** L'ensemble catégoriel par défaut d'une figure neuve : Pale10 alterné. */
const ID_PALETTE_CATEGORIELLE_DEFAUT = 'pale10-alterne'

/** L'ensemble catégoriel par défaut, objet complet. */
export function paletteCategorielleParDefaut(): PresetPaletteCategorielle {
  return PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === ID_PALETTE_CATEGORIELLE_DEFAUT)
    ?? PRESETS_PALETTES_CATEGORIELLES[0]!
}
