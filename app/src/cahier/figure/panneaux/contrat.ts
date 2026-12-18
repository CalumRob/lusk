import type { Component } from 'vue'

import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import type { FigureModel } from '../grammar'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigurePrereglage } from '../prereglages'
import type { FiltreSpecData } from '../core/filtre'
import type { FigureBarsSpec } from '../barres/types'
import type { FigureCourbeSpec } from '../courbe/types'
import type { OngletDonnee } from '../OngletsDonnees.vue'
import type {
  CahierFigureSpec, FigureCell, FigureColourSource, FigureCouleurSourcePar, FigureEncoding, FigureLevel,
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
  /** Ajoute un choix (sa Cellule résolue) ou retire toutes les Cellules de sa ressource. */
  basculer(hit: ChoixRessource): void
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
  readonly onglets: readonly OngletDonnee[]
  readonly niveauVisible: boolean
  readonly ariaLabelOnglets: string | undefined
  readonly sourcesCouleur?: readonly { par: FigureCouleurSourcePar; label: string; actif: boolean }[]
  readonly couleurEstDefaut?: boolean
  /** La sélection multiple du catalogue, si la marque prend plusieurs Cellules à la fois (#1574). */
  readonly selectionMultiple?: SelectionMultiplePanneau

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
  commettreAvantValider(): void
  selectionPendanteComplete?(): boolean
  estCompletPourValider(spec: CahierFigureSpec): boolean
  raisonIndisponible?(resource: FigureDiscoveryResource): string | null
  libelleAction?(): string | undefined
  surCoord(name: string, value: string): void
  valeursChoisies(coordName: string): string[]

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

  /* Capacité partie de toile / Territoire(s) (Barres ou Courbe). */
  partieBars?: FigureBarsSpec
  partieCourbe?: FigureCourbeSpec
  surPartieBars?(bars: FigureBarsSpec): void
  surPartieCourbe?(courbe: FigureCourbeSpec): void

  effacerEncodage(enc: FigureEncoding): void
  niveauxCiblesCouleur(spec: CahierFigureSpec): FigureLevel[]
}

/** Les props communes passées par l'hôte au composant panneau actif. */
export interface PropsPanneau {
  controleur: ControleurPanneau
  brouillon: CahierFigureSpec
  modele: FigureModel | null
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
  territoire: Territoire | null
  loading: boolean
  activeEncoding: FigureEncoding | null
  onglet: OngletPanneau
  cohorts: readonly AdmittedCohort[]
}

/** Entrée du registre des panneaux, clé = nom de panneau du descripteur de marque. */
export interface EntreeRegistrePanneau {
  composant: Component
  creer(env: EnvironnementPanneau): ControleurPanneau
}
