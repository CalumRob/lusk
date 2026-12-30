import type { Component } from 'vue'

import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import type { FigureModel } from '../grammar'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigurePrereglage } from '../prereglages'
import type { FiltreSpecData } from '../core/filtre'
import type { ListeConditionsCahier } from '../../conditions/listeCahier'
import type { FigureBarsSpec } from '../barres/types'
import type { FigureCourbeSpec } from '../courbe/types'
import type { FigureAnneauSpec } from '../anneau/types'
import type { OngletDonnee } from '../OngletsDonnees.vue'
import type { ModifsSelection, ToucheSelection } from './selection'
import type { AlignementFigure, HauteurFigure } from '../../document'
import type {
  CahierFigureSpec, CahierFigureSpecResolu, FigureCell, FigureColourSource, FigureCouleurSourcePar, FigureEncoding, FigureLevel,
} from '../types'

/** Un clic dans la liste des indicateurs (la ressource, et la valeur de détail qui a matché). */
export type ChoixRessource = {
  resource: FigureDiscoveryResource
  preselect?: { coordinate: string; value: string } | null
}

export type OngletPanneau = 'donnees' | 'filtre' | 'territoire'

/**
 * La sélection multiple du catalogue de Cellules (#1574) : une capacité
 * partagée par les panneaux qui ajoutent plusieurs Cellules d'un coup (Barres
 * et Courbe ; l'Anneau #1575 la réutilisera). L'hôte ne connaît que ce contrat
 * et affiche la bascule de chaque choix, le compte et l'action « Ajouter » ;
 * chaque panneau la construit
 * avec `creerSelectionMultiple` (outils.ts) en fournissant sa conversion en
 * Cellule et son unique ajout au brouillon.
 *
 * La sélection est un état de session : elle retient la Cellule résolue au
 * moment de la bascule (présélection comprise) et c'est cette Cellule qui est
 * ajoutée par `ajouter()`, en un changement de la part de la marque.
 */
export interface SelectionMultiplePanneau {
  /** Le nombre de Cellules sélectionnées, dans l'ordre de sélection. */
  readonly nombre: number
  /** Les choix catalogue sélectionnés, dans leur ordre de sélection. */
  readonly choix: readonly ChoixRessource[]
  /** Les Cellules résolues des choix sélectionnés, dans l'ordre de sélection (jamais recalculées). */
  readonly cellules: readonly FigureCell[]
  /** La clé de l'ancre (dernier élément cliqué), ou null (#1578). */
  readonly ancre: string | null
  /** Une Cellule sélectionnée appartient-elle à la ressource de ce choix ? */
  estSelectionne(hit: ChoixRessource): boolean
  /** Ce choix peut-il entrer dans la sélection (Cellule complète et éligible) ? */
  estSelectionnable(hit: ChoixRessource): boolean
  /**
   * Pourquoi la bascule de ce choix est indisponible (ligne grisée ou Cellule
   * non résoluble), ou null quand elle est basculable (y compris cochée, pour
   * la retirer).
   */
  raisonNonSelectionnable(hit: ChoixRessource): string | null
  /** Clic simple : ce choix seul (sans ajout au brouillon) (#1578). */
  cliquer(hit: ChoixRessource): void
  /** Ajoute un choix (sa Cellule résolue) ou retire toutes les Cellules de sa ressource (tick, Ctrl+clic, Espace). */
  basculer(hit: ChoixRessource): void
  /** Maj + clic : remplit de l'ancre à ce choix dans `ordre`, en sautant les inéligibles. */
  etendre(hit: ChoixRessource, ordre: readonly ChoixRessource[]): void
  /** Clic complet selon ses modificateurs (Ctrl/Cmd, Maj) (#1578). */
  clic(hit: ChoixRessource, modifs: Partial<ModifsSelection>, ordre: readonly ChoixRessource[]): void
  /** Clic sur le vide, hors de tout choix : vide la sélection. */
  clicAilleurs(): void
  /** Double-clic : ce choix seul s'il ne l'est pas, puis commet la sélection. */
  doubleClic(hit: ChoixRessource): boolean
  /** Le prochain choix éligible dans `ordre`, ou null (#1578). */
  voisin(hit: ChoixRessource, direction: 'ArrowUp' | 'ArrowDown', ordre: readonly ChoixRessource[]): ChoixRessource | null
  /** Remplace les Cellules retenues d'un choix déjà sélectionné (détail édité, #1578). */
  actualiserCellules(hit: ChoixRessource, cellules: readonly FigureCell[]): void
  /**
   * Retire ce choix de la sélection (ex. ses Cellules viennent d'entrer dans le
   * brouillon par le commit du détail), sans toucher aux autres choix en
   * attente ni au brouillon. Sans effet s'il n'y est pas (#1578 suite).
   */
  retirerChoix(hit: ChoixRessource): void
  /** Touche clavier de la liste : Espace bascule, Maj+Haut/Bas étend, Entrée commet. */
  touche(
    hit: ChoixRessource | null,
    touche: ToucheSelection,
    ordre: readonly ChoixRessource[],
    modifs?: Partial<ModifsSelection>,
  ): boolean
  /** Vide la sélection sans toucher au brouillon. */
  vider(): void
  /** Le libellé de l'action « Ajouter » pour la sélection courante. */
  libelleAjouter(): string
  /** Ajoute toutes les Cellules sélectionnées au brouillon en un seul changement. */
  ajouter(): boolean
}

/**
 * Le pont entre le dialogue (hôte) et le panneau d'une marque (#1556) : état
 * partagé et actions communes. Le panneau possède son parcours de sélection ;
 * l'hôte possède le brouillon actif, les onglets partagés et le commit unique.
 */
export interface EnvironnementPanneau {
  discovery(): readonly FigureDiscoveryResource[]
  reference(): readonly Territoire[]
  territoire(): Territoire | null
  targetEncoding(): FigureEncoding | 'filtre' | null

  brouillonActif(): CahierFigureSpec
  /** La spec d'origine du document en édition (null à l'insertion). */
  specOrigine?(): CahierFigureSpec | null
  selectedResourceId(): string | null
  setSelectedResourceId(id: string | null): void
  selectedResource(): FigureDiscoveryResource | null
  draftCoords(): Record<string, string>
  setDraftCoords(coords: Record<string, string>): void
  detailFiltersReset(): void

  activeEncoding(): FigureEncoding | null
  setActiveEncoding(enc: FigureEncoding | null): void
  onglet(): OngletPanneau
  setOnglet(onglet: OngletPanneau): void
  niveauActif(): FigureLevel
  requiredEncodings(): readonly FigureEncoding[]
  encodagesActifs(): CahierFigureSpec['encodings']
  celluleValide(cell: FigureColourSource | null | undefined, level?: FigureLevel): boolean
  etatEncodage(enc: FigureEncoding): string
  resumeFiltre(): string
  /** La liste des Conditions du Cahier en brouillon (#1654). */
  conditionsDuCahier(): ListeConditionsCahier
  draftFiltre(): FiltreSpecData
  setDraftFiltre(filtre: FiltreSpecData): void

  appliquerAuBrouillon(operation: (spec: CahierFigureSpec) => CahierFigureSpec): void
  resetDetail(): void
  selectEncoding(enc: FigureEncoding): void
  nextEncoding(enc: FigureEncoding | null): FigureEncoding | null
  nextRequiredEmpty(enc: FigureEncoding | null): FigureEncoding | null
  applyCurrentToEncoding(): boolean
  chargerEncodageDansDetail(enc: FigureEncoding | null): void
  isPhone(): boolean
  setMobileStep(step: 'list' | 'details'): void
}

/**
 * Le contrôleur d'un panneau de marque : son état de session, son parcours de
 * sélection, ses libellés et ses règles d'éligibilité. Le composant
 * `Panneau*.vue` est sa vue.
 *
 * Seul le socle est obligatoire ; une capacité propre à une marque (axe,
 * filtre par segments, partie de toile, sources de Couleur…) est optionnelle.
 * L'hôte les appelle avec `?.` et un défaut neutre : aucune marque n'implémente
 * le contrat d'une autre avec des constantes vides.
 */
export interface ControleurPanneau {
  /**
   * Les clés des cibles choisies DEPUIS LA TOILE (Barres : segments de la portée
   * de filtre ; Anneau : parts sélectionnées sur la toile ; Courbe : séries
   * cliquées sur le dessin, #1488 restauré en revue round 5), synchronisées
   * vers les lignes de l'onglet Territoire(s) : la toile unique de gauche
   * porte le choix, la section Territoire(s) le reflète.
   */
  readonly selectionCiblesDepuisToile?: readonly string[]
  readonly onglets: readonly OngletDonnee[]
  readonly niveauVisible: boolean
  readonly ariaLabelOnglets: string | undefined
  readonly sourcesCouleur?: readonly { par: FigureCouleurSourcePar; label: string; actif: boolean }[]
  readonly couleurEstDefaut?: boolean
  /** La sélection multiple du catalogue, si la marque prend plusieurs Cellules à la fois (#1574). */
  readonly selectionMultiple?: SelectionMultiplePanneau
  /**
   * La sélection catalogue à commettre au Valider, même quand l'hôte la masque
   * (mode remplacement d'une Courbe) : les ticks en attente survivent aux
   * changements de cible (#1574 C2) et Valider doit les commettre plutôt que
   * les perdre. Défaut quand absent : `selectionMultiple`.
   */
  readonly selectionValidation?: SelectionMultiplePanneau

  reinitialiser?(): void
  reinitialiserDetail?(): void
  normaliserBrouillon?(spec: CahierFigureSpec): CahierFigureSpec
  signatureApercu?(): string
  niveauInitial(level: FigureLevel): FigureLevel
  encodageInitial?(spec: CahierFigureSpec | null, prereglage: FigurePrereglage): FigureEncoding | null
  quitterMarque?(): void
  entrerMarque(prereglage: FigurePrereglage): void
  changerPrereglageAuSeinMarque(next: FigurePrereglage): void

  choisirRessource(hit: ChoixRessource): void
  confirmer(): 'valider' | 'handled'
  /**
   * Commet l'ajout en attente du détail avant Valider. True si rien n'était en
   * attente ou si l'ajout a été appliqué ; false si un ajout tenté a été
   * refusé (le dialogue reste ouvert, le refus est porté par le panneau).
   */
  commettreAvantValider(): boolean
  selectionPendanteComplete?(): boolean
  estCompletPourValider(spec: CahierFigureSpec): boolean
  raisonIndisponible?(resource: FigureDiscoveryResource): string | null
  libelleAction?(): string | undefined
  surCoord(name: string, value: string): void
  valeursChoisies(coordName: string): string[]

  /** Éligibilité d'un choix contre la figure seule, sans la sélection en attente (#1578). */
  raisonIndisponibleHorsSelection?(resource: FigureDiscoveryResource): string | null
  /** Les Cellules que le détail ouvert produirait maintenant (même loi que son ajout). */
  cellulesDetailEnCours?(): readonly FigureCell[]

  /* Capacité sélection de liste des valeurs d'une coordonnée (#1578). */
  clicValeur?(coordName: string, valeur: string, modifs: ModifsSelection, ordre: readonly string[]): void
  doubleClicValeur?(coordName: string, valeur: string): void
  voisinValeur?(
    coordName: string,
    valeur: string,
    direction: 'ArrowUp' | 'ArrowDown',
    ordre: readonly string[],
  ): string | null
  toucheValeur?(
    coordName: string,
    valeur: string | null,
    touche: ToucheSelection,
    ordre: readonly string[],
    modifs?: Partial<ModifsSelection>,
  ): boolean
  clicValeursAilleurs?(coordName?: string): void

  /* Capacité axe (Courbe). */
  aideAxe?(): string | null
  aideMulti?(): string | null
  estCoordAxe?(coordName: string): boolean
  texteCoordAxe?(coordName: string): string | null
  peutChoisirAxe?(coordName: string): boolean
  libelleChoisirAxe?(): string | null
  choisirAxe?(nom: string): void

  surOnglet(id: string): void

  /* Capacité filtre / segments (Barres, ou parties d'onglet Territoire). */
  filtreFigure?(): FiltreSpecData
  synchroniserFiltreFigure?(filtre: FiltreSpecData): void
  surDraftFiltre?(next: FiltreSpecData): void
  erreurFiltreSupplementaire?(): { message: string } | null
  appliquerApercu?(spec: CahierFigureSpec): CahierFigureSpec
  appliquerFiltresSegments?(spec: CahierFigureSpec): CahierFigureSpec
  filtresSegmentsTerritoire?(): Record<string, FiltreSpecData>
  territoiresSegments?(): Territoire[]
  apercuFiltre?(modele: FigureModel | null, specApercu: CahierFigureSpec | null): string | null | undefined
  surSelectionTerritoireFiltre?(cles: readonly string[]): void

  /** La Cellule de l'indicateur choisi dans le catalogue, ou null. */
  celluleCourante?(): FigureCell | null
  /** Le dernier ajout a-t-il été refusé (ex. groupe plein) ? Message de retour, ou null. */
  retourAjoutRefuse?(): string | null

  /* Capacité partie de toile / Territoire(s) (Barres, Courbe ou Anneau). */
  partieBars?: FigureBarsSpec
  partieCourbe?: FigureCourbeSpec
  partieAnneau?: FigureAnneauSpec
  surPartieBars?(bars: FigureBarsSpec): void
  surPartieCourbe?(courbe: FigureCourbeSpec): void
  surPartieAnneau?(anneau: FigureAnneauSpec): void

  effacerEncodage(enc: FigureEncoding): void
  niveauxCiblesCouleur(spec: CahierFigureSpec): FigureLevel[]
}

/** Les props communes passées par l'hôte au composant panneau actif. */
export interface PropsPanneau {
  controleur: ControleurPanneau
  brouillon: CahierFigureSpec
  /**
   * Le brouillon résolu (filtre sur les lettres du Cahier), pour les rendus qui
   * lisent une spec résolue — la toile du Nuage via `propsEditeur` (#1663 revue).
   */
  specResolue?: CahierFigureSpecResolu | null
  /** La catégorie de hauteur de la Figure éditée, pour la toile (défaut `normal`). */
  hauteurFigure?: HauteurFigure
  /** L'alignement du Brouillon (#1666), pour les marges de la boîte de la toile (défaut `left`). */
  alignementFigure?: AlignementFigure
  /**
   * La taille RÉELLE de la Figure dans le Format courant, en px (#1663 revue
   * round 10) : seule la figure est disposée à cette largeur puis réduite
   * (`echelleFigure`) ; barre d'outils et éditeurs par ligne restent à 1:1.
   */
  largeurFigurePx?: number
  /** Le facteur de réduction uniforme de la figure pour tenir dans la zone. */
  echelleFigure?: number
  /** La largeur réduite de la figure (place exacte dans la colonne). */
  largeurFigureReduitePx?: number
  /** La hauteur réduite de la figure (place exacte dans la colonne). */
  hauteurFigureReduitePx?: number
  modele: FigureModel | null
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
  territoire: Territoire | null
  loading: boolean
  activeEncoding: FigureEncoding | null
  onglet: OngletPanneau
  cohorts: readonly AdmittedCohort[]
  /**
   * Les éléments de texte présents dans le Brouillon (#1666) : la toile lit la
   * même présence que la page (sans `figureAxisY`, aucun titre d'axe Y n'est
   * réservé ; sans `figureLegend`, aucune légende n'est dessinée) ; absent =
   * tous présents (montages isolés des panneaux).
   */
  elementsPresents?: readonly string[]
}

/** Entrée du registre des panneaux, clé = nom de panneau du descripteur de marque. */
export interface EntreeRegistrePanneau {
  composant: Component
  creer(env: EnvironnementPanneau): ControleurPanneau
}
