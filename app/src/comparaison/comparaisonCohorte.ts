/**
 * La comparaison partagée au-dessus des cohortes acquises (#1366, #1505).
 *
 * Une figure ne recalcule jamais sa référence de groupe ni son rang : les
 * Cellules acquises (`AdmittedCohort`) portent déjà la valeur et le statut que
 * la loi a produits ; cette fonction applique la loi une seule fois
 * (`statistiqueCohortes` — moyenne poolée, Combinaison déclarée, raccourci du
 * niveau officiel, éligibilité) puis oriente le rang par la présentation.
 * Aucune surface (fiche, cahier, carte) ne réécrit ces boucles.
 */
import type { GenreNombre, Reference } from '@/donnees'
import type { AdmittedCohort, CohortSource } from '@/cellules/types'
import type { CelluleStatus } from '@/payload/celluleStatus'
import type { DirectionRang } from '@/methodes/indicateurs'
import type { ComparisonRank } from '@/fiche/content/territoryFacts'
import {
  aValeur,
  statistiqueCohortes,
  type CombinaisonValeur,
  type CohorteAlignee,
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

const valeursAligneesMemoisees = new WeakMap<AdmittedCohort['values'], ValeursAlignees>()

function valeursAlignees(cohorte: AdmittedCohort): ValeursAlignees {
  const existantes = valeursAligneesMemoisees.get(cohorte.values)
  if (existantes) return existantes
  const alignees: ValeursAlignees = {
    valeurs: cohorte.values.map((value) => (aValeur(value.status, value.value) ? value.value : null)),
    statuts: cohorte.values.map((value) => value.status),
  }
  valeursAligneesMemoisees.set(cohorte.values, alignees)
  return alignees
}

function cohorteAlignee(cohorte: AdmittedCohort): CohorteAlignee {
  return {
    level: cohorte.level,
    values: cohorte.values,
    ...(cohorte.echelle !== undefined ? { echelle: cohorte.echelle } : {}),
  }
}

/**
 * Valeur propre du focal, statistique du groupe (selon la loi et le
 * raccourci officiel) et rang orienté par la direction de présentation.
 */
export function comparerCohorte(entree: EntreeComparaisonCohorte): ResultatComparaisonCohorte {
  const { cohorte, reference, groupe, focal } = entree
  const direction = entree.direction ?? 'plus-est-mieux'
  const indexFocal = cohorte.values.findIndex((value) => value.type === focal.type && value.territory === focal.id)
  const valeurFocale = indexFocal >= 0 ? cohorte.values[indexFocal]! : null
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

  const resultatLoi = statistiqueCohortes(
    { ...cohorteAlignee(cohorte), kind },
    (entree.cohortesOfficielles ?? [])
      .filter((candidate) => candidate.availability.status === 'available')
      .map(cohorteAlignee),
    reference,
    groupe,
  )
  const statistique: StatistiqueComparee = {
    kind,
    valeur: resultatLoi.valeur,
    eligibles: resultatLoi.eligibles,
    membresEligibles: resultatLoi.membresEligibles,
    officiel: resultatLoi.officiel,
    genre: resultatLoi.genre,
  }
  const rang = indexFocal >= 0 && focalLu.value !== null
    ? rangOrienteDeValeurs(valeursAlignees(cohorte), resultatLoi.indicesGroupe, indexFocal, direction)
    : null
  return { focal: focalLu, statistique, rang }
}
