/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Les variantes du prototype, nommées une fois pour la barre de bascule et la
 * lecture du paramètre `?variant=`.
 */

export type PrototypeVariante = 'F' | 'E' | 'D' | 'A' | 'B' | 'C'

export const VARIANTES: readonly { id: PrototypeVariante; label: string; detail: string }[] = [
  { id: 'F', label: 'Page Tiptap', detail: 'document Tiptap simple, Encadrés et placement' },
  { id: 'E', label: 'Grille 6 colonnes', detail: 'placer, redimensionner, encadrer sur la grille' },
  { id: 'D', label: 'Combinaison', detail: 'rédiger comme A, composer comme C' },
  { id: 'A', label: 'Manipulation directe', detail: 'glisser, déposer, insérer, ajuster' },
  { id: 'B', label: 'Cliquer pour placer', detail: 'des cibles, un clic, pensé pour le toucher' },
  { id: 'C', label: 'Mise en page', detail: 'rédiger d’un côté, composer de l’autre' },
]

/** `?variant=` accepte E, D, A, B ou C, en majuscule ou minuscule ; tout le
 * reste laisse `/atelier` inchangé. */
export function varianteDepuis(valeur: unknown): PrototypeVariante | null {
  const brut = Array.isArray(valeur) ? valeur[0] : valeur
  if (typeof brut !== 'string') return null
  const candidat = brut.trim().toUpperCase()
  return VARIANTES.some((variante) => variante.id === candidat)
    ? candidat as PrototypeVariante
    : null
}

