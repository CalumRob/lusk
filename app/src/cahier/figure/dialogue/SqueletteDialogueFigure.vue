<script setup lang="ts">
/**
 * Squelette partagé des dialogues de figure (#1606, #1663) : le dialogue Données
 * et le dialogue Présentation de la figure partagent cette disposition.
 *
 * En-tête : ligne Type (intitulé + contrôles dans le slot `type`) et, hors mode
 * sections, la vraie bande `OngletsDonnees` (nom + choix courant, cellule active
 * cernée) ; le slot `entete` reçoit le reste de l'en-tête (le niveau du Nuage).
 *
 * Mode `sections` (#1663, l'Éditeur de figure) : la toile occupe la colonne de
 * gauche (`toile`), les dimensions de la figure deviennent des sections
 * repliables dans la colonne de droite — l'unique zone de défilement du corps
 * (celle que `FiltreEditor` attend pour sa barre Expression collante). Chaque
 * en-tête résume son état en une ligne (`sections`, même forme que les onglets) ;
 * plusieurs sections peuvent être ouvertes à la fois et le clic sur un en-tête
 * émet `select` pour activer la dimension chez l'hôte (sauf repli de la section
 * déjà active, qui ne fait que la fermer). Le corps d'une section ouverte est
 * rendu par le slot scopé `section` (`id` de la section). `sansToile` supprime
 * la colonne de gauche (marque sans toile d'édition, mode variable).
 *
 * Mode `colonnes` (Présentation, inchangée dans cette tranche) : la `toile`
 * pleine largeur en tête, puis les colonnes `liste` et `detail` ; sur téléphone
 * une seule colonne et bascule liste ↔ détail avec le lien retour. Le mode
 * `etat` remplace tout le corps par l'état de chargement / erreur. Le `pied`
 * porte les actions, hors du corps qui défile.
 *
 * Les styles de la coquille et du vocabulaire `choix-donnees__*` vivent dans
 * `dialogueFigure.css`, importé ici et jamais recopié par un dialogue.
 */
import { nextTick, ref, watch } from 'vue'
import { ChevronDown } from 'lucide-vue-next'

import OngletsDonnees, { type OngletDonnee } from '../OngletsDonnees.vue'
import { estTelephone } from './telephone'
import './dialogueFigure.css'

const props = withDefaults(defineProps<{
  /** Intitulé de la ligne Type ; null masque la ligne (mode variable, sans type). */
  typeLabel?: string | null
  /** Cellules de la bande ; null masque la bande (mode variable, sans encodage). */
  onglets?: readonly OngletDonnee[] | null
  /** Les sections du mode `sections` : libellé, résumé courant, section active. */
  sections?: readonly OngletDonnee[] | null
  /** Mode `sections` sans colonne de toile (sections en pleine largeur). */
  sansToile?: boolean
  ariaLabelOnglets?: string
  /** Étape téléphone : `details` masque la liste, `list` masque le détail. */
  mobileStep?: 'list' | 'details'
  /** Nom du lien retour téléphone (le groupe / l'encodage quitté). */
  backLabel?: string
  mode?: 'colonnes' | 'sections' | 'etat'
}>(), {
  typeLabel: null,
  onglets: null,
  sections: null,
  sansToile: false,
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

defineSlots<{
  type(): unknown
  entete(): unknown
  etat(): unknown
  toile(): unknown
  liste(): unknown
  detail(): unknown
  pied(): unknown
  section(props: { id: string; section: OngletDonnee }): unknown
}>()

/* ------------------------------------------ sections ouvertes (mode `sections`) */

const sectionsOuvertes = ref<ReadonlySet<string>>(new Set())
const colonneSections = ref<HTMLElement | null>(null)
function estOuverte(id: string): boolean { return sectionsOuvertes.value.has(id) }
function ajouterOuverte(id: string): void {
  if (!sectionsOuvertes.value.has(id)) sectionsOuvertes.value = new Set([...sectionsOuvertes.value, id])
}
watch(
  () => props.sections?.find((section) => section.actif)?.id,
  (id, ancien) => {
    if (!id) return
    ajouterOuverte(id)
    // La dimension active change toute seule (l'hôte avance à l'encodage suivant,
    // change de marque…) : sa section défile jusqu'à être visible dans la colonne,
    // sans jamais masquer le contexte (« nearest » ne bouge rien si elle l'est déjà).
    if (!ancien || ancien === id) return
    void nextTick(() => {
      const entete = [...(colonneSections.value?.querySelectorAll<HTMLElement>('[data-onglet]') ?? [])]
        .find((element) => element.dataset.onglet === id)
      entete?.scrollIntoView?.({ block: 'nearest' })
    })
  },
  { immediate: true },
)
function surEnteteSection(section: OngletDonnee): void {
  // Replier la section ouverte et active : fermer seulement, l'hôte garde sa dimension active.
  if (estOuverte(section.id) && section.actif) {
    sectionsOuvertes.value = new Set([...sectionsOuvertes.value].filter((id) => id !== section.id))
    return
  }
  ajouterOuverte(section.id)
  emit('select', section.id)
}
</script>

<template>
  <div class="choix-donnees">
    <div class="choix-donnees__entete">
      <div v-if="props.typeLabel !== null" class="choix-donnees__type">
        <span class="choix-donnees__label">{{ props.typeLabel }}</span>
        <div class="choix-donnees__types"><slot name="type" /></div>
      </div>
      <OngletsDonnees
        v-if="props.onglets !== null && props.mode !== 'sections'"
        :onglets="props.onglets"
        :aria-label="props.ariaLabelOnglets"
        @select="(id: string) => emit('select', id)"
        @retirer="(id: string) => emit('retirer', id)"
      />
      <slot name="entete" />
    </div>

    <slot v-if="props.mode === 'etat'" name="etat" />

    <div
      v-else-if="props.mode === 'sections'"
      class="choix-donnees__corps choix-donnees__corps--sections"
      :class="{ 'choix-donnees__corps--sans-toile': props.sansToile }"
      @click.self="emit('clic-ailleurs')"
    >
      <div
        v-if="!props.sansToile"
        class="choix-donnees__toile-gauche"
        @click.self="emit('clic-ailleurs')"
      >
        <slot name="toile" />
      </div>
      <div
        ref="colonneSections"
        class="choix-donnees__sections-colonne"
        @click.self="emit('clic-ailleurs')"
      >
        <section
          v-for="section in props.sections ?? []"
          :key="section.id"
          class="choix-donnees__section"
          :data-section="section.id"
        >
          <div class="choix-donnees__section-entete-ligne">
            <button
              type="button"
              class="choix-donnees__section-entete"
              :class="{
                'choix-donnees__section-entete--actif': section.actif,
                'choix-donnees__section-entete--rempli': section.rempli,
              }"
              :data-onglet="section.id"
              :aria-expanded="estOuverte(section.id)"
              :aria-controls="`section-corps-${section.id}`"
              @click="surEnteteSection(section)"
            >
              <span class="choix-donnees__section-nom">{{ section.label }}<span v-if="section.requis" class="choix-donnees__section-requis" aria-hidden="true">*</span></span>
              <span class="choix-donnees__section-resume">{{ section.choix }}</span>
              <ChevronDown
                :size="16"
                class="choix-donnees__section-chevron"
                :class="{ 'choix-donnees__section-chevron--ouvert': estOuverte(section.id) }"
                aria-hidden="true"
              />
            </button>
            <button
              v-if="section.retirerLabel"
              type="button"
              class="choix-donnees__section-retirer"
              :aria-label="`${section.retirerLabel} ${section.label}`"
              @click.stop="emit('retirer', section.id)"
            >{{ section.retirerLabel }}</button>
          </div>
          <div
            v-if="estOuverte(section.id)"
            :id="`section-corps-${section.id}`"
            class="choix-donnees__section-corps"
          >
            <slot name="section" :id="section.id" :section="section" />
          </div>
        </section>
      </div>
    </div>

    <div
      v-else
      class="choix-donnees__corps"
      @click.self="emit('clic-ailleurs')"
    >
      <div class="choix-donnees__toile">
        <slot name="toile" />
      </div>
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
    </div>

    <footer class="choix-donnees__pied">
      <slot name="pied" />
    </footer>
  </div>
</template>
