<script setup lang="ts">
/**
 * La légende de /carte sur les valeurs v2 (#1506) : les classes de l'échelle
 * calculée sur le niveau actif (nombres déjà à l'échelle de la loi, unité
 * affichée), puis une ligne par Statut de Cellule sans valeur présent dans le
 * niveau — masquée, non disponible — avec sa raison lecteur, jamais un zéro.
 * La couleur n'est jamais le seul porteur : chaque classe porte ses bornes.
 * En mode `compact` (mobile, sur la carte), la même légende se replie en une
 * barre de rampe avec ses bornes et les libellés courts des statuts.
 */
import { ChevronDown } from 'lucide-vue-next'
import { computed, ref } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import { formaterValeurCarte, texteStatutCarte, texteStatutCourtCarte } from '@/carte/affichageCarte'
import { COULEUR_CONTOUR, COULEUR_NEUTRE } from '@/carte/couleurs'
import { CARTE_TEXTES, type StatutSansValeurCarte } from '@/carte/content/carteContent'

const props = withDefaults(defineProps<{
  titre: string
  sousTitre?: string
  unite: string
  seuils: number[]
  couleurs: string[]
  estDivergente: boolean
  valeurUnique?: number | null
  statuts: readonly StatutSansValeurCarte[]
  compact?: boolean
}>(), { sousTitre: '', valeurUnique: null, compact: false })

const repliee = ref(false)

function formaterSeuil(x: number): string {
  const nombre = formaterValeurCarte(x)
  return props.estDivergente && x > 0 ? `+${nombre}` : nombre
}

const bornes = computed<{ couleur: string; debut: string | null; fin: string | null }[]>(() => {
  if (props.seuils.length === 0) return []
  const premier = props.seuils[0]!
  const dernier = props.seuils[props.seuils.length - 1]!
  return [
    { couleur: props.couleurs[0] ?? '', debut: null, fin: formaterSeuil(premier) },
    ...props.seuils.slice(1).map((seuil, i) => ({
      couleur: props.couleurs[i + 1] ?? '',
      debut: formaterSeuil(props.seuils[i]!),
      fin: formaterSeuil(seuil),
    })),
    {
      couleur: props.couleurs[props.seuils.length] ?? '',
      debut: formaterSeuil(dernier),
      fin: null,
    },
  ]
})

const titreAffiche = computed(() => props.titre.trim() || CARTE_TEXTES.legendeTitreParDefaut)
</script>

<template>
  <section
    class="carte-legendes"
    :class="{ 'carte-legendes--compacte': compact }"
    :aria-label="compact ? CARTE_TEXTES.legendeCompacteAria(titreAffiche) : CARTE_TEXTES.ariaLegende(titreAffiche)"
  >
    <template v-if="compact">
      <div class="carte-legendes-entete carte-legendes-entete--statique">
        <span class="carte-legendes-titres">
          <h2 class="carte-legendes-titre">{{ titreAffiche }}</h2>
          <span v-if="sousTitre" class="carte-legendes-soustitre">{{ sousTitre }}</span>
        </span>
      </div>
      <div class="carte-legendes-corps carte-legendes-corps--compacte">
        <template v-if="bornes.length > 0">
          <div class="carte-legendes-barre" aria-hidden="true">
            <span
              v-for="(borne, index) in bornes"
              :key="index"
              class="carte-legendes-segment"
              :style="{ backgroundColor: borne.couleur }"
            />
          </div>
          <div class="carte-legendes-bornes">
            <span>{{ `≤ ${bornes[0]!.fin}` }}</span>
            <span v-if="unite.trim()" class="carte-legendes-unite">{{ unite }}</span>
            <span>{{ `${bornes[bornes.length - 1]!.debut} et +` }}</span>
          </div>
        </template>
        <div v-else-if="valeurUnique !== null" class="carte-legendes-bornes">
          <span class="carte-legendes-swatch" :style="{ backgroundColor: couleurs[0] ?? '' }" aria-hidden="true" />
          <span>
            {{ formaterSeuil(valeurUnique) }}
            <span v-if="unite.trim()" class="carte-legendes-unite">{{ unite }}</span>
          </span>
        </div>
        <p v-else class="carte-legendes-vide-texte">{{ CARTE_TEXTES.legendeSansValeur }}</p>

        <ul v-if="statuts.length > 0" class="carte-legendes-statuts-compactes">
          <li v-for="statut in statuts" :key="statut" class="carte-legendes-statut-compact">
            <span
              class="carte-legendes-swatch carte-legendes-swatch--vide"
              :style="{ backgroundColor: COULEUR_NEUTRE, borderColor: COULEUR_CONTOUR }"
              aria-hidden="true"
            />
            <span :title="texteStatutCarte(statut)">{{ texteStatutCourtCarte(statut) }}</span>
          </li>
        </ul>
      </div>
    </template>

    <template v-else>
      <button type="button" class="carte-legendes-entete" :aria-expanded="!repliee" @click="repliee = !repliee">
        <span class="carte-legendes-titres">
          <h2 class="carte-legendes-titre">{{ titreAffiche }}</h2>
          <span v-if="sousTitre" class="carte-legendes-soustitre">{{ sousTitre }}</span>
        </span>
        <AppIcon :icone="ChevronDown" :taille="16" class="carte-legendes-chevron" :class="{ 'est-replie': repliee }" />
      </button>

      <div v-show="!repliee" class="carte-legendes-corps">
        <ul v-if="bornes.length > 0" class="carte-legendes-gammes">
          <li v-for="(borne, index) in bornes" :key="index" class="carte-legendes-gamme">
            <span class="carte-legendes-swatch" :style="{ backgroundColor: borne.couleur }" aria-hidden="true" />
            <span class="carte-legendes-gamme-texte">
              {{
                borne.fin === null
                  ? `${borne.debut} et +`
                  : borne.debut === null
                    ? `≤ ${borne.fin}`
                    : `${borne.debut} – ${borne.fin}`
              }}
              <span v-if="unite.trim()" class="carte-legendes-unite">{{ unite }}</span>
            </span>
          </li>
        </ul>
        <ul v-else-if="valeurUnique !== null" class="carte-legendes-gammes">
          <li class="carte-legendes-gamme">
            <span class="carte-legendes-swatch" :style="{ backgroundColor: couleurs[0] ?? '' }" aria-hidden="true" />
            <span class="carte-legendes-gamme-texte">
              {{ formaterSeuil(valeurUnique) }}
              <span v-if="unite.trim()" class="carte-legendes-unite">{{ unite }}</span>
            </span>
          </li>
        </ul>
        <p v-else class="carte-legendes-vide-texte">{{ CARTE_TEXTES.legendeSansValeur }}</p>

        <ul v-if="statuts.length > 0" class="carte-legendes-statuts">
          <li v-for="statut in statuts" :key="statut" class="carte-legendes-statut">
            <span
              class="carte-legendes-swatch carte-legendes-swatch--vide"
              :style="{ backgroundColor: COULEUR_NEUTRE, borderColor: COULEUR_CONTOUR }"
              aria-hidden="true"
            />
            <span>{{ texteStatutCarte(statut) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<style scoped>
.carte-legendes {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--surface-primary);
  box-shadow: var(--shadow-subtle);
  overflow: hidden;
}

.carte-legendes-entete {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border: 0;
  background: transparent;
  color: var(--text-primary);
  cursor: pointer;
}

.carte-legendes-entete--statique {
  cursor: default;
  padding: var(--space-2) var(--space-3) 0;
}

.carte-legendes-titres {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  text-align: start;
}

.carte-legendes-titre {
  margin: 0;
  font: var(--text-caption);
  font-family: var(--font-figure-title);
  letter-spacing: var(--text-caption-tracking);
  text-transform: uppercase;
}

.carte-legendes-soustitre {
  font: var(--text-caption);
  color: var(--text-secondary);
}

.carte-legendes-chevron {
  color: var(--text-tertiary);
  transition: transform 200ms ease-in-out;
  flex-shrink: 0;
}

.carte-legendes-chevron.est-replie {
  transform: rotate(-90deg);
}

.carte-legendes-corps {
  padding: 0 var(--space-4) var(--space-4);
}

.carte-legendes-gammes,
.carte-legendes-statuts {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.carte-legendes-gamme,
.carte-legendes-statut {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font: var(--text-caption);
  font-family: var(--font-figure-legend);
  color: var(--text-secondary);
}

.carte-legendes-swatch {
  width: 18px;
  height: 12px;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

.carte-legendes-swatch--vide {
  border: 1px solid var(--border-subtle);
}

.carte-legendes-statuts {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.carte-legendes-statut {
  font-family: var(--font-figure-comparison);
  color: var(--text-tertiary);
}

.carte-legendes-vide-texte {
  margin: 0;
  font: var(--text-body-sm);
  color: var(--text-secondary);
}

.carte-legendes--compacte {
  width: min(240px, calc(100vw - 2 * var(--space-4)));
}

.carte-legendes-corps--compacte {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3) var(--space-3);
}

.carte-legendes-barre {
  display: flex;
  height: 10px;
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.carte-legendes-segment {
  flex: 1 1 0;
}

.carte-legendes-bornes {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font: var(--text-caption);
  font-family: var(--font-figure-legend);
  color: var(--text-secondary);
}

.carte-legendes-statuts-compactes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  margin: 0;
  padding: var(--space-2) 0 0;
  border-top: 1px solid var(--border-subtle);
  list-style: none;
}

.carte-legendes-statut-compact {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font: var(--text-caption);
  font-family: var(--font-figure-comparison);
  color: var(--text-tertiary);
}

.carte-legendes-statut-compact .carte-legendes-swatch {
  width: 12px;
  height: 10px;
}
</style>
