<script setup lang="ts">
/**
 * Squelette partagé des dialogues de figure (#1606) : le dialogue Données et le
 * dialogue Présentation de la figure partagent cette disposition.
 *
 * En-tête : ligne Type (intitulé + contrôles dans le slot `type`) et la vraie
 * bande `OngletsDonnees` (nom + choix courant, cellule active cernée).
 * Corps : la `toile` pleine largeur en tête, puis les colonnes `liste` et
 * `detail` ; sur téléphone une seule colonne et bascule liste ↔ détail avec le
 * lien retour. Le mode `plein` remplace les colonnes par une vue pleine largeur
 * (onglet Filtre / Territoire(s), début d'insertion) ; le mode `etat` remplace
 * tout le corps par l'état de chargement / erreur. Le `pied` porte les actions.
 *
 * Les styles de la coquille et du vocabulaire `choix-donnees__*` vivent dans
 * `dialogueFigure.css`, importé ici et jamais recopié par un dialogue.
 */
import OngletsDonnees, { type OngletDonnee } from '../OngletsDonnees.vue'
import { estTelephone } from './telephone'
import './dialogueFigure.css'

const props = withDefaults(defineProps<{
  /** Intitulé de la ligne Type ; null masque la ligne (mode variable, sans type). */
  typeLabel?: string | null
  /** Cellules de la bande ; null masque la bande (mode variable, sans encodage). */
  onglets?: readonly OngletDonnee[] | null
  ariaLabelOnglets?: string
  /** Étape téléphone : `details` masque la liste, `list` masque le détail. */
  mobileStep?: 'list' | 'details'
  /** Nom du lien retour téléphone (le groupe / l'encodage quitté). */
  backLabel?: string
  mode?: 'colonnes' | 'plein' | 'etat'
}>(), {
  typeLabel: null,
  onglets: null,
  ariaLabelOnglets: undefined,
  mobileStep: 'list',
  backLabel: '',
  mode: 'colonnes',
})

const emit = defineEmits<{
  select: [id: string]
  retirer: [id: string]
  back: []
  'clic-ailleurs': []
}>()
</script>

<template>
  <div class="choix-donnees">
    <div class="choix-donnees__entete">
      <div v-if="props.typeLabel !== null" class="choix-donnees__type">
        <span class="choix-donnees__label">{{ props.typeLabel }}</span>
        <div class="choix-donnees__types"><slot name="type" /></div>
      </div>
      <OngletsDonnees
        v-if="props.onglets !== null"
        :onglets="props.onglets"
        :aria-label="props.ariaLabelOnglets"
        @select="(id: string) => emit('select', id)"
        @retirer="(id: string) => emit('retirer', id)"
      />
      <slot name="entete" />
    </div>

    <slot v-if="props.mode === 'etat'" name="etat" />

    <div
      v-else
      class="choix-donnees__corps"
      @click.self="emit('clic-ailleurs')"
    >
      <div class="choix-donnees__toile">
        <slot name="toile" />
      </div>
      <template v-if="props.mode === 'plein'">
        <slot name="plein" />
      </template>
      <template v-else>
        <div
          class="choix-donnees__gauche"
          :class="{ 'choix-donnees__pane--hidden-mobile': props.mobileStep === 'details' }"
          @click.self="emit('clic-ailleurs')"
        >
          <slot name="liste" />
        </div>
        <div
          class="choix-donnees__droite"
          :class="{ 'choix-donnees__pane--hidden-mobile': props.mobileStep === 'list' }"
          @click.self="emit('clic-ailleurs')"
        >
          <button
            v-if="estTelephone() && props.backLabel"
            type="button"
            class="choix-donnees__back"
            @click="emit('back')"
          >← {{ props.backLabel }}</button>
          <slot name="detail" />
        </div>
      </template>
    </div>

    <footer class="choix-donnees__pied">
      <slot name="pied" />
    </footer>
  </div>
</template>
