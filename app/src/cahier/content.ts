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
export const FIGURE_SOURCES_METADONNEES_INDISPONIBLES_TEXT = 'Les sources déclarées de ce cahier ne sont pas disponibles.'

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
 * Les figures sont offertes depuis #1272 : « Ajouter une figure » ouvre les
 * Préréglages, et l'état vide les nomme. Le drapeau reste le seul commutateur.
 */
export const CAHIER_FIGURES_ENABLED = true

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

/* ------------------------------------- Rangées, colonnes et Blocs (#1273) */

/** Les commandes de composition d'une Page : Rangées, colonnes, Blocs. */
export const AJOUTER_RANGEE_LABEL = 'Ajouter une rangée'
export const MONTER_RANGEE_LABEL = 'Monter la rangée'
export const DESCENDRE_RANGEE_LABEL = 'Descendre la rangée'
export const ENCADRER_RANGEE_LABEL = 'Encadrer la rangée'
export const RETIRER_ENCADRE_LABEL = 'Retirer l’encadré de la rangée'
export const CENTRER_RANGEE_LABEL = 'Centrer la rangée'
export const ALIGNER_HAUT_RANGEE_LABEL = 'Aligner la rangée en haut'
export const INVERSER_COLONNES_LABEL = 'Inverser les colonnes'
export const AJOUTER_COLONNE_LABEL = 'Ajouter une colonne'
export const REPARTITION_LABEL = 'Répartition des colonnes'
export const RETIRER_RANGEE_LABEL = 'Retirer la rangée'
export const MONTER_BLOC_LABEL = 'Monter le bloc'
export const DESCENDRE_BLOC_LABEL = 'Descendre le bloc'
export const PLACER_A_COTE_LABEL = 'Placer le bloc dans une colonne à côté'
export const MENU_RANGEE_LABEL = 'Commandes de la rangée'
export const TROIS_COLONNES_MAX_TEXT = 'Une rangée porte trois colonnes au plus.'
export const AUCUNE_COLONNE_TEXT = 'Aucune colonne voisine dans cette direction.'
export const AUCUNE_RANGEE_TEXT = 'Aucune rangée voisine dans cette direction.'

export type NomDeplacement = 'Bloc' | 'Rangée' | 'Page'

/**
 * Le cadre d'une position de déplacement. Un Bloc se situe dans sa colonne et
 * sa Rangée ; l'annonce et le nom de la poignée lisent exactement le même
 * cadre, jamais l'un le rang global et l'autre le rang local.
 */
export interface PositionDeplacement {
  nom: NomDeplacement
  position: number
  total: number
  colonne?: { position: number; total: number }
  rangee?: { position: number; total: number }
}

function positionSansNom(position: PositionDeplacement): string {
  const morceaux = [`${position.position} sur ${position.total}`]
  if (position.colonne) {
    morceaux.push(`colonne ${position.colonne.position} sur ${position.colonne.total}`)
  }
  if (position.rangee) {
    morceaux.push(`rangée ${position.rangee.position} sur ${position.rangee.total}`)
  }
  return morceaux.join(', ')
}

/** « Bloc 2 sur 3, colonne 1 sur 2, rangée 3 sur 4 ». */
export function libellePositionDeplacement(position: PositionDeplacement): string {
  return `${position.nom} ${positionSansNom(position)}`
}

/**
 * L'unique nom accessible d'une poignée de déplacement, Bloc ou Rangée : il
 * reprend le cadre exact de l'annonce, puis le geste et les flèches.
 */
export function poigneeDeplacementLabel(position: PositionDeplacement): string {
  const article = position.nom === 'Bloc' ? 'le bloc' : position.nom === 'Rangée' ? 'la rangée' : 'la page'
  const clavier = position.nom === 'Bloc'
    ? 'flèches haut et bas dans la colonne, gauche et droite entre colonnes, Alt+haut et bas entre rangées'
    : 'flèches haut et bas'
  return `Déplacer ${article} — ${libellePositionDeplacement(position)}. Glisser, ou ${clavier}.`
}

/** L'annonce d'un déplacement réussi, dans le même cadre que la poignée. */
export function annonceDeplacement(position: PositionDeplacement): string {
  const accord = position.nom === 'Bloc' ? 'déplacé' : 'déplacée'
  return `${position.nom} ${accord} : ${positionSansNom(position)}`
}

/** L'annonce d'un déplacement impossible à une extrémité ; pour un Bloc,
 * la limite est sa colonne. */
export function annonceExtremite(position: PositionDeplacement, premiere: boolean): string {
  const ou = position.colonne ? ' dans sa colonne' : ''
  return `${position.nom} déjà en ${premiere ? 'première' : 'dernière'} position${ou}`
}

/** Les commandes d'une Rangée, nommées avec sa position. */
export function monterRangeeLabel(position: number): string {
  return `${MONTER_RANGEE_LABEL} (${position})`
}

export function descendreRangeeLabel(position: number): string {
  return `${DESCENDRE_RANGEE_LABEL} (${position})`
}

export function menuRangeeLabel(position: number): string {
  return `${MENU_RANGEE_LABEL} (${position})`
}

/** La part de chaque colonne, en pourcentage, pour le choix de répartition. */
export function libelleRepartition(poids: readonly number[]): string {
  const total = poids.reduce((somme, part) => somme + part, 0)
  return poids.map((part) => `${Math.round((part / total) * 100)} %`).join(' · ')
}

/* -------------------------------------------------------------- Format */

/** Le Format de rendu : Web aujourd'hui, A4 et Diapositives à venir. */
export const FORMAT_LABEL = 'Format'
export const FORMAT_BIENTOT_LABEL = 'bientôt'

export interface ChoixFormat {
  id: 'web' | 'a4' | 'diapositives'
  label: string
  disponible: boolean
}

export const FORMATS: readonly ChoixFormat[] = [
  { id: 'web', label: 'Web', disponible: true },
  { id: 'a4', label: 'A4', disponible: false },
  { id: 'diapositives', label: 'Diapositives', disponible: false },
]

