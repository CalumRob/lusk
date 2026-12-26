<script setup lang="ts">
/**
 * « Enregistrer dans le dépôt » (#1279) : la commande du propriétaire, sur
 * le serveur de développement seulement. Ce composant n'est chargé que par
 * `chargerComposantDepot.ts` derrière `import.meta.env.DEV` — le build de
 * production ne contient ni ce libellé, ni le point d'entrée, ni ce code.
 */
import { ref } from 'vue'

import type { Cahier } from './cahier'
import { depotEnregistreText, depotEchecText, ENREGISTRER_DEPOT_LABEL } from './content'
import { enregistrerDansDepot } from './enregistrerDepot'

const props = defineProps<{
  /** Le Cahier concret à écrire (matérialisé si la copie était en référence). */
  preparer: () => Cahier
}>()

const emit = defineEmits<{ notice: [texte: string] }>()

const enCours = ref(false)

async function enregistrer(): Promise<void> {
  if (enCours.value) return
  enCours.value = true
  try {
    const resultat = await enregistrerDansDepot(props.preparer())
    emit('notice', depotEnregistreText(resultat.identite))
  } catch (erreur) {
    emit('notice', depotEchecText(erreur instanceof Error ? erreur.message : 'erreur inconnue'))
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="entete-lien atelier-enregistrer-depot"
    :disabled="enCours"
    @click="enregistrer"
  >
    {{ ENREGISTRER_DEPOT_LABEL }}
  </button>
</template>
