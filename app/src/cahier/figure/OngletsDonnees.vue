<script setup lang="ts">
/**
 * La bande d'onglets des Données (#1089 revue) : UNE forme partagée pour les
 * pas du Nuage (X / Y / Taille / Couleur / Filtre) et les onglets des Barres
 * (Barres / Filtre) — mêmes cellules (nom + choix courant), mêmes classes.
 * Sémantique honnête (#1089 revue S4) : boutons-presse simples (`aria-pressed`)
 * dans un `role="group"` — ce ne sont pas des tabs ARIA (aucun panneau lié,
 * aucune navigation clavier en flèches à promettre).
 */
export interface OngletDonnee {
  id: string
  label: string
  choix: string
  actif: boolean
  requis?: boolean
  rempli?: boolean
  retirerLabel?: string | null
}

withDefaults(defineProps<{
  onglets: readonly OngletDonnee[]
  ariaLabel?: string
}>(), { ariaLabel: undefined })

const emit = defineEmits<{
  select: [id: string]
  retirer: [id: string]
}>()
</script>

<template>
  <div class="choix-donnees__strip" role="group" :aria-label="ariaLabel">
    <div v-for="onglet in onglets" :key="onglet.id" class="choix-donnees__enc-cell">
      <button
        type="button"
        class="choix-donnees__enc"
        :class="{
          'choix-donnees__enc--actif': onglet.actif,
          'choix-donnees__enc--rempli': onglet.rempli,
        }"
        :aria-pressed="onglet.actif"
        :data-onglet="onglet.id"
        :data-filtre-onglet="onglet.id === 'filtre' ? '' : undefined"
        @click="emit('select', onglet.id)"
      >
        <span class="choix-donnees__enc-nom">
          {{ onglet.label }}
          <span v-if="onglet.requis" class="choix-donnees__requis" aria-hidden="true">*</span>
        </span>
        <span class="choix-donnees__enc-valeur">{{ onglet.choix }}</span>
      </button>
      <button
        v-if="onglet.retirerLabel"
        type="button"
        class="choix-donnees__enc-retirer"
        :aria-label="`${onglet.retirerLabel} ${onglet.label}`"
        @click.stop="emit('retirer', onglet.id)"
      >{{ onglet.retirerLabel }}</button>
    </div>
  </div>
</template>

<style scoped>
.choix-donnees__strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 6px; }
.choix-donnees__enc-cell { display: grid; gap: 2px; min-width: 0; }
.choix-donnees__enc-retirer { justify-self: start; padding: 0 2px; border: 0; background: transparent; color: var(--text-secondary); font: 400 0.75rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__enc-retirer:hover { color: var(--red); text-decoration: underline; }
.choix-donnees__enc { display: grid; gap: 2px; text-align: left; padding: 0.4rem 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); background: transparent; color: inherit; font: inherit; cursor: pointer; min-width: 0; width: 100%; }
.choix-donnees__enc--actif { outline: 2px solid var(--red); outline-offset: 1px; }
.choix-donnees__enc--rempli .choix-donnees__enc-valeur { color: var(--editorial-ink, var(--ink)); }
.choix-donnees__enc-nom { font: 600 0.82rem/1.2 var(--font-body); color: var(--text-secondary); }
.choix-donnees__enc-valeur { font: 400 0.82rem/1.3 var(--font-body); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.choix-donnees__requis { color: var(--red); margin-left: 2px; }

@media (max-width: 760px) {
  .choix-donnees__strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
