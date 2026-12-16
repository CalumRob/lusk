/**
 * Affichage lecteur des faits de la carte v2 : nombres déjà à l'échelle
 * (la loi applique l'échelle de l'unité une seule fois), statuts et rangs.
 * Aucun identifiant technique n'entre dans un texte lecteur.
 */

import { celluleStatusReason, type CelluleStatus } from '@/payload/celluleStatus'
import { formatServedRank } from '@/fiche/figureGrammaire'
import { LIBELLES_STATUTS_COURTS } from './content/carteContent'
import type { RangCarte } from './donneesCarte'

const FORMATEUR_NOMBRE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

/** Un nombre déjà à l'échelle de l'unité, en français. */
export function formaterValeurCarte(valeur: number): string {
  return FORMATEUR_NOMBRE.format(valeur)
}

/** « 12,4 % » ou « 1 234 hab. » ; la chaîne reste sobre sans unité vide. */
export function texteValeurCarte(valeur: number | null, unite: string): string {
  if (valeur === null || !Number.isFinite(valeur)) return ''
  const nombre = formaterValeurCarte(valeur)
  const suffixe = unite.trim()
  return suffixe ? `${nombre} ${suffixe}` : nombre
}

/** La raison lecteur d'un statut sans valeur (source unique, `celluleStatus.ts`). */
export function texteStatutCarte(statut: CelluleStatus): string {
  return celluleStatusReason(statut) ?? ''
}

/** Libellé court d'un statut sans valeur (survol). */
export function texteStatutCourtCarte(statut: CelluleStatus): string {
  return LIBELLES_STATUTS_COURTS[statut]
}

/**
 * Le rang de compétition de la loi (1 = valeur la plus haute, ex æquo) mis à
 * la forme unique de l'application (`formatServedRank`) ; null si le rang
 * n'est pas affichable (moins de deux territoires classés).
 */
export function texteRangCarte(rang: RangCarte | null): string | null {
  if (!rang) return null
  return formatServedRank({ position: rang.position, size: rang.taille, ties: rang.exAequo })
}
