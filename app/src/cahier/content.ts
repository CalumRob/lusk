/**
 * Copie éditoriale stable du Cahier (#1271).
 *
 * Les libellés de présentation appartiennent à la couche contenu/config, pas
 * au modèle ni à la vue. La première Page et « Ajouter une page » emploient le
 * même titre par défaut : une seule constante, jamais deux valeurs divergentes.
 */

export const DEFAULT_CAHIER_TITLE = 'Cahier sans titre'
export const DEFAULT_PAGE_TITLE = 'Page sans titre'

/** The one label of the Cahier sommaire, Atelier and production alike. */
export const SOMMAIRE_LABEL = 'Sommaire'

/**
 * Les figures ne sont pas encore offertes (#1272). Ce seul drapeau commande
 * la présence de « Ajouter une figure » et la mention de l'état vide : #1272
 * le passe à true et rien d'autre ne bouge.
 */
export const CAHIER_FIGURES_ENABLED = false

/** L'état vide dit exactement ce que cette tranche permet. */
export const EMPTY_PAGE_TEXT = CAHIER_FIGURES_ENABLED
  ? 'Cette page est vide : ajoutez un texte ou une figure.'
  : 'Cette page est vide : ajoutez un texte.'

/** La confirmation de suppression d'une Page, nommée par son titre. */
export function titreSuppressionPage(titre: string): string {
  return `Supprimer la page « ${titre} » ?`
}

/** Le compte de Blocs seulement quand il y en a. */
export function detailSuppressionPage(nombreBlocs: number): string | null {
  if (nombreBlocs <= 0) return null
  return nombreBlocs === 1
    ? 'Cette page contient 1 bloc.'
    : `Cette page contient ${nombreBlocs} blocs.`
}

/** La confirmation de suppression d'un Cahier de l'appareil. */
export function titreSuppressionCahier(titre: string): string {
  return `Supprimer le cahier « ${titre} » ?`
}

export function detailSuppressionCahier(nombrePages: number): string {
  return nombrePages === 1
    ? 'Ce cahier contient 1 page.'
    : `Ce cahier contient ${nombrePages} pages.`
}

export const SUPPRIMER_LABEL = 'Supprimer'
export const ANNULER_LABEL = 'Annuler'
