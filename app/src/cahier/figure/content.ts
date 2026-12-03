/**
 * La copie stable des Figures du Cahier (#1272).
 *
 * Les intitulés d'interface, les raisons d'absence et les libellés de niveau
 * appartiennent à cette couche de contenu ; la grammaire ne fait que composer
 * les faits qu'on lui donne. Aucun intitulé producteur n'est recopié ici.
 */

import type { FigureLevel } from './types'

/** Le libellé pluriel d'un niveau, pour la légende d'une Figure. */
export const PLURIELS_NIVEAUX: Record<FigureLevel, string> = {
  commune: 'Communes',
  epci: 'EPCI',
  departement: 'Départements',
  region: 'Régions',
}

export const FIGURE_TITRE_VIDE = 'Figure'

/** Les raisons d'une valeur non tracée, quand la cohorte ne porte pas de Statut. */
export const FIGURE_REASON_NOT_ACQUIRED = 'Cellule non acquise.'
export const FIGURE_REASON_PUBLICATION = 'Publication indisponible.'
export const FIGURE_REASON_SHAPE = 'Forme de cohorte non prise en charge.'
export const FIGURE_REASON_MISSING_ROW = 'Absence de donnée.'
export const FIGURE_REASON_ABSENT = 'Valeur absente.'

export const FIGURE_AUCUN_POINT_TEXT = 'Aucun territoire ne porte les deux valeurs.'
export const FIGURE_SANS_UNITE_TEXT = 'sans unité'
export const FIGURE_MARQUE_NON_RENDUE_TEXT = 'Cette marque n’est pas encore rendue.'

/** Le libellé de chaque marque, pour le constructeur. */
export const FIGURE_MARQUES_LABELS = {
  point: 'Point',
  bar: 'Barres',
  line: 'Ligne',
  area: 'Aire',
  arc: 'Arc',
  cell: 'Cellule',
  number: 'Nombre',
  map: 'Carte',
} as const

/** Le libellé de chaque encodage demandé par un Préréglage. */
export const FIGURE_ENCODING_LABELS = {
  x: 'Axe des abscisses',
  y: 'Axe des ordonnées',
  size: 'Taille',
  colour: 'Couleur',
} as const

export const FIGURE_CELLULE_INVALIDE_NIVEAU_TEXT =
  'Cette cellule n’est pas publiée à ce niveau : elle a été retirée.'

/** La description accessible du nuage, sans valeur métier. */
export function figurePlotLabel(nombrePoints: number, titre: string): string {
  const points = nombrePoints === 1 ? '1 point' : `${nombrePoints} points`
  return `${titre} — ${points}. Flèches gauche et droite pour examiner les points ; Échap pour fermer le détail.`
}

/** Le constructeur et ses éléments partagés. */
export const FIGURE_PREREGLAGES_LABEL = 'Préréglages'
export const FIGURE_GRAMMAIRE_LABEL = 'Grammaire de la figure'
export const FIGURE_OUVRIR_GRAMMAIRE_LABEL = 'Ouvrir la grammaire'
export const FIGURE_RETOUR_PREREGLAGES_LABEL = 'Revenir aux préréglages'
export const FIGURE_NIVEAU_LABEL = 'Territoires'
export const FIGURE_MARQUE_LABEL = 'Marque'
export const FIGURE_X_LABEL = 'Axe des abscisses'
export const FIGURE_Y_LABEL = 'Axe des ordonnées'
export const FIGURE_CHERCHER_CELLULE_LABEL = 'Chercher une cellule'
export const FIGURE_AUCUNE_CELLULE_TEXT = 'Aucune cellule pour cette recherche.'
export const FIGURE_CELLULE_CHOISIE_LABEL = 'Cellule choisie'
export const FIGURE_AUTRE_CELLULE_LABEL = 'Autre cellule'
export const FIGURE_AJOUTER_LA_FIGURE_LABEL = 'Ajouter la figure'
export const FIGURE_RECHERCHE_INDISPONIBLE_TEXT =
  'Les variables publiées sont indisponibles : la figure ne peut pas être ajoutée.'
export const FIGURE_REFERENCE_INDISPONIBLE_TEXT =
  'La référence des territoires est indisponible : les figures ne peuvent pas être tracées.'
export const FIGURE_VALEURS_INDISPONIBLES_TEXT =
  'Les valeurs publiées sont indisponibles : les figures ne peuvent pas être tracées.'
export const FIGURE_RETENTER_LABEL = 'Réessayer'
export const FIGURE_CHARGEMENT_TEXT = 'Chargement des variables publiées…'

export const FIGURE_TITRE_LABEL = 'Titre de la figure'
export const FIGURE_TITRES_AXES_LABEL = 'Titres des axes'
export const FIGURE_LEGENDE_LABEL = 'Légende'
export const FIGURE_SOURCES_LABEL = 'Sources de la figure'
export const FIGURE_ELEMENT_TITRE_LABEL = 'Titre'
export const FIGURE_ELEMENT_AXES_LABEL = 'Titres d’axes'
export const FIGURE_REGLAGES_LABEL = 'Réglages de la figure'
export const FIGURE_REGLAGES_BOUTON_LABEL = 'Réglages'
export const FIGURE_REINITIALISER_TITRE_LABEL = 'Réinitialiser le titre'
export const FIGURE_REINITIALISER_AXE_LABEL = 'Réinitialiser'
export const FIGURE_REINITIALISER_AXES_LABEL = 'Réinitialiser les titres d’axes'
export const FIGURE_MODIFIER_AXES_LABEL = 'Modifier les titres d’axes'
export const FIGURE_RETIRER_LABEL = 'Retirer la figure'
export const FIGURE_AFFICHER_LABEL = 'Afficher'
export const FIGURE_MASQUER_LABEL = 'Masquer'
export const FIGURE_SOURCES_CHARGEMENT_TEXT = 'Chargement des sources…'

/** La ligne de Sources sous la figure et la page Sources du Cahier. */
export const FIGURE_SANS_SOURCE_TEXT = 'Aucune source pour cette figure.'
export const FIGURE_SOURCES_PAGE_VIDE_TEXT = 'Les sources apparaîtront dès qu’une figure sera ajoutée.'

/** Le compte des territoires non tracés, toujours nommé. */
export function figureNonTraceesLabel(count: number): string {
  return count === 1 ? '1 territoire non tracé' : `${count} territoires non tracés`
}

export const FIGURE_NON_TRACEES_TITRE = 'Territoires non tracés'

/** Le titre d'axe éditable, nommé pour les technologies d'assistance. */
export function figureTitreAxeLabel(axe: 'x' | 'y'): string {
  return axe === 'x' ? 'Titre de l’axe des abscisses' : 'Titre de l’axe des ordonnées'
}
