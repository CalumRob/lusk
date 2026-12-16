/**
 * Présentation partagée du rang directionnel (#1505).
 *
 * La loi (`comparaison/loi.ts`) produit le rang de compétition du groupe
 * (1 = valeur la plus haute, ex æquo comptés). La direction « plus est mieux »
 * ou « moins est mieux » est de la présentation : ce helper l'applique une
 * seule fois, à partir du classement de la loi, sans jamais reclasser les
 * valeurs. Les surfaces qui affichent un rang directionnel consomment ce
 * helper plutôt que de recalculer un ordinal.
 */
import type { RessourceLue } from '@/donnees'
import type { DirectionRang } from '@/methodes/indicateurs'
import type { ComparisonRank } from '@/fiche/content/territoryFacts'
import { rangsLigne } from './loi'

/**
 * Le rang orienté de la position focale dans un groupe, lu par la loi.
 *
 * `groupe` porte les positions de la référence ; la position focale peut ne
 * pas en faire partie (sélection explicite). La taille et les ex æquo restent
 * ceux du groupe : le focal ajouté au classement de la loi n'est retiré que de
 * la population affichée.
 */
export function rangOrienteDeLigne(
  ressource: RessourceLue,
  ligneIndex: number,
  groupe: readonly number[],
  focalPos: number,
  direction: DirectionRang,
): ComparisonRank | null {
  const focalDansGroupe = groupe.includes(focalPos)
  const positions = focalDansGroupe ? [...groupe] : [...groupe, focalPos]
  const classement = rangsLigne(ressource, ligneIndex, positions)
  const index = positions.indexOf(focalPos)
  const rang = classement.rangs[index]
  if (!rang || rang.position === null || rang.exAequo === null) return null
  const taille = classement.eligibles - (focalDansGroupe ? 0 : 1)
  if (taille < 1) return null
  const exAequo = rang.exAequo - (focalDansGroupe ? 0 : 1)
  // Le classement de la loi inclut le focal s'il est ajouté : inversion par
  // l'effectif du groupe moins ceux strictement supérieurs et égaux.
  const position = direction === 'plus-est-mieux'
    ? rang.position
    : classement.eligibles - rang.position - rang.exAequo + 2
  return {
    position,
    size: taille,
    ties: exAequo > 1 ? exAequo : null,
  }
}
