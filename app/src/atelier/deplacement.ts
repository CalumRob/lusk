/**
 * Le glisser-déposer d'une liste ordonnée — le geste du #1074, partagé par
 * les Pages du sommaire, les Rangées et les Blocs (#1273).
 *
 * Ce module ne déplace rien lui-même : il porte l'identité en cours de
 * glissement et rend l'identité déposée, pour que l'appelant passe par
 * l'unique déplacement de liste (`@/cahier/deplacement`) et annonce la
 * nouvelle position. Le glissement reste utilisable quand le navigateur ne
 * fournit pas de `dataTransfer` (tests, clavier simulé).
 */

import { ref, type Ref } from 'vue'

export interface GlisserDeposer {
  /** L'identité en cours de glissement, ou null. */
  readonly glissee: Ref<string | null>
  commencer(id: string, event: Event): void
  /** L'identité déposée, ou null quand le dépôt ne déplace rien. */
  deposer(cibleId: string, event: Event): string | null
  terminer(): void
}

export function useGlisserDeposer(): GlisserDeposer {
  const glissee = ref<string | null>(null)

  function commencer(id: string, event: Event): void {
    glissee.value = id
    const transfert = (event as DragEvent).dataTransfer
    transfert?.setData('text/plain', id)
    if (transfert) transfert.effectAllowed = 'move'
  }

  function deposer(cibleId: string, event: Event): string | null {
    event.preventDefault()
    const transfert = (event as DragEvent).dataTransfer
    const id = glissee.value ?? transfert?.getData('text/plain') ?? null
    glissee.value = null
    return id && id !== cibleId ? id : null
  }

  function terminer(): void {
    glissee.value = null
  }

  return { glissee, commencer, deposer, terminer }
}
