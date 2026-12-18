import { ref, shallowRef } from 'vue'

/**
 * Le modèle de sélection de liste « façon bureau » (#1578) : une seule
 * implémentation des règles, partagée par les listes du dialogue de données
 * (catalogue et valeurs d'une coordonnée) et par la toile des marques faites
 * partie par partie (Barres, Anneau).
 *
 * - clic simple : sélectionne cet élément seul (jamais d'ajout au brouillon) ;
 * - Ctrl/Cmd + clic (ou bascule tactile) : ajoute ou retire l'élément ;
 * - Maj + clic : remplit la sélection de l'ancre au cliqué, dans l'ordre fourni,
 *   en sautant les éléments inéligibles ;
 * - clic ailleurs : vide la sélection ;
 * - Espace : bascule ; Maj + Haut/Bas : étend ; Entrée ou double-clic : commet.
 *
 * L'« ancre » est le dernier élément cliqué (celui d'où part une extension par
 * Maj). La sélection retient des valeurs résolues (`R`) au moment où elles
 * entrent : le catalogue y fige la Cellule résolue (#1574), les listes de
 * valeurs et les segments retiennent leur clé.
 */

export interface ModifsSelection {
  readonly ctrl: boolean
  readonly shift: boolean
}

export const SANS_MODIFS: ModifsSelection = { ctrl: false, shift: false }

export type ToucheSelection = ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown' | 'Escape'

export interface ReglesSelectionListe<C, R> {
  /** Identité stable d'un candidat (élément désigné par l'interface). */
  cleCandidat(item: C): string
  /** Identité stable d'une valeur retenue. */
  cleRetenu(item: R): string
  /**
   * Raison pour laquelle ce candidat ne peut pas entrer dans la sélection
   * (unité, axe, éligibilité…), ou null quand il est éligible.
   */
  raisonNonSelectionnable(item: C): string | null
  /**
   * La valeur retenue pour ce candidat au moment où il entre (Cellule résolue,
   * clé…), ou null quand il n'est pas résoluble. Appelée seulement pour un
   * candidat éligible.
   */
  retenir(item: C): R | null
  /** La raison montrée quand un candidat éligible n'est pas résoluble. */
  raisonNonResoluble?(item: C): string | null
  /** Commet la sélection courante en UN changement ; true si appliqué. */
  commettre?(valeurs: readonly R[]): boolean
}

export interface ModeleSelectionListe<C, R> {
  /** Le nombre d'éléments sélectionnés. */
  readonly nombre: number
  /** Les valeurs retenues, dans leur ordre de sélection. */
  readonly retenus: readonly R[]
  /** Les clés retenues, dans leur ordre de sélection. */
  readonly cles: readonly string[]
  /** La clé de l'ancre (dernier élément cliqué), ou null. */
  readonly ancre: string | null
  estSelectionne(item: C): boolean
  estSelectionnable(item: C): boolean
  raisonNonSelectionnable(item: C): string | null
  /** Clic simple : cet élément seul (une seule valeur retenue). */
  cliquer(item: C): void
  /** Bascule : ajoute, ou retire s'il est déjà sélectionné (tick tactile, Espace, Ctrl+clic). */
  basculer(item: C): void
  /** Maj + clic : sélectionne les éléments éligibles de l'ancre à `item` dans `ordre`. */
  etendre(item: C, ordre: readonly C[]): void
  /** Clic complet selon ses modificateurs (Ctrl/Cmd, Maj). */
  clic(item: C, modifs: Partial<ModifsSelection>, ordre: readonly C[]): void
  /** Clic sur le vide, hors de tout élément. */
  clicAilleurs(): void
  /** Double-clic : sélectionne cet élément seul s'il ne l'est pas, puis commet. */
  doubleClic(item: C, ordre: readonly C[]): boolean
  /** Touche clavier : Espace bascule, Maj+Haut/Bas étend, Entrée commet, Échap vide. */
  touche(
    item: C | null,
    touche: ToucheSelection,
    ordre: readonly C[],
    modifs?: Partial<ModifsSelection>,
  ): boolean
  /** Commet la sélection courante (Entrée, Ajouter) ; la vide si appliqué. */
  commettre(): boolean
  /** Fixe la sélection par programme (ex. valeur initiale d'une coordonnée). */
  definir(valeurs: readonly R[]): void
  /** Vide la sélection sans commettre. */
  vider(): void
  /** Retire les valeurs dont la clé n'est plus dans l'ordre (liste/toile changée). */
  synchroniser(ordre: readonly C[]): void
}

export function creerModeleSelection<C, R>(
  regles: ReglesSelectionListe<C, R>,
): ModeleSelectionListe<C, R> {
  const selection = shallowRef<readonly R[]>([])
  const ancre = ref<string | null>(null)

  function cleDe(item: C): string { return regles.cleCandidat(item) }
  function cleRetenue(item: R): string { return regles.cleRetenu(item) }
  function estSelectionneCle(cle: string): boolean {
    return selection.value.some((item) => cleRetenue(item) === cle)
  }
  function estSelectionne(item: C): boolean {
    return estSelectionneCle(cleDe(item))
  }
  /** La valeur retenue du candidat : l'entrée existante d'abord (jamais re-résolue), sinon sa résolution. */
  function retenuePour(item: C, existants?: ReadonlyMap<string, R>): R | null {
    const cle = cleDe(item)
    const existant = selection.value.find((entree) => cleRetenue(entree) === cle)
      ?? existants?.get(cle)
    if (existant !== undefined) return existant
    if (regles.raisonNonSelectionnable(item) !== null) return null
    return regles.retenir(item)
  }
  function raisonNonSelectionnable(item: C): string | null {
    if (estSelectionne(item)) return null
    const raison = regles.raisonNonSelectionnable(item)
    if (raison !== null) return raison
    if (regles.retenir(item) === null) return regles.raisonNonResoluble?.(item) ?? ''
    return null
  }
  function estSelectionnable(item: C): boolean {
    return raisonNonSelectionnable(item) === null
  }
  function vider(): void {
    if (selection.value.length) selection.value = []
    ancre.value = null
  }
  function cliquer(item: C): void {
    const cle = cleDe(item)
    const existant = selection.value.find((entree) => cleRetenue(entree) === cle)
    if (existant !== undefined) {
      selection.value = [existant]
      ancre.value = cle
      return
    }
    // Remplacer une sélection existante la vide d'abord : l'éligibilité du
    // nouvel élément se juge sans l'ancienne sélection en cours (elle ne
    // verrouille plus l'unité, l'axe… pour un remplacement).
    if (selection.value.length) selection.value = []
    const retenu = retenuePour(item)
    if (retenu === null) { ancre.value = null; return }
    selection.value = [retenu]
    ancre.value = cle
  }
  function basculer(item: C): void {
    const cle = cleDe(item)
    if (estSelectionneCle(cle)) {
      selection.value = selection.value.filter((entree) => cleRetenue(entree) !== cle)
      ancre.value = cle
      return
    }
    const retenu = retenuePour(item)
    if (retenu === null) return
    selection.value = [...selection.value, retenu]
    ancre.value = cle
  }
  function etendre(item: C, ordre: readonly C[]): void {
    const cleCible = cleDe(item)
    const iCible = ordre.findIndex((candidat) => cleDe(candidat) === cleCible)
    if (iCible < 0) return
    const cleAncre = ancre.value
    const iAncre = cleAncre === null
      ? -1
      : ordre.findIndex((candidat) => cleDe(candidat) === cleAncre)
    if (iAncre < 0) { cliquer(item); return }
    const existants = new Map(selection.value.map((entree) => [cleRetenue(entree), entree]))
    const debut = Math.min(iAncre, iCible)
    const fin = Math.max(iAncre, iCible)
    const retenus: R[] = []
    for (let i = debut; i <= fin; i++) {
      const candidat = ordre[i]!
      const retenu = retenuePour(candidat, existants)
      if (retenu !== null) retenus.push(retenu)
    }
    selection.value = retenus
  }
  function clic(item: C, modifs: Partial<ModifsSelection>, ordre: readonly C[]): void {
    if (modifs.shift) etendre(item, ordre)
    else if (modifs.ctrl) basculer(item)
    else cliquer(item)
  }
  function clicAilleurs(): void {
    vider()
  }
  function commettre(): boolean {
    if (!selection.value.length) return false
    if (!regles.commettre) return false
    const applique = regles.commettre(selection.value)
    if (applique) vider()
    return applique
  }
  function doubleClic(item: C, _ordre: readonly C[]): boolean {
    if (!estSelectionne(item)) cliquer(item)
    if (!estSelectionne(item)) return false
    return commettre()
  }
  function touche(
    item: C | null,
    toucheDemandee: ToucheSelection,
    ordre: readonly C[],
    modifs: Partial<ModifsSelection> = SANS_MODIFS,
  ): boolean {
    if (toucheDemandee === 'Escape') { vider(); return true }
    if (toucheDemandee === 'Enter') return commettre()
    if (toucheDemandee === ' ') {
      if (!item) return false
      basculer(item)
      return true
    }
    if (toucheDemandee === 'ArrowUp' || toucheDemandee === 'ArrowDown') {
      if (!modifs.shift || !item) return false
      const cle = cleDe(item)
      const index = ordre.findIndex((candidat) => cleDe(candidat) === cle)
      if (index < 0) return false
      const pas = toucheDemandee === 'ArrowDown' ? 1 : -1
      let cible: C | null = null
      for (let i = index + pas; i >= 0 && i < ordre.length; i += pas) {
        if (raisonNonSelectionnable(ordre[i]!) === null) { cible = ordre[i]!; break }
      }
      if (!cible) return false
      if (ancre.value === null) ancre.value = cle
      etendre(cible, ordre)
      return true
    }
    return false
  }
  function definir(valeurs: readonly R[]): void {
    selection.value = [...valeurs]
    ancre.value = null
  }
  function synchroniser(ordre: readonly C[]): void {
    const cles = new Set(ordre.map((candidat) => cleDe(candidat)))
    const filtres = selection.value.filter((entree) => cles.has(cleRetenue(entree)))
    if (filtres.length !== selection.value.length) selection.value = filtres
    if (ancre.value !== null && !cles.has(ancre.value)) ancre.value = null
  }
  return {
    get nombre() { return selection.value.length },
    get retenus() { return selection.value },
    get cles() { return selection.value.map(cleRetenue) },
    get ancre() { return ancre.value },
    estSelectionne,
    estSelectionnable,
    raisonNonSelectionnable,
    cliquer,
    basculer,
    etendre,
    clic,
    clicAilleurs,
    doubleClic,
    touche,
    commettre,
    definir,
    vider,
    synchroniser,
  }
}
