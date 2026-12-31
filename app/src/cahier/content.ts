/**
 * Copie éditoriale stable du Cahier (#1271).
 *
 * Les libellés de présentation appartiennent à la couche contenu/config, pas
 * au modèle ni à la vue. La première Page et « Ajouter une page » emploient le
 * même titre par défaut : une seule constante, jamais deux valeurs divergentes.
 * Depuis #1306, la copie des Figures vit ici aussi : un seul propriétaire pour
 * tout le texte du Cahier.
 */

import { formaterNombreFR } from '@/payload/selectors'

import type { FigureAxisFormat, FigureAxisKey, FigureAxisKind, FigureLevel } from './figure/types'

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

/* -------------------------------------------- Publication dans le dépôt (#1279) */

/** La commande du propriétaire, sur le serveur de développement seulement. */
export const ENREGISTRER_DEPOT_LABEL = 'Enregistrer dans le dépôt'
export function depotEnregistreText(identite: string): string {
  return `Enregistré dans le dépôt (identité ${identite.slice(0, 12)}…).`
}
export function depotEchecText(detail: string): string {
  return `Enregistrement dans le dépôt impossible : ${detail}`
}

/** L'ouverture d'un Cahier publié dans l'Atelier, depuis sa page publiée. */
export const OUVRIR_DANS_ATELIER_LABEL = 'Ouvrir dans l’Atelier'

/** Les échecs de lecture d'un fichier publié, selon leur raison. */
export const PUBLIE_INTROUVABLE_TEXT = 'Ce cahier publié est introuvable.'
export const PUBLIE_ILLISIBLE_TEXT = 'Ce cahier publié est illisible.'
export const PUBLIE_IDENTITE_TEXT = 'Le contenu de ce cahier ne correspond pas à son identité.'
export const CAHIER_PUBLIE_CHARGEMENT_TEXT = 'Chargement du cahier…'

/** Les libellés d'édition du Cahier et de ses Pages. */

/** Les commandes du sommaire, seul gestionnaire des Pages. */
export const AJOUTER_PAGE_LABEL = 'Ajouter une page'
const MONTER_PAGE_LABEL = 'Monter la page'
const DESCENDRE_PAGE_LABEL = 'Descendre la page'
const RETIRER_PAGE_LABEL = 'Retirer la page'
export const SOURCES_LABEL = 'Sources'
export const NOUVEAU_CAHIER_LABEL = 'Nouveau cahier'
export const NAVIGATION_PAGES_LABEL = 'Navigation entre les pages'

/** Les commandes d'insertion d'une Page. */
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

/**
 * Les deux extrémités d'une Page, nommées par le titre qu'elles ouvrent.
 * Ce nom accessible est le seul endroit qui dit le sens (#1311) : le lien
 * visible ne porte que la destination et sa flèche.
 */
export function pagePrecedenteLabel(titre: string): string {
  return `Page précédente : ${titre}`
}

export function pageSuivanteLabel(titre: string): string {
  return `Page suivante : ${titre}`
}

/**
 * Les figures sont offertes depuis #1272 : « Ajouter une figure » ouvre les
 * Préréglages, et l'état vide les nomme. Le drapeau reste le seul commutateur.
 */

/** L'état vide dit exactement ce que cette tranche permet. */

/** La confirmation de suppression d'une Page, nommée par son titre. */
export function titreSuppressionPage(titre: string): string {
  return `Supprimer la page « ${titre} » ?`
}

/** Le compte de Blocs seulement quand il y en a. */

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

/* ---------------------------------------------- Boîte à outils (#1400) */

/** Le nom de la boîte de police : jamais la valeur affichée, seulement son nom accessible. */
export const POLICE_LABEL = 'Police'
export const TAILLE_TEXTE_LABEL = 'Taille du texte'
export const INTERLIGNE_LABEL = 'Interligne'
export const INTERLIGNE_AUCUNE_LABEL = 'Aucune'

/** Une taille du texte nommée pour les technologies d'assistance (« Taille du texte : 20 »). */
export function tailleTexteLabel(px: number): string {
  return `${TAILLE_TEXTE_LABEL} : ${px}`
}

/** La valeur d'un interligne à l'écran, virgule française (« 1,5 »). */
export function interligneValeurLabel(valeur: string): string {
  return valeur.replace('.', ',')
}

/** Un interligne nommé (« Interligne : 1,5 »), virgule française à l'écran. */
export function interligneLabel(valeur: string | null): string {
  return valeur === null ? `${INTERLIGNE_LABEL} : ${INTERLIGNE_AUCUNE_LABEL}` : `${INTERLIGNE_LABEL} : ${interligneValeurLabel(valeur)}`
}


/* ---------------------------------------------------- Déplacement (Bloc/Page) */

export const MONTER_BLOC_LABEL = 'Monter le bloc'
export const DESCENDRE_BLOC_LABEL = 'Descendre le bloc'
export const PLACER_A_COTE_LABEL = 'Placer le bloc dans une colonne à côté'

export type NomDeplacement = 'Bloc' | 'Rangée' | 'Page'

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

export function libellePositionDeplacement(position: PositionDeplacement): string {
  return `${position.nom} ${positionSansNom(position)}`
}

export function poigneeDeplacementLabel(position: PositionDeplacement): string {
  const article = position.nom === 'Bloc' ? 'le bloc' : position.nom === 'Rangée' ? 'la rangée' : 'la page'
  const clavier = position.nom === 'Bloc'
    ? 'flèches haut et bas dans la colonne, gauche et droite entre colonnes, Alt+haut et bas entre rangées'
    : 'flèches haut et bas'
  return `Déplacer ${article} — ${libellePositionDeplacement(position)}. Glisser, ou ${clavier}.`
}

export function annonceDeplacement(position: PositionDeplacement): string {
  const accord = position.nom === 'Bloc' ? 'déplacé' : 'déplacée'
  return `${position.nom} ${accord} : ${positionSansNom(position)}`
}

export function annonceExtremite(position: PositionDeplacement, premiere: boolean): string {
  const ou = position.colonne ? ' dans sa colonne' : ''
  return `${position.nom} déjà en ${premiere ? 'première' : 'dernière'} position${ou}`
}

export function libelleRepartition(poids: readonly number[]): string {
  const total = poids.reduce((somme, part) => somme + part, 0)
  return poids.map((part) => `${Math.round((part / total) * 100)} %`).join(' · ')
}

/* ------------------------------------------------------------ Figures */

/** Le libellé pluriel d'un niveau, pour la légende d'une Figure. */
export const PLURIELS_NIVEAUX: Record<FigureLevel, string> = {
  commune: 'Communes',
  epci: 'EPCI',
  departement: 'Départements',
  region: 'Régions',
}

export const FIGURE_TITRE_VIDE = 'Figure'

/** Les raisons d'une valeur non tracée, quand la cohorte ne porte pas de Statut. */
export const FIGURE_REASON_NOT_ACQUIRED = 'Donnée non acquise.'
export const FIGURE_REASON_PUBLICATION = 'Publication indisponible.'
export const FIGURE_REASON_SHAPE = 'Forme de cohorte non prise en charge.'
export const FIGURE_REASON_MISSING_ROW = 'Absence de donnée.'
export const FIGURE_REASON_ABSENT = 'Valeur absente.'
/** Un filtre de population qui ne laisse aucun membre passant (#1089). */
export const FIGURE_REASON_FILTRE_AUCUN_MEMBRE = 'Aucun membre ne passe le filtre.'
/** Un agrégat filtré dont les composantes ne sont pas servies (#1089, décision propriétaire) : absent, jamais deviné. */
export const FIGURE_REASON_FILTRE_NON_CALCULABLE = 'Valeur non calculable pour un sous-ensemble filtré.'

export const FIGURE_AUCUN_POINT_TEXT = 'Aucun territoire ne porte les deux valeurs.'
export const FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT = 'Données non disponibles pour ce territoire.'
export const FIGURE_SANS_UNITE_TEXT = 'sans unité'
export const FIGURE_MARQUE_NON_RENDUE_TEXT = 'Ce type de figure n’est pas encore disponible.'

/* --------------------------------------------------- Toile partagée (Barres, Anneaux) */

/** Les actions partagées des toiles à groupes (Barres et Anneaux, #1581). */
export const FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL = 'Ajouter dans le groupe'
export const FIGURE_TOILE_EMPILER_LABEL = 'Empiler'
export const FIGURE_TOILE_DETAIL_LABEL = 'Détail'
export function figureToileDetailLabel(nom: string): string {
  return `${FIGURE_TOILE_DETAIL_LABEL} — ${nom}`
}
export const FIGURE_TERRITOIRE_PLUSIEURS_VALEURS_LABEL = 'Plusieurs valeurs'
export const FIGURE_TERRITOIRE_MIXTE_LABEL = 'Plusieurs territoires'

/* --------------------------------------------------- Barres (#1369) */

export const FIGURE_BARRES_LABEL = 'Barres'
export const FIGURE_BARRES_DESCRIPTION = 'Comparer des indicateurs de même unité : une barre par indicateur, ou une pile.'
export const FIGURE_BARRES_VIDE_TEXT = 'Aucune barre : ajoutez un indicateur.'
export const FIGURE_BARRES_AJOUTER_LABEL = 'Ajouter une barre'
export const FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL = FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL
export const FIGURE_BARRES_HORS_GROUPE_LABEL = 'Hors du groupe'
/** L'alpha d'une unité de Figure (#1489) : éclaircissement en % (0–100, absent = 100). */
export const FIGURE_TERRITOIRE_ALPHA_LABEL = 'Alpha'
/** Lecture d'une sélection aux alphas distincts : jamais une valeur pleine inventée. */
export const FIGURE_TERRITOIRE_ALPHA_PLUSIEURS_VALEURS_LABEL = 'Plusieurs valeurs'
/** Marqueur court affiché dans la saisie quand la sélection a des alphas distincts. */
export const FIGURE_TERRITOIRE_ALPHA_MIXTE_PLACEHOLDER = 'Mixte'
/** Unité affichée contre la saisie numérique d'alpha. */
export const FIGURE_TERRITOIRE_ALPHA_UNITE_LABEL = '%'
export const FIGURE_BARRES_LIBELLE_CRENEAU_LABEL = 'Libellé du créneau'
export const FIGURE_BARRES_LIBELLE_SOUS_BARRE_LABEL = 'Nom de la barre'
/** Panneau collectif de la toile : plusieurs sous-barres sélectionnées (#1453). */
export function figureBarresSelectionMultipleLabel(nombre: number): string {
  return `${nombre} barres sélectionnées`
}
/** Une sous-barre sans nom résolu, nommée par sa place — jamais par son id technique (#1488). */
export function figureBarresSousBarreLabel(position: number): string {
  return `Barre ${position}`
}
export const FIGURE_BARRES_TERRITOIRE_COLLECTIF_LABEL = 'Choisir un territoire pour les barres sélectionnées'
export const FIGURE_BARRES_TERRITOIRE_COLLECTIF_BOUTON_LABEL = 'Choisir un territoire'
/** Retirer le filtre de population du segment choisi seulement (#1488). */
export const FIGURE_BARRES_FILTRE_RETIRER_LABEL = 'Retirer le filtre'
export const FIGURE_BARRES_EMPILER_LABEL = FIGURE_TOILE_EMPILER_LABEL
export const FIGURE_BARRES_RETIRER_LABEL = 'Retirer'
export const FIGURE_BARRES_HINT_TEXT = 'Sélectionnez une barre du dessin pour régler ses indicateurs.'
/** La cible d'un prochain choix de Cellule aux Barres (aucune cible = nouveau créneau). */
export const FIGURE_BARRES_CIBLE_NOUVEAU_TEXT = "Le prochain indicateur choisi s'ajoutera au bout de l'axe."
export function figureBarresCibleGroupeLabel(nom?: string | null): string {
  return nom
    ? `Le prochain indicateur choisi s’ajoutera dans le créneau « ${nom} ».`
    : 'Le prochain indicateur choisi s’ajoutera dans le créneau choisi.'
}
export function figureBarresCibleEmpilerLabel(nom?: string | null): string {
  return nom
    ? `Le prochain indicateur choisi s’empilera sur « ${nom} ».`
    : 'Le prochain indicateur choisi s’empilera sur la barre choisie.'
}
export const FIGURE_BARRES_LIGNES_LABEL = 'Lignes'
export const FIGURE_BARRES_COLONNES_LABEL = 'Colonnes'
export const FIGURE_BARRES_TRIER_LABEL = 'Trier par valeur'
/** Tri des créneaux entre eux (#1490) : le niveau inter-groupe. */
export const FIGURE_BARRES_TRI_INTER_LABEL = 'Inter-groupe'
/** Tri des sous-barres dans chaque créneau (#1490) : le niveau intra-groupe. */
export const FIGURE_BARRES_TRI_INTRA_LABEL = 'Intra-groupe'
export const FIGURE_BARRES_TRI_MANUEL_LABEL = 'Ordre manuel'
export const FIGURE_BARRES_TRI_DESCENDANT_LABEL = 'Décroissant'
export const FIGURE_BARRES_TRI_ASCENDANT_LABEL = 'Croissant'
export const FIGURE_BARRES_REPERE_LABEL = 'Ligne de repère'
export const FIGURE_BARRES_REPERE_VALEUR_LABEL = 'Valeur'
export const FIGURE_BARRES_REPERE_LIBELLE_LABEL = 'Libellé'
export const FIGURE_REPERE_AXE_X_LABEL = 'Axe X'
export const FIGURE_REPERE_AXE_Y_LABEL = 'Axe Y'
export const FIGURE_REPERE_SOURCE_FIXE_LABEL = 'Fixe'
export const FIGURE_REPERE_SOURCE_VARIABLE_LABEL = 'Variable'
export const FIGURE_REPERE_CHOISIR_VARIABLE_LABEL = 'Choisir une variable…'
export const FIGURE_COULEUR_COORDONNEES_INCOMPLETES_LABEL = 'Choisissez une valeur pour chaque coordonnée de la couleur.'
export const FIGURE_REPERE_CHANGER_LABEL = 'Changer'
export const FIGURE_REFERENCES_LABEL = 'Références'
export const FIGURE_REFERENCE_CLASSE_DENSITE_LABEL = 'Classe de densité'
export const FIGURE_REFERENCE_LITTORAL_LABEL = 'Littoral'
export const FIGURE_REFERENCE_LITTORALE_LABEL = 'Littorale'
export const FIGURE_REFERENCE_NON_LITTORALE_LABEL = 'Non littorale'
export const FIGURE_REFERENCE_EPCI_LABEL = 'EPCI'
export const FIGURE_REFERENCE_DEPARTEMENT_LABEL = 'Département'
export const FIGURE_REFERENCE_RELATIF_CLASSE_DENSITE_LABEL = 'Même classe de densité que le territoire'
export const FIGURE_REFERENCE_RELATIF_LITTORAL_LABEL = 'Littoral comme le territoire'
export const FIGURE_REFERENCE_RELATIF_EPCI_LABEL = 'Même EPCI que le territoire'
export const FIGURE_REFERENCE_RELATIF_DEPARTEMENT_LABEL = 'Même département que le territoire'

const NOMS_NIVEAUX_REFERENCE_PLURIEL: Record<string, string> = Object.fromEntries(
  Object.entries(PLURIELS_NIVEAUX).map(([k, v]) => [k, k === 'epci' ? v : v.toLocaleLowerCase('fr-FR')]),
)

export function figureReferenceIndisponiblePourNiveauxText(niveaux: readonly string[]): string {
  const liste = niveaux.map((n) => NOMS_NIVEAUX_REFERENCE_PLURIEL[n] ?? n)
  if (liste.length === 1) return `Sans objet pour ces territoires : attribut des ${liste[0]}.`
  return `Sans objet pour ces territoires : attribut des ${liste.join(', des ')}.`
}
export const FIGURE_BARRES_ECHELLE_POURCENT_LABEL = 'Échelle 0–100 %'
export const FIGURE_BARRES_SOURCE_CELLULE_LABEL = 'Indicateur'
export const FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL = 'Territoire'
export const FIGURE_COULEUR_PAR_TERRITOIRE_LABEL = 'Par territoire'
export const FIGURE_COULEUR_PAR_INDICATEUR_LABEL = 'Par indicateur'
export const FIGURE_BARRES_LEGENDE_TITRE_VARIABLE_LABEL = 'Variable'
export const FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL = 'Territoire du Cahier'
/** Libellé d'un rattachement générateur (#1487) : source lisible + niveau membre. */
const FIGURE_TERRITOIRE_DEVELOPPE_LABEL = 'Développé'
export function figureTerritoireDeveloppeLabel(source: string, niveau: FigureLevel): string {
  return `${FIGURE_TERRITOIRE_DEVELOPPE_LABEL} — ${source} · ${PLURIELS_NIVEAUX[niveau].toLocaleLowerCase('fr-FR')}`
}
export const FIGURE_BARRES_NON_DISPONIBLE_LABEL = 'non disponible'
export const FIGURE_BARRES_TOTAL_LABEL = 'Total'
export const FIGURE_SECTION_BARRES_LABEL = 'Barres'
export const FIGURE_BARRES_ORIENTATION_LABEL = 'Orientation'
export const FIGURE_BARRES_ETIQUETTES_INCLINEES_LABEL = 'Étiquettes inclinées'
export const FIGURE_BARRES_LARGEUR_LABEL = 'Largeur des barres'
export const FIGURE_BARRES_LARGEUR_FINE_LABEL = 'Fines'
export const FIGURE_BARRES_LARGEUR_MOYENNE_LABEL = 'Moyennes'
export const FIGURE_BARRES_LARGEUR_LARGE_LABEL = 'Larges'
export const FIGURE_BARRES_MODIFIER_NOM_LABEL = 'Modifier le nom de la barre'
export const FIGURE_BARRES_NOM_AUTO_LABEL = 'Automatique'
/** Afficher ou masquer le nom de la barre choisie (#1564). */
export const FIGURE_BARRES_AFFICHER_NOM_BARRE_LABEL = 'Afficher le nom de la barre'
/** Afficher ou masquer le libellé du créneau choisi (#1564). */
export const FIGURE_BARRES_AFFICHER_LIBELLE_CRENEAU_LABEL = 'Afficher le libellé du créneau'
export const FIGURE_BARRES_SANS_UNITE_LABEL = 'Sans unité'
export function figureUniteDifferenteLabel(unite: string): string {
  return `Unité différente : cette figure affiche « ${unite} ».`
}
/** Sans unité déclarée, refusée par une figure qui affiche une unité (#1369). */
export function figureSansUniteLabel(unite: string): string {
  return `Sans unité : cette figure affiche « ${unite} ».`
}
/** Une unité déclarée, refusée par une figure sans unité (#1369). */
export function figureUniteDifferenteSansUniteLabel(): string {
  return "Unité différente : cette figure n'a pas d'unité."
}
/** Le verrou d'unité d'un anneau seul (#1581) : le message nomme l'anneau, pas la figure. */
export function figureUniteDifferenteAnneauLabel(unite: string): string {
  return `Unité différente : cet anneau affiche « ${unite} ».`
}
export function figureSansUniteAnneauLabel(unite: string): string {
  return `Sans unité : cet anneau affiche « ${unite} ».`
}
export function figureUniteDifferenteSansUniteAnneauLabel(): string {
  return "Unité différente : cet anneau n'a pas d'unité."
}

/* --------------------------------------------------- Anneau (#1575) */

export const FIGURE_ANNEAU_LABEL = 'Anneaux'
export const FIGURE_ANNEAU_DESCRIPTION = 'Comparer des parts en anneaux : des groupes côte à côte, des anneaux concentriques dans chaque groupe.'
export const FIGURE_ANNEAU_VIDE_TEXT = 'Aucun anneau : ajoutez un indicateur.'
export const FIGURE_ANNEAU_TOUR_NUL_TEXT = 'Cercle complet nul : l’anneau ne peut pas être dessiné.'
export function figureValeurIndisponibleLabel(raison?: string | null): string {
  return `${FIGURE_BARRES_NON_DISPONIBLE_LABEL}${raison ? ` : ${raison}` : ''}`
}
export function figureLegendeNonDisponibleLabel(label: string): string {
  return `${label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})`
}
export function figurePourcentageLabel(texte: string): string {
  return `${texte} %`
}
export function figureDonutPartAriaLabel(anneau: string, part: string, partDuTour: string): string {
  return `${anneau} — ${part} : ${partDuTour}`
}
export function figureTerritoireAriaLabel(libelle: string): string {
  return `Territoire : ${libelle}`
}
export function figureTerritoireCahierLabel(nom?: string | null): string {
  return `${FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL}${nom ? ` (${nom})` : ''}`
}
export function figureTerritoireListePartsLabel(): string {
  return 'Parts de la figure'
}
export function figureTerritoireSelectionPartsLabel(nombre: number): string {
  return `${nombre} part${nombre > 1 ? 's' : ''} sélectionnée${nombre > 1 ? 's' : ''}`
}
export const FIGURE_ANNEAU_RETIRER_PART_LABEL = 'Retirer la part'
export const FIGURE_ANNEAU_RETIRER_ANNEAU_LABEL = 'Retirer l’anneau'
export const FIGURE_ANNEAU_HINT_TEXT = 'Sélectionnez une part du dessin pour régler son indicateur.'
export const FIGURE_ANNEAU_CIBLE_NOUVEAU_TEXT = 'Le prochain indicateur choisi créera un nouveau groupe d’anneaux.'
export function figureAnneauCibleAnneauLabel(nom?: string | null): string {
  return nom
    ? `Le prochain indicateur choisi s’ajoutera dans l’anneau « ${nom} ».`
    : 'Le prochain indicateur choisi s’ajoutera dans l’anneau choisi.'
}
export function figureAnneauCibleGroupeLabel(nom?: string | null): string {
  return nom
    ? `Le prochain indicateur choisi créera un nouvel anneau dans le groupe « ${nom} ».`
    : 'Le prochain indicateur choisi créera un nouvel anneau dans le groupe choisi.'
}
export function figureAnneauLabel(position: number): string {
  return `Anneau ${position}`
}
export function figureAnneauGroupeLabel(position: number): string {
  return `Groupe ${position}`
}
export function figureAnneauPartLabel(position: number): string {
  return `Part ${position}`
}
export function figureAnneauPartsCountLabel(nombre: number): string {
  return `${nombre} part${nombre > 1 ? 's' : ''}`
}
export function figureAnneauAnneauxCountLabel(nombre: number): string {
  return `${nombre} anneau${nombre > 1 ? 'x' : ''}`
}
export function figureAnneauAjouterPartsLabel(nombre: number): string {
  return nombre > 1 ? `Ajouter ${nombre} parts dans un nouveau groupe` : FIGURE_ANNEAU_AJOUTER_NOUVEAU_GROUPE_LABEL
}
export function figureAnneauAjouterDansGroupeLabel(nombre: number): string {
  return nombre > 1
    ? `Ajouter ${nombre} parts dans un nouvel anneau du groupe`
    : FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL
}
export function figureAnneauEmpilerPartsLabel(nombre: number): string {
  return nombre > 1 ? `Empiler ${nombre} parts` : FIGURE_TOILE_EMPILER_LABEL
}

export const FIGURE_ANNEAU_ECHELLE_LABEL = 'Échelle des anneaux'
export const FIGURE_ANNEAU_ECHELLE_CHACUN_LABEL = 'Chacun le sien'
export const FIGURE_ANNEAU_ECHELLE_COMMUN_LABEL = 'Commun'
export const FIGURE_ANNEAU_ECHELLE_COMMUN_AIDE_TEXT = 'Chaque anneau se lit contre le plus grand cercle complet.'
export const FIGURE_ANNEAU_TRI_LABEL = 'Ordre des parts'

export const FIGURE_ANNEAU_TOUR_LABEL = 'Cercle complet'
export const FIGURE_ANNEAU_TOUR_SOMME_LABEL = 'Somme des parts'
export const FIGURE_ANNEAU_TOUR_POURCENT_LABEL = '100 %'
export const FIGURE_ANNEAU_TOUR_CELLULE_LABEL = 'Total d’un indicateur'
export const FIGURE_ANNEAU_TOUR_NOMBRE_LABEL = 'Nombre'
export const FIGURE_ANNEAU_TOUR_NOMBRE_PLACEHOLDER = 'Total'
export const FIGURE_ANNEAU_TOUR_UTILISER_CHOISI_LABEL = 'Utiliser l’indicateur choisi'
export const FIGURE_ANNEAU_TOUR_SANS_INDICATEUR_TEXT = 'Aucun indicateur sélectionné : choisissez-en un dans la liste pour l’utiliser comme total.'
export const FIGURE_ANNEAU_TOUR_TERRITOIRE_LABEL = 'Territoire du total'
export const FIGURE_ANNEAU_TOUR_INDICATEUR_LABEL = 'Indicateur du total'
export const FIGURE_ANNEAU_TOUR_INDICATEUR_VIDE_LABEL = 'Choisir un indicateur…'
export const FIGURE_ANNEAU_LIBELLE_GROUPE_LABEL = 'Nom du groupe'
export const FIGURE_ANNEAU_AJOUTER_NOUVEAU_GROUPE_LABEL = 'Ajouter dans un nouveau groupe'
export const FIGURE_ANNEAU_GROUPE_PLEIN_TEXT = 'Ce groupe a déjà trois anneaux : le prochain indicateur ira dans un nouveau groupe.'
export const FIGURE_ANNEAU_AJOUT_REFUSE_TEXT = 'Ajout impossible : la cible choisie n’est plus disponible.'

export function figureAnneauDepassementLabel(somme: string, total: string): string {
  return `La somme des parts (${somme}) dépasse le total (${total})`
}
export function figureAnneauPartSansValeurLabel(part: string, raison?: string | null): string {
  return `Part sans valeur : ${part}${raison ? ` (${raison})` : ''}`
}
export function figureAnneauTotalIndisponibleLabel(total: string, raison?: string | null): string {
  return `Total indisponible : ${total}${raison ? ` (${raison})` : ''}`
}
export const FIGURE_ANNEAU_RESTE_LABEL = 'Reste'
export const FIGURE_ANNEAU_RESTE_AVEC_ABSENCE_LABEL = 'Reste (dont parts sans valeur)'
export const FIGURE_ANNEAU_PARTS_SANS_VALEUR_LABEL = 'Parts sans valeur'
export function figureAnneauPartDuTourLabel(part: string): string {
  return `${part} du cercle complet`
}
export const FIGURE_ANNEAU_LEGENDE_PARTS_LABEL = 'Parts'
export const FIGURE_ANNEAU_LEGENDE_ANNEAUX_LABEL = 'Anneaux'
export const FIGURE_ANNEAU_SECTION_LABEL = 'Anneaux'
export const FIGURE_ANNEAU_FILTRE_PART_LABEL = 'Filtre de la part'
export const FIGURE_FILTRE_ANNEAU_SANS_EFFET_TEXT = 'Ce filtre ne change pas les valeurs des anneaux.'
export const FIGURE_ANNEAU_MULTI_VALEURS_AIDE_TEXT = 'Plusieurs valeurs peuvent être choisies : chacune devient une part.'
export function figureAnneauDescriptionLabel(
  titre: string,
  nombreAnneaux: number,
  nombreParts: number,
  unite: string | null,
  toutesIndisponibles: boolean,
): string {
  const parties = [titre || FIGURE_TITRE_VIDE, figureAnneauAnneauxCountLabel(nombreAnneaux), figureAnneauPartsCountLabel(nombreParts)]
  if (unite) parties.push(`${FIGURE_UNITE_LABEL} ${unite}`)
  if (toutesIndisponibles) parties.push(FIGURE_BARRES_NON_DISPONIBLE_LABEL)
  return parties.join(' · ')
}

/* --------------------------------------------------- Courbe (#1471) */

export const FIGURE_COURBE_LABEL = 'Courbes'
export const FIGURE_COURBE_DESCRIPTION = 'Suivre des indicateurs sur une coordonnée : une ligne par série.'
export const FIGURE_COURBE_VIDE_TEXT = 'Aucune série : ajoutez un indicateur.'
export const FIGURE_COURBE_AJOUTER_LABEL = 'Ajouter une série'
/** L'action d'ajouter N séries d'un coup quand plusieurs valeurs sont choisies (#1471). */
export function figureCourbeAjouterSeriesLabel(nombre: number): string {
  return nombre > 1 ? `Ajouter ${nombre} séries` : FIGURE_COURBE_AJOUTER_LABEL
}
/** Aide du détail quand une coordonnée offre plusieurs valeurs à cocher (#1471). */
export const FIGURE_COURBE_MULTI_VALEURS_AIDE_TEXT = 'Plusieurs valeurs peuvent être choisies : chacune devient une série.'
/** Aide du détail Barres quand une coordonnée offre plusieurs valeurs à cocher (#1574). */
export const FIGURE_BARRES_MULTI_VALEURS_AIDE_TEXT = 'Plusieurs valeurs peuvent être choisies : chacune devient un segment.'
/** Le libellé du bouton d'ajout multiple de Barres : le compte précède le verbe (#1574). */
export function figureBarresAjouterSegmentsLabel(nombre: number): string {
  return nombre > 1 ? `Ajouter ${nombre} segments` : FIGURE_AJOUTER_LABEL
}
export function figureBarresEmpilerSegmentsLabel(nombre: number): string {
  return nombre > 1 ? `Empiler ${nombre} segments` : FIGURE_BARRES_EMPILER_LABEL
}
export function figureBarresAjouterDansGroupeSegmentsLabel(nombre: number): string {
  return nombre > 1 ? `Ajouter ${nombre} segments dans le groupe` : FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL
}
/** Le réglage d'affichage des marqueurs de points d'une Courbe (#1471). */
export const FIGURE_POINTS_LABEL = 'Points'
export const FIGURE_COURBE_CHANGER_CELLULE_LABEL = 'Changer l’indicateur'
export const FIGURE_COURBE_REMPLACER_LABEL = 'Remplacer l’indicateur'
export const FIGURE_COURBE_REMPLACEMENT_REFUSE_TEXT = 'Remplacer une série ne prend qu’un seul indicateur : retirez-en de la sélection ou revenez à « Ajouter une série ».'
export const FIGURE_COURBE_MONTER_LABEL = 'Monter la série'
export const FIGURE_COURBE_DESCENDRE_LABEL = 'Descendre la série'
export const FIGURE_COURBE_LIBELLE_SERIE_LABEL = 'Nom de la série'
export const FIGURE_COURBE_HINT_TEXT = 'Sélectionnez une série du dessin pour régler son indicateur.'
export const FIGURE_SECTION_COURBE_LABEL = 'Courbes'
const FIGURE_COURBE_AXE_LABEL = 'Axe des courbes'
/** La coordonnée que la courbe suit, dite par son intitulé lecteur. */
export function figureCourbeAxeLabel(libelle: string): string {
  return `${FIGURE_COURBE_AXE_LABEL} : ${libelle}`
}
/** La commande qui déclare la coordonnée libre de la première série comme axe de la Figure. */
export const FIGURE_COURBE_CHOISIR_AXE_LABEL = 'Suivre cette coordonnée'
/** Une série nommée pour les technologies d'assistance (« Série 2 »). */
export function figureCourbeSerieLabel(position: number): string {
  return `Série ${position}`
}
/** Une Cellule grisée par le verrou d'axe (#1471) : la figure suit une autre coordonnée. */
export function figureAxeDifferentLabel(axe: string): string {
  return `Axe différent : cette figure suit « ${axe} ».`
}
/** Une ressource sans aucune coordonnée déclarée n'entre pas dans une figure Courbes (#1471). */
export function figureCourbeSansCoordonneeLabel(): string {
  return 'Sans coordonnée : cet indicateur n’a aucune coordonnée à suivre.'
}
/** Une coordonnée déclarée sans aucune valeur rend la ressource inéligible (#1471). */
export function figureCourbeCoordonneeSansValeursLabel(coordonnee?: string | null): string {
  return coordonnee
    ? `Coordonnée incomplète : « ${coordonnee} » ne déclare aucune valeur.`
    : 'Coordonnée incomplète : cet indicateur n’a pas de coordonnée exploitable.'
}
/** Aide du détail quand l'axe de la Courbe n'est pas encore choisi (#1471). */
export const FIGURE_COURBE_AXE_AIDE_TEXT = 'Choisissez la coordonnée qui varie le long des courbes : elle devient l’axe de la figure.'
/** La cible d'un prochain choix de Cellule quand il créera une nouvelle série (#1471). */
export const FIGURE_COURBE_CIBLE_NOUVELLE_TEXT = 'Le prochain indicateur choisi s’ajoutera comme nouvelle série.'
/** La cible d'un prochain choix de Cellule quand il remplacera la série nommée (#1471). */
export function figureCourbeCibleRemplacementText(nom?: string | null): string {
  return nom
    ? `Le prochain indicateur choisi remplacera « ${nom} ».`
    : 'Le prochain indicateur choisi remplacera la série choisie.'
}
/** Le préfixe du libellé d'unité, partagé par les toiles (#1369, #1471). */
const FIGURE_UNITE_LABEL = 'Unité'
/** Le libellé d'unité d'une toile : « Unité : % » ou « Unité : Sans unité ». */
export function figureUniteLabel(unite: string | null | undefined): string {
  return `${FIGURE_UNITE_LABEL} : ${unite ?? FIGURE_BARRES_SANS_UNITE_LABEL}`
}
/** Le compte de séries d'une Courbe, dit pour les technologies d'assistance (#1471). */
export function figureCourbeSeriesCountLabel(nombre: number): string {
  return `${nombre} série${nombre > 1 ? 's' : ''}`
}
/** La description accessible du tracé d'une Courbe, sans valeur métier (#1471). */
export function figureCourbeDescriptionLabel(
  titre: string,
  nombreSeries: number,
  unite: string | null,
  toutesIndisponibles: boolean,
): string {
  const parties = [titre || FIGURE_TITRE_VIDE, figureCourbeSeriesCountLabel(nombreSeries)]
  if (unite) parties.push(`${FIGURE_UNITE_LABEL} ${unite}`)
  if (toutesIndisponibles) parties.push(FIGURE_BARRES_NON_DISPONIBLE_LABEL)
  return parties.join(' · ')
}

/* ------------------------------------------ Territoire(s) Barres/Courbes (#1488) */

export const FIGURE_SECTION_TERRITOIRE_LABEL = 'Territoire(s)'
export function figureTerritoireSegmentsCountLabel(nombre: number): string {
  return `${nombre} segment${nombre > 1 ? 's' : ''}`
}
export const FIGURE_TERRITOIRE_LISTE_SEGMENTS_LABEL = 'Segments de la figure'
export const FIGURE_TERRITOIRE_LISTE_SERIES_LABEL = 'Séries de la figure'
export const FIGURE_TERRITOIRE_PANNEAU_VIDE_TEXT = 'Sélectionnez un segment ou une série pour régler son territoire.'
export function figureTerritoireSelectionSegmentsLabel(nombre: number): string {
  return `${nombre} segment${nombre > 1 ? 's' : ''} sélectionné${nombre > 1 ? 's' : ''}`
}
export function figureTerritoireSelectionSeriesLabel(nombre: number): string {
  return `${nombre} série${nombre > 1 ? 's' : ''} sélectionnée${nombre > 1 ? 's' : ''}`
}
export const FIGURE_TERRITOIRE_PANNEAU_LABEL = 'Territoire des segments sélectionnés'
export const FIGURE_TERRITOIRE_CHOISIR_LABEL = 'Choisir un territoire'
export const FIGURE_TERRITOIRE_DEVELOPPER_LABEL = 'Développer'
export const FIGURE_TERRITOIRE_REPLIER_LABEL = 'Replier'
export const FIGURE_TERRITOIRE_DEVELOPPER_INDISPONIBLE_TEXT = 'Le territoire doit être au-dessus de la commune (EPCI, département ou région) pour être développé.'
export const FIGURE_TERRITOIRE_DIALOGUE_LABEL = 'Développer le territoire'
export function figureTerritoireSourceLabel(source: string): string {
  return `Territoire source : ${source}`
}
export function figureTerritoireSourcesLabel(sources: readonly string[]): string {
  return `Territoires source : ${sources.join(' · ')}`
}
export const FIGURE_TERRITOIRE_NIVEAU_LABEL = 'Niveau des membres'
export const FIGURE_TERRITOIRE_PLACEMENT_LABEL = 'Placement des membres'
export const FIGURE_TERRITOIRE_PLACEMENT_DANS_GROUPE_LABEL = 'Dans le créneau'
export const FIGURE_TERRITOIRE_PLACEMENT_NOUVEAUX_GROUPES_LABEL = 'Nouveaux créneaux'
export const FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT = 'Aucun membre ne passe le filtre effectif : la confirmation est désactivée.'
export const FIGURE_TERRITOIRE_CONFIRMER_LABEL = 'Confirmer'
/** La portée du filtre effectif d'un groupe du dialogue Développer (#1488). */
export const FIGURE_TERRITOIRE_FILTRE_FIGURE_LABEL = 'filtre de la figure'
export function figureTerritoireFiltreSegmentLabel(libelle: string): string {
  return `filtre du segment « ${libelle} »`
}
/** Un compte du dialogue Développer : source nommée, portée du filtre, compte retenu/éligible. */
export function figureTerritoireGroupeCompteLabel(source: string, porteeFiltre: string, compte: string): string {
  return `${source} — ${porteeFiltre} : ${compte}`
}
/** Le motif de blocage nommé par son groupe : source, portée du filtre et raison. */
export function figureTerritoireMotifBloqueLabel(source: string, porteeFiltre: string, motif: string): string {
  return `${source} — ${porteeFiltre} : ${motif}`
}
/** Aperçu d'une pile entière développée : répliquée par membre, comptée une seule fois. */
export function figureTerritoirePileRepliqueeLabel(libelleBarre: string, nombreBarres: number): string {
  return `La pile « ${libelleBarre} » est répliquée par membre : ${nombreBarres} barre${nombreBarres > 1 ? 's' : ''}.`
}
/** Résumé honnête d'un générateur développé : membres et absences, jamais un agrégat inventé (#1488). */
export function figureTerritoireDeveloppeResumeLabel(nombre: number, niveau: FigureLevel, sansValeur = 0): string {
  const nom = nombre === 1 ? NIVEAU_SINGULIER_LABELS[niveau] : figureFiltreNomPluriel(niveau)
  const base = `${FORMAT_COMPTE_FILTRE.format(nombre)} ${nom}`
  return sansValeur > 0 ? `${base} · ${FORMAT_COMPTE_FILTRE.format(sansValeur)} sans valeur` : base
}
/** Seuil d'avertissement non bloquant : membres dans un même créneau en placement « dans le créneau ». */
export const FIGURE_TERRITOIRE_SEUIL_MEMBRES_CRENEAU = 12
export const FIGURE_TERRITOIRE_AVERTISSEMENT_CRENEAU_TEXT = 'Plus de 12 membres dans un même créneau : choisissez « Nouveaux créneaux » pour les répartir.'
/** Seuil d'avertissement non bloquant : barres totales de la figure après l'opération. */
export const FIGURE_TERRITOIRE_SEUIL_BARRES_FIGURE = 100
export function figureTerritoireAvertissementTotalLabel(nombreBarres: number): string {
  return `La figure dépasserait ${FIGURE_TERRITOIRE_SEUIL_BARRES_FIGURE} barres (${nombreBarres}) : les barres s’affineront pour tenir dans leurs créneaux.`
}
/** Portée du filtre de population dans l'onglet Territoire(s) (#1488). */
export function figureTerritoireFiltreSegmentScopeLabel(libelle: string): string {
  return `Filtre du segment « ${libelle} »`
}
export function figureTerritoireFiltreSegmentsScopeLabel(libelles: readonly string[]): string {
  return `Filtres des segments « ${libelles.join(' », « ')} »`
}
export const FIGURE_TERRITOIRE_FILTRE_FIGURE_SCOPE_LABEL = 'Filtre de la figure'
export const FIGURE_TERRITOIRE_FILTRE_VIDE_TEXT = 'Sélectionnez un segment ou une série pour régler son filtre de population.'

/* ------------------------------------------ Filtre de population (#1089) */

export const FIGURE_SECTION_FILTRE_LABEL = 'Filtre'
/** La section Population de l'Éditeur de figure (#1663) : l'ancien onglet Filtre, renommé pour le lecteur. */
export const FIGURE_SECTION_POPULATION_LABEL = 'Population'
/**
 * Clé d'icône d'une section de l'Éditeur de figure (#1663 revue) : l'unique composant
 * d'en-tête (`dialogue/EnteteDimension.vue`) traduit la clé en icône lucide. La
 * correspondance id de section → clé vit ici, à côté des libellés de sections.
 */
export type CleIconeSection = 'type' | 'donnees' | 'population' | 'territoire' | 'couleur' | 'x' | 'y' | 'taille'
export const FIGURE_SECTION_ICONE: Readonly<Record<string, CleIconeSection>> = {
  type: 'type',
  toile: 'donnees',
  variable: 'donnees',
  x: 'x',
  y: 'y',
  size: 'taille',
  colour: 'couleur',
  filtre: 'population',
  territoire: 'territoire',
}
/** La portée éditée dans l'onglet Filtre des Barres : figure entière ou segments choisis (#1488). */
export const FIGURE_FILTRE_PORTEE_LABEL = 'Portée du filtre'
export const FIGURE_FILTRE_PORTEE_FIGURE_LABEL = 'Figure entière'
export const FIGURE_FILTRE_PORTEE_AIDE_TEXT = 'Cliquez un segment pour filtrer ce segment ; « Figure entière » revient à la figure.'
export const FIGURE_FILTRE_AUCUN_LABEL = 'aucun'
/** Suffixe de la carte Filtre : les Conditions de l'expression dont aucune borne n'est posée (« C sans borne »). */
export const FIGURE_FILTRE_SANS_BORNE_LABEL = 'sans borne'
/** « B », « B et C », « B, C et D » : les lettres d'une raison de refus. */
function enumererLettres(lettres: readonly string[]): string {
  if (lettres.length <= 1) return lettres.join('')
  return `${lettres.slice(0, -1).join(', ')} et ${lettres[lettres.length - 1]}`
}
/** La carte Filtre d'une expression dont certaines Conditions n'ont pas de borne : « A ET B (B sans borne) ». */
export function filtreSansBorneLabel(texte: string, lettres: readonly string[], toutes = false): string {
  // Toutes les Conditions citées sont sans borne : « (sans borne) » suffit, la carte est étroite.
  return toutes ? `${texte} (${FIGURE_FILTRE_SANS_BORNE_LABEL})` : `${texte} (${enumererLettres(lettres)} ${FIGURE_FILTRE_SANS_BORNE_LABEL})`
}
/**
 * La raison pour laquelle Valider / Appliquer est refusé tant qu'une Condition de
 * Valeur n'a pas de borne : une Valeur sans borne ne peut pas être stockée (le
 * validateur la refuse, et le rechargement jetterait le Cahier). #1654.
 */
export function borneManquanteLabel(lettres: readonly string[]): string {
  const seule = lettres.length === 1
  return `Posez une borne pour ${enumererLettres(lettres)}, ou retirez-${seule ? 'la' : 'les'}.`
}
export const FIGURE_FILTRE_AJOUTER_CONDITION_LABEL = '+ Condition'
export const FIGURE_FILTRE_RETIRER_CONDITION_LABEL = 'Retirer de l’expression'
export const FIGURE_FILTRE_TOUTES_CONDITIONS_LABEL = 'Toutes les conditions du Cahier'
export const FIGURE_FILTRE_LISTE_TITRE_LABEL = 'Conditions du Cahier'
export const FIGURE_FILTRE_UTILISER_CONDITION_LABEL = 'Utiliser dans le filtre'
export const FIGURE_FILTRE_MODIFIER_CONDITION_LABEL = 'Modifier'
export const FIGURE_FILTRE_SUPPRIMER_CONDITION_LABEL = 'Supprimer'
export const FIGURE_FILTRE_COPIE_FIGURE_LABEL = 'Modifier pour cette figure seulement'
export const FIGURE_FILTRE_CREER_CONDITION_LABEL = 'Ou créer une nouvelle condition'
export const FIGURE_FILTRE_EXPRESSION_VIDE_AIDE_TEXT = 'Vide : aucune restriction — toute la population compte.'
export const FIGURE_FILTRE_CONDITION_NIVEAU_TEXT = 'Cette condition porte sur le niveau du territoire : elle sert aux Règles de Page, pas au filtre d’une figure.'
/** « utilisée par… » d'une Condition (#1654), usages nommés par le Cahier. */
export function conditionUtiliseeParLabel(usages: readonly string[]): string {
  return usages.length ? `utilisée par ${usages.join(', ')}` : ''
}
/** L'usage « le filtre en cours » d'un brouillon d'éditeur (#1654 revue) : le libellé du refus de suppression. */
export const FIGURE_FILTRE_EN_COURS_LABEL = 'le filtre en cours'
/** L'usage d'un filtre de segment encore en brouillon dans le dialogue (#1654 revue). */
export const FIGURE_FILTRE_SEGMENT_BROUILLON_LABEL = 'un segment de cette figure'
/** L'usage d'un filtre de part encore en brouillon dans le dialogue (#1654 revue). */
export const FIGURE_FILTRE_PARTIE_BROUILLON_LABEL = 'une partie de cette figure'
/** Un filtre qui nomme une Condition absente de la liste : la figure montre ce texte au lieu de données élargies (#1654 revue). */
export const FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT = 'Une condition du filtre de cette figure est introuvable : ouvrez le filtre pour la vérifier.'
/** Un filtre de figure qui nomme une Condition de niveau (réservée aux Règles de Page) : message propre, qui renvoie à l'ouverture du filtre (#1654 revue 2). */
export const FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT = 'Le filtre de cette figure utilise une condition sur le niveau du territoire, réservée aux Règles de Page : ouvrez le filtre pour la retirer.'
/** Un filtre de figure dont l'expression ne se lit pas (opérateur pendant, parenthèse manquante…) : ce texte renvoie à l'ouverture du filtre (#1654 revue 2). */
export const FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT = 'Le filtre de cette figure est illisible : ouvrez le filtre pour le corriger.'
/** Le libellé « utilisée par… » d'une Figure (#1654 revue), titre de sa Page. */
export function figureDeLaPageLabel(titrePage: string): string {
  return `Figure de la page « ${titrePage} »`
}
/** Le libellé « utilisée par… » d'une Règle de Page (#1654 revue), titre de la Page. */
export function regleDeLaPageLabel(titrePage: string): string {
  return `Règle de la page « ${titrePage} »`
}
/** Le libellé « utilisée par… » d'un Choix (#1657), titre de sa Page. */
export function choixDeLaPageLabel(titrePage: string): string {
  return `Choix de la page « ${titrePage} »`
}
export const FIGURE_FILTRE_CONDITIONS_LABEL = 'Conditions'
export const FIGURE_FILTRE_EXPRESSION_LABEL = 'Expression'
export const FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS = 'ET/OU/NON ou AND/OR/NOT. Parenthèses acceptées.'
export const FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES = 'Exemple : A ET (B OU NON C).'
/** Borne de longueur de l'expression tapée (#1089 revue S3) : saisie bornée, validation bloquée au-delà. */
export const FIGURE_FILTRE_EXPRESSION_MAX_LENGTH = 500
export const FIGURE_FILTRE_MESUREE_SUR_LABEL = 'Mesurée sur'
export const FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL = 'Choisir une variable'
export const FIGURE_FILTRE_VARIABLES_LABEL = 'Variables'
export const FIGURE_FILTRE_MINIMUM_LABEL = 'Minimum'
export const FIGURE_FILTRE_MAXIMUM_LABEL = 'Maximum'
export const FIGURE_FILTRE_AUCUNE_CONDITION_TEXT = 'Aucune condition : la figure n’est pas filtrée.'
export const FIGURE_FILTRE_AUCUNE_VALEUR_TEXT = 'Aucune valeur lue pour cette variable à ce niveau pour l’instant.'
/** Une Cellule à coordonnées permanentes incomplètes (#1654 revue) : jamais « pour l’instant » — elle ne se complétera pas seule. */
export function figureFiltreCelluleIncompletText(coordonnees: readonly string[]): string {
  return `Variable incomplète : il manque ${coordonnees.join(', ')}.`
}
export const FIGURE_FILTRE_LECTURE_EN_COURS_TEXT = 'Lecture en cours…'
/** Filtre sans effet membres sur aucune barre (#1089 revue S6) : ligne pleine de l'aperçu, jamais un blanc. */
export const FIGURE_FILTRE_BARRES_SANS_EFFET_TEXT = 'Ce filtre ne change pas les valeurs des barres.'
/** Filtre sans effet membres sur aucun point de Courbe (#1471). */
export const FIGURE_FILTRE_COURBE_SANS_EFFET_TEXT = 'Ce filtre ne change pas les valeurs des courbes.'
/** Effet membres aux Courbes (#1471) : chaque point ne compte que les membres validants. */
export function figureFiltreEffetMembresCourbesLabel(niveauMesure: FigureLevel): string {
  return `Elle ne compte, dans chaque point, que les ${figureFiltreNomPluriel(niveauMesure)} qui la valident.`
}
/** Phrase d'effet aux Barres quand les segments n'ont pas tous le même niveau (#1089 revue S1) : neutre, jugée barre par barre. */
export const FIGURE_FILTRE_EFFET_BARRES_VARIE_TEXT = 'Dans les barres où elle s’applique, elle ne compte que les territoires qui la valident.'
/** Phrase d'effet d'une condition « dans » sans catégorie choisie (#1089 revue S6) : inerte comme une libre. */
export const FIGURE_FILTRE_EFFET_DANS_VIDE_TEXT = 'Sans effet tant qu’aucune catégorie n’est choisie.'
/** Phrase d'effet d'une Condition Territoire sans territoire choisi (#1665) : inerte comme un « dans » vide. */
export const FIGURE_FILTRE_EFFET_TERRITOIRE_VIDE_TEXT = 'Sans effet tant qu’aucun territoire n’est choisi.'
/** Phrase d'effet d'une condition libre (#1089 revue nits) : aucune borne posée, aucun effet. */
export const FIGURE_FILTRE_EFFET_LIBRE_TEXT = 'Sans effet tant qu’aucune borne n’est posée.'
/** Phrase d'effet sans relation avec la cible (#1089 revue nits) : la valeur publiée reste. */
export const FIGURE_FILTRE_EFFET_AUCUN_TEXT = 'Sans effet sur cette figure : la barre garde sa valeur publiée.'
/** Le pluriel d'un niveau précédé de l'article, pour « mesurée sur les communes » (#1089 revue nits). */
export const FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE: Record<FigureLevel, string> = {
  commune: 'les communes', epci: 'les EPCI', departement: 'les départements', region: 'les régions',
}
/** L'article d'un niveau au singulier, pour « dont l'EPCI la valide » (#1089 revue nits). */
const FIGURE_FILTRE_NIVEAU_ARTICLE: Record<FigureLevel, string> = {
  commune: 'la commune', epci: 'l’EPCI', departement: 'le département', region: 'la région',
}
/** Le nom pluriel du niveau en minuscule de phrase (« communes », « EPCI ») (#1089 revue nits). */
function figureFiltreNomPluriel(niveau: FigureLevel): string {
  return niveau === 'epci'
    ? 'EPCI'
    : PLURIELS_NIVEAUX[niveau].charAt(0).toLocaleLowerCase('fr-FR') + PLURIELS_NIVEAUX[niveau].slice(1)
}
/** Effet membres aux Barres (#1089 revue nits) : la barre ne compte que les membres validants. */
export function figureFiltreEffetMembresBarresLabel(niveauMesure: FigureLevel): string {
  return `Elle ne compte, dans chaque barre, que les ${figureFiltreNomPluriel(niveauMesure)} qui la valident.`
}
/** Effet membres au Nuage (#1089 revue nits) : chaque ligne est recalculée sur ses membres validants. */
export function figureFiltreEffetRecalculLabel(niveauLignes: FigureLevel, niveauMesure: FigureLevel): string {
  const accord = niveauMesure === 'commune' || niveauMesure === 'region' ? 'retenues' : 'retenus'
  return `Elle recalcule chaque ${NIVEAU_SINGULIER_LABELS[niveauLignes]} sur ses ${figureFiltreNomPluriel(niveauMesure)} ${accord}.`
}
/** Effet inclusion au niveau propre (#1089 revue nits). */
export function figureFiltreEffetInclusionMemeNiveauLabel(niveauLignes: FigureLevel): string {
  return `Elle ne garde que les ${figureFiltreNomPluriel(niveauLignes)} qui la valident.`
}
/** Effet inclusion sur l'ancêtre (#1089 revue nits). */
export function figureFiltreEffetInclusionAutreNiveauLabel(niveauLignes: FigureLevel, niveauMesure: FigureLevel): string {
  return `Elle garde les ${figureFiltreNomPluriel(niveauLignes)} dont ${FIGURE_FILTRE_NIVEAU_ARTICLE[niveauMesure]} la valide.`
}
/** Phrase d'absence du compte d'aperçu (#1089 revue) : sa propre ligne, jamais jointe par un tiret. */
export const FIGURE_FILTRE_ABSENT_SENTENCE = 'Valeur non calculable : les composantes nécessaires ne sont pas publiées.'
/** Le compte retenu au niveau de la figure : « 737 communes retenues sur 1 202 ». */

/** Repli honnête quand aucun libellé lecteur ne se résout (#1089 revue item 6) : jamais un code. */
export const FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL = 'variable indisponible'

/**
 * Le libellé singulier d'un niveau — carte PARTAGÉE du compte du Filtre et de
 * la verbalisation d'une Condition Niveau (revue #1635 : un seul nom par
 * niveau, jamais une seconde carte). Minuscules de phrase (« 1 commune
 * retenue ») ; l'acronyme EPCI reste en capitales.
 */
export const NIVEAU_SINGULIER_LABELS: Record<FigureLevel, string> = {
  commune: 'commune', epci: 'EPCI', departement: 'département', region: 'région',
}

/* ------------------------------------------------------------ Règles (#1630) */

/** Les libellés des kinds de Conditions d'une Règle (ADR-0059 décisions 1–2). */
export const REGLE_CONDITION_NIVEAU_LABEL = 'Niveau'
export const REGLE_CONDITION_ATTRIBUT_LABEL = 'Attribut'
export const REGLE_CONDITION_VALEUR_LABEL = 'Valeur'
export const REGLE_CONDITION_RANG_LABEL = 'Rang'
/** Le libellé du groupe de la bascule Valeur | Rang du détail d'une Condition d'indicateur (#1656). */
export const REGLE_MODE_JUGE_LABEL = 'Valeur ou rang'

/* --------------------------------------- Condition Rang (#1656, ADR-0060 décision 5) */

/** Les étapes du mode Rang dans l'éditeur (l'indicateur est l'étape partagée amont, jamais un second sélecteur). */
export const REGLE_RANG_PARMI_LABEL = 'Parmi'
export const REGLE_RANG_COMPARAISON_LABEL = 'Comparaison'
export const REGLE_RANG_TOP_POURCENT_LABEL = 'N % premiers'
export const REGLE_RANG_BOTTOM_POURCENT_LABEL = 'N % derniers'
export const REGLE_RANG_MAX_LABEL = 'N premiers'
export const REGLE_RANG_BAS_MAX_LABEL = 'N derniers'
export const REGLE_RANG_POURCENTAGE_LABEL = 'Pourcentage'
export const REGLE_RANG_VALEUR_LABEL = 'Nombre'
/** La carte d'un Rang incomplet dans le panneau : rien à juger tant qu'il n'est pas réglé. */
export const REGLE_RANG_INCOMPLET_LABEL = 'Rang incomplet'
/** La lecture du rang du territoire courant dans l'éditeur du Rang. */
export const REGLE_RANG_LECTURE_LABEL = 'Rang du territoire'
/** La lecture du rang pour l'auteur (« rang 3 sur 4 »), même loi que l'évaluation (#1656). */
export function regleRangSurLabel(rang: number, total: number): string {
  return `rang ${formaterNombreFR(rang)} sur ${formaterNombreFR(total)}`
}
/** La comparaison d'un Rang verbalisée pour l'auteur (« dans les 10 premiers % », « rang ≤ 3 »). */
export function regleRangComparaisonLabel(comparaison: import('./regles/types').ConditionComparaisonRang): string {
  if (comparaison.kind === 'top-pourcent') return `dans les ${formaterNombreFR(comparaison.pourcentage, 2)} premiers %`
  if (comparaison.kind === 'bottom-pourcent') return `dans les ${formaterNombreFR(comparaison.pourcentage, 2)} derniers %`
  if (comparaison.kind === 'rang-max') return `rang ≤ ${formaterNombreFR(comparaison.rang)}`
  if (comparaison.kind === 'rang-bas-max') return `dernier rang ≤ ${formaterNombreFR(comparaison.rang)}`
  if (comparaison.kind === 'rang-min') return `rang ≥ ${formaterNombreFR(comparaison.rang)}`
  return ''
}
/**
 * Les raisons pour lesquelles une Condition Rang ne peut pas être stockée
 * (#1656, même loi que la borne manquante d'une Valeur) : un motif par champ
 * manquant, le message nomme la lettre.
 */
export type MotifIncompletRang = 'indicateur' | 'comparaison'
export function rangIncompletLabel(lettre: string, motif: MotifIncompletRang): string {
  if (motif === 'indicateur') return `Choisissez un indicateur pour le rang ${lettre}, ou retirez-le.`
  return `Complétez la comparaison du rang ${lettre}, ou retirez-le.`
}

export const REGLE_CONDITION_TERRITOIRE_LABEL = 'Territoire'
/** Le sélecteur de liste d'une Condition Territoire (#1665), partagé Filtre et Règle. */
export const CONDITION_TERRITOIRE_RECHERCHER_LABEL = 'Rechercher un territoire'
export const CONDITION_TERRITOIRE_CHOISIS_LABEL = 'Territoires choisis'
export const CONDITION_TERRITOIRE_AUCUN_LABEL = 'Aucun territoire choisi pour l’instant.'
export function conditionTerritoireRetirerLabel(nom: string): string {
  return `Retirer « ${nom} »`
}
/**
 * La raison pour laquelle Valider / Appliquer est refusé tant qu'une Condition
 * Territoire ne nomme aucun territoire : une telle liste ne se stocke pas (le
 * validateur la refuse, et le rechargement jetterait le Cahier). #1665.
 */
export function territoireManquantLabel(lettres: readonly string[]): string {
  const seule = lettres.length === 1
  return `Choisissez au moins un territoire pour ${enumererLettres(lettres)}, ou retirez-${seule ? 'la' : 'les'}.`
}

/* --------------------------------------- Règle de Page (#1631, ADR-0059 §6–8) */

export const REGLE_INDICATEUR_LABEL = 'Indicateur'
export const REGLE_SEUIL_LABEL = 'Seuil'
/** Le nom de la Règle de Page dans les libellés d’usage (« utilisée par la règle de la page ») ; l’étiquette affichée est « S’applique si : … » (#1655). */
export const REGLE_PAGE_PREFIXE_LABEL = 'Règle de la page'
/** L'usage d'une Condition par la Règle de la Page en cours d'édition (refus de suppression, aligné sur le préfixe). */
export const REGLE_PAGE_UTILISATION_LABEL = `la ${REGLE_PAGE_PREFIXE_LABEL.charAt(0).toLowerCase()}${REGLE_PAGE_PREFIXE_LABEL.slice(1)}`
/** La marque du sommaire en « Modifier » pour une Page dont la Règle n’est pas Oui. */
export const REGLE_PAGE_MARQUE_SOMMAIRE_LABEL = 'conditions non remplies'
/** L’état vide quand aucune Page ne s’applique au territoire courant (Aperçu, Format). */
export const REGLE_AUCUNE_PAGE_TEXT = 'Aucune page ne s’applique à ce territoire.'

/* --------------------------------------- Évaluation du Cahier (#1653) */

/**
 * Le repère léger d'une Page encore en attente de l'Évaluation du Cahier :
 * la Page garde sa place (sommaire, pagination, corps) tant que ses faits ne
 * sont ni lus ni en échec — jamais décidée Inconnu en attendant (ADR-0060 §8).
 */
export const EVALUATION_CHARGEMENT_LABEL = 'Chargement…'

/**
 * Les échecs de l'Évaluation du Cahier, nommés par genre de fait (#1653 revue) :
 * un texte par cause, lisible par un lecteur — jamais le vocabulaire de
 * l'atelier de fabrication (figures « à ajouter », catalogue d'atelier…).
 */
export const EVALUATION_REFERENCE_ECHEC_TEXT = 'La liste des territoires est indisponible.'
export const EVALUATION_CATALOGUE_ECHEC_TEXT = 'Le catalogue des données est indisponible.'
export const EVALUATION_REGLE_ECHEC_TEXT = 'Les données nécessaires à la règle de la page sont indisponibles.'
/** L’échec de lecture propre à la Règle de Modèle (#1655) : nommée comme celle de la Page, jamais confondues. */
export const EVALUATION_REGLE_MODELE_ECHEC_TEXT = 'Les données nécessaires à la règle du modèle sont indisponibles.'
/** Les valeurs d’une Condition sur le territoire courant, dans le panneau. */
export const REGLE_OUI_LABEL = 'Oui'
export const REGLE_NON_LABEL = 'Non'
export const REGLE_INCONNU_LABEL = 'Inconnu'
export const REGLE_SANS_TERRITOIRE_LABEL = 'Sans territoire'
/** Une Condition Valeur sans seuil encore posé (brouillon libre, comme au Filtre) : rien à juger tant qu’elle n’est pas réglée. */
export const REGLE_VALEUR_LIBRE_LABEL = 'Choisissez un seuil'
/** Les commandes de l’éditeur de Règle « S’applique si… » (#1655). */
export const REGLE_CONDITION_AJOUTER_LABEL = 'Ajouter une condition'
export const REGLE_CONDITION_RETIRER_LABEL = 'Retirer la condition'
export const REGLE_CONDITION_NOM_LABEL = 'Nom (optionnel)'
/** Refus de suppression d'une Condition encore utilisée (#1654), usages nommés. */
export function conditionEncoreUtiliseeLabel(lettre: string, usages: readonly string[]): string {
  return `La condition ${lettre} est encore utilisée : ${usages.join(', ')}. Retirez-la d’abord de ces expressions pour la supprimer.`
}
export const REGLE_CONDITION_KIND_LABEL = 'Type de condition'
export const REGLE_NIVEAU_MESURE_LABEL = 'Mesurée sur'
/**
 * Le niveau mesuré d'une Condition de Règle, du territoire lui-même ou de SON
 * ancêtre (jamais le pluriel du Filtre : « mesurée sur son EPCI »).
 */
export const REGLE_NIVEAU_MESURE_ARTICULE: Record<FigureLevel, string> = {
  commune: 'le territoire', epci: 'son EPCI', departement: 'son département', region: 'sa Région',
}
export const REGLE_APPLIQUER_LABEL = 'Appliquer'
export const REGLE_RETIRER_LABEL = 'Retirer la règle de cette page'
export const REGLE_PANNEAU_AIDE_TEXT = 'La page ne paraît — sommaire, pagination, Aperçu et chaque Format — que là où sa Règle est Oui. Sans territoire, elle paraît partout.'
/** L’étiquette « S’applique si » (#1655, ADR-0060 décisions 2–4) : celle qui ouvre l’éditeur d’une Règle de Page ou de Modèle, près du titre. */
export const REGLE_APPLIQUE_SI_LABEL = 'S’applique si'
export function regleAppliqueSiLabel(texte: string | null | undefined): string {
  return texte?.trim() ? `${REGLE_APPLIQUE_SI_LABEL} : ${texte}` : `${REGLE_APPLIQUE_SI_LABEL}…`
}
/** Le titre du dialogue de l’éditeur de Règle (les deux portées) : l’étiquette sans le détail verbalisé. */
export const REGLE_PANNEAU_TITRE_LABEL = 'S’applique si…'
/** Le bandeau de l’Atelier quand le Modèle ne serait pas Oui pour le territoire choisi (#1655). */
export const REGLE_MODELE_BANDEAU_ATELIER_TEXT = 'Ce modèle ne serait pas proposé pour ce territoire'
/** Le message du Cahier publié ouvert pour un territoire où sa Règle de Modèle n’est pas Oui (#1655). */
export const REGLE_MODELE_PUBLIE_TEXT = 'Ce modèle ne s’applique pas à ce territoire'
/** Le libellé « utilisée par… » d’une Règle de Modèle (#1655). */
export function regleDuModeleLabel(titreModele: string): string {
  return `Règle du modèle « ${titreModele} »`
}
/** L’usage d’une Condition par la Règle du Modèle en cours d’édition (refus de suppression). */
export const REGLE_MODELE_UTILISATION_LABEL = 'la règle du modèle'
export const REGLE_MODELE_RETIRER_LABEL = 'Retirer la règle de ce modèle'
export const REGLE_PANNEAU_AIDE_MODELE_TEXT = 'Le modèle n’est proposé pour un territoire que là où sa Règle est Oui. Sans territoire, rien n’est évalué.'
/** L’ajout d’une Condition depuis l’éditeur de Règle (#1655) : « + Nouvelle condition ». */
export const REGLE_NOUVELLE_CONDITION_LABEL = '+ Nouvelle condition'
/** Une Condition relative au territoire (« même EPCI que le territoire »…) citée par une Règle : refusée dans l’éditeur (#1655, ADR-0060 décision 3). */
export const REGLE_CONDITION_RELATIVE_EXCLUE_TEXT = 'Une condition relative au territoire ne peut pas être utilisée dans une Règle.'
export const REGLE_AUCUNE_CONDITION_TEXT = 'Aucune condition pour l’instant : ajoutez-en une pour que la Règle puisse être Oui quelque part.'
export const REGLE_SEUIL_AU_MOINS_LABEL = 'au moins'
export const REGLE_SEUIL_AU_PLUS_LABEL = 'au plus'
export const REGLE_SEUIL_ENTRE_LABEL = 'entre'
export const REGLE_SEUIL_VALEUR_LABEL = 'Valeur'
export const REGLE_SEUIL_MINIMUM_LABEL = 'Minimum'
export const REGLE_SEUIL_MAXIMUM_LABEL = 'Maximum'
export const REGLE_ERREURS_TITRE_LABEL = 'À corriger avant d’appliquer'
/** Une lettre définie mais absente de l’expression : signalée dans le panneau, jamais une erreur. */
export function regleConditionInutiliseeLabel(lettres: readonly string[]): string {
  return lettres.length > 1
    ? `Conditions ${lettres.join(', ')} non utilisées dans l’expression.`
    : `Condition ${lettres[0] ?? ''} non utilisée dans l’expression.`
}
/* ------------------------------------------------------------ Choix (#1657) */

export const CHOIX_GROUPE_LABEL = 'Choix'
export const CHOIX_INSERER_LABEL = 'Insérer un choix'
export const CHOIX_METTRE_SOUS_CONDITION_LABEL = 'Mettre sous condition'
export const CHOIX_AJOUTER_BRANCHE_LABEL = 'Ajouter une branche'
export const CHOIX_RETIRER_BRANCHE_LABEL = 'Retirer la branche'
export const CHOIX_MONTER_BRANCHE_LABEL = 'Monter la branche'
export const CHOIX_DESCENDRE_BRANCHE_LABEL = 'Descendre la branche'
export const CHOIX_BRANCHE_NOM_LABEL = 'Nom de la branche'
export const CHOIX_BRANCHE_SINON_NOM = 'Sinon'
export const CHOIX_BRANCHE_INCOMPLETE_LABEL = 'Règle à compléter'
export const CHOIX_BRANCHE_APPLIQUEE_LABEL = 'S’applique à ce territoire'
export const CHOIX_BRANCHE_PAS_CELLE_CI_LABEL = 'pas la Branche de ce territoire'
export const CHOIX_BRANCHE_VIDE_LABEL = 'Branche vide : rien ne s’affiche.'
export const CHOIX_REFUS_IMBRIQUE_LABEL = 'Impossible ici : un choix ne contient pas un autre choix.'
export const CHOIX_REFUS_TABLEAU_LABEL = 'Impossible dans un tableau.'
export const CHOIX_REFUS_LISTE_LABEL = 'Impossible dans un élément de liste.'
export const CHOIX_REFUS_FIGURE_LABEL = 'Impossible dans une figure.'
export const CHOIX_ONGLETS_LABEL = 'Branches du choix'
export function choixBrancheRetenueLabel(nomTerritoire: string): string {
  return `Branche de ${nomTerritoire}`
}
export const REGLE_BRANCHE_RETIRER_LABEL = 'Retirer la règle de cette branche'
export const REGLE_BRANCHE_UTILISATION_LABEL = 'la règle d’une branche'
export const REGLE_PANNEAU_AIDE_BRANCHE_TEXT = 'La branche ne paraît que là où sa Règle est Oui. Sans expression, elle est incomplète et ne paraît jamais ; « Sinon » paraît quand aucune branche ne correspond.'
export const EVALUATION_CHOIX_ECHEC_TEXT = 'Les données nécessaires aux choix de la page sont indisponibles.'

const FORMAT_COMPTE_FILTRE = new Intl.NumberFormat('fr-FR')

/** Le nom du niveau accordé au compte : pluriel existant, singulier quand le compte vaut 1. */
function figureFiltreNomNiveau(retenues: number, niveau: FigureLevel): string {
  return retenues > 1 ? figureFiltreNomPluriel(niveau) : NIVEAU_SINGULIER_LABELS[niveau]
}

/** « 737 communes retenues sur 1 202 » : le niveau pluriel existant, l'accord du niveau. */
export function figureFiltreRetenusLabel(retenues: number, total: number, niveau: FigureLevel): string {
  const feminin = niveau === 'commune' || niveau === 'region'
  const accord = retenues > 1
    ? (feminin ? 'retenues' : 'retenus')
    : (feminin ? 'retenue' : 'retenu')
  return `${FORMAT_COMPTE_FILTRE.format(retenues)} ${figureFiltreNomNiveau(retenues, niveau)} ${accord} sur ${FORMAT_COMPTE_FILTRE.format(total)}`
}

/**
 * « Retient 312 communes sur 1 202 » (#1089 retour 5) : le compte d'UNE condition
 * seule, à son niveau mesuré — jamais « retenues » (accord du verbe), aucun tiret.
 */
export function figureFiltreRetientLabel(retenues: number, total: number, niveau: FigureLevel): string {
  return `Retient ${FORMAT_COMPTE_FILTRE.format(retenues)} ${figureFiltreNomNiveau(retenues, niveau)} sur ${FORMAT_COMPTE_FILTRE.format(total)}`
}

/** Le libellé de chaque encodage demandé par un style de figure. */


/** La description accessible du nuage, sans valeur métier. */
export function figurePlotLabel(nombrePoints: number, titre: string): string {
  const points = nombrePoints === 1 ? '1 point' : `${nombrePoints} points`
  return `${titre} — ${points}. Flèches gauche et droite pour examiner les points ; Échap pour fermer le détail.`
}

/** Le constructeur et ses éléments partagés. */
export const FIGURE_NIVEAU_LABEL = 'Territoires'
export const CAHIER_TERRITOIRE_A_CHOISIR_TEXT = 'Choisir un territoire'
export const CAHIER_TERRITOIRE_AUCUN_TEXT = 'Aucun territoire choisi.'
export const CAHIER_TERRITOIRE_CONTROLE_LABEL = 'Territoire'
export const CAHIER_TERRITOIRE_RETIRER_TEXT = 'Retirer le territoire'
export const CAHIER_TERRITOIRE_MENU_LABEL = 'Territoire du Cahier'
export const CAHIER_TERRITOIRE_RECHERCHER_LABEL = 'Rechercher un territoire'
export const CAHIER_TERRITOIRE_RESULTATS_LABEL = 'Résultats'
export const CAHIER_TERRITOIRE_AUCUN_RESULTAT_TEXT = 'Aucun résultat trouvé.'
export const FIGURE_X_LABEL = 'Axe des abscisses'
export const FIGURE_Y_LABEL = 'Axe des ordonnées'
export const FIGURE_VALEURS_INDISPONIBLES_TEXT =
  'Les valeurs de la figure sont indisponibles.'
export const FIGURE_RETENTER_LABEL = 'Réessayer'
export const FIGURE_VALEURS_CHARGEMENT_TEXT = 'Chargement des valeurs…'

/* ---------------------------------------------------- Choix des données (#1327) */

export const FIGURE_SECTION_DONNEES_LABEL = 'Données'
export const FIGURE_CHARGEMENT_COURT_TEXT = 'Chargement…'
export const FIGURE_INDICATEURS_LABEL = 'Indicateurs'
export const FIGURE_DETAIL_FALLBACK_LABEL = 'Détail'

/* --------------------------------------------- Échelles de couleur (#1336) */

export const FIGURE_ECHELLE_SEQUENTIELLE_LABEL = 'Séquentielle'
export const FIGURE_ECHELLE_DIVERGENTE_LABEL = 'Divergente'
export const FIGURE_PERSONNALISE_LABEL = 'Personnalisé…'
export const FIGURE_DEGRADE_PANEL_LABEL = 'Dégradé de l’échelle'
export const FIGURE_PALETTE_PANEL_LABEL = 'Palette de l’échelle'
export const FIGURE_CATEGORIES_LABEL = 'Catégories'
export const FIGURE_COULEUR_FIGURE_LABEL = 'Couleur de la figure'
export const FIGURE_COULEURS_PAR_CATEGORIE_LABEL = 'Couleurs par catégorie'
export const FIGURE_COULEUR_CATEGORIE_LABEL = 'Couleur de catégorie'
export const FIGURE_COULEUR_PAR_DEFAUT_LABEL = 'Par défaut'
export const FIGURE_COULEUR_PERSONNALISEE_LABEL = 'Personnalisée…'
export const FIGURE_COULEURS_PERSONNALISEES_LABEL = 'Personnalisées'
export const FIGURE_CLASSES_NOMBRE_LABEL = 'Nombre de classes'
/** L'option continue du sélecteur de classes : ∞ vaut le mode continu (#1391 retour). */
export const FIGURE_CLASSES_INFINI_LABEL = '∞'
export const FIGURE_DEGRADE_LABEL = 'Dégradé'
export const FIGURE_PALETTE_LABEL = 'Palette'
export const FIGURE_TEINTE_DEBUT_LABEL = 'Début'
export const FIGURE_TEINTE_FIN_LABEL = 'Fin'
export const FIGURE_TEINTE_BAS_LABEL = 'Bas'
export const FIGURE_TEINTE_HAUT_LABEL = 'Haut'
/** L'arrêt médian d'une séquentielle composée (#1391). */
export const FIGURE_TEINTE_ARRET_LABEL = 'Arrêt'
export const FIGURE_AJOUTER_ARRET_LABEL = 'Ajouter un arrêt'
/** Infobulle du bouton d'ajout quand le plafond d'arrêts est atteint (#1391 retour). */
export const FIGURE_ARRETS_MAX_LABEL = 'Maximum : 5 arrêts'
export const FIGURE_RETIRER_ARRET_LABEL = 'Retirer l’arrêt'
/** Les trois niveaux d'un atome de couleur (#1391). */
export const FIGURE_MILIEU_LABEL = 'Centre'
export const FIGURE_MILIEU_ETENDUE_LABEL = 'Milieu de l’étendue'
export const FIGURE_MILIEU_ZERO_LABEL = 'Zéro'
export const FIGURE_MILIEU_VALEUR_LABEL = 'Valeur'
export const FIGURE_REGLAGES_AVANCES_LABEL = 'Réglages avancés'
const FIGURE_SEUIL_CHOISI_PREFIX = 'Seuil choisi :'
export const FIGURE_VALEUR_SEUIL_LABEL = 'Valeur du seuil'
/** L'action qui retire une variable d'une Figure (la Couleur comprise). */
export const FIGURE_RETIRER_VARIABLE_LABEL = '× Retirer'

export function figureSeuilChoisiLabel(valeur: string): string {
  return `${FIGURE_SEUIL_CHOISI_PREFIX} ${valeur}`
}
export const FIGURE_CHOISIR_LABEL = 'Choisir…'
export const FIGURE_AJOUTER_LABEL = 'Ajouter'

/** Sélection multiple du catalogue (#1574) : compte visible avant « Ajouter », bascule et vidage. */
export const FIGURE_SELECTION_MULTIPLE_LABEL = 'Sélection multiple'
export const FIGURE_SELECTION_VIDER_LABEL = 'Tout désélectionner'
/** Raison montrée quand un choix catalogue n'a pas de Cellule résoluble d'un clic multiple (#1574). */
export const FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT = 'Choisissez une valeur pour chaque coordonnée dans le détail.'
export function figureSelectionNombreLabel(nombre: number): string {
  return `${nombre} indicateur${nombre > 1 ? 's' : ''} sélectionné${nombre > 1 ? 's' : ''}`
}
export function figureSelectionnerLabel(indicateur: string): string {
  return `Sélectionner ${indicateur}`
}
export function figureDeselectionnerLabel(indicateur: string): string {
  return `Désélectionner ${indicateur}`
}
export const FIGURE_AUCUNE_LABEL = 'Aucune'
export const FIGURE_VALIDER_LABEL = 'Valider'
export const FIGURE_SUIVANT_LABEL = 'Suivant'

/** Le bouton de figure de la boîte à outils (#1578) : un sens par état, sans bouton « Modifier » à part. */
export const FIGURE_INSERER_LABEL = 'Insérer une figure'
export const FIGURE_MODIFIER_FIGURE_LABEL = 'Modifier la figure'

/* ----------------------------------------- Libellés Cellules (app, provisoire #1337) */

/** Noms français des ressources Cellules quand le producteur n'en déclare pas (AEDAR). */
export const LIBELLES_RESSOURCES_CELLULES: Record<string, string> = {
  aedar_territorial_aggregate: 'Accès aux équipements',
  aedar_territorial_aggregates: 'Accès aux équipements',
  aedar_territory_summary: 'Accès aux équipements — synthèse',
}

/**
 * Noms français des coordonnées, clé (resource_id, coordinate name).
 * Ordre de résolution (celluleLabels.ts) : label producteur API, puis cette map,
 * puis « Détail ». La map se retire d'elle-même quand #1337 est publié.
 */
export const LIBELLES_COORDONNEES_CELLULES: Record<string, Record<string, string>> = {
  '*': {
    typequ: 'Équipement',
    horizon: 'Durée',
    mode: 'Mode',
    statistic: 'Mesure',
    kind: 'Indicateur',
    sex: 'Sexe',
    year: 'Année',
    detail: 'Détail',
    declared_detail: 'Détail',
  },
}
export const FIGURE_TYPE_LABEL = 'Type de figure'
export const FIGURE_RECHERCHER_INDICATEUR_LABEL = 'Rechercher un indicateur'
export const FIGURE_AUCUN_INDICATEUR_TEXT = 'Aucun indicateur pour cette recherche.'
export const FIGURE_THEME_AUTRES_LABEL = 'Autres'
export const FIGURE_INDICATEUR_LABEL = 'Indicateur'
export const FIGURE_DETAILS_LABEL = 'Détails'
export const FIGURE_RESULTAT_LABEL = 'Résultat'

/** Le libellé court d'un encodage dans la rangée « Données ». */
export const FIGURE_ENCODING_COURT_LABELS = {
  x: 'X',
  y: 'Y',
  size: 'Taille',
  colour: 'Couleur',
} as const

/** La raison affichée quand un encodage requis manque. */
export function figureManqueLabel(encodage: 'x' | 'y' | 'size' | 'colour'): string {
  const nom = FIGURE_ENCODING_COURT_LABELS[encodage]
  return `Choisissez ${nom}`
}

export const FIGURE_TITRE_LABEL = 'Titre de la figure'
export const FIGURE_SOUS_TITRE_LABEL = 'Sous-titre de la figure'
export const FIGURE_SOUS_TITRE_PLACEHOLDER = 'Ajouter un sous-titre'
export const FIGURE_LEGENDE_LABEL = 'Légende'
export const FIGURE_LEGENDE_LIBELLE_LABEL = 'Libellé de la légende'
export const FIGURE_ELEMENT_TITRE_LABEL = 'Titre'
export const FIGURE_ELEMENT_SOUS_TITRE_LABEL = 'Sous-titre'
export const FIGURE_ELEMENT_TITRE_AXE_X_LABEL = 'Titre de l’axe X'
export const FIGURE_ELEMENT_TITRE_AXE_Y_LABEL = 'Titre de l’axe Y'
export const FIGURE_ELEMENT_NOMS_GROUPE_LABEL = 'Noms de groupe'
export const FIGURE_ELEMENT_NOMS_BARRES_LABEL = 'Noms des barres'
/** L'option d'insertion « Figure nue » (#1607) : la Figure sans aucun nœud de texte. */
export const FIGURE_NUE_LABEL = 'Nue'

/* ------------------------------------ Présentation de la figure (#1608) */

export const FIGURE_PRESENTATION_LABEL = 'Présentation'
export const FIGURE_PRESENTATION_DIALOG_LABEL = 'Présentation de la figure'
export const FIGURE_PRESENTATION_TYPE_LABEL = 'Type'
export const FIGURE_PRESENTATION_DIMENSIONS_LABEL = 'Dimensions de la présentation'
export const FIGURE_DIMENSION_TEXTES_LABEL = 'Textes'
export const FIGURE_DIMENSION_MISE_EN_PAGE_LABEL = 'Mise en page'
export const FIGURE_DIMENSION_STYLE_LABEL = 'Style'
export const FIGURE_DIMENSION_COULEURS_LABEL = 'Couleurs'

/* --- Dimension Mise en page (#1609) : largeur, hauteur, alignement, espacement (#1613) --- */
export const FIGURE_MISE_EN_PAGE_LARGEUR_LABEL = 'Largeur'
export const FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL = 'Hauteur'
export const FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL = 'Alignement'
export const FIGURE_MISE_EN_PAGE_ESPACEMENT_LABEL = 'Espacement'
export const FIGURE_MISE_EN_PAGE_LARGEUR_LABELS: Readonly<Record<string, string>> = {
  full: '100 %',
  'two-thirds': '2/3',
  half: '1/2',
  third: '1/3',
}
export const FIGURE_MISE_EN_PAGE_LARGEUR_TITRES: Readonly<Record<string, string>> = {
  full: 'Pleine largeur',
  'two-thirds': 'Deux tiers',
  half: 'Moitié',
  third: 'Tiers',
}
export const FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS: Readonly<Record<string, string>> = {
  compact: 'Compacte',
  normal: 'Normale',
  tall: 'Haute',
}
export const FIGURE_MISE_EN_PAGE_HAUTEUR_ACTIONS: Readonly<Record<string, string>> = {
  compact: 'Hauteur compacte',
  normal: 'Hauteur normale',
  tall: 'Hauteur haute',
}
export const FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS: Readonly<Record<string, string>> = {
  left: 'Gauche',
  center: 'Centrée',
  right: 'Droite',
}
export const FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS: Readonly<Record<string, string>> = {
  left: 'Aligner la figure à gauche',
  center: 'Centrer la figure',
  right: 'Aligner la figure à droite',
}
export const FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS: Readonly<Record<string, string>> = {
  compact: 'Compact',
  normal: 'Normal',
  aere: 'Aéré',
}
export const FIGURE_MISE_EN_PAGE_ESPACEMENT_ACTIONS: Readonly<Record<string, string>> = {
  compact: 'Espacement compact',
  normal: 'Espacement normal',
  aere: 'Espacement aéré',
}

/* --- Dimension Style (#1609) : les réglages propres à la marque --- */
export const FIGURE_STYLE_NOM_SOURCE_LABEL = 'Nom source'
export const FIGURE_STYLE_ORIENTATION_LABELS: Readonly<Record<string, string>> = {
  colonnes: FIGURE_BARRES_COLONNES_LABEL,
  lignes: FIGURE_BARRES_LIGNES_LABEL,
}
export const FIGURE_STYLE_LARGEUR_LABELS: Readonly<Record<string, string>> = {
  fine: FIGURE_BARRES_LARGEUR_FINE_LABEL,
  moyenne: FIGURE_BARRES_LARGEUR_MOYENNE_LABEL,
  large: FIGURE_BARRES_LARGEUR_LARGE_LABEL,
}
export const FIGURE_STYLE_SOURCE_LABELS: Readonly<Record<string, string>> = {
  cellule: FIGURE_BARRES_SOURCE_CELLULE_LABEL,
  territoire: FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL,
}
export const FIGURE_STYLE_ECHELLE_ACTIVEE_LABEL = 'Activée'
export const FIGURE_STYLE_ECHELLE_DESACTIVEE_LABEL = 'Désactivée'
export const FIGURE_STYLE_ECHELLE_RESUME_LABEL = 'Échelle 100 %'
export const FIGURE_STYLE_AUCUN_REGLAGE_LABEL = 'Aucun réglage'

export function figurePresentationResumeMiseEnPage(largeur: string, hauteur: string, alignement: string, espacement: string): string {
  return `${largeur} · ${hauteur} · ${alignement} · ${espacement}`
}
export function figurePresentationResumeStyle(parties: readonly (string | null | undefined)[]): string {
  const presentes = parties.filter((partie): partie is string => Boolean(partie))
  return presentes.length ? presentes.join(' · ') : FIGURE_STYLE_AUCUN_REGLAGE_LABEL
}
export const FIGURE_PRESENTATION_AFFICHE_LABEL = 'Affiché'
export const FIGURE_PRESENTATION_MASQUE_LABEL = 'Masqué'
export const FIGURE_PRESENTATION_AFFICHER_ACTION_LABEL = 'Afficher'
export const FIGURE_PRESENTATION_MASQUER_ACTION_LABEL = 'Masquer'
export const FIGURE_PRESENTATION_MASQUER_TEXTES_LABEL = 'Masquer tous les textes'
export const FIGURE_PRESENTATION_RETABLIR_TEXTES_LABEL = 'Rétablir les textes de la figure'
export const FIGURE_PRESENTATION_FIGURE_NUE_LABEL = 'Figure nue'
export const FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL = 'Textes affichés'
export const FIGURE_PRESENTATION_TYPE_ABSENT_LABEL = 'Type indisponible'
export const FIGURE_PRESENTATION_INDISPONIBLE_LABEL = 'Indisponible'
export const FIGURE_PRESENTATION_REINITIALISER_LABEL = 'Réinitialiser la présentation'
export const FIGURE_PRESENTATION_APPLIQUE_TEXT = 'Appliqué en direct'
export const FIGURE_PRESENTATION_FERMER_LABEL = 'Fermer'

/* ----------------------------------------- Variantes de couleur (#1614) */

export const FIGURE_VARIANTES_COULEUR_LABEL = 'Variantes de couleur'
export const FIGURE_VARIANTE_PLUS_LABEL = 'Plus…'
export function figureVarianteCouleurLabel(libelle: string): string {
  return `Variante de couleur : ${libelle}`
}
/** Le nom accessible d'une variante, sa couleur seule quand elle la porte (le repère). */
export function figureVarianteCouleurAriaLabel(libelle: string, couleur?: string): string {
  const base = figureVarianteCouleurLabel(libelle)
  return couleur ? `${base} — ${couleur}` : base
}
/** L'infobulle d'une variante : son nom, puis ses couleurs espacées. */
export function figureVarianteCouleurTitre(libelle: string, couleurs: readonly string[]): string {
  return `${libelle} — ${couleurs.join(' ')}`
}
export function figureVariantePlusAriaLabel(): string {
  return `${FIGURE_VARIANTE_PLUS_LABEL} — ${FIGURE_DIMENSION_COULEURS_LABEL}`
}

/* ------------------------------------------ Présentation — Axes (#1611) */

export const FIGURE_DIMENSION_AXES_LABEL = 'Axes'
export const FIGURE_AXE_GRADUATIONS_LABEL = 'Graduations'
export const FIGURE_AXE_ETIQUETTES_LABEL = 'Étiquettes'
export const FIGURE_AXE_FORMAT_LABEL = 'Format des étiquettes'
export const FIGURE_AXE_INCLINEES_LABEL = FIGURE_BARRES_ETIQUETTES_INCLINEES_LABEL
export const FIGURE_AXE_RENOMMER_LIBELLES_LABEL = 'Renommer les libellés'
export const FIGURE_AXE_AUCUN_LABEL = 'Aucun axe'
export const FIGURE_AXE_SANS_GRADUATIONS_LABEL = 'Sans graduations'
export const FIGURE_AXE_SANS_ETIQUETTES_LABEL = 'Sans étiquettes'
export const FIGURE_AXE_FORMAT_LABELS: Readonly<Record<FigureAxisFormat, string>> = {
  auto: 'Auto',
  milliers: 'En milliers (÷ 1 000)',
  decimales1: 'Une décimale',
  pourcentage: 'Pourcentage',
}

/** Le nom lecteur d'un axe dans la dimension Axes (« Axe des valeurs (Y) »). */
export function figurePresentationAxeLabel(axe: FigureAxisKey, kind: FigureAxisKind): string {
  const lettre = axe === 'x' ? 'X' : 'Y'
  return kind === 'categorie' ? `Axe des catégories (${lettre})` : `Axe des valeurs (${lettre})`
}

/* ------------------------------------------ Présentation — Étendue (#1612) */

export const FIGURE_AXE_ETENDUE_LABEL = 'Étendue'
export const FIGURE_AXE_MIN_LABEL = 'Min.'
export const FIGURE_AXE_MAX_LABEL = 'Max.'
export const FIGURE_AXE_ETENDUE_AUTO_LABEL = 'Étendue auto'
export const FIGURE_AXE_ETENDUE_INVALIDE_TEXT = 'Le minimum doit être inférieur au maximum.'
/** Une borne illisible n'est pas une inversion : elle le dit à part (#1612 retour). */
export const FIGURE_AXE_ETENDUE_NOMBRE_TEXT = 'Saisissez un nombre.'
/** L'Étendue écrite ne peut pas s'appliquer aux données actuelles (#1612 retour). */
export const FIGURE_AXE_ETENDUE_IGNOREE_TEXT = 'Étendue ignorée : les bornes écrites ne laissent aucun domaine dessiné avec les données actuelles.'

/** Le résumé de l'Étendue d'un axe numérique, bornes formatées sur la loi française des nombres. */
export function figurePresentationResumeEtendue(minimum?: number, maximum?: number): string {
  if (minimum === undefined && maximum === undefined) return FIGURE_AXE_ETENDUE_AUTO_LABEL
  if (minimum !== undefined && maximum !== undefined) {
    return `${FIGURE_AXE_ETENDUE_LABEL} ${formaterNombreFR(minimum)} – ${formaterNombreFR(maximum)}`
  }
  if (minimum !== undefined) return `${FIGURE_AXE_ETENDUE_LABEL} dès ${formaterNombreFR(minimum)}`
  return `${FIGURE_AXE_ETENDUE_LABEL} jusqu’à ${formaterNombreFR(maximum!)}`
}

/** La phrase du compte des valeurs hors de l'Étendue, pendant l'édition. */
export function figurePresentationHorsEtendueText(total: number): string {
  return `${total} valeur${total > 1 ? 's' : ''} hors de l’étendue — flèche affichée au bord de l’axe`
}

export function figurePresentationResumeAxeNumerique(etat: {
  ticksVisible: boolean
  labelsVisible: boolean
  format: FigureAxisFormat
  minimum?: number
  maximum?: number
}): string {
  return [
    etat.ticksVisible ? FIGURE_AXE_GRADUATIONS_LABEL : FIGURE_AXE_SANS_GRADUATIONS_LABEL,
    etat.labelsVisible ? FIGURE_AXE_ETIQUETTES_LABEL : FIGURE_AXE_SANS_ETIQUETTES_LABEL,
    FIGURE_AXE_FORMAT_LABELS[etat.format],
    figurePresentationResumeEtendue(etat.minimum, etat.maximum),
  ].join(' · ')
}

export function figurePresentationResumeAxeCategorie(etat: {
  labelsVisible: boolean
  inclineLabels: boolean
  renommes: number
}): string {
  if (!etat.labelsVisible) return FIGURE_AXE_SANS_ETIQUETTES_LABEL
  const morceaux = [FIGURE_AXE_ETIQUETTES_LABEL]
  if (etat.inclineLabels) morceaux.push('inclinées')
  if (etat.renommes > 0) morceaux.push(`${etat.renommes} renommé${etat.renommes > 1 ? 's' : ''}`)
  return morceaux.join(' · ')
}

/** Le résumé de la cellule « Axes » de la bande des dimensions. */
export function figurePresentationResumeAxes(
  lignes: readonly { axe: FigureAxisKey; summary: string }[],
): string {
  if (!lignes.length) return FIGURE_AXE_AUCUN_LABEL
  return lignes.map((ligne) => `${ligne.axe.toUpperCase()} : ${ligne.summary}`).join(' — ')
}

export function figurePresentationRenommerCategorieAriaLabel(libelle: string): string {
  return `${FIGURE_AXE_RENOMMER_LIBELLES_LABEL} : ${libelle}`
}

/** Le libellé lecteur d'une marque pour la ligne « Type » (jamais un code). */
export const FIGURE_MARK_TYPE_LABELS: Readonly<Record<string, string>> = {
  point: 'Nuage',
  bar: 'Barres',
  line: 'Courbe',
  arc: 'Anneau',
}
export function figureMarkTypeLabel(mark: string): string {
  return FIGURE_MARK_TYPE_LABELS[mark] ?? ''
}
export function figurePresentationResumeTextes(actifs: number, total: number): string {
  return `${actifs} / ${total} ${actifs > 1 ? 'affichés' : 'affiché'}`
}
export function figurePresentationBasculeLabel(label: string, actif: boolean): string {
  return actif ? `Masquer : ${label}` : `Afficher : ${label}`
}
export function figurePresentationNueActionLabel(actif: boolean): string {
  return actif ? FIGURE_PRESENTATION_RETABLIR_TEXTES_LABEL : FIGURE_PRESENTATION_MASQUER_TEXTES_LABEL
}
export const FIGURE_ALIGNER_GAUCHE_LABEL = 'Aligner à gauche'
export const FIGURE_RETABLIR_LABEL = 'Rétablir'
export const FIGURE_COMMANDES_LABEL = 'Commandes de la figure'
export const FIGURE_RETIRER_LABEL = 'Retirer la figure'
export const FIGURE_SOURCES_CHARGEMENT_TEXT = 'Chargement des sources…'

/** La ligne de Sources sous la figure. */
export const FIGURE_SANS_SOURCE_TEXT = 'Aucune source pour cette figure.'

/** Le titre d'axe éditable, nommé pour les technologies d'assistance. */
export function figureTitreAxeLabel(axe: 'x' | 'y'): string {
  return axe === 'x' ? 'Titre de l’axe des abscisses' : 'Titre de l’axe des ordonnées'
}

/* -------------------------------------------------------------- Format */

/** Le Format de rendu : Web aujourd'hui, A4 et Diapositives à venir. */
export const FORMAT_LABEL = 'Format'
export const FORMAT_BIENTOT_LABEL = 'bientôt'
/** Le sélecteur de Format d'aperçu de la toile de l'Éditeur de figure (#1667) : aperçu seul, jamais stocké. */
export const FORMAT_APERCU_LABEL = 'Format d’aperçu'

export type IdFormat = 'web' | 'a4' | 'diapositives' | 'telephone'

export interface ChoixFormat {
  id: IdFormat
  label: string
  disponible: boolean
  /**
   * La largeur de la colonne du Format en px CSS — la colonne où le Cahier
   * pose réellement ses Figures dans ce Format. Absente tant que le Format
   * n'est pas disponible : elle arrivera avec lui (A4, Diapositives), et le
   * sélecteur d'aperçu (#1667) listera alors le Format automatiquement.
   */
  largeurColonnePx?: number
  /**
   * Aperçu seul (#1667) : le Format n'existe que comme largeur de toile dans
   * l'Éditeur de figure — ce n'est pas un Format du Cahier. Le sélecteur de
   * Format du Cahier (Atelier) ne liste que les Formats du Cahier.
   */
  apercuSeul?: boolean
}

/**
 * La colonne de contenu CSS du Cahier Web à la référence bureau 1440 px
 * (`CAHIER_FIGURE_ROW.desktopViewportPx` : colonne principale 1140.4 px,
 * moins 2 px de bordure et 2×64 px de marges intérieures) — la référence
 * bureau choisie pour rendre les Figures, pas une mesure PDF. Propriétaire
 * unique de la valeur : le contrat `FORMATS` ci-dessous la reprend, et la
 * grammaire PDF (`cahierPdfGrammaire`) la dérive d'ici.
 */
export const LARGEUR_COLONNE_WEB_PX = 1010.4

/**
 * La colonne de contenu CSS du Cahier à la référence téléphone 390 px
 * (la largeur téléphone de référence de `DESIGN.md` et des scripts de
 * vérification) : sur téléphone, la grille du lecteur annule la marge
 * `--grid-margin-mobile` du conteneur de route (`cahierShell.css`), et la
 * Page pose 2×16 px de marges intérieures sans bordure (`atelierPage.css`,
 * `--space-4`) — soit 390 − 2×16 = 358 px, la colonne où la page pose ses
 * Figures sur téléphone. Propriétaire unique de la valeur : le contrat
 * `FORMATS` ci-dessous la reprend, comme pour le Web.
 */
export const LARGEUR_COLONNE_TELEPHONE_PX = 358

export const FORMATS: readonly ChoixFormat[] = [
  { id: 'web', label: 'Web', disponible: true, largeurColonnePx: LARGEUR_COLONNE_WEB_PX },
  { id: 'telephone', label: 'Téléphone', disponible: true, largeurColonnePx: LARGEUR_COLONNE_TELEPHONE_PX, apercuSeul: true },
  { id: 'a4', label: 'A4', disponible: false },
  { id: 'diapositives', label: 'Diapositives', disponible: false },
]


export const APERCU_LABEL = 'Aperçu'
export const MODIFIER_LABEL = 'Modifier'
