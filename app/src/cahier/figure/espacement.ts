/**
 * L'Espacement d'une Figure (#1613) : la densité unique (Compact / Normal /
 * Aéré) des écarts internes — entre titre, sous-titre, dessin, titres d'axes,
 * légende, sources et noms de groupe, et dans les blocs (entrées de légende,
 * échelle de couleur, anneaux).
 *
 * Le réglage vit dans `spec.spacing` (présentation par Figure, #1605) ; sa
 * résolution est la loi unique lue par Modifier, l'Aperçu et l'aperçu du
 * dialogue Présentation. Les rendus posent la densité résolue en attribut
 * `data-espacement` sur le nœud de Figure ; la table des écarts, exprimée en
 * jetons `--space-*`, vit une seule fois dans `atelier/cahierDoc.css` (variables
 * `--figure-gap-*`) — aucun pixel littéral ici, aucun réglage par écart.
 *
 * Le respir du dessin (round 2) : les marges entre blocs ne peuvent pas
 * descendre sous zéro, donc Compact ne pouvait pas « coller » davantage —
 * la même loi ajoute sa part à la hauteur du dessin lui-même (les unités
 * viewBox partagées de `CAHIER_SCATTER_HEIGHTS`, lues par toutes les
 * marques) : Compact resserre le tracé, Aéré l'élargit, Normal ne bouge
 * pas d'une unité. Une seule table, appliquée par les facettes de rendu.
 *
 * Module pur : aucun Vue, aucun Tiptap, aucune I/O.
 */
import type { CahierFigureSpec, CahierFigureSpecResolu, FigureSpacing } from './types'
import { ESPACEMENT_FIGURE_DEFAUT, FIGURE_SPACINGS } from './types'

/** Une densité d'espacement est-elle une valeur fermée connue ? */
export function espacementValide(valeur: unknown): valeur is FigureSpacing {
  return typeof valeur === 'string' && (FIGURE_SPACINGS as readonly string[]).includes(valeur)
}

/**
 * La densité résolue d'une Figure : celle de sa spec, retombée sur le défaut
 * partagé (Normal) quand elle est absente ou illisible — les Figures
 * enregistrées avant #1613 rendent avec les jetons Normal d'aujourd'hui
 * (round 3 excepté pour l'écart étiquettes → légende, voir `margeBasse.ts`).
 */
export function resoudreEspacementFigure(
  spec: CahierFigureSpec | CahierFigureSpecResolu | null | undefined,
): FigureSpacing {
  return espacementValide(spec?.spacing) ? spec.spacing : ESPACEMENT_FIGURE_DEFAUT
}

/**
 * L'écart de hauteur du dessin porté par la densité, en unités viewBox (les
 * mêmes que `CAHIER_SCATTER_HEIGHTS`) : Compact resserre le tracé, Aéré
 * l'élargit, Normal — et toute valeur illisible — ne change rien.
 */
export function ecartHauteurDessinFigure(espacement: unknown): number {
  if (espacement === 'compact') return -24
  if (espacement === 'aere') return 24
  return 0
}

/** Écrit la densité d'espacement dans la spec (l'opération nommée vit dans `operations`). */
export function definirEspacementFigure(
  spec: CahierFigureSpec,
  espacement: FigureSpacing,
): CahierFigureSpec {
  if (!espacementValide(espacement)) return spec
  return { ...spec, spacing: espacement }
}

/**
 * Valide la forme fermée de `spec.spacing` (#1613). Retourne le chemin
 * d'erreur relatif à la figure (`spacing`), ou null.
 */
export function espacementInvalidPath(value: unknown): string | null {
  if (value === undefined) return null
  return espacementValide(value) ? null : 'spacing'
}
