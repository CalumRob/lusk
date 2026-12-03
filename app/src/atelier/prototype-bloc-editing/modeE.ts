/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * L'état de mode de la variante E est partagé entre la barre de contrôle de
 * l'Atelier (hors Page) et le composant de Page. L'historique reste dans le
 * composant ; il publie seulement ses disponibilités et ses actions ici.
 */

import { ref } from 'vue'

export type ModeParentE = 'apercu' | 'modifier'
export type SousModeE = 'rediger' | 'maquette'

export const modeParentE = ref<ModeParentE>('modifier')
export const sousModeE = ref<SousModeE>('rediger')

export const peutAnnulerE = ref(false)
export const peutRetablirE = ref(false)

export const actionsModeE = {
  annuler: (): void => {},
  retablir: (): void => {},
}

export function brancherActionsModeE(actions: {
  annuler: () => void
  retablir: () => void
}): void {
  actionsModeE.annuler = actions.annuler
  actionsModeE.retablir = actions.retablir
}
