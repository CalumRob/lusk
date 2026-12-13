<script setup lang="ts">
/**
 * Le bloc « Filtre » de la boîte à outils (#1089) : l'arbre booléen sérialisé
 * se lit et s'écrit tel quel — groupes imbriqués et/ou, « ne pas » sur les
 * prédicats comme sur les groupes, ajout et retrait à tous les niveaux.
 *
 * Chaque prédicat choisit son attribut dans le vocabulaire existant (Cellules
 * de la découverte, attributs du registre de référence), sa condition selon
 * son espèce, et montre son niveau avec l'effet dérivé pour cette Figure —
 * y compris le « sans effet » libellé. Aucun vocabulaire n'est écrit ici.
 */
import { computed, ref } from 'vue'

import { celluleCoordinateLabel, celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import {
  FIGURE_FILTRE_ATTRIBUT_LABEL, FIGURE_FILTRE_AJOUTER_GROUPE_LABEL, FIGURE_FILTRE_AJOUTER_PREDICAT_LABEL,
  FIGURE_FILTRE_AUCUN_TEXT, FIGURE_FILTRE_CONDITION_LABEL, FIGURE_FILTRE_ENTRE_LABEL, FIGURE_FILTRE_ET_LABEL,
  FIGURE_FILTRE_NIVEAU_LABEL, FIGURE_FILTRE_NE_PAS_LABEL, FIGURE_FILTRE_OU_LABEL, FIGURE_FILTRE_RETIRER_GROUPE_LABEL,
  FIGURE_FILTRE_RETIRER_LABEL, FIGURE_FILTRE_RETIRER_TOUT_LABEL, FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL,
} from '@/cahier/content'
import { NOMS_TYPES } from '@/fiche/onglets'
import type { Territoire } from '@/payload/types'

import type { FigureDiscoveryResource } from '../discovery'
import {
  effetPredicatFiltre, libelleEffetFiltre,
  type FiltreCondition, type FiltreExpression, type FiltrePredicat,
} from '../core/filtre'
import { ATTRIBUTS_REFERENCE, attributReference, attributsDisponibles, categoriesReference } from '../referencesCouleur'
import { matchesText } from '../search'
import { FIGURE_LEVELS, type FigureLevel } from '../types'

defineOptions({ name: 'BlocFiltre' })

const props = withDefaults(defineProps<{
  noeud: FiltreExpression | null
  niveauLignes: FigureLevel
  mode: 'nuage' | 'barres'
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
  apercu?: string | null
  racine?: boolean
}>(), { apercu: null, racine: false })

const emit = defineEmits<{
  change: [noeud: FiltreExpression | null]
  retirer: []
}>()

const recherche = ref('')
const predicat = computed<FiltrePredicat | null>(() => (props.noeud?.kind === 'predicat' ? props.noeud : null))
const groupe = computed(() => (props.noeud?.kind === 'groupe' ? props.noeud : null))

function cloner<T>(valeur: T): T { return JSON.parse(JSON.stringify(valeur)) as T }

function predicatParDefaut(): FiltrePredicat {
  const attributs = attributsDisponibles(props.reference, props.niveauLignes)
  const attribut = attributs[0]
    ?? ATTRIBUTS_REFERENCE.find((a) => a.niveaux.includes(props.niveauLignes))
    ?? ATTRIBUTS_REFERENCE[0]!
  const niveau = attribut.niveaux.includes(props.niveauLignes) ? props.niveauLignes : attribut.niveaux[0]!
  const categories = categoriesReference(attribut, props.reference, niveau)
  return {
    kind: 'predicat',
    source: { kind: 'reference', attribut: attribut.key, niveau },
    condition: { kind: 'dans', valeurs: categories[0] ? [categories[0].key] : [] },
  }
}

function basculerNegation(): void {
  if (!props.noeud) return
  const next = cloner(props.noeud)
  if (next.neg) delete next.neg
  else next.neg = true
  emit('change', next)
}

function avecEnfant(index: number, enfant: FiltreExpression): void {
  if (!groupe.value) return
  const next = cloner(groupe.value)
  next.enfants[index] = enfant
  emit('change', next)
}
function retirerEnfant(index: number): void {
  if (!groupe.value) return
  const next = cloner(groupe.value)
  next.enfants.splice(index, 1)
  emit('change', next)
}
function ajouterPredicat(): void {
  if (!groupe.value) return
  const next = cloner(groupe.value)
  next.enfants.push(predicatParDefaut())
  emit('change', next)
}
function ajouterGroupe(): void {
  if (!groupe.value) return
  const next = cloner(groupe.value)
  next.enfants.push({ kind: 'groupe', operateur: 'et', enfants: [predicatParDefaut()] })
  emit('change', next)
}
function changerOperateur(operateur: 'et' | 'ou'): void {
  if (!groupe.value || groupe.value.operateur === operateur) return
  emit('change', { ...cloner(groupe.value), operateur })
}
function ajouterRacine(): void {
  emit('change', { kind: 'groupe', operateur: 'et', enfants: [predicatParDefaut()] })
}

/* ---------------------------------------------------------- prédicat */

const sourceValeur = computed(() => {
  const p = predicat.value
  if (!p) return ''
  return p.source.kind === 'reference' ? `reference:${p.source.attribut}` : `cellule:${p.source.cellule.resource}`
})
const ressourcePredicat = computed(() => {
  const p = predicat.value
  if (!p) return null
  const source = p.source
  if (source.kind !== 'cellule') return null
  return resourceForCell(props.discovery, source.cellule.resource) ?? null
})
const cellulesOptions = computed(() => props.discovery
  .filter((r) => r.cellule)
  .filter((r) => !recherche.value || matchesText(recherche.value, `${r.label} ${r.resource_id}`))
  .slice()
  .sort((a, b) => a.label.localeCompare(b.label, 'fr')))
function labelCellule(resource: FigureDiscoveryResource): string {
  return celluleTexte(resource, { resource: resource.resource_id, coordinates: resource.cellule?.default_point ?? {} })
    || resource.label?.trim()
    || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
}
const niveauxOptions = computed<FigureLevel[]>(() => {
  const p = predicat.value
  if (!p) return [...FIGURE_LEVELS]
  let options: FigureLevel[]
  if (p.source.kind === 'reference') {
    options = [...(attributReference(p.source.attribut)?.niveaux ?? [])] as FigureLevel[]
  } else {
    const autorises = ressourcePredicat.value?.allowed_levels
    options = autorises
      ? FIGURE_LEVELS.filter((niveau) => autorises.includes(niveau))
      : [...FIGURE_LEVELS]
  }
  return options.includes(p.source.niveau) ? options : [p.source.niveau, ...options]
})
const categoriesPredicat = computed(() => {
  const p = predicat.value
  if (!p || p.source.kind !== 'reference') return []
  const attribut = attributReference(p.source.attribut)
  return attribut ? categoriesReference(attribut, props.reference, p.source.niveau) : []
})
const effetPredicat = computed(() =>
  predicat.value ? libelleEffetFiltre(effetPredicatFiltre(predicat.value, props.niveauLignes, props.mode)) : '')

function emettrePredicat(next: FiltrePredicat): void { emit('change', next) }

function surChangementSource(ev: Event): void {
  const p = predicat.value
  if (!p) return
  const valeur = (ev.target as HTMLSelectElement).value
  const separateur = valeur.indexOf(':')
  const espece = valeur.slice(0, separateur)
  const identite = valeur.slice(separateur + 1)
  if (espece === 'reference') {
    const attribut = attributReference(identite)
    if (!attribut) return
    const niveau = attribut.niveaux.includes(p.source.niveau)
      ? p.source.niveau
      : attribut.niveaux.includes(props.niveauLignes) ? props.niveauLignes : attribut.niveaux[0]!
    const categories = categoriesReference(attribut, props.reference, niveau)
    emettrePredicat({
      ...cloner(p),
      source: { kind: 'reference', attribut: identite, niveau },
      condition: { kind: 'dans', valeurs: categories[0] ? [categories[0].key] : [] },
    })
    return
  }
  const ressource = resourceForCell(props.discovery, identite)
  if (!ressource) return
  const coordinates: Record<string, string> = {}
  for (const coord of ressource.cellule?.coordinates ?? []) {
    coordinates[coord.name] = ressource.cellule?.default_point?.[coord.name] ?? coord.values[0]?.value ?? ''
  }
  const autorises = ressource.allowed_levels
    ? FIGURE_LEVELS.filter((niveau) => ressource.allowed_levels!.includes(niveau))
    : [...FIGURE_LEVELS]
  const niveau = autorises.includes(p.source.niveau)
    ? p.source.niveau
    : autorises.includes(props.niveauLignes) ? props.niveauLignes : autorises[0] ?? p.source.niveau
  const condition: FiltreCondition = p.condition.kind === 'dans'
    ? { kind: 'au-moins', valeur: Number(p.condition.valeurs[0]) || 0 }
    : cloner(p.condition)
  emettrePredicat({
    ...cloner(p),
    source: { kind: 'cellule', cellule: { resource: identite, coordinates }, niveau },
    condition,
  })
}

function surNiveau(ev: Event): void {
  const p = predicat.value
  if (!p) return
  const niveau = (ev.target as HTMLSelectElement).value as FigureLevel
  const next = cloner(p)
  next.source = { ...next.source, niveau }
  if (next.source.kind === 'reference' && next.condition.kind === 'dans') {
    const attribut = attributReference(next.source.attribut)
    const cles = attribut ? new Set(categoriesReference(attribut, props.reference, niveau).map((c) => c.key)) : new Set<string>()
    next.condition = { kind: 'dans', valeurs: next.condition.valeurs.filter((v) => cles.has(v)) }
  }
  emettrePredicat(next)
}

function basculerCategorie(cle: string, ev: Event): void {
  const p = predicat.value
  if (!p || p.condition.kind !== 'dans') return
  const coche = (ev.target as HTMLInputElement).checked
  const valeurs = coche
    ? [...p.condition.valeurs, cle]
    : p.condition.valeurs.filter((v) => v !== cle)
  emettrePredicat({ ...cloner(p), condition: { kind: 'dans', valeurs } })
}

function valeurNumerique(p: FiltrePredicat): { minimum: number; maximum: number } {
  const c = p.condition
  if (c.kind === 'au-moins' || c.kind === 'au-plus') return { minimum: c.valeur, maximum: c.valeur }
  if (c.kind === 'entre') return { minimum: c.minimum, maximum: c.maximum }
  return { minimum: Number(c.valeurs[0]) || 0, maximum: Number(c.valeurs[0]) || 0 }
}
function surGenreCondition(ev: Event): void {
  const p = predicat.value
  if (!p) return
  const genre = (ev.target as HTMLSelectElement).value as 'au-moins' | 'au-plus' | 'entre'
  const { minimum, maximum } = valeurNumerique(p)
  const condition: FiltreCondition = genre === 'entre'
    ? { kind: 'entre', minimum, maximum }
    : { kind: genre, valeur: minimum }
  emettrePredicat({ ...cloner(p), condition })
}
function appliquerValeur(valeur: number, borne: 'minimum' | 'maximum' | 'valeur'): void {
  const p = predicat.value
  if (!p) return
  const next = cloner(p)
  if (next.condition.kind === 'entre') {
    next.condition = borne === 'maximum'
      ? { kind: 'entre', minimum: next.condition.minimum, maximum: valeur }
      : { kind: 'entre', minimum: valeur, maximum: next.condition.maximum }
  } else if (next.condition.kind === 'au-moins' || next.condition.kind === 'au-plus') {
    next.condition = { kind: next.condition.kind, valeur }
  } else {
    next.condition = { kind: 'au-moins', valeur }
  }
  emettrePredicat(next)
}

function lireValeur(champ: HTMLInputElement): number | null {
  if (champ.value.trim() === '') return null
  const valeur = Number(champ.value.replace(',', '.'))
  return Number.isFinite(valeur) ? valeur : null
}

/** La frappe commet après un court délai (l'aperçu suit) ; seuls les nombres valides sont stockés. */
let delaiSaisie: ReturnType<typeof setTimeout> | undefined
function surValeurSaisie(ev: Event, borne: 'minimum' | 'maximum' | 'valeur'): void {
  const valeur = lireValeur(ev.target as HTMLInputElement)
  if (valeur === null) return
  if (delaiSaisie) clearTimeout(delaiSaisie)
  delaiSaisie = setTimeout(() => appliquerValeur(valeur, borne), 250)
}

function surValeur(ev: Event, borne: 'minimum' | 'maximum' | 'valeur'): void {
  const p = predicat.value
  if (!p) return
  if (delaiSaisie) {
    clearTimeout(delaiSaisie)
    delaiSaisie = undefined
  }
  const champ = ev.target as HTMLInputElement
  const valeur = lireValeur(champ)
  if (valeur === null) {
    champ.value = String(borne === 'maximum' ? valeurNumerique(p).maximum : valeurNumerique(p)[borne === 'valeur' ? 'minimum' : borne])
    return
  }
  appliquerValeur(valeur, borne)
}
function surCoordonnee(nom: string, ev: Event): void {
  const p = predicat.value
  if (!p || p.source.kind !== 'cellule') return
  const next = cloner(p)
  if (next.source.kind === 'cellule') {
    next.source = {
      ...next.source,
      cellule: { ...next.source.cellule, coordinates: { ...next.source.cellule.coordinates, [nom]: (ev.target as HTMLSelectElement).value } },
    }
  }
  emettrePredicat(next)
}
</script>

<template>
  <div class="filtre-bloc">
    <template v-if="racine && !noeud">
      <p class="filtre-bloc__vide">{{ FIGURE_FILTRE_AUCUN_TEXT }}</p>
      <button type="button" class="ed-btn ed-btn--text filtre-bloc__ajouter" data-filtre-ajouter-racine @click="ajouterRacine">
        {{ FIGURE_FILTRE_AJOUTER_PREDICAT_LABEL }}
      </button>
    </template>

    <template v-else-if="noeud">
      <!-- Groupe -->
      <div v-if="groupe" class="filtre-groupe" data-filtre-groupe>
        <div class="filtre-groupe__entete">
          <div class="ed-segmented filtre-groupe__operateur" role="group" aria-label="Combinaison">
            <button
              type="button" class="ed-btn ed-btn--text"
              data-filtre-operateur="et" :aria-pressed="groupe.operateur === 'et'"
              @click="changerOperateur('et')"
            >{{ FIGURE_FILTRE_ET_LABEL }}</button>
            <button
              type="button" class="ed-btn ed-btn--text"
              data-filtre-operateur="ou" :aria-pressed="groupe.operateur === 'ou'"
              @click="changerOperateur('ou')"
            >{{ FIGURE_FILTRE_OU_LABEL }}</button>
          </div>
          <button
            type="button" class="ed-btn ed-btn--text" data-filtre-negation
            :aria-pressed="Boolean(groupe.neg)" @click="basculerNegation"
          >{{ FIGURE_FILTRE_NE_PAS_LABEL }}</button>
          <button
            v-if="!racine" type="button" class="ed-btn ed-btn--text filtre-bloc__retirer"
            data-filtre-retirer-groupe @click="emit('retirer')"
          >{{ FIGURE_FILTRE_RETIRER_GROUPE_LABEL }}</button>
        </div>

        <div class="filtre-groupe__enfants">
          <BlocFiltre
            v-for="(enfant, index) in groupe.enfants"
            :key="index"
            :noeud="enfant"
            :niveau-lignes="niveauLignes"
            :mode="mode"
            :discovery="discovery"
            :reference="reference"
            @change="avecEnfant(index, $event!)"
            @retirer="retirerEnfant(index)"
          />
        </div>

        <div class="filtre-groupe__ajouts">
          <button type="button" class="ed-btn ed-btn--text" data-filtre-ajouter-predicat @click="ajouterPredicat">
            {{ FIGURE_FILTRE_AJOUTER_PREDICAT_LABEL }}
          </button>
          <button type="button" class="ed-btn ed-btn--text" data-filtre-ajouter-groupe @click="ajouterGroupe">
            {{ FIGURE_FILTRE_AJOUTER_GROUPE_LABEL }}
          </button>
        </div>
      </div>

      <!-- Prédicat -->
      <div v-else-if="predicat" class="filtre-predicat" data-filtre-predicat>
        <div class="filtre-predicat__entete">
          <button
            type="button" class="ed-btn ed-btn--text" data-filtre-negation
            :aria-pressed="Boolean(predicat.neg)" @click="basculerNegation"
          >{{ FIGURE_FILTRE_NE_PAS_LABEL }}</button>
          <button
            type="button" class="ed-btn ed-btn--text filtre-bloc__retirer"
            data-filtre-retirer @click="emit('retirer')"
          >{{ FIGURE_FILTRE_RETIRER_LABEL }}</button>
        </div>

        <label class="filtre-champ">
          <span>{{ FIGURE_FILTRE_ATTRIBUT_LABEL }}</span>
          <input
            v-model="recherche" class="filtre-champ__input" type="search"
            :aria-label="`${FIGURE_FILTRE_ATTRIBUT_LABEL} — recherche`"
            placeholder="Rechercher…"
          />
          <select class="filtre-champ__select" data-filtre-attribut :value="sourceValeur" @change="surChangementSource">
            <optgroup label="Références">
              <option v-for="attribut in ATTRIBUTS_REFERENCE" :key="attribut.key" :value="`reference:${attribut.key}`">
                {{ attribut.label }}
              </option>
            </optgroup>
            <optgroup label="Indicateurs">
              <option v-for="ressource in cellulesOptions" :key="ressource.resource_id" :value="`cellule:${ressource.resource_id}`">
                {{ labelCellule(ressource) }}
              </option>
            </optgroup>
          </select>
        </label>

        <label
          v-for="coord in (ressourcePredicat?.cellule?.coordinates ?? [])"
          :key="coord.name"
          class="filtre-champ"
        >
          <span>{{ coord.name }}</span>
          <select
            class="filtre-champ__select"
            :data-filtre-coordonnee="coord.name"
            :value="predicat.source.kind === 'cellule' ? (predicat.source.cellule.coordinates[coord.name] ?? '') : ''"
            @change="surCoordonnee(coord.name, $event)"
          >
            <option v-for="valeur in coord.values" :key="valeur.value" :value="valeur.value">
              {{ celluleCoordinateLabel(ressourcePredicat!, coord.name, valeur.value) }}
            </option>
          </select>
        </label>

        <div class="filtre-predicat__niveau">
          <span class="filtre-badge" data-filtre-badge-niveau>{{ NOMS_TYPES[predicat.source.niveau] }}</span>
          <label class="filtre-champ filtre-champ--inline">
            <span>{{ FIGURE_FILTRE_NIVEAU_LABEL }}</span>
            <select class="filtre-champ__select" data-filtre-niveau :value="predicat.source.niveau" @change="surNiveau">
              <option v-for="niveau in niveauxOptions" :key="niveau" :value="niveau">{{ NOMS_TYPES[niveau] }}</option>
            </select>
          </label>
          <span class="filtre-effet" data-filtre-effet>{{ effetPredicat }}</span>
        </div>

        <div v-if="predicat.source.kind === 'reference'" class="filtre-categories" role="group" :aria-label="FIGURE_FILTRE_CONDITION_LABEL">
          <label v-for="categorie in categoriesPredicat" :key="categorie.key" class="filtre-categorie">
            <input
              type="checkbox"
              :data-filtre-categorie="categorie.key"
              :checked="predicat.condition.kind === 'dans' && predicat.condition.valeurs.includes(categorie.key)"
              @change="basculerCategorie(categorie.key, $event)"
            />
            {{ categorie.label }}
          </label>
        </div>

        <div v-else class="filtre-condition" :aria-label="FIGURE_FILTRE_CONDITION_LABEL">
          <label class="filtre-champ filtre-champ--inline">
            <span>{{ FIGURE_FILTRE_CONDITION_LABEL }}</span>
            <select
              class="filtre-champ__select" data-filtre-condition
              :value="predicat.condition.kind === 'dans' ? 'au-moins' : predicat.condition.kind"
              @change="surGenreCondition"
            >
              <option value="au-moins">≥</option>
              <option value="au-plus">≤</option>
              <option value="entre">{{ FIGURE_FILTRE_ENTRE_LABEL }}</option>
            </select>
          </label>
          <input
            class="filtre-champ__input filtre-champ__input--nombre" type="number" step="any"
            data-filtre-valeur
            :value="valeurNumerique(predicat).minimum"
            @input="surValeurSaisie($event, predicat.condition.kind === 'entre' ? 'minimum' : 'valeur')"
            @change="surValeur($event, predicat.condition.kind === 'entre' ? 'minimum' : 'valeur')"
          />
          <input
            v-if="predicat.condition.kind === 'entre'" class="filtre-champ__input filtre-champ__input--nombre"
            type="number" step="any" data-filtre-valeur-max
            :value="predicat.condition.maximum"
            @input="surValeurSaisie($event, 'maximum')"
            @change="surValeur($event, 'maximum')"
          />
        </div>
      </div>

      <template v-if="racine">
        <p v-if="apercu" class="filtre-apercu" data-filtre-apercu role="status">{{ apercu }}</p>
        <button
          type="button" class="ed-btn ed-btn--text filtre-bloc__retirer"
          data-filtre-retirer-tout @click="emit('change', null)"
        >{{ FIGURE_FILTRE_RETIRER_TOUT_LABEL }}</button>
      </template>
    </template>
  </div>
</template>

<style scoped>
.filtre-bloc { display: grid; gap: 6px; min-width: 0; }
.filtre-bloc__vide { margin: 0; color: var(--editorial-muted, var(--muted, #666)); font-size: 12px; }
.filtre-bloc__ajouter, .filtre-bloc__retirer { justify-self: start; }
.filtre-groupe { display: grid; gap: 6px; padding: 6px; border: 1px solid var(--editorial-page-border-color, #ddd); min-width: 0; }
.filtre-groupe__entete, .filtre-groupe__ajouts, .filtre-predicat__entete, .filtre-predicat__niveau {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0;
}
.filtre-groupe__operateur { flex: 0 0 auto; }
.filtre-groupe__enfants { display: grid; gap: 6px; }
.filtre-predicat { display: grid; gap: 6px; padding: 6px; border: 1px solid var(--editorial-page-border-color, #ddd); min-width: 0; }
.filtre-champ { display: grid; gap: 2px; font-size: 12px; color: var(--editorial-muted, var(--muted, #666)); min-width: 0; }
.filtre-champ--inline { display: inline-flex; align-items: center; gap: 4px; }
.filtre-champ__select, .filtre-champ__input {
  min-height: 28px; box-sizing: border-box; width: 100%; max-width: 100%;
  border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent;
  color: inherit; font: inherit; font-size: 12px; padding: 2px 4px;
}
.filtre-champ__input--nombre { width: 88px; }
.filtre-badge {
  font-size: 11px; font-weight: 600; padding: 1px 6px;
  border: 1px solid var(--editorial-page-border-color, #ddd); white-space: nowrap;
}
.filtre-effet { font-size: 12px; font-style: italic; color: var(--editorial-muted, var(--muted, #666)); }
.filtre-categories { display: grid; gap: 2px; }
.filtre-categorie { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; cursor: pointer; }
.filtre-condition { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.filtre-apercu { margin: 0; font-size: 12px; font-weight: 600; }
</style>

<style scoped src="@/atelier/edButtons.css"></style>
