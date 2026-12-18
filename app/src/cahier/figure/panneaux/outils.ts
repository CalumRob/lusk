import { ref } from 'vue'

import { compterMembresGenerateur, regionDeLaReference, sourceDeBinding } from '../core/generateur'
import { estChoixSourceCouleur } from '../core/source'
import { resoudreFiltre, type FiltreSpecData } from '../core/filtre'
import type { FigureTerritoryBinding } from '../barres/types'
import type { Territoire } from '@/payload/types'
import type { ChoixRessource, EnvironnementPanneau, SelectionMultiplePanneau } from './contrat'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureCell, FigureCouleurSourcePar, FigureEncoding } from '../types'
import { definirEncodage, retirerEncodage as retirerEncodageSpec } from '../operations'
import { barresVides } from '../barres/brouillon'
import { courbeVide } from '../courbe/brouillon'
import { FIGURE_COULEUR_PAR_INDICATEUR_LABEL, FIGURE_COULEUR_PAR_TERRITOIRE_LABEL, FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT } from '@/cahier/content'
import type { FigureBarsSpec } from '../barres/types'
import type { FigureCourbeSpec } from '../courbe/types'

/** Partie Barres neutre (vide) pour l'hôte quand le panneau actif n'en porte pas. */
export function partieBarsVide(): FigureBarsSpec { return barresVides() }
/** Partie Courbe neutre (vide) pour l'hôte quand le panneau actif n'en porte pas. */
export function partieCourbeVide(): FigureCourbeSpec { return courbeVide() }

/** Copie profonde d'un brouillon de filtre (jamais partagé entre portées). */
export function copieFiltre(filtre: FiltreSpecData): FiltreSpecData {
  return JSON.parse(JSON.stringify(filtre)) as FiltreSpecData
}

/** Un brouillon de filtre vide. */
export function filtreVide(): FiltreSpecData {
  return { conditions: {}, expression: '', auto: true }
}

/** Les coordonnées initiales d'une ressource choisie : valeur de recherche, sinon défaut déclaré. */
export function coordonneesInitiales(hit: ChoixRessource): Record<string, string> {
  const r = hit.resource
  const coords: Record<string, string> = {}
  for (const coord of r.cellule?.coordinates ?? []) {
    const fromSearch = hit.preselect && hit.preselect.coordinate === coord.name ? hit.preselect.value : null
    const fromDefault = r.cellule?.default_point?.[coord.name]
    const chosen = fromSearch ?? fromDefault ?? null
    if (chosen) coords[coord.name] = chosen
  }
  return coords
}

/** La lecture d'une coordonnée déclare-t-elle des valeurs (l'écran de détails a du sens) ? */
export function aDesDetails(resource: FigureDiscoveryResource): boolean {
  return (resource.cellule?.coordinates ?? []).length > 0
}

/**
 * Un encodage actif sans écran de détails s'applique au clic ; on passe au
 * requis suivant s'il en reste un. Renvoie true quand la sélection a avancé
 * vers l'encodage suivant (l'appelant n'ouvre alors pas les détails mobiles).
 */
export function appliquerEncodageSansDetails(env: EnvironnementPanneau, hit: ChoixRessource, coords: Record<string, string>): boolean {
  const enc = env.activeEncoding()
  if (!enc || aDesDetails(hit.resource)) return false
  env.appliquerAuBrouillon((spec) => definirEncodage(spec, enc, { resource: hit.resource.resource_id, coordinates: { ...coords } }))
  const next = env.nextRequiredEmpty(enc)
  if (!next) return false
  env.selectEncoding(next)
  return true
}

/** L'erreur d'expression d'un brouillon de filtre (conditions non vides), ou null. */
export function erreurExpressionDeFiltre(filtre: FiltreSpecData | null | undefined): { message: string } | null {
  return filtre && Object.keys(filtre.conditions).length ? resoudreFiltre(filtre).erreur : null
}

export interface LectureTerritoire {
  reference: readonly Territoire[]
  territoire: Territoire | null
}

/** Navigation commune des onglets Données / Territoire(s) / Couleur / Filtre des marques à toile. */
export function basculerOngletToile(env: EnvironnementPanneau, id: string): void {
  const quitteCouleur = env.activeEncoding() === 'colour' && id !== 'colour'
  if (id === 'colour') {
    env.setOnglet('donnees')
    env.setActiveEncoding('colour')
    env.resetDetail()
    env.chargerEncodageDansDetail('colour')
    return
  }
  if (quitteCouleur) env.resetDetail()
  if (id === 'filtre') { env.setOnglet('filtre'); env.setActiveEncoding(null); return }
  if (id === 'territoire') { env.setOnglet('territoire'); env.setActiveEncoding(null); return }
  env.setOnglet('donnees')
  env.setActiveEncoding(null)
}

/** La Couleur d'une marque à toile est-elle restée sur son défaut ({ kind: 'source', par: 'cellule' }) ? */
export function couleurToileEstDefaut(env: EnvironnementPanneau): boolean {
  const colour = env.encodagesActifs().colour
  return estChoixSourceCouleur(colour) && colour.par === 'cellule'
}

/** Les deux choix « par territoire » / « par indicateur » de la Couleur d'une marque à toile. */
export function sourcesCouleurToile(env: EnvironnementPanneau): readonly { par: FigureCouleurSourcePar; label: string; actif: boolean }[] {
  const colour = env.encodagesActifs().colour
  const sourcePar = estChoixSourceCouleur(colour) ? colour.par : null
  return [
    { par: 'territoire', label: FIGURE_COULEUR_PAR_TERRITOIRE_LABEL, actif: sourcePar === 'territoire' },
    { par: 'cellule', label: FIGURE_COULEUR_PAR_INDICATEUR_LABEL, actif: sourcePar === 'cellule' },
  ]
}

/** La marque à toile remet sa Couleur au défaut plutôt que de la retirer. */
export function effacerEncodageToile(env: EnvironnementPanneau, enc: FigureEncoding): void {
  if (enc === 'colour') {
    env.appliquerAuBrouillon((spec) => definirEncodage(spec, 'colour', { kind: 'source', par: 'cellule' }))
  } else {
    env.appliquerAuBrouillon((spec) => retirerEncodageSpec(spec, enc))
  }
}

/** Les territoires résolus d'un rattachement, comme la composition. */
export function territoiresDeBinding(binding: FigureTerritoryBinding, lecture: LectureTerritoire): Territoire[] {
  if (binding.kind === 'generator') {
    return [...compterMembresGenerateur(binding.source, binding.level, null, lecture.reference, {
      cahier: lecture.territoire,
    }).eligibles]
  }
  const territoire = sourceDeBinding(binding)
  if (territoire.kind === 'fixed') {
    const { type, id } = territoire
    const trouve = lecture.reference.find((t) => t.type === type && t.territoire === id)
    // Même résolution que la composition : un fixe absent de la référence garde son niveau déclaré, jamais rien.
    return [trouve ?? { territoire: id, type, nom: id, departement: null, epci: null }]
  }
  // Lié au Cahier sans territoire de page : la région de la référence, comme `resoudreTerritoire`.
  const resolu = lecture.territoire ?? regionDeLaReference(lecture.reference)
  return resolu ? [resolu] : []
}

/**
 * Le verrou d'unité effectif d'une part de figure : celui de ses éléments,
 * sinon celui de la première Cellule de la sélection multiple en cours (#1574),
 * jugée dans l'ordre d'ajout. Une figure vide et sans sélection accepte tout.
 */
export function verrouUniteEffectif(options: {
  aDesElementsFigure: boolean
  uniteFigure: string | null
  aUneSelection: boolean
  uniteSelection: string | null
}): { readonly verrou: string | null; readonly figureVide: boolean } {
  if (options.aDesElementsFigure) return { verrou: options.uniteFigure, figureVide: false }
  if (options.aUneSelection) return { verrou: options.uniteSelection, figureVide: false }
  return { verrou: null, figureVide: true }
}

/** Une coordonnée déclarée minimale pour les choix de valeurs par coordonnée (#1574). */
export interface CoordonneeValeurs {
  name: string
  values: readonly { value: string }[]
}

/**
 * Bascule une valeur dans les valeurs retenues d'une coordonnée (#1574) :
 * l'ordre retenu est l'ordre DÉCLARÉ par la ressource, jamais l'ordre des
 * clics (la loi de la Courbe depuis #1471, partagée par les panneaux).
 */
export function basculerValeurDeclaree(
  choisies: readonly string[],
  declarees: readonly { value: string }[],
  valeur: string,
): string[] {
  const ensemble = new Set(choisies)
  if (ensemble.has(valeur)) ensemble.delete(valeur)
  else ensemble.add(valeur)
  return declarees.map((v) => v.value).filter((v) => ensemble.has(v))
}

/**
 * Les Cellules d'une sélection de valeurs par coordonnée (#1574) : le produit
 * des valeurs retenues de chaque coordonnée, dans l'ordre déclaré de chacune.
 * Vide dès qu'une coordonnée n'a aucune valeur retenue. Aucune coordonnée
 * déclarée rend la Cellule sans coordonnée.
 */
export function cellulesCombinees(
  resource: string,
  coordonnees: readonly string[],
  declarees: readonly CoordonneeValeurs[],
  choisies: Readonly<Record<string, readonly string[]>>,
): FigureCell[] {
  let combinaisons: Array<Record<string, string>> = [{}]
  for (const name of coordonnees) {
    const declaree = declarees.find((coord) => coord.name === name)
    if (!declaree) return []
    const retenues = new Set(choisies[name] ?? [])
    const valeurs = declaree.values.map((v) => v.value).filter((v) => retenues.has(v))
    if (!valeurs.length) return []
    combinaisons = combinaisons.flatMap((combo) => valeurs.map((v) => ({ ...combo, [name]: v })))
  }
  return combinaisons.map((coordinates) => ({ resource, coordinates }))
}

/**
 * L'état de sélection multiple des valeurs d'une coordonnée au détail (#1574),
 * partagé par les panneaux Barres et Courbe : une seule implémentation de
 * l'initialisation depuis le point présélectionné/défaut, de la bascule en
 * ordre déclaré et du retrait d'une coordonnée (ex. devenue l'axe).
 */
export interface ValeursDetailMulti {
  /** Les valeurs retenues d'une coordonnée, dans l'ordre déclaré de la ressource. */
  valeursChoisies(coordName: string): string[]
  /** Toutes les valeurs retenues par coordonnée. */
  choisies(): Readonly<Record<string, readonly string[]>>
  /** Vrai quand cette coordonnée a un état retenu (même vide) pour la ressource courante. */
  definie(coordName: string): boolean
  /** Initialise les valeurs retenues depuis les coordonnées initiales d'un choix (présélection/défaut). */
  initialiser(
    resource: FigureDiscoveryResource,
    coords: Record<string, string>,
    excepter?: (coordName: string) => boolean,
  ): void
  /** Bascule une valeur d'une coordonnée déclarée (l'ordre déclaré est conservé). */
  basculer(coordName: string, valeur: string, declarees: readonly { value: string }[]): void
  /** Fixe les valeurs retenues d'une coordonnée (ex. remplacement d'une série, choix unique). */
  definir(coordName: string, valeurs: readonly string[]): void
  /** Retire une coordonnée de l'état (ex. devenue l'axe d'une Courbe). */
  retirer(coordName: string): void
  /** Réinitialise l'état du détail. */
  vider(): void
}

export function creerValeursDetailMulti(): ValeursDetailMulti {
  const parCoord = ref<Record<string, readonly string[]>>({})

  function valeursChoisies(coordName: string): string[] {
    return [...(parCoord.value[coordName] ?? [])]
  }
  function choisies(): Readonly<Record<string, readonly string[]>> { return parCoord.value }
  function definie(coordName: string): boolean {
    return Object.prototype.hasOwnProperty.call(parCoord.value, coordName)
  }
  function initialiser(
    resource: FigureDiscoveryResource,
    coords: Record<string, string>,
    excepter?: (coordName: string) => boolean,
  ): void {
    const next: Record<string, string[]> = {}
    for (const coord of resource.cellule?.coordinates ?? []) {
      if (excepter?.(coord.name)) continue
      const choisi = coords[coord.name]
      next[coord.name] = choisi ? [choisi] : []
    }
    parCoord.value = next
  }
  function basculer(coordName: string, valeur: string, declarees: readonly { value: string }[]): void {
    parCoord.value = {
      ...parCoord.value,
      [coordName]: basculerValeurDeclaree(valeursChoisies(coordName), declarees, valeur),
    }
  }
  function definir(coordName: string, valeurs: readonly string[]): void {
    parCoord.value = { ...parCoord.value, [coordName]: [...valeurs] }
  }
  function retirer(coordName: string): void {
    if (!definie(coordName)) return
    const next = { ...parCoord.value }
    delete next[coordName]
    parCoord.value = next
  }
  function vider(): void {
    if (Object.keys(parCoord.value).length) parCoord.value = {}
  }
  return { valeursChoisies, choisies, definie, initialiser, basculer, definir, retirer, vider }
}

/** Les règles propres à une marque pour la sélection multiple partagée du catalogue (#1574). */
export interface ReglesSelectionMultiple {
  /**
   * La Cellule que ce choix catalogue représente (sa valeur présélectionnée ou
   * son point par défaut), ou null quand il n'en porte pas une complète.
   */
  cellule(hit: ChoixRessource): FigureCell | null
  /**
   * La raison de griser ce choix, ou null : éligibilité, verrous d'axe et
   * d'unité, jugés sur le brouillon et la sélection en cours (ordre d'ajout).
   */
  raisonIndisponible(hit: ChoixRessource): string | null
  /**
   * La raison pour laquelle la Cellule de ce choix n'est pas résoluble d'un
   * clic multiple (détail incomplet, axe à désigner), quand la ligne reste
   * disponible pour l'addition simple (#1574). Null seulement si une Cellule
   * existe.
   */
  raisonCellule?(hit: ChoixRessource): string | null
  /** Ajoute les Cellules au brouillon en UN changement (une opération de figure) ; true si appliqué. */
  ajouter(cells: readonly FigureCell[]): boolean
  /** Le libellé de l'action d'ajout pour n Cellules sélectionnées. */
  libelle(nombre: number): string
}

/**
 * La capacité partagée de sélection multiple du catalogue (#1574). L'état
 * (les Cellules retenues, dans l'ordre où elles ont été désignées) et les
 * règles de bascule vivent ici, une seule fois pour toutes les marques qui
 * ajoutent plusieurs Cellules ; le panneau ne fournit que sa conversion en
 * Cellule, son éligibilité et son unique ajout au brouillon.
 *
 * La sélection retient la Cellule RÉSOLUE au moment de la bascule (la
 * présélection de la recherche comprise) : c'est cette Cellule qui sera
 * ajoutée, jamais une résolution refaite plus tard. Une ligne est cochée dès
 * qu'une Cellule retenue appartient à sa ressource, quelle que soit la
 * recherche courante ; la basculer à nouveau retire toutes les Cellules
 * retenues de cette ressource.
 */
export function creerSelectionMultiple(regles: ReglesSelectionMultiple): SelectionMultiplePanneau {
  interface ChoixResolu {
    readonly hit: ChoixRessource
    readonly cellule: FigureCell
  }
  const choix = ref<readonly ChoixResolu[]>([])

  function estSelectionne(hit: ChoixRessource): boolean {
    return choix.value.some((choix) => choix.cellule.resource === hit.resource.resource_id)
  }
  /** Résout une Cellule candidate une seule fois : la cellule ou la raison de son refus. */
  function resolution(hit: ChoixRessource): { cellule: FigureCell | null; raison: string | null } {
    const raisonLigne = regles.raisonIndisponible(hit)
    if (raisonLigne) return { cellule: null, raison: raisonLigne }
    const cellule = regles.cellule(hit)
    if (cellule === null) {
      return { cellule: null, raison: regles.raisonCellule?.(hit) ?? FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT }
    }
    return { cellule, raison: null }
  }
  /**
   * La raison pour laquelle la bascule de ce choix est indisponible : la ligne
   * grisée (unité, axe, éligibilité) ou la Cellule non résoluble d'un clic
   * multiple (détail incomplet, axe à désigner) — jamais un grisage muet. Null
   * quand le choix est basculable (y compris déjà sélectionné, pour le retirer).
   */
  function raisonNonSelectionnable(hit: ChoixRessource): string | null {
    if (estSelectionne(hit)) return null
    return resolution(hit).raison
  }
  function estSelectionnable(hit: ChoixRessource): boolean {
    return raisonNonSelectionnable(hit) === null
  }
  function basculer(hit: ChoixRessource): void {
    const resourceId = hit.resource.resource_id
    if (estSelectionne(hit)) {
      choix.value = choix.value.filter((choix) => choix.cellule.resource !== resourceId)
      return
    }
    const { cellule } = resolution(hit)
    if (!cellule) return
    choix.value = [...choix.value, {
      hit,
      cellule: { resource: cellule.resource, coordinates: { ...cellule.coordinates } },
    }]
  }
  function vider(): void {
    if (choix.value.length) choix.value = []
  }
  function cellules(): FigureCell[] {
    return choix.value.map((choix) => choix.cellule)
  }
  function ajouter(): boolean {
    const cells = cellules()
    if (!cells.length) return false
    const applique = regles.ajouter(cells)
    if (applique) vider()
    return applique
  }
  return {
    get nombre() { return choix.value.length },
    get choix() { return choix.value.map((choix) => choix.hit) },
    get cellules() { return cellules() },
    estSelectionne,
    estSelectionnable,
    raisonNonSelectionnable,
    basculer,
    vider,
    libelleAjouter: () => regles.libelle(choix.value.length),
    ajouter,
  }
}
