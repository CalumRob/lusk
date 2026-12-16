import type { FigureMark } from './types'
import { persistanceNuage } from './nuage/persistance'
import { persistanceBarres } from './barres/persistance'
import { persistanceCourbe } from './courbe/persistance'

/** Contexte de validation partagé, fourni par document.ts pour éviter un cycle. */
export interface ContexteValidationFigure {
  isRecord(value: unknown): value is Record<string, unknown>
  hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean
  isFigureCell(value: unknown): boolean
  isTerritoryBinding(value: unknown): boolean
  isFigureAlpha(value: unknown): boolean
  validateFiltreSpec(value: unknown, path: string): string | null
  validateRepereObject(value: unknown, path: string): string | null
  validateReperesObject(value: unknown, path: string): string | null
}

/**
 * Facette de persistance d'une marque (ADR-0058 décision 5) : valide et
 * normalise la part de spec propre à la marque. Les contrôles indépendants de
 * la marque (encodages, display, texts, alignments, colours, filtre) restent
 * partagés dans document.ts.
 */
export interface DescripteurPersistanceMarque {
  readonly mark: FigureMark
  /**
   * Valide les contraintes propres à la marque (présence/absence de part,
   * compatibilité avec les encodages, repères top-level vs part, forme de la
   * part). Retourne un chemin d'erreur (relatif à la figure, ex. "figure.bars")
   * ou null.
   */
  validerSpec(
    value: Record<string, unknown>,
    encodings: Record<string, unknown>,
    ctx: ContexteValidationFigure,
  ): string | null
  /**
   * Normalise/migre la spec brute à la lecture. Retourne la spec (même objet
   * si rien ne change).
   */
  normaliserSpec(spec: Record<string, unknown>): Record<string, unknown>
}

/**
 * Défaut pour les marques sans facette (area, arc, cell, number, map) :
 * comportement nuage-like identique à l'existant (pas de part bars/courbe,
 * repères top-level autorisés).
 */
const PERSISTANCE_DEFAUT: DescripteurPersistanceMarque = {
  mark: 'point' as FigureMark,
  validerSpec(value, _encodings, ctx) {
    if (value.bars !== undefined) return 'figure.bars'
    if (value.courbe !== undefined) return 'figure.courbe'
    if (value.reperes !== undefined) {
      const err = ctx.validateReperesObject(value.reperes, 'figure.reperes')
      if (err) return err
    }
    return null
  },
  normaliserSpec(spec) {
    return spec
  },
}

/** Registre des facettes de persistance, clé = mark. */
export const REGISTRE_PERSISTANCE_MARQUES: Partial<Record<FigureMark, DescripteurPersistanceMarque>> = {
  point: persistanceNuage,
  bar: persistanceBarres,
  line: persistanceCourbe,
}

/** Facette de persistance d'une marque, ou undefined si la marque n'en a pas. */
export function descripteurPersistanceOptionnel(mark: FigureMark): DescripteurPersistanceMarque | undefined {
  return REGISTRE_PERSISTANCE_MARQUES[mark]
}

/** Facette de persistance d'une marque ; erreur si absente. Réservé aux contrôles d'enregistrement/contrat. */
export function descripteurPersistance(mark: FigureMark): DescripteurPersistanceMarque {
  const d = descripteurPersistanceOptionnel(mark)
  if (!d) throw new Error(`Aucun descripteur de persistance pour la marque « ${mark} ».`)
  return d
}

/** Facette de persistance pour la validation : la facette de la marque, ou le défaut (comportement identique). */
export function descripteurPersistancePourValidation(mark: FigureMark): DescripteurPersistanceMarque {
  return descripteurPersistanceOptionnel(mark) ?? PERSISTANCE_DEFAUT
}

/**
 * Normalise/migre la spec à la lecture via les facettes enregistrées.
 * Toutes les facettes sont appliquées (pas seulement celle du mark) pour
 * préserver la normalisation des parts présentes même sur une spec invalide,
 * comme avant.
 */
export function normaliserSpecFigure(spec: Record<string, unknown>): Record<string, unknown> {
  let courant = spec
  for (const facet of Object.values(REGISTRE_PERSISTANCE_MARQUES)) {
    if (!facet) continue
    courant = facet.normaliserSpec(courant)
  }
  return courant
}
