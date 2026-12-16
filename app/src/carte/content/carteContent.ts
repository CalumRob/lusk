/**
 * Contenu lecteur et valeurs par défaut de la carte v2 (#1506, #1366 Q7).
 *
 * La carte n'a plus de thème : ses valeurs par défaut (ressource initiale,
 * niveau, clés de coordonnées préférées, ancrage de la rampe de couleur) sont
 * de la présentation stable, possédée par l'application. Les libellés des
 * ressources, axes et clés viennent de la table unique (`contenu/libellesV2`) ;
 * les sources, du descripteur (formatées par le formateur de l'Atelier).
 */

import { ANCRE_MARQUE } from '@/couleurs/atomes'
import type { CelluleStatus } from '@/payload/celluleStatus'
import type { NiveauMasque } from '@/geo/types'

/** L'ancrage sobre de la rampe choroplèthe quand la carte n'a plus de thème. */
export const CARTE_ANCRAGE_COULEUR: string = ANCRE_MARQUE

export interface DefautsCarte {
  /** La ressource ouverte au premier rendu (identifiant catalogue, jamais affiché). */
  readonly ressource: string
  /** Le niveau de carte demandé au premier rendu s'il est publié. */
  readonly niveau: NiveauMasque
  /** Clés de coordonnées préférées par nom d'axe, quand elles existent. */
  readonly preferencesCoordonnees: Readonly<Record<string, string>>
}

export const CARTE_DEFAUTS: DefautsCarte = Object.freeze({
  ressource: 'part_passoires',
  niveau: 'communes',
  preferencesCoordonnees: Object.freeze({
    typequ: 'D265',
    horizon: '10',
    mode: 'walk',
    statistique: 'decile5',
    annee: '2023',
  }),
})

export const CARTE_TEXTES = {
  titrePanneau: 'Carte',
  panneauDonnee: 'Donnée',
  libelleRessource: 'Ressource',
  panneauCoordonnees: 'Coordonnées',
  panneauNiveau: 'Niveau',
  niveauNonPublie: (noms: string): string => `Niveau non publié pour cette donnée : ${noms}.`,
  zonageNonDisponible:
    'Les aires d’attraction des villes, unités urbaines et bassins de vie ne sont pas publiés ; niveaux de zonage non disponibles.',
  panneauFocal: 'Territoire sélectionné',
  focalVide: 'Recherchez un territoire ou cliquez-le sur la carte.',
  rang: 'Rang',
  source: 'Source',
  chargementCarte: 'Chargement de la carte…',
  chargementValeurs: 'Chargement des valeurs…',
  erreurDonnees: 'Impossible de charger les données de la carte.',
  erreurValeurs: 'Impossible de charger les valeurs de cette donnée.',
  reessayer: 'Réessayer',
  fondIndisponible: 'Fond de carte indisponible.',
  fondDetail: 'La géométrie des territoires n’est pas encore publiée.',
  voirFiche: 'Voir la fiche',
  legendeTitreParDefaut: 'Légende',
  legendeSansValeur: 'Aucune valeur publiée à ce niveau.',
} as const

/** Libellé court d'un Statut de Cellule sans valeur (survol, puce). */
export const LIBELLES_STATUTS_COURTS: Readonly<Record<CelluleStatus, string>> = Object.freeze({
  measured: '',
  suppressed: 'Valeur masquée',
  not_available: 'Non disponible',
  unsupported: 'Non pris en charge',
  not_published: 'Non publié',
})
