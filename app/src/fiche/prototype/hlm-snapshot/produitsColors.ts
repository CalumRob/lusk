/**
 * THROWAWAY #1039 — one documented place for the six product-group inks.
 * Every ink is an existing design token; no literal hex, no new palette. The
 * ramp uses these as product distinction; the Cahier mint is reserved for the
 * Groupe comparé, so no product takes it.
 */
import type { HabitatProduitKey } from '@/fiche/content/habitatParcSocialProduits'

export const PRODUIT_COLORS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'var(--theme-habitat-strong)',          // PLAI — dark end of the Habitat ramp
  hlm_avant_1977: 'var(--editorial-margin)',    // HLM avant 1977 (conventionné: HBM, HLM/O, PLR, ILM, ILN…) — editorial red margin
  plus_pla_ordinaire: 'var(--theme-mobilite)',  // PLUS & PLA ordinaire — Mobilité teal anchor
  pls: 'var(--theme-demographie)',              // PLS — Démographie indigo anchor
  pli: 'var(--theme-programmes)',               // PLI — Programmes anchor
  autres: 'var(--editorial-muted)',             // residual group — neutral muted ink
}

export const STOCK_LINE_COLOR = 'var(--ink, var(--editorial-ink))'
