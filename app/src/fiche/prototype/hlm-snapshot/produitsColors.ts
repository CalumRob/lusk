/**
 * THROWAWAY #1039 — one documented place for the seven product-group inks.
 * Every ink is an existing design token; no literal hex, no new palette, no
 * status/alert role. The Habitat ramp carries the two social cores, the shared
 * theme anchors separate the later products, and the editorial margin marks
 * the historic park while muted carries the residual group.
 */
import type { HabitatProduitKey } from '@/fiche/content/habitatParcSocialProduits'

export const PRODUIT_COLORS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'var(--theme-habitat-strong)',           // modern PLAI — dark end of the Habitat ramp
  tres_social: 'var(--theme-habitat)',           // PLA-I / PLA-LM / PLATS before 2008
  plus_pla_ordinaire: 'var(--cahier-comparison-mint)', // PLUS + PLA ordinaire — shared Cahier mint
  pls: 'var(--theme-mobilite)',                  // PLS — Mobilité teal anchor
  pli: 'var(--theme-demographie)',               // PLI — Démographie indigo anchor
  hlm_historiques: 'var(--editorial-margin)',    // HLM/O, HBM, pre-1977 — editorial red margin
  autres: 'var(--editorial-muted)',              // residual group — neutral muted ink
}

export const STOCK_LINE_COLOR = 'var(--ink, var(--editorial-ink))'
