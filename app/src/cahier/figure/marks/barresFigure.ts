/**
 * La lecture d'un dessin de barres (#1369) : le modèle de la grammaire →
 * catégories, séries alignées et domaine de valeurs. Fonction pure, testée
 * depuis ses entrées ; le composant ne fait que dessiner ce résultat.
 *
 * Aucun fait n'est recalculé ici : une valeur vient du point composé (déjà
 * passé par l'affichage producteur), une absence reste un trou aligné, jamais
 * un zéro. L'échelle 0–100 % n'est qu'un cadrage de présentation demandé par
 * l'auteur (option « piste »), pas une nouvelle mesure.
 */

import type { FigureBars, FigureBarOrientation, FigureBarSeries } from '../types'
import type { FigureCategory, FigureModel } from '../grammar'

/** Une série de barres : un encodage lié, ses valeurs alignées aux catégories. */
export interface BarreSerie {
  key: 'y' | 'x'
  label: string
  unit: string | null
  /** Une valeur par catégorie ; null = non tracée à cette catégorie. */
  values: readonly (number | null)[]
}

export interface BarresLecture {
  categories: readonly FigureCategory[]
  series: readonly BarreSerie[]
  minimum: number
  maximum: number
  ticks: readonly number[]
  orientation: FigureBarOrientation
  seriesMode: FigureBarSeries
  track: boolean
  reference: number | null
}

/** Le pas « rond » d'un axe de valeurs (1, 2, 2,5, 5 ou 10 × une puissance de dix). */
export function pasRond(rough: number): number {
  if (!(rough > 0)) return 1
  const exponent = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10]
    .map((multiple) => multiple * exponent)
    .find((step) => step >= rough) ?? 10 * exponent
}

function valeursFinies(values: readonly (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null && Number.isFinite(value))
}

/** Les catégories d'un dessin : les étapes déclarées, ou un territoire par point. */
export function categoriesBarres(model: FigureModel): FigureCategory[] {
  if (model.categories) return [...model.categories]
  return model.points.map((point) => ({ key: point.key, label: point.territory.nom }))
}

/**
 * Le domaine des valeurs, zéro compris : les valeurs tracées, ou leur somme
 * par catégorie quand les séries sont empilées (le sommet de la pile est la
 * plus haute barre). La piste 0–100 % fixe le domaine entier.
 */
export function domaineBarres(
  series: readonly BarreSerie[],
  categoriesCount: number,
  track: boolean,
  seriesMode: FigureBarSeries,
): { minimum: number; maximum: number } {
  const valeurs: number[] = []
  if (seriesMode === 'empilees') {
    for (let index = 0; index < categoriesCount; index += 1) {
      let positifs = 0
      let negatifs = 0
      for (const serie of series) {
        const value = serie.values[index]
        if (value === null || value === undefined || !Number.isFinite(value)) continue
        if (value >= 0) positifs += value
        else negatifs += value
      }
      valeurs.push(positifs, negatifs)
    }
  } else {
    for (const serie of series) valeurs.push(...valeursFinies(serie.values))
  }
  // La piste cadre 0–100 %, sans jamais rogner une valeur qui la dépasse.
  if (track) return { minimum: Math.min(0, ...valeurs), maximum: Math.max(100, ...valeurs) }
  const bas = Math.min(0, ...valeurs)
  const haut = Math.max(0, ...valeurs)
  if (haut === bas) return { minimum: bas, maximum: bas + 1 }
  return { minimum: bas, maximum: haut }
}

/** Des graduations rondes entre le minimum et le maximum, bornes comprises. */
export function ticksBarres(minimum: number, maximum: number, count = 4): number[] {
  const step = pasRond((maximum - minimum) / Math.max(1, count))
  const ticks: number[] = []
  for (let value = Math.ceil(minimum / step) * step; value <= maximum + step / 1000; value += step) {
    ticks.push(Number(value.toFixed(10)))
  }
  return ticks
}

/** La lecture complète d'un dessin de barres depuis le modèle composé. */
export function lireBarres(model: FigureModel, bars: FigureBars | undefined): BarresLecture {
  const categories = categoriesBarres(model)
  const byKey = new Map(model.points.map((point) => [point.key, point]))
  const series: BarreSerie[] = []
  for (const encoding of ['y', 'x'] as const) {
    const axe = model.axes[encoding]
    if (!axe) continue
    series.push({
      key: encoding,
      label: axe.title,
      unit: axe.unit,
      values: categories.map((category) => {
        const point = byKey.get(category.key)
        if (!point) return null
        return encoding === 'y' ? point.y : point.x
      }),
    })
  }
  const orientation = bars?.orientation ?? 'verticale'
  const seriesMode = bars?.series ?? 'groupees'
  const track = bars?.track === true
  const { minimum, maximum } = domaineBarres(series, categories.length, track, seriesMode)
  const reference = typeof bars?.reference === 'number' && Number.isFinite(bars.reference)
    ? bars.reference
    : null
  return {
    categories,
    series,
    minimum,
    maximum,
    ticks: ticksBarres(minimum, maximum),
    orientation,
    seriesMode,
    track,
    reference,
  }
}
