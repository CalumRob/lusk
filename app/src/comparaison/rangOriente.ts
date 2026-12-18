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
import type { DirectionRang } from '@/methodes/indicateurs'
import type { ComparisonRank } from '@/fiche/content/territoryFacts'
import { rangMembre, rangsLigne, type ClassementGroupe, type Groupe, type RangMembre, type ValeursAlignees } from './loi'

/**
 * Oriente le rang d'un focal dans un classement de la loi : la direction
 * « plus est mieux » / « moins est mieux » est de la présentation. Le focal
 * peut ne pas faire partie du groupe (sélection explicite) : sa position reste
 * comptée dans le classement de la loi mais est retirée de la taille et des
 * ex æquo affichés.
 */
export function orienterRang(
  classement: ClassementGroupe,
  indexFocal: number,
  focalDansGroupe: boolean,
  direction: DirectionRang,
): ComparisonRank | null {
  const rang = classement.rangs[indexFocal]
  if (!rang) return null
  return orienterRangUnique(rang, classement.eligibles, focalDansGroupe, direction)
}

function orienterRangUnique(
  rang: RangMembre,
  eligibles: number,
  focalDansGroupe: boolean,
  direction: DirectionRang,
): ComparisonRank | null {
  if (rang.position === null || rang.exAequo === null) return null
  const taille = eligibles - (focalDansGroupe ? 0 : 1)
  if (taille < 1) return null
  const exAequo = rang.exAequo - (focalDansGroupe ? 0 : 1)
  const position = direction === 'plus-est-mieux'
    ? rang.position
    : eligibles - rang.position - rang.exAequo + 2
  return {
    position,
    size: taille,
    ties: exAequo > 1 ? exAequo : null,
  }
}

/** Le rang d'un focal dans un groupe de positions d'une ligne (loi + direction). */
export function rangOrienteDeLigne(
  ressource: Parameters<typeof rangsLigne>[0],
  ligneIndex: number,
  groupe: readonly number[],
  focalPos: number,
  direction: DirectionRang,
): ComparisonRank | null {
  const focalDansGroupe = groupe.includes(focalPos)
  const positions = focalDansGroupe ? [...groupe] : [...groupe, focalPos]
  const classement = rangsLigne(ressource, ligneIndex, positions)
  return orienterRang(classement, positions.indexOf(focalPos), focalDansGroupe, direction)
}

/** Le rang d'un focal dans un groupe de valeurs déjà alignées (même loi `rangs`). */
export function rangOrienteDeValeurs(
  valeurs: ValeursAlignees,
  positions: readonly number[],
  indexFocal: number,
  direction: DirectionRang = 'plus-est-mieux',
): ComparisonRank | null {
  const focalDansGroupe = positions.includes(indexFocal)
  const classees: Groupe = focalDansGroupe ? positions : [...positions, indexFocal]
  const rang = rangMembre(valeurs, classees, indexFocal)
  if (!rang) return null
  return orienterRangUnique({ position: rang.position, exAequo: rang.exAequo }, rang.eligibles, focalDansGroupe, direction)
}
