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

/* ------------------------------------------------------- Atelier (#1285) */

/** Le code du fil d'Ariane de l'Atelier : l'éditeur. « Accueil » est un
 *  libellé du site, porté par l'en-tête partagé (`components/enTeteContent`). */
export const ATELIER_LABEL = 'Atelier'

/** Les deux commandes du bandeau, sous le titre du Cahier. */
export const PARTAGER_LABEL = 'Partager'
export const LIEN_COPIE_LABEL = 'Lien copié'
export const MES_CAHIERS_LABEL = 'Mes cahiers'
export const MES_CAHIERS_VIDE_TEXT = 'Aucun cahier sur cet appareil pour l’instant.'

/** Les libellés d'édition du Cahier et de ses Pages. */
export const TITRE_CAHIER_LABEL = 'Titre du cahier'
export const TITRE_PAGE_LABEL = 'Titre de la page'

/** Les commandes du sommaire, seul gestionnaire des Pages. */
export const AJOUTER_PAGE_LABEL = 'Ajouter une page'
export const MONTER_PAGE_LABEL = 'Monter la page'
export const DESCENDRE_PAGE_LABEL = 'Descendre la page'
export const RETIRER_PAGE_LABEL = 'Retirer la page'
export const SOURCES_LABEL = 'Sources'
export const NOUVEAU_CAHIER_LABEL = 'Nouveau cahier'
export const NAVIGATION_PAGES_LABEL = 'Navigation entre les pages'

/** Les commandes d'insertion d'une Page. */
export const AJOUTER_TEXTE_LABEL = 'Ajouter un texte'
export const AJOUTER_FIGURE_LABEL = 'Ajouter une figure'

/** L'état vide de la partie Sources. */
export const SOURCES_VIDE_TEXT = 'Les sources apparaîtront ici dès qu’une figure sera ajoutée.'

/** Nommer la Page visée rend chaque commande utilisable hors contexte visuel. */
export function monterPageLabel(titre: string): string {
  return `${MONTER_PAGE_LABEL} « ${titre} »`
}

export function descendrePageLabel(titre: string): string {
  return `${DESCENDRE_PAGE_LABEL} « ${titre} »`
}

export function retirerPageLabel(titre: string): string {
  return `${RETIRER_PAGE_LABEL} « ${titre} »`
}

/** La commande de suppression d'un Cahier de « Mes cahiers », nommée. */
export function supprimerCahierLabel(titre: string): string {
  return `Supprimer ${titre}`
}

/** Les deux extrémités d'une Page, nommées par le titre qu'elles ouvrent. */
export function pagePrecedenteLabel(titre: string): string {
  return `Page précédente : ${titre}`
}

export function pageSuivanteLabel(titre: string): string {
  return `Page suivante : ${titre}`
}

/** Le libellé discret au-dessus du titre, sur chaque lien de navigation de Page. */
export const PAGE_PRECEDENTE_LABEL = 'Page précédente'
export const PAGE_SUIVANTE_LABEL = 'Page suivante'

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
