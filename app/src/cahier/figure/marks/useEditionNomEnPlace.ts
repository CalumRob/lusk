/**
 * L'édition en place du nom d'une étiquette de Figure (#1598) : un seul
 * mécanisme pour les Barres et l'Anneau — ouvrir sur le libellé, valider
 * (Entrée / flou) ou annuler (Échap), retirer la surcharge (vide ou nom
 * automatique, « Automatique »), et rendre le focus au libellé après une
 * validation ou un abandon explicite.
 */
import { nextTick, ref, type Ref } from 'vue'

export type DeclencheurEdition = HTMLElement | SVGElement | null

export interface CibleEditionNom<K extends string = string> {
  kind: K
  id: string
}

export interface EtatEditionNom<K extends string = string> extends CibleEditionNom<K> {
  texte: string
}

export interface OptionsEditionNomEnPlace<K extends string = string> {
  /** L'édition n'est permise qu'en Modifier (jamais l'Aperçu ni la toile de sélection). */
  peutEditer: () => boolean
  /**
   * Le nom automatique de la cible : un texte vide ou égal à lui retire la
   * surcharge (`null`). Absent (`undefined`), le texte saisi fait référence.
   */
  nomAutomatique: (cible: CibleEditionNom<K>) => string | null | undefined
  /** Écrit le libellé (ou `null` pour revenir au nom automatique). */
  commettre: (cible: CibleEditionNom<K>, libelle: string | null) => void
  /** La racine de l'instance où chercher le champ ouvert (un seul à la fois par graphique). */
  racine: Ref<HTMLElement | null>
}

/** L'élément qui a reçu le geste d'ouverture (étiquette cliquée / focusée). */
export function elementDeclencheur(evenement?: Event | null): DeclencheurEdition {
  const cible = evenement?.currentTarget ?? null
  return cible instanceof HTMLElement || cible instanceof SVGElement ? cible : null
}

export interface UsageEditionNomEnPlace<K extends string = string> {
  edition: Ref<EtatEditionNom<K> | null>
  ouvrir: (cible: CibleEditionNom<K>, texte: string, origine?: DeclencheurEdition) => void
  valider: (retourFocus?: boolean) => void
  annuler: () => void
  reinitialiser: () => void
}

export function useEditionNomEnPlace<K extends string = string>(options: OptionsEditionNomEnPlace<K>): UsageEditionNomEnPlace<K> {
  const edition = ref<EtatEditionNom<K> | null>(null) as Ref<EtatEditionNom<K> | null>
  const declencheur = ref<DeclencheurEdition>(null)

  function focaliserChamp(): void {
    void nextTick(() => {
      const champ = options.racine.value?.querySelector<HTMLInputElement>('[data-edition-nom]')
      champ?.focus()
      champ?.select()
    })
  }

  function rendreFocusAuLibelle(): void {
    const cible = declencheur.value
    if (!cible) return
    void nextTick(() => {
      if (typeof cible.focus === 'function') cible.focus()
    })
  }

  function ouvrir(cible: CibleEditionNom<K>, texte: string, origine?: DeclencheurEdition): void {
    if (!options.peutEditer()) return
    declencheur.value = origine ?? null
    edition.value = { kind: cible.kind, id: cible.id, texte }
    focaliserChamp()
  }

  /**
   * Valide la saisie : blanc ou égal au nom automatique rend `null` (retire la
   * surcharge). `retourFocus` rend le focus au libellé (Entrée) ; le flou ne
   * vole pas le focus de l'élément où l'utilisateur vient de cliquer.
   */
  function valider(retourFocus = false): void {
    const enCours = edition.value
    if (!enCours) return
    const texte = enCours.texte.trim()
    const automatique = (options.nomAutomatique({ kind: enCours.kind, id: enCours.id }) ?? texte).trim()
    edition.value = null
    if (retourFocus) rendreFocusAuLibelle()
    options.commettre({ kind: enCours.kind, id: enCours.id }, !texte || texte === automatique ? null : texte)
  }

  function annuler(): void {
    if (!edition.value) return
    edition.value = null
    rendreFocusAuLibelle()
  }

  /** « Automatique » : retire la surcharge et rend le focus au libellé (bouton retiré). */
  function reinitialiser(): void {
    const enCours = edition.value
    if (!enCours) return
    edition.value = null
    rendreFocusAuLibelle()
    options.commettre({ kind: enCours.kind, id: enCours.id }, null)
  }

  return { edition, ouvrir, valider, annuler, reinitialiser }
}
