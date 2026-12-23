import { shallowRef } from 'vue'

import { compterMembresGenerateur, regionDeLaReference, sourceDeBinding } from '../core/generateur'
import { estChoixSourceCouleur } from '../core/source'
import { resoudreFiltre, type FiltreSpecData } from '../core/filtre'
import type { FigureTerritoryBinding } from '../barres/types'
import type { Territoire } from '@/payload/types'
import type { ChoixRessource, ControleurPanneau, EnvironnementPanneau, SelectionMultiplePanneau } from './contrat'
import {
  creerModeleSelection, type ModifsSelection, type ModeleSelectionListe, type ToucheSelection,
} from './selection'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureCell, FigureCouleurSourcePar, FigureEncoding } from '../types'
import { definirEncodage, retirerEncodage as retirerEncodageSpec } from '../operations'
import { barresVides } from '../barres/brouillon'
import { courbeVide } from '../courbe/brouillon'
import { FIGURE_COULEUR_PAR_INDICATEUR_LABEL, FIGURE_COULEUR_PAR_TERRITOIRE_LABEL, FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT } from '@/cahier/content'
import type { FigureBarsSpec } from '../barres/types'
import type { FigureCourbeSpec } from '../courbe/types'
import type { FigureAnneauSpec } from '../anneau/types'
import { anneauVide } from '../anneau/brouillon'

/** Partie Barres neutre (vide) pour l'hôte quand le panneau actif n'en porte pas. */
export function partieBarsVide(): FigureBarsSpec { return barresVides() }
/** Partie Courbe neutre (vide) pour l'hôte quand le panneau actif n'en porte pas. */
export function partieCourbeVide(): FigureCourbeSpec { return courbeVide() }
/** Partie Anneau neutre (vide) pour l'hôte quand le panneau actif n'en porte pas. */
export function partieAnneauVide(): FigureAnneauSpec { return anneauVide() }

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

/**
 * La Cellule complète de l'indicateur choisi dans le catalogue (sa ressource
 * et ses coordonnées en cours), ou null s'il en manque une : la même règle
 * pour « Utiliser l'indicateur choisi » et les panneaux Barres / Anneaux (#1581).
 */
export function celluleCouranteDe(env: EnvironnementPanneau): FigureCell | null {
  const res = env.selectedResource()
  if (!res) return null
  const coords = env.draftCoords()
  const declarees = res.cellule?.coordinates ?? []
  if (!declarees.every((coord) => Boolean(coords[coord.name]))) return null
  return {
    resource: res.resource_id,
    coordinates: Object.fromEntries(declarees.map((coord) => [coord.name, coords[coord.name]!])),
  }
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
 * L'état de sélection des valeurs d'une coordonnée au détail (#1574, #1578),
 * partagé par les panneaux Barres et Courbe : une seule implémentation de
 * l'initialisation depuis le point présélectionné/défaut, de la bascule en
 * ordre déclaré et du retrait d'une coordonnée (ex. devenue l'axe). Chaque
 * liste de valeurs d'une coordonnée est un modèle de sélection de liste
 * partagé (`creerModeleSelection`, selection.ts) : clic simple seul, Ctrl/Cmd
 * bascule, Maj étend dans l'ordre fourni, Espace bascule, Entrée commet.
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
  /** Clic simple / Ctrl / Maj sur une valeur (#1578). `ordre` est l'ordre affiché. */
  clic(
    coordName: string,
    valeur: string,
    modifs: Partial<ModifsSelection>,
    declarees: readonly { value: string }[],
    ordre?: readonly string[],
  ): void
  /** Double-clic sur une valeur : sélectionne seul puis commet le détail. */
  doubleClic(
    coordName: string,
    valeur: string,
    declarees: readonly { value: string }[],
  ): boolean
  /** Le prochain voisin éligible d'une valeur dans `ordre` (#1578). */
  voisin(
    coordName: string,
    valeur: string,
    direction: 'ArrowUp' | 'ArrowDown',
    declarees: readonly { value: string }[],
    ordre?: readonly string[],
  ): string | null
  /** Touche clavier sur une valeur : Espace bascule, Maj+Haut/Bas étend, Entrée commet. */
  touche(
    coordName: string,
    valeur: string | null,
    touche: ToucheSelection,
    declarees: readonly { value: string }[],
    ordre?: readonly string[],
    modifs?: Partial<ModifsSelection>,
  ): boolean
  /** Vide la sélection d'une coordonnée (ou de toutes) sans commettre. */
  viderSelection(coordName?: string): void
  /** Fixe les valeurs retenues d'une coordonnée (ex. remplacement d'une série, choix unique). */
  definir(coordName: string, valeurs: readonly string[]): void
  /** Retire une coordonnée de l'état (ex. devenue l'axe d'une Courbe). */
  retirer(coordName: string): void
  /** Réinitialise l'état du détail. */
  vider(): void
}

export interface OptionsValeursDetail {
  /** Commet les valeurs retenues du détail en UN changement ; true si appliqué. */
  commettre?: () => boolean
}

export function creerValeursDetailMulti(options?: OptionsValeursDetail): ValeursDetailMulti {
  const parCoord = shallowRef<Record<string, ModeleSelectionListe<string, string>>>({})
  const declareesParCoord = shallowRef<Record<string, readonly string[]>>({})

  function creerModeleCoord(): ModeleSelectionListe<string, string> {
    return creerModeleSelection<string, string>({
      cleCandidat: (valeur) => valeur,
      cleRetenu: (valeur) => valeur,
      raisonNonSelectionnable: () => null,
      retenir: (valeur) => valeur,
      commettre: () => (options?.commettre ? options.commettre() : false),
    })
  }
  function memoriserDeclarees(coordName: string, declarees: readonly { value: string }[]): void {
    const noms = declarees.map((v) => v.value)
    const anciennes = declareesParCoord.value[coordName]
    if (anciennes && anciennes.length === noms.length && anciennes.every((valeur, i) => valeur === noms[i])) {
      return
    }
    declareesParCoord.value = { ...declareesParCoord.value, [coordName]: noms }
  }
  function modelePour(
    coordName: string,
    declarees?: readonly { value: string }[],
  ): ModeleSelectionListe<string, string> {
    if (declarees) memoriserDeclarees(coordName, declarees)
    const existant = parCoord.value[coordName]
    if (existant) return existant
    const modele = creerModeleCoord()
    parCoord.value = { ...parCoord.value, [coordName]: modele }
    return modele
  }
  function ordonner(coordName: string, valeurs: readonly string[]): string[] {
    const declarees = declareesParCoord.value[coordName]
    if (!declarees) return [...valeurs]
    const rang = new Map(declarees.map((valeur, index) => [valeur, index]))
    return [...valeurs].sort((a, b) => (rang.get(a) ?? Number.MAX_SAFE_INTEGER) - (rang.get(b) ?? Number.MAX_SAFE_INTEGER))
  }
  function valeursChoisies(coordName: string): string[] {
    const modele = parCoord.value[coordName]
    return modele ? ordonner(coordName, modele.retenus) : []
  }
  function choisies(): Readonly<Record<string, readonly string[]>> {
    const out: Record<string, readonly string[]> = {}
    for (const coordName of Object.keys(parCoord.value)) out[coordName] = valeursChoisies(coordName)
    return out
  }
  function definie(coordName: string): boolean {
    return Object.prototype.hasOwnProperty.call(parCoord.value, coordName)
  }
  function initialiser(
    resource: FigureDiscoveryResource,
    coords: Record<string, string>,
    excepter?: (coordName: string) => boolean,
  ): void {
    const modeles: Record<string, ModeleSelectionListe<string, string>> = {}
    const declarees: Record<string, readonly string[]> = {}
    for (const coord of resource.cellule?.coordinates ?? []) {
      declarees[coord.name] = coord.values.map((v) => v.value)
      if (excepter?.(coord.name)) continue
      const choisi = coords[coord.name]
      const modele = creerModeleCoord()
      modele.definir(choisi ? [choisi] : [])
      modeles[coord.name] = modele
    }
    parCoord.value = modeles
    declareesParCoord.value = declarees
  }
  function basculer(coordName: string, valeur: string, declarees: readonly { value: string }[]): void {
    modelePour(coordName, declarees).basculer(valeur)
  }
  function ordreOuDeclarees(
    declarees: readonly { value: string }[],
    ordre?: readonly string[],
  ): readonly string[] {
    return ordre ?? declarees.map((v) => v.value)
  }
  function clic(
    coordName: string,
    valeur: string,
    modifs: Partial<ModifsSelection>,
    declarees: readonly { value: string }[],
    ordre?: readonly string[],
  ): void {
    const modele = modelePour(coordName, declarees)
    modele.clic(valeur, modifs, ordreOuDeclarees(declarees, ordre))
  }
  function doubleClic(
    coordName: string,
    valeur: string,
    declarees: readonly { value: string }[],
  ): boolean {
    return modelePour(coordName, declarees).doubleClic(valeur)
  }
  function voisin(
    coordName: string,
    valeur: string,
    direction: 'ArrowUp' | 'ArrowDown',
    declarees: readonly { value: string }[],
    ordre?: readonly string[],
  ): string | null {
    const modele = modelePour(coordName, declarees)
    return modele.voisin(valeur, direction, ordreOuDeclarees(declarees, ordre))
  }
  function touche(
    coordName: string,
    valeur: string | null,
    toucheDemandee: ToucheSelection,
    declarees: readonly { value: string }[],
    ordre?: readonly string[],
    modifs?: Partial<ModifsSelection>,
  ): boolean {
    const modele = modelePour(coordName, declarees)
    return modele.touche(valeur, toucheDemandee, ordreOuDeclarees(declarees, ordre), modifs)
  }
  function viderSelection(coordName?: string): void {
    if (coordName !== undefined) {
      parCoord.value[coordName]?.vider()
      return
    }
    for (const modele of Object.values(parCoord.value)) modele.vider()
  }
  function definir(coordName: string, valeurs: readonly string[]): void {
    modelePour(coordName).definir(valeurs)
  }
  function retirer(coordName: string): void {
    if (!definie(coordName)) return
    const next = { ...parCoord.value }
    const declarees = { ...declareesParCoord.value }
    delete next[coordName]
    delete declarees[coordName]
    parCoord.value = next
    declareesParCoord.value = declarees
  }
  function vider(): void {
    if (Object.keys(parCoord.value).length) parCoord.value = {}
    if (Object.keys(declareesParCoord.value).length) declareesParCoord.value = {}
  }
  return {
    valeursChoisies, choisies, definie, initialiser, basculer, clic, doubleClic, voisin, touche,
    viderSelection, definir, retirer, vider,
  }
}

/** Les valeurs déclarées d'une coordonnée de la ressource ouverte au détail. */
export function coordonneesDeclareesPour(
  env: EnvironnementPanneau,
  coordName: string,
): readonly { value: string }[] {
  const resource = env.selectedResource()
  return resource?.cellule?.coordinates.find((coord) => coord.name === coordName)?.values ?? []
}

/** Reporter les valeurs retenues d'une coordonnée dans les coordonnées en cours du détail. */
export function synchroniserDraftCoordonnee(
  env: EnvironnementPanneau,
  coordName: string,
  valeurs: readonly string[],
): void {
  const next = { ...env.draftCoords() }
  if (valeurs.length) next[coordName] = valeurs[0]!
  else delete next[coordName]
  env.setDraftCoords(next)
}

export type CommandesValeursDetail = Required<Pick<
  ControleurPanneau, 'clicValeur' | 'doubleClicValeur' | 'voisinValeur' | 'toucheValeur' | 'clicValeursAilleurs'
>>

/** Les commandes de la liste des valeurs d'une coordonnée, partagées par Barres et Courbe (#1578). */
export function creerCommandesValeursDetail(
  env: EnvironnementPanneau,
  valeursDetail: ValeursDetailMulti,
): CommandesValeursDetail {
  function synchroniser(coordName: string): void {
    synchroniserDraftCoordonnee(env, coordName, valeursDetail.valeursChoisies(coordName))
  }
  function nomsCoordonnees(): string[] {
    return (env.selectedResource()?.cellule?.coordinates ?? []).map((coord) => coord.name)
  }
  return {
    clicValeur(coordName, valeur, modifs, ordre) {
      valeursDetail.clic(coordName, valeur, modifs, coordonneesDeclareesPour(env, coordName), ordre)
      synchroniser(coordName)
    },
    doubleClicValeur(coordName, valeur) {
      valeursDetail.doubleClic(coordName, valeur, coordonneesDeclareesPour(env, coordName))
      synchroniser(coordName)
    },
    voisinValeur(coordName, valeur, direction, ordre) {
      return valeursDetail.voisin(
        coordName, valeur, direction, coordonneesDeclareesPour(env, coordName), ordre,
      )
    },
    toucheValeur(coordName, valeur, toucheDemandee, ordre, modifs) {
      const traite = valeursDetail.touche(
        coordName, valeur, toucheDemandee, coordonneesDeclareesPour(env, coordName), ordre, modifs,
      )
      synchroniser(coordName)
      return traite
    },
    clicValeursAilleurs(coordName) {
      const noms = coordName !== undefined ? [coordName] : nomsCoordonnees()
      valeursDetail.viderSelection(coordName)
      for (const nom of noms) synchroniser(nom)
    },
  }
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
    readonly cellules: readonly FigureCell[]
  }
  const modele = creerModeleSelection<ChoixRessource, ChoixResolu>({
    cleCandidat: (hit) => hit.resource.resource_id,
    cleRetenu: (choix) => choix.hit.resource.resource_id,
    raisonNonSelectionnable: (hit) => regles.raisonIndisponible(hit),
    retenir: (hit) => {
      const cellule = regles.cellule(hit)
      if (cellule === null) return null
      return { hit, cellules: [{ resource: cellule.resource, coordinates: { ...cellule.coordinates } }] }
    },
    raisonNonResoluble: (hit) => regles.raisonCellule?.(hit) ?? FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT,
    commettre: (choix) => regles.ajouter(choix.flatMap((entree) =>
      entree.cellules.map((cellule) => ({ resource: cellule.resource, coordinates: { ...cellule.coordinates } })))),
  })
  function cellules(): FigureCell[] {
    return modele.retenus.flatMap((choix) => choix.cellules)
  }
  const {
    estSelectionne, estSelectionnable, raisonNonSelectionnable, cliquer, basculer, etendre,
    clic, clicAilleurs, doubleClic, voisin, touche, vider, commettre,
  } = modele
  return {
    get nombre() { return modele.nombre },
    get choix() { return modele.retenus.map((choix) => choix.hit) },
    get cellules() { return cellules() },
    get ancre() { return modele.ancre },
    estSelectionne,
    estSelectionnable,
    raisonNonSelectionnable,
    cliquer,
    basculer,
    etendre,
    clic,
    clicAilleurs,
    doubleClic,
    voisin,
    touche,
    vider,
    actualiserCellules(hit, nouvelles) {
      const existant = modele.retenus.find((choix) => choix.hit.resource.resource_id === hit.resource.resource_id)
      if (!existant) return
      const cellulesClonees = nouvelles.map((cellule) => ({
        resource: cellule.resource,
        coordinates: { ...cellule.coordinates },
      }))
      modele.remplacer(hit, cellulesClonees.length
        ? [{ hit: existant.hit, cellules: cellulesClonees }]
        : [])
    },
    libelleAjouter: () => regles.libelle(cellules().length),
    ajouter: commettre,
  }
}

/**
 * Retire le choix d'une ressource de la sélection multiple du catalogue, sans
 * toucher aux autres choix en attente : le commit du DÉTAIL d'une ressource
 * (Entrée sur une valeur, « Ajouter » du détail) ne doit vider que sa propre
 * entrée — ses Cellules viennent d'entrer dans le brouillon — jamais les
 * ticks encore en attente des autres ressources (#1578 suite). Sur le chemin
 * catalogue, le modèle vide ensuite toute la sélection comme avant.
 */
export function retirerChoixSelection(
  selection: SelectionMultiplePanneau,
  resourceId: string,
): void {
  const hit = selection.choix.find((choix) => choix.resource.resource_id === resourceId)
  if (hit) selection.actualiserCellules(hit, [])
}

/**
 * Le modèle de sélection d'une liste de clés (toile d'une marque faite partie
 * par partie : segments de Barres aujourd'hui, parties d'un Anneau à venir
 * #1575). C'est le même modèle que le catalogue et les valeurs d'une
 * coordonnée, avec une identité de clé et une éligibilité fournies par
 * l'appelant.
 */
export function creerSelectionCles(
  raisonNonSelectionnable: (cle: string) => string | null,
): ModeleSelectionListe<string, string> {
  return creerModeleSelection<string, string>({
    cleCandidat: (cle) => cle,
    cleRetenu: (cle) => cle,
    raisonNonSelectionnable,
    retenir: (cle) => (raisonNonSelectionnable(cle) === null ? cle : null),
    raisonNonResoluble: (cle) => raisonNonSelectionnable(cle) ?? '',
  })
}
