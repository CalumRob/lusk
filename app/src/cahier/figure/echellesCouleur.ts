/**
 * Les préréglages d'échelle de couleur d'une Figure (#1336) : l'unique module
 * où vivent les teintes nommées. La barre de la boîte à outils, la légende de
 * la Figure et le remplissage des points lisent tous les mêmes couleurs par
 * `couleursEchelle` / `couleursCategorielle` : une seule source, jamais deux
 * valeurs divergentes.
 *
 * Les rampes numériques suivent les rôles éditoriaux (tokens.css §2) : clair
 * (wash) → teinte pleine (strong) pour une séquentielle ; corail partagé →
 * neutre au zéro → teinte du thème pour une divergente (ADR-0019). Les palettes
 * catégorielles viennent de `palettesCouleurs.ts` quand un groupe les déclare.
 */

import { GROUPES_COULEURS_PREDEFINIES } from '../palettesCouleurs'
import { ANCRAGES_THEMES, COULEUR_CORAL, COULEUR_NEUTRE_ZERO, rolesRampesTheme } from '@/carte/couleurs'
import type { FigureColourScale, FigureColourScaleKind } from './types'

export interface PresetEchelleCouleur {
  id: string
  label: string
  kind: FigureColourScaleKind
  /** 2 teintes (séquentielle) ou 3 (divergente : bas, milieu, haut). */
  colors: readonly string[]
}

/** Le préréglage des teintes libres, écrites par l'auteur. */
export const PRESET_PERSONNALISE = 'personnalise'

/** La rampe d'un thème : ses rôles lavis → fort, les mêmes que les jetons. */
function rampeTheme(ancre: string): [string, string] {
  const { wash, strong } = rolesRampesTheme(ancre)
  return [wash, strong]
}

/** Le pôle négatif de toute rampe divergente (corail, ADR-0019), au rôle fort. */
const POLE_CORAL = rolesRampesTheme(COULEUR_CORAL).strong

/**
 * Les rampes séquentielles : le lavis puis la teinte forte des ancrages de
 * thème, comme les jetons de `tokens.css` (aucune teinte écrite ici).
 */
export const PRESETS_ECHELLES_SEQUENTIELLES: readonly PresetEchelleCouleur[] = [
  { id: 'terracotta', label: 'Terracotta', kind: 'sequentielle', colors: rampeTheme(ANCRAGES_THEMES.habitat) },
  { id: 'indigo', label: 'Indigo', kind: 'sequentielle', colors: rampeTheme(ANCRAGES_THEMES.demographie) },
  { id: 'vert-bleu', label: 'Vert-bleu', kind: 'sequentielle', colors: rampeTheme(ANCRAGES_THEMES.mobilite) },
  { id: 'ambre', label: 'Ambre', kind: 'sequentielle', colors: rampeTheme(ANCRAGES_THEMES.economie) },
]

/** Les rampes divergentes : corail (bas), neutre au milieu, teinte (haut). */
export const PRESETS_ECHELLES_DIVERGENTES: readonly PresetEchelleCouleur[] = [
  { id: 'corail-indigo', label: 'Corail ↔ Indigo', kind: 'divergente', colors: [POLE_CORAL, COULEUR_NEUTRE_ZERO, rampeTheme(ANCRAGES_THEMES.demographie)[1]] },
  { id: 'corail-terracotta', label: 'Corail ↔ Terracotta', kind: 'divergente', colors: [POLE_CORAL, COULEUR_NEUTRE_ZERO, rampeTheme(ANCRAGES_THEMES.habitat)[1]] },
  { id: 'corail-vert-bleu', label: 'Corail ↔ Vert-bleu', kind: 'divergente', colors: [POLE_CORAL, COULEUR_NEUTRE_ZERO, rampeTheme(ANCRAGES_THEMES.mobilite)[1]] },
]

export const PRESETS_ECHELLES: readonly PresetEchelleCouleur[] = [
  ...PRESETS_ECHELLES_SEQUENTIELLES,
  ...PRESETS_ECHELLES_DIVERGENTES,
]

export interface PresetPaletteCategorielle {
  id: string
  label: string
  colors: readonly string[]
}

function groupeCouleurs(id: string): string[] {
  return GROUPES_COULEURS_PREDEFINIES.find((groupe) => groupe.id === id)?.couleurs.map((c) => c.value) ?? []
}

/** Les palettes catégorielles : elles nomment des teintes déjà possédées. */
export const PRESETS_PALETTES_CATEGORIELLES: readonly PresetPaletteCategorielle[] = [
  { id: 'themes', label: 'Accents des thèmes', colors: groupeCouleurs('themes') },
  { id: 'mobilite', label: 'Mobilité (modes)', colors: groupeCouleurs('modes-mobilite') },
  { id: 'figure', label: 'Palettes de figure', colors: groupeCouleurs('figure') },
  {
    id: 'lusk',
    label: 'Lusk',
    colors: ['#57726f', '#b36a5e', '#6aa0a0', '#c2a13d', '#7a6a9a', '#5f8f6a'],
  },
].filter((preset) => preset.colors.length > 0)

/** Les identifiants admis par le schéma fermé du document. */
export const IDS_PRESETS_ECHELLES: readonly string[] = [PRESET_PERSONNALISE, ...PRESETS_ECHELLES.map((p) => p.id)]

/** Le nombre de classes offert par le sélecteur segmenté (défaut : 5). */
export const CLASSES_ECHELLE = [4, 5, 6] as const

/** L'échelle affichée quand l'auteur n'en a pas encore choisi une. */
export const ECHELLE_COULEUR_DEFAUT: FigureColourScale = {
  preset: 'terracotta',
  mode: 'classes',
  classes: 5,
}

export function presetEchelle(id: string | undefined): PresetEchelleCouleur | undefined {
  return PRESETS_ECHELLES.find((preset) => preset.id === id)
}

/** Le type d'une échelle : un préréglage le porte, un personnalisé le tient de ses 3 couleurs. */
export function typeEchelle(scale: FigureColourScale): FigureColourScaleKind {
  return typeEchelleDepuisPreset(scale.preset, scale.colors)
}

export function estDivergente(scale: FigureColourScale): boolean {
  return typeEchelle(scale) === 'divergente'
}

/** Le type d'une échelle depuis son seul préréglage (schéma du document) : l'unique règle. */
export function typeEchelleDepuisPreset(preset: string, colors?: readonly unknown[]): FigureColourScaleKind {
  const p = presetEchelle(preset)
  if (p) return p.kind
  return (colors?.length ?? 0) >= 3 ? 'divergente' : 'sequentielle'
}

/** Les 2 (ou 3) teintes de l'échelle, préréglage ou personnalisées. */
export function couleursEchelle(scale: FigureColourScale): readonly string[] {
  const preset = presetEchelle(scale.preset)
  if (preset) return preset.colors
  if (scale.colors?.length) return scale.colors
  return PRESETS_ECHELLES_SEQUENTIELLES[0]!.colors
}

/** Une échelle complète : les défauts comblent ce que le document ne porte pas. */
export function echelleEffective(scale: FigureColourScale | null | undefined): FigureColourScale {
  const base = scale ?? ECHELLE_COULEUR_DEFAUT
  return {
    ...base,
    preset: base.preset || ECHELLE_COULEUR_DEFAUT.preset,
    mode: base.mode ?? ECHELLE_COULEUR_DEFAUT.mode,
    classes: ((CLASSES_ECHELLE as readonly number[]).includes(base.classes) ? base.classes : ECHELLE_COULEUR_DEFAUT.classes) as FigureColourScale['classes'],
  }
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

/** Un préréglage choisi : ses couleurs, et le milieu seulement pour une divergente. */
export function echelleDepuisPreset(preset: PresetEchelleCouleur, base?: FigureColourScale | null): FigureColourScale {
  const previous = base ?? ECHELLE_COULEUR_DEFAUT
  return {
    preset: preset.id,
    mode: previous.mode,
    classes: previous.classes,
    ...(preset.kind === 'divergente' ? { center: previous.center ?? { kind: 'milieu' } } : {}),
  }
}

/** Une échelle personnalisée : 2 couleurs (séquentielle) ou 3 (divergente). */
export function echellePersonnalisee(colors: readonly string[], base?: FigureColourScale | null): FigureColourScale {
  const previous = base ?? ECHELLE_COULEUR_DEFAUT
  const divergente = colors.length >= 3
  return {
    preset: PRESET_PERSONNALISE,
    mode: previous.mode,
    classes: previous.classes,
    colors: [...colors],
    ...(divergente ? { center: previous.center ?? { kind: 'milieu' } } : {}),
  }
}

/** Les teintes du milieu d'une échelle personnalisée, pour le sélecteur partagé. */
export function teintesPersonnalisees(scale: FigureColourScale): string[] {
  const colors = couleursEchelle(scale)
  return estDivergente(scale) ? [colors[0]!, colors[1]!, colors[2]!] : [colors[0]!, colors[1]!]
}
