/**
 * La comparaison partagée au-dessus des cohortes acquises (#1366, #1505).
 *
 * Une figure ne recalcule jamais sa référence de groupe ni son rang : les
 * Cellules acquises (`AdmittedCohort`) portent déjà la valeur et le statut que
 * la loi a produits ; cette fonction applique la loi une seule fois — moyenne
 * poolée, Combinaison déclarée, raccourci du niveau officiel — puis oriente le
 * rang par la présentation. Aucune surface (fiche, cahier, carte) ne réécrit
 * ces boucles.
 */
import type { GenreNombre, Reference } from '@/donnees'
import type { AdmittedCohort, CohortSource } from '@/cellules/types'
import type { CelluleStatus } from '@/payload/celluleStatus'
import type { DirectionRang } from '@/methodes/indicateurs'
import type { ComparisonRank } from '@/fiche/content/territoryFacts'
import {
  aValeur,
  combinerValeurs,
  genreDeCombinaison,
  moyennePoolee,
  positionOfficielleDuGroupe,
  type CombinaisonValeur,
  type Groupe,
  type ValeursAlignees,
} from './loi'
import { rangOrienteDeValeurs } from './rangOriente'

export type KindStatistiqueCohorte = 'moyenne_poolee' | CombinaisonValeur

/** Le genre de statistique déclaré par une cohorte (composable ou Combinaison). */
export function kindStatistiqueCohorte(cohorte: AdmittedCohort): KindStatistiqueCohorte | null {
  if (cohorte.echelle !== undefined) return 'moyenne_poolee'
  return cohorte.combinaison ?? null
}

export interface EntreeComparaisonCohorte {
  /** Cohorte de niveau entier au niveau du focal (valeurs et statuts de la loi). */
  readonly cohorte: AdmittedCohort
  /** Cohortes des autres niveaux officiels, pour le raccourci EPCI/département/région. */
  readonly cohortesOfficielles?: readonly AdmittedCohort[]
  readonly reference: Reference
  /** Positions de la référence des membres du groupe comparé. */
  readonly groupe: Groupe
  readonly focal: { readonly type: string; readonly id: string }
  readonly direction?: DirectionRang
  /** Nombre minimal de membres éligibles pour publier statistique et rang (défaut 2). */
  readonly minimumEligibles?: number
}

export interface StatistiqueComparee {
  readonly kind: KindStatistiqueCohorte
  readonly valeur: number | null
  readonly eligibles: number
  readonly membresEligibles: readonly string[]
  readonly officiel: boolean
  readonly genre: GenreNombre | null
}

export interface ResultatComparaisonCohorte {
  readonly focal: {
    readonly value: number | null
    readonly status: CelluleStatus | null
    readonly sources: readonly CohortSource[]
    readonly found: boolean
  }
  readonly statistique: StatistiqueComparee | null
  readonly rang: ComparisonRank | null
}

function valeursAlignees(cohorte: AdmittedCohort): ValeursAlignees {
  return {
    valeurs: cohorte.values.map((value) => (aValeur(value.status, value.value) ? value.value : null)),
    statuts: cohorte.values.map((value) => value.status),
  }
}

/**
 * Valeur propre du focal, statistique du groupe (selon la loi et le
 * raccourci officiel) et rang orienté par la direction de présentation.
 */
export function comparerCohorte(entree: EntreeComparaisonCohorte): ResultatComparaisonCohorte {
  const { cohorte, reference, groupe, focal } = entree
  const minimum = entree.minimumEligibles ?? 2
  const direction = entree.direction ?? 'plus-est-mieux'
  const valeurFocale = cohorte.values.find((value) => value.type === focal.type && value.territory === focal.id) ?? null
  const focalLu = {
    value: valeurFocale !== null && aValeur(valeurFocale.status, valeurFocale.value) ? valeurFocale.value : null,
    status: valeurFocale?.status ?? null,
    sources: valeurFocale?.sources ?? [],
    found: valeurFocale !== null,
  }
  if (cohorte.availability.status !== 'available') {
    return { focal: focalLu, statistique: null, rang: null }
  }
  const kind = kindStatistiqueCohorte(cohorte)
  if (kind === null) {
    throw new Error(`Aucune statistique déclarée pour la cohorte ${cohorte.cell.resource}.`)
  }

  const indexParCle = new Map(cohorte.values.map((value, index) => [`${value.type}:${value.territory}`, index]))
  const indexFocal = valeurFocale === null ? -1 : (indexParCle.get(`${focal.type}:${focal.id}`) ?? -1)
  const indicesGroupe: number[] = []
  const membresEligibles: string[] = []
  for (const position of groupe) {
    const membre = reference.membres[position]
    if (!membre) {
      throw new RangeError(`Position de groupe hors référence : ${position}.`)
    }
    const index = indexParCle.get(`${membre.type}:${membre.id}`)
    if (index === undefined) continue
    indicesGroupe.push(index)
    const value = cohorte.values[index]!
    if (aValeur(value.status, value.value)) membresEligibles.push(membre.id)
  }
  const eligibles = membresEligibles.length
  const publie = eligibles >= minimum

  const positionOfficielle = positionOfficielleDuGroupe(reference, groupe)
  let officiel = false
  let genre: GenreNombre
  let valeur: number | null
  if (positionOfficielle !== null) {
    officiel = true
    const membreOfficiel = reference.membres[positionOfficielle]!
    const cohorteOfficielle = [cohorte, ...(entree.cohortesOfficielles ?? [])]
      .find((candidate) => candidate.level === membreOfficiel.type && candidate.availability.status === 'available')
    const valeurOfficielle = cohorteOfficielle?.values
      .find((value) => value.type === membreOfficiel.type && value.territory === membreOfficiel.id) ?? null
    valeur = valeurOfficielle !== null && aValeur(valeurOfficielle.status, valeurOfficielle.value)
      ? valeurOfficielle.value
      : null
    genre = 'propre'
  } else if (kind === 'moyenne_poolee') {
    const resultat = moyennePoolee(
      {
        numerateurs: cohorte.values.map((value) => value.numerateur ?? null),
        denominateurs: cohorte.values.map((value) => value.denominateur ?? null),
        statuts: cohorte.values.map((value) => value.status),
      },
      indicesGroupe,
      cohorte.echelle ?? 1,
    )
    valeur = resultat.valeur
    genre = 'groupe_exact'
  } else {
    const resultat = combinerValeurs(
      valeursAlignees(cohorte),
      indicesGroupe,
      kind,
      1,
    )
    valeur = resultat.valeur
    genre = genreDeCombinaison(kind)
  }
  if (!publie) valeur = null

  const statistique: StatistiqueComparee = {
    kind,
    valeur,
    eligibles,
    membresEligibles,
    officiel,
    genre,
  }
  const rang = publie && indexFocal >= 0 && focalLu.value !== null
    ? rangOrienteDeValeurs(valeursAlignees(cohorte), indicesGroupe, indexFocal, direction)
    : null
  return { focal: focalLu, statistique, rang }
}
