<script setup lang="ts">
/**
 * La page Sources sur la couche de données v2 (#1555, #1366, ADR-0053).
 *
 * Les faits de chaque source — attribution, URL publique, licence, millésime,
 * dates et ressources qui la déclarent — viennent du catalogue v2 lu une fois
 * par session (`catalogue()`), dédoublonné par source + millésime. La page ne
 * garde que sa présentation dans `contenu/sources.ts`.
 */
import { AlertCircle } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import { formaterDateFrancaise } from '@/contenu/dates'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/contenu/etatSession'
import { SOURCES_PAGE, formaterLicenceSource } from '@/contenu/sources'
import { sourcesDuCatalogue } from '@/contenu/sourcesCatalogue'
import {
  catalogue as chargerCatalogue,
  ErreurReferencePerimee,
  etatSession,
  type Catalogue,
} from '@/donnees'

const session = etatSession()
const miseAJourRequise = computed(() => session.value.miseAJourRequise)

const catalogue = ref<Catalogue | null>(null)
const chargement = ref(true)
const erreur = ref<string | null>(null)
const tentative = ref(0)
let sequence = 0

async function chargerSources(): Promise<void> {
  const courante = ++sequence
  chargement.value = true
  erreur.value = null
  try {
    const lu = await chargerCatalogue()
    if (courante !== sequence) return
    catalogue.value = lu
  } catch (cause) {
    if (courante !== sequence) return
    // Une session invalidée n'a pas d'erreur propre : le seul message est le
    // constat partagé de mise à jour, sans bouton « Réessayer » mort.
    erreur.value = cause instanceof ErreurReferencePerimee ? null : SOURCES_PAGE.erreur
  } finally {
    if (courante === sequence) chargement.value = false
  }
}

function reessayer(): void {
  tentative.value += 1
}

watch(tentative, () => { void chargerSources() }, { immediate: true })

const sources = computed(() => (catalogue.value ? sourcesDuCatalogue(catalogue.value) : []))
</script>

<template>
  <section class="page sources-page" aria-labelledby="sources-title" :aria-busy="chargement ? 'true' : 'false'">
    <h1 id="sources-title">{{ SOURCES_PAGE.titre }}</h1>
    <p class="sources-page__intro">{{ SOURCES_PAGE.intro }}</p>
    <p v-if="miseAJourRequise" class="sources-page__notice" role="status">{{ MISE_A_JOUR_REQUISE_TEXT }}</p>
    <div v-if="chargement" class="sources-page__status" role="status">{{ SOURCES_PAGE.chargement }}</div>
    <div v-else-if="erreur" class="sources-page__status" role="alert">
      <AppIcon :icone="AlertCircle" :taille="24" aria-hidden="true" />
      <span>{{ erreur }}</span>
      <button type="button" @click="reessayer">{{ SOURCES_PAGE.reessayer }}</button>
    </div>
    <div v-else-if="!miseAJourRequise" class="source-records">
      <article
        v-for="source in sources"
        :id="source.ancre"
        :key="source.cle"
        class="source-record"
        :data-source-id="source.sourceId"
        :data-vintage-id="source.vintageId"
      >
        <header class="source-record__header">
          <div>
            <p class="source-record__eyebrow">{{ SOURCES_PAGE.eyebrow }}</p>
            <h2>{{ source.attribution ?? SOURCES_PAGE.attributionManquante }}</h2>
            <p class="source-record__meta">
              {{ SOURCES_PAGE.licence }} : {{ formaterLicenceSource(source.licence, source.attribution) }}
              · {{ SOURCES_PAGE.millesime }} : {{ source.vintageId }}
            </p>
          </div>
          <a v-if="source.url" :href="source.url" target="_blank" rel="noopener noreferrer">
            {{ SOURCES_PAGE.lienJeu }}
          </a>
        </header>
        <dl class="source-record__dates">
          <div>
            <dt>{{ SOURCES_PAGE.dateObservation }}</dt>
            <dd>
              <time v-if="source.dateObservation" :datetime="source.dateObservation">
                {{ formaterDateFrancaise(source.dateObservation) }}
              </time>
              <template v-else>{{ SOURCES_PAGE.nonRenseigne }}</template>
            </dd>
          </div>
          <div>
            <dt>{{ SOURCES_PAGE.datePublication }}</dt>
            <dd>
              <time v-if="source.datePublication" :datetime="source.datePublication">
                {{ formaterDateFrancaise(source.datePublication) }}
              </time>
              <template v-else>{{ SOURCES_PAGE.nonRenseigne }}</template>
            </dd>
          </div>
        </dl>
        <section class="source-record__resources" :aria-label="SOURCES_PAGE.ressources">
          <h3>{{ SOURCES_PAGE.ressources }}</h3>
          <ul>
            <li v-for="ressource in source.ressources" :key="ressource.id">{{ ressource.libelle }}</li>
          </ul>
        </section>
      </article>
    </div>
  </section>
</template>

<style scoped>
.sources-page h1 { margin: 0 0 var(--space-4); font: var(--text-h1); }
.sources-page__intro { max-width: 70ch; margin: 0 0 var(--space-8); color: var(--text-secondary); }
.sources-page__notice { margin: 0 0 var(--space-4); color: var(--status-warning); font: var(--text-body-sm); }
.sources-page__status { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-8) 0; }
.source-records { display: grid; gap: var(--space-8); }
.source-record { scroll-margin-top: calc(var(--header-height) + 12px); padding: var(--space-6); border: 1px solid var(--border-default); border-radius: var(--radius-lg); background: var(--surface-primary); }
.source-record__header { display: flex; justify-content: space-between; gap: var(--space-6); align-items: start; }
.source-record h2 { margin: 0; font: var(--text-h2); }
.source-record h3 { margin: 0 0 var(--space-3); font: var(--text-h3); }
.source-record__eyebrow { margin: 0 0 var(--space-1); color: var(--text-tertiary); font: var(--text-overline); }
.source-record__meta { margin: var(--space-2) 0 0; color: var(--text-secondary); }
.source-record__dates { display: flex; flex-wrap: wrap; gap: var(--space-6); margin: var(--space-5) 0 0; }
.source-record__dates dt { color: var(--text-tertiary); font: var(--text-overline); }
.source-record__dates dd { margin: var(--space-1) 0 0; color: var(--text-primary); font-variant-numeric: tabular-nums; }
.source-record__resources { margin-top: var(--space-6); }
.source-record__resources ul { display: grid; gap: var(--space-2); margin: 0; padding-left: var(--space-5); color: var(--text-secondary); }
.source-record a { color: var(--accent-primary); font-weight: 600; }
@media (max-width: 767.98px) { .source-record__header { flex-direction: column; } }
</style>
