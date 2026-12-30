/**
 * Registre des attributs de référence utilisables en Couleur (#1369 r17).
 *
 * Un seul endroit déclare les attributs de la référence territoriale porteurs
 * d'une couleur catégorielle : clé, libellé (content), niveaux applicables et
 * résolution par territoire. La disponibilité est pilotée par les données —
 * un attribut n'est offert que si la référence chargée le porte réellement
 * pour le niveau de la figure, jamais sur la seule liste des niveaux.
 */

import {
  FIGURE_REFERENCE_CLASSE_DENSITE_LABEL, FIGURE_REFERENCE_DEPARTEMENT_LABEL, FIGURE_REFERENCE_EPCI_LABEL,
  FIGURE_REFERENCE_LITTORAL_LABEL, FIGURE_REFERENCE_LITTORALE_LABEL, FIGURE_REFERENCE_NON_LITTORALE_LABEL,
  FIGURE_REFERENCE_RELATIF_CLASSE_DENSITE_LABEL, FIGURE_REFERENCE_RELATIF_DEPARTEMENT_LABEL,
  FIGURE_REFERENCE_RELATIF_EPCI_LABEL, FIGURE_REFERENCE_RELATIF_LITTORAL_LABEL,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import type { FigureLevel } from './types'

/**
 * Le sentinelle relatif stocké dans les `valeurs` d'une condition « dans » de
 * référence (#1463) : « la catégorie du territoire du Cahier ». `@territoire`
 * ne peut collisionner avec aucune clé de catégorie réelle (codes INSEE,
 * classes de densité, `C`/`NC`) — et le validateur refuse tout autre `@…`,
 * ainsi que ce sentinelle hors condition de référence.
 */
export const VALEUR_RELATIVE_TERRITOIRE = '@territoire'

export interface CategorieReference {
  /** Clé de catégorie : celle des couleurs personnalisées, jamais affichée brute. */
  key: string
  label: string
}

interface AttributReference {
  key: string
  label: string
  /** Niveaux où l'attribut peut exister ; la donnée décide ensuite. */
  niveaux: readonly FigureLevel[]
  resolve(territoire: Territoire, parId: ReadonlyMap<string, Territoire>): CategorieReference | null
  /** Ordre des catégories présentes ; défaut : ordre d'apparition dans la référence. */
  trierCles?: (cles: readonly string[]) => string[]
  /** Verbalisation du filtre : les catégories seules, sans répéter ce nom (« Littorale », jamais « Littoral : Littorale »). */
  categoriesSeules?: boolean
  /** Le libellé de l'entrée relative du filtre (#1463) : « Même EPCI que le territoire » — par attribut, jamais un squelette générique. */
  libelleRelatif: string
}

/** La clé d'identité d'un territoire dans la référence (`type:identifiant`) — l'unique formatage de cette clé. */
export const parTypeEtId = (type: string, id: string) => `${type}:${id}`

/** La référence indexée par type et identifiant, pour les libellés résolus (EPCI, département). */
export function indexReference(reference: readonly Territoire[]): Map<string, Territoire> {
  return new Map(reference.map((t) => [parTypeEtId(t.type, t.territoire), t]))
}

export const ATTRIBUTS_REFERENCE: readonly AttributReference[] = [
  {
    key: 'classe-densite',
    label: FIGURE_REFERENCE_CLASSE_DENSITE_LABEL,
    libelleRelatif: FIGURE_REFERENCE_RELATIF_CLASSE_DENSITE_LABEL,
    niveaux: ['commune'],
    resolve(territoire) {
      const code = territoire.classe_densite_code
      const libelle = territoire.classe_densite_libelle_public ?? territoire.classe_densite_libelle_insee
      if (!code || !libelle) return null
      return { key: code, label: libelle }
    },
    // Ordre du producteur : codes numériques croissants.
    trierCles: (cles) => [...cles].sort((a, b) => Number(a) - Number(b)),
  },
  {
    key: 'littoral',
    label: FIGURE_REFERENCE_LITTORAL_LABEL,
    libelleRelatif: FIGURE_REFERENCE_RELATIF_LITTORAL_LABEL,
    categoriesSeules: true,
    niveaux: ['commune'],
    resolve(territoire) {
      if (territoire.littoral_code === 'C') return { key: 'C', label: FIGURE_REFERENCE_LITTORALE_LABEL }
      if (territoire.littoral_code === 'NC') return { key: 'NC', label: FIGURE_REFERENCE_NON_LITTORALE_LABEL }
      return null
    },
    trierCles: (cles) => ['C', 'NC'].filter((k) => cles.includes(k)),
  },
  {
    key: 'epci',
    label: FIGURE_REFERENCE_EPCI_LABEL,
    libelleRelatif: FIGURE_REFERENCE_RELATIF_EPCI_LABEL,
    niveaux: ['commune'],
    resolve(territoire, parId) {
      if (!territoire.epci) return null
      const epci = parId.get(parTypeEtId('epci', territoire.epci))
      if (!epci) return null
      return { key: territoire.epci, label: epci.nom }
    },
  },
  {
    key: 'departement',
    label: FIGURE_REFERENCE_DEPARTEMENT_LABEL,
    libelleRelatif: FIGURE_REFERENCE_RELATIF_DEPARTEMENT_LABEL,
    niveaux: ['commune', 'epci'],
    resolve(territoire, parId) {
      if (!territoire.departement) return null
      const departement = parId.get(parTypeEtId('departement', territoire.departement))
      if (!departement) return null
      return { key: territoire.departement, label: departement.nom }
    },
  },
]

export function attributReference(key: string): AttributReference | undefined {
  return ATTRIBUTS_REFERENCE.find((a) => a.key === key)
}

/** Les attributs réellement offerts pour un niveau : applicables ET portés par la donnée. */
function attributDisponiblePourNiveau(
  attribut: AttributReference,
  parId: Map<string, Territoire>,
  reference: readonly Territoire[],
  niveau: FigureLevel,
): boolean {
  return attribut.niveaux.includes(niveau)
    && reference.some((t) => t.type === niveau && attribut.resolve(t, parId) !== null)
}

/** Les attributs reellement offerts pour un niveau : applicables ET portes par la donnee. */
export function attributsDisponibles(reference: readonly Territoire[], niveau: FigureLevel): AttributReference[] {
  const parId = indexReference(reference)
  return ATTRIBUTS_REFERENCE.filter((attribut) => attributDisponiblePourNiveau(attribut, parId, reference, niveau))
}

/** Vrai quand l'attribut est reellement porte par la reference (au moins un niveau declare). */
export function attributPorteParReference(attribut: AttributReference, reference: readonly Territoire[]): boolean {
  const parId = indexReference(reference)
  return attribut.niveaux.some((niveau) =>
    reference.some((t) => t.type === niveau && attribut.resolve(t, parId) !== null))
}

/** Vrai quand l'attribut est reellement porte pour au moins un des niveaux (union). */
export function attributDisponiblePourNiveaux(
  attribut: AttributReference,
  reference: readonly Territoire[],
  niveaux: readonly FigureLevel[],
): boolean {
  const parId = indexReference(reference)
  return niveaux.some((niveau) => attributDisponiblePourNiveau(attribut, parId, reference, niveau))
}

/**
 * Les catégories présentes pour un attribut, dans l'ordre déclaré (ordre du
 * producteur pour la densité, apparition dans la référence sinon).
 */
export function categoriesReference(
  attribut: AttributReference,
  reference: readonly Territoire[],
  niveau: FigureLevel,
): CategorieReference[] {
  const parId = indexReference(reference)
  const parCle = new Map<string, CategorieReference>()
  for (const territoire of reference) {
    if (territoire.type !== niveau) continue
    const resolue = attribut.resolve(territoire, parId)
    if (resolue && !parCle.has(resolue.key)) parCle.set(resolue.key, resolue)
  }
  const cles = attribut.trierCles ? attribut.trierCles([...parCle.keys()]) : [...parCle.keys()]
  return cles.map((cle) => parCle.get(cle)!).filter(Boolean)
}
