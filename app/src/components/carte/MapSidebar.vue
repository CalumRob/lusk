<script setup lang="ts">
/**
 * Le panneau de /carte sur la couche v2 (#1506, #1366 Q7) : recherche de
 * territoire, choix de la ressource du catalogue (libellés de la table
 * unique), une coordonnée par axe déclaré (clés filtrées par les combinaisons
 * valides), le niveau parmi ceux que la ressource remplit et que la carte
 * porte, le territoire focal avec son rang de la loi, la légende et la ligne
 * de sources (formateur de l'Atelier). Mobile → feuille inférieure.
 */
import { Layers, SlidersHorizontal, X } from 'lucide-vue-next'
import { computed, ref } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import GlobalSearchBar from '@/components/GlobalSearchBar.vue'
import MapLegend from '@/components/carte/MapLegend.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { texteRangCarte, texteStatutCarte, texteValeurCarte } from '@/carte/affichageCarte'
import type { EchelleCarte, CleAxeCarte, NiveauCarteLu, RangCarte, RessourceCarte, CelluleCarte } from '@/carte/donneesCarte'
import { CARTE_TEXTES } from '@/carte/content/carteContent'
import type { NiveauMasque } from '@/geo/types'
import { NOMS_NIVEAUX } from '@/geo/types'
import type { CelluleStatus } from '@/payload/celluleStatus'
import type { Territoire } from '@/payload/types'

export interface FocalAffiche {
  readonly nom: string
  readonly cellule: CelluleCarte | null
  readonly rang: RangCarte | null
}

const props = withDefaults(
  defineProps<{
    territoires: Territoire[]
    ressources: readonly RessourceCarte[]
    ressource: RessourceCarte | null
    coordonnees: Readonly<Record<string, string>>
    optionsParAxe: Readonly<Record<string, readonly CleAxeCarte[]>>
    niveau: NiveauMasque
    niveauxOfferts: readonly NiveauMasque[]
    niveauxNonPublies: readonly NiveauMasque[]
    niveauLu?: NiveauCarteLu | null
    echelle?: EchelleCarte | null
    statuts?: readonly CelluleStatus[]
    focal?: FocalAffiche | null
    sourcesLigne?: string
  }>(),
  {
    niveauLu: null,
    echelle: null,
    statuts: () => [],
    focal: null,
    sourcesLigne: '',
  },
)

const emit = defineEmits<{
  (e: 'recherche-territoire', territoire: Territoire): void
  (e: 'select-ressource', id: string): void
  (e: 'select-coordonnee', choix: { axe: string; cle: string }): void
  (e: 'select-niveau', niveau: NiveauMasque): void
}>()

const estMobile = useMediaQuery('(max-width: 768px)')
const ouverte = ref(!estMobile.value)

const fermee = computed(() => !ouverte.value)

const libellesCoordonnees = computed(() => {
  const ressource = props.ressource
  if (!ressource) return ''
  const parties: string[] = []
  for (const axe of ressource.axes) {
    const cle = props.coordonnees[axe.nom]
    if (cle === undefined) continue
    const libelle = axe.cles.find((candidat) => candidat.cle === cle)?.libelle ?? ''
    if (libelle) parties.push(libelle)
  }
  return parties.join(' · ')
})

const niveauNonPublieTexte = computed(() => {
  if (props.niveauxNonPublies.length === 0) return ''
  return CARTE_TEXTES.niveauNonPublie(props.niveauxNonPublies.map((niveau) => NOMS_NIVEAUX[niveau]).join(', '))
})

const focalValeurTexte = computed(() => {
  const cellule = props.focal?.cellule
  if (!cellule) return ''
  if (cellule.statut === 'measured' && cellule.valeur !== null) {
    return texteValeurCarte(cellule.valeur, props.ressource?.unite ?? '')
  }
  return texteStatutCarte(cellule.statut)
})

const focalRangTexte = computed(() => texteRangCarte(props.focal?.rang ?? null))

function ouvrir(): void { ouverte.value = true }
function fermer(): void { ouverte.value = false }

function choisirNiveau(niveau: NiveauMasque): void {
  emit('select-niveau', niveau)
  if (estMobile.value) fermer()
}

function choisirRessource(evenement: Event): void {
  const valeur = (evenement.target as HTMLSelectElement).value
  emit('select-ressource', valeur)
}

function choisirCle(axe: string, evenement: Event): void {
  const cle = (evenement.target as HTMLSelectElement).value
  emit('select-coordonnee', { axe, cle })
}

function selectionnerTerritoire(territoire: Territoire): void {
  emit('recherche-territoire', territoire)
  if (estMobile.value) fermer()
}
</script>

<template>
  <button
    v-if="fermee"
    type="button"
    class="carte-sidebar-rouvrir"
    aria-label="Ouvrir les options de la carte"
    @click="ouvrir"
  >
    <AppIcon :icone="SlidersHorizontal" :taille="20" />
  </button>

  <div v-if="fermee && estMobile" class="carte-sidebar-fond" aria-hidden="true" @click="fermer" />

  <aside
    class="carte-sidebar"
    :class="{ 'carte-sidebar--ouverte': ouverte }"
    :aria-hidden="fermee ? 'true' : 'false'"
    aria-label="Options de la carte"
  >
    <header class="carte-sidebar-entete">
      <h2 class="carte-sidebar-titre">
        <AppIcon :icone="Layers" :taille="18" class="carte-sidebar-icone" />
        {{ CARTE_TEXTES.titrePanneau }}
      </h2>
      <button type="button" class="carte-sidebar-fermer" aria-label="Fermer les options de la carte" @click="fermer">
        <AppIcon :icone="X" :taille="18" />
      </button>
    </header>

    <div class="carte-sidebar-corps">
      <GlobalSearchBar
        :territoires="territoires"
        :chargement="false"
        :erreur="null"
        sans-navigation
        class="carte-sidebar-recherche"
        @select="selectionnerTerritoire"
      />

      <section class="carte-sidebar-section" aria-labelledby="carte-donnee-titre">
        <h3 id="carte-donnee-titre" class="carte-sidebar-section-titre">{{ CARTE_TEXTES.panneauDonnee }}</h3>
        <label class="carte-sidebar-champ" for="carte-ressource">
          <span class="carte-sidebar-champ-libelle">{{ CARTE_TEXTES.libelleRessource }}</span>
          <select
            id="carte-ressource"
            class="carte-sidebar-select"
            :value="ressource?.id ?? ''"
            @change="choisirRessource"
          >
            <option v-for="candidate in ressources" :key="candidate.id" :value="candidate.id">
              {{ candidate.libelle }}
            </option>
          </select>
        </label>
      </section>

      <section
        v-if="ressource && ressource.axes.length > 0"
        class="carte-sidebar-section"
        aria-labelledby="carte-coordonnees-titre"
      >
        <h3 id="carte-coordonnees-titre" class="carte-sidebar-section-titre">{{ CARTE_TEXTES.panneauCoordonnees }}</h3>
        <label v-for="axe in ressource.axes" :key="axe.nom" class="carte-sidebar-champ" :for="`carte-axe-${axe.nom}`">
          <span class="carte-sidebar-champ-libelle">{{ axe.libelle }}</span>
          <select
            :id="`carte-axe-${axe.nom}`"
            class="carte-sidebar-select"
            :value="coordonnees[axe.nom] ?? ''"
            @change="choisirCle(axe.nom, $event)"
          >
            <option
              v-for="option in optionsParAxe[axe.nom] ?? axe.cles"
              :key="option.cle"
              :value="option.cle"
            >
              {{ option.libelle }}
            </option>
          </select>
        </label>
      </section>

      <section class="carte-sidebar-section" aria-labelledby="carte-niveaux-titre">
        <h3 id="carte-niveaux-titre" class="carte-sidebar-section-titre">{{ CARTE_TEXTES.panneauNiveau }}</h3>
        <div class="carte-sidebar-niveaux" role="radiogroup" aria-label="Niveau de la carte">
          <button
            v-for="candidate in niveauxOfferts"
            :key="candidate"
            type="button"
            role="radio"
            class="carte-sidebar-niveau"
            :class="{ 'est-actif': candidate === props.niveau }"
            :aria-checked="candidate === props.niveau ? 'true' : 'false'"
            @click="choisirNiveau(candidate)"
          >
            {{ NOMS_NIVEAUX[candidate] }}
          </button>
        </div>
        <p v-if="niveauNonPublieTexte" class="carte-sidebar-note">{{ niveauNonPublieTexte }}</p>
        <p class="carte-sidebar-note">{{ CARTE_TEXTES.zonageNonDisponible }}</p>
      </section>

      <section class="carte-sidebar-section" aria-labelledby="carte-focal-titre">
        <h3 id="carte-focal-titre" class="carte-sidebar-section-titre">{{ CARTE_TEXTES.panneauFocal }}</h3>
        <template v-if="focal">
          <p class="carte-sidebar-focal-nom">{{ focal.nom }}</p>
          <p v-if="focalValeurTexte" class="carte-sidebar-focal-valeur">{{ focalValeurTexte }}</p>
          <p v-if="focalRangTexte" class="carte-sidebar-focal-rang">
            {{ CARTE_TEXTES.rang }} : {{ focalRangTexte }}
          </p>
        </template>
        <p v-else class="carte-sidebar-note">{{ CARTE_TEXTES.focalVide }}</p>
      </section>

      <MapLegend
        :titre="ressource?.libelle ?? ''"
        :sous-titre="libellesCoordonnees"
        :unite="ressource?.unite ?? ''"
        :seuils="echelle?.seuils ?? []"
        :couleurs="echelle?.couleurs ?? []"
        :est-divergente="echelle?.estDivergente ?? false"
        :valeur-unique="echelle?.valeurUnique ?? null"
        :statuts="statuts"
      />

      <p v-if="sourcesLigne.trim()" class="carte-sidebar-source">
        {{ CARTE_TEXTES.source }} : {{ sourcesLigne }}
      </p>
    </div>
  </aside>
</template>

<style scoped>
.carte-sidebar {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 360px;
  max-width: 100%;
  flex-shrink: 0;
  background: var(--surface-secondary);
  border-left: 1px solid var(--border-subtle);
  overflow-y: auto;
  transition: transform 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

.carte-sidebar-entete {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--surface-primary);
}

.carte-sidebar-titre {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font: var(--text-h3);
}

.carte-sidebar-icone {
  color: var(--accent-primary);
}

.carte-sidebar-fermer {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.carte-sidebar-fermer:hover {
  background: var(--surface-tertiary);
  color: var(--text-primary);
}

.carte-sidebar-corps {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: var(--space-4);
}

.carte-sidebar-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.carte-sidebar-section-titre {
  margin: 0;
  font: var(--text-caption);
  letter-spacing: var(--text-caption-tracking);
  text-transform: uppercase;
  color: var(--text-secondary);
}

.carte-sidebar-champ {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font: var(--text-body-sm);
  color: var(--text-secondary);
}

.carte-sidebar-champ-libelle {
  font-weight: 600;
  color: var(--text-primary);
}

.carte-sidebar-select {
  min-height: 40px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  color: var(--text-primary);
  font: var(--text-body-sm);
  max-width: 100%;
}

.carte-sidebar-niveaux {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.carte-sidebar-niveau {
  min-height: 36px;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--surface-primary);
  color: var(--text-secondary);
  font: var(--text-body-sm);
  cursor: pointer;
}

.carte-sidebar-niveau:hover {
  border-color: var(--brand-500);
}

.carte-sidebar-niveau.est-actif {
  background: var(--brand-50);
  border-color: var(--brand-500);
  color: var(--brand-900);
  font-weight: 600;
}

.carte-sidebar-note {
  margin: 0;
  font: var(--text-caption);
  color: var(--text-tertiary);
}

.carte-sidebar-focal-nom {
  margin: 0;
  font: var(--text-body);
  font-weight: 600;
  color: var(--text-primary);
}

.carte-sidebar-focal-valeur {
  margin: 0;
  font: var(--text-body);
  font-variant-numeric: var(--text-numeric-variant);
  color: var(--text-primary);
}

.carte-sidebar-focal-rang {
  margin: 0;
  align-self: flex-start;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  font: var(--text-caption);
}

.carte-sidebar-source {
  margin: 0;
  font: var(--text-caption);
  color: var(--text-tertiary);
}

.carte-sidebar-rouvrir {
  position: absolute;
  z-index: var(--z-popover);
  top: var(--space-4);
  right: var(--space-4);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  box-shadow: var(--shadow-default);
  color: var(--text-primary);
  cursor: pointer;
}

.carte-sidebar-fond {
  position: fixed;
  inset: 0;
  z-index: var(--z-drawer);
  background: rgba(0, 0, 0, 0.4);
}

@media (max-width: 768px) {
  .carte-sidebar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    top: auto;
    z-index: var(--z-overlay);
    width: 100%;
    max-height: 85vh;
    border-left: 0;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    background: var(--surface-primary);
    transform: translateY(100%);
    box-shadow: var(--shadow-prominent);
  }

  .carte-sidebar--ouverte {
    transform: translateY(0);
  }
}
</style>
