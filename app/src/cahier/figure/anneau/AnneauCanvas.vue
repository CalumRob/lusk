<script setup lang="ts">
/**
 * La toile de l'Anneau (#1575, groupes #1581) : une maquette vivante de la
 * Figure. Le dessin est le composant partagé `CahierAnneauChart`, en petit et
 * interactif ; la sélection des parts passe par le modèle de sélection « façon
 * bureau » partagé (#1578), et chaque part s'édite en place (territoire,
 * alpha, filtre retiré) par la ligne partagée des toiles.
 *
 * Les groupes d'anneaux se lisent comme les créneaux des Barres : un nom de
 * groupe affiché (modifiable), « Ajouter dans le groupe » pour cibler un
 * nouvel anneau du groupe (3 au plus), et l'empilement dans un anneau choisi.
 */
import { computed, watch } from 'vue'
import type { Component } from 'vue'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, GripVertical } from 'lucide-vue-next'

import {
  FIGURE_ANNEAU_AJOUTER_NOUVEAU_GROUPE_LABEL, FIGURE_ANNEAU_CIBLE_NOUVEAU_TEXT,
  FIGURE_ANNEAU_ECHELLE_CHACUN_LABEL, FIGURE_ANNEAU_ECHELLE_COMMUN_AIDE_TEXT,
  FIGURE_ANNEAU_ECHELLE_COMMUN_LABEL, FIGURE_ANNEAU_ECHELLE_LABEL,
  FIGURE_ANNEAU_GROUPE_PLEIN_TEXT, FIGURE_ANNEAU_HINT_TEXT, FIGURE_ANNEAU_LABEL,
  FIGURE_ANNEAU_LIBELLE_GROUPE_LABEL, FIGURE_ANNEAU_RETIRER_ANNEAU_LABEL,
  FIGURE_ANNEAU_RETIRER_PART_LABEL, FIGURE_ANNEAU_TRI_LABEL,
  FIGURE_BARRES_FILTRE_RETIRER_LABEL, FIGURE_BARRES_NON_DISPONIBLE_LABEL,
  FIGURE_BARRES_TRI_ASCENDANT_LABEL, FIGURE_BARRES_TRI_DESCENDANT_LABEL,
  FIGURE_BARRES_TRI_MANUEL_LABEL, FIGURE_BARRES_TRIER_LABEL,
  FIGURE_TERRITOIRE_ALPHA_LABEL, FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL, FIGURE_TOILE_EMPILER_LABEL,
  figureAnneauCibleAnneauLabel, figureAnneauCibleGroupeLabel, figureAnneauGroupeLabel, figureAnneauLabel,
  figureAnneauPartLabel, figureTerritoireAriaLabel, figureValeurIndisponibleLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import CahierAnneauChart from './CahierAnneauChart.vue'
import ControlesCercleComplet from './ControlesCercleComplet.vue'
import {
  type CibleAnneau,
  anneauxPlats, clePartAnneau, definirAlphaPart, definirEchelleAnneau, definirLibelleAnneau,
  definirLibelleGroupeAnneau, definirTerritoirePart, definirTourComplet, definirTriAnneau,
  idGroupeAnneau, parserClePartAnneau, retirerAnneau, retirerFiltrePart, retirerPartAnneau,
  unitesPartageesAnneau,
} from './brouillon'
import {
  FIGURE_ANNEAU_MAX_CONCENTRIQUES,
  type FigureAnneauGroupe, type FigureAnneauModel, type FigureAnneauPartModel,
  type FigureAnneauSpec, type FigureAnneauTourComplet,
} from './types'
import type { FigureSort } from '../core/tri'
import type { FigureCell } from '../types'
import { libelleTerritoireBinding } from '../core/generateur'
import { verbaliserFiltre } from '../core/filtre'
import { creerSelectionCles } from '../panneaux'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureTerritoryBinding } from '../core/segment'
import GroupeControles from '../toile/GroupeControles.vue'
import BoutonToile from '../toile/BoutonToile.vue'
import LigneSegmentToile from '../toile/LigneSegmentToile.vue'
import NoteCibleToile from '../toile/NoteCibleToile.vue'

const props = withDefaults(defineProps<{
  spec: FigureAnneauSpec
  modele: FigureAnneauModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery?: readonly FigureDiscoveryResource[]
  cible: CibleAnneau
  celluleCourante?: FigureCell | null
  loading?: boolean
}>(), {
  discovery: () => [],
  celluleCourante: null,
  loading: false,
})

const emit = defineEmits<{
  'update:spec': [spec: FigureAnneauSpec]
  ciblerAnneau: [anneauId: string]
  ciblerGroupe: [groupeId: string]
  ciblerNouvelle: []
  selection: [cles: string[]]
  ajouter: []
}>()

const optionsTri: ReadonlyArray<{ valeur: FigureSort; label: string; icone: Component }> = [
  { valeur: 'descendant', label: FIGURE_BARRES_TRI_DESCENDANT_LABEL, icone: ArrowDownWideNarrow },
  { valeur: 'ascendant', label: FIGURE_BARRES_TRI_ASCENDANT_LABEL, icone: ArrowUpNarrowWide },
  { valeur: 'manuel', label: FIGURE_BARRES_TRI_MANUEL_LABEL, icone: GripVertical },
]

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombre.format(valeur) }

const plats = computed(() => anneauxPlats(props.spec))
const groupesEcrits = computed(() => props.spec.groupes.map((groupe, index) => ({
  groupe,
  id: idGroupeAnneau(groupe, index),
  index,
  rings: groupe.rings.map((anneau) => {
    const lieu = plats.value.find((entree) => entree.anneau === anneau)
    return { anneau, id: lieu?.anneauId ?? '', index: lieu?.indexPlat ?? 0 }
  }),
})))

function ringModele(anneauId: string): FigureAnneauModel['rings'][number] | null {
  return props.modele?.rings.find((ring) => ring.id === anneauId) ?? null
}
function groupeModele(groupeId: string): FigureAnneauModel['groupes'][number] | null {
  return props.modele?.groupes.find((groupe) => groupe.id === groupeId) ?? null
}

/** Le modèle d'une part écrite (la première occurrence pour un générateur déployé). */
function partModele(anneauId: string, sourceKey: string): FigureAnneauPartModel | null {
  const ring = ringModele(anneauId)
  if (!ring) return null
  return ring.parts.find((part) => part.sourceKey === sourceKey) ?? null
}

function sourceKeyDe(anneauId: string, partIndex: number): string {
  return clePartAnneau(anneauId, partIndex)
}

function nomPart(part: FigureAnneauSpec['groupes'][number]['rings'][number]['parts'][number], modelePart: FigureAnneauPartModel | null): string {
  return modelePart?.cellLabel || celluleTexte(resourceForCell(props.discovery, part.cell.resource), part.cell)
    || resourceForCell(props.discovery, part.cell.resource)?.label?.trim()
    || part.cell.resource
}

function valeurAffichee(modelePart: FigureAnneauPartModel | null): string {
  if (!modelePart) return props.loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL
  if (modelePart.value === null) {
    return props.loading ? '…' : figureValeurIndisponibleLabel(modelePart.reason)
  }
  return `${format(modelePart.value)}${modelePart.unit ? ` ${modelePart.unit}` : ''}`
}

function surAlpha(anneauId: string, partIndex: number, valeur: number): void {
  if (!Number.isFinite(valeur)) return
  const next = definirAlphaPart(props.spec, anneauId, partIndex, valeur)
  if (next !== props.spec) emit('update:spec', next)
}

function surTerritoirePart(anneauId: string, partIndex: number, binding: FigureTerritoryBinding): void {
  const next = definirTerritoirePart(props.spec, anneauId, partIndex, binding, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}

function surRetraitPart(anneauId: string, partIndex: number): void {
  const next = retirerPartAnneau(props.spec, anneauId, partIndex, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}

function surRetirerFiltrePart(sourceKey: string): void {
  const next = retirerFiltrePart(props.spec, sourceKey)
  if (next !== props.spec) emit('update:spec', next)
}

function resumeFiltrePart(part: FigureAnneauSpec['groupes'][number]['rings'][number]['parts'][number]): string | null {
  if (!part.filtre) return null
  return verbaliserFiltre(part.filtre, { discovery: props.discovery, reference: props.reference })
    ?? (part.filtre.expression?.trim() || null)
}

function libellePart(part: FigureAnneauSpec['groupes'][number]['rings'][number]['parts'][number], modelePart: FigureAnneauPartModel | null, position: number): string {
  return nomPart(part, modelePart) || figureAnneauPartLabel(position)
}

/* ------------------------------------------------------- cercle complet d'un anneau */
function choisirTour(anneauId: string, tour: FigureAnneauTourComplet): void {
  const next = definirTourComplet(props.spec, anneauId, tour, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}

/* ------------------------------------------------------- échelle, tri, libellés */
const echelleCommuneOfferte = computed(() => unitesPartageesAnneau(props.spec, props.discovery).partage)
function choisirEchelle(echelle: FigureAnneauSpec['echelle']): void {
  if (echelle === 'commun' && !echelleCommuneOfferte.value && props.spec.echelle !== 'commun') return
  const next = definirEchelleAnneau(props.spec, echelle, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}
function choisirTri(tri: FigureSort): void {
  const next = definirTriAnneau(props.spec, tri)
  if (next !== props.spec) emit('update:spec', next)
}
function surRetirerAnneau(anneauId: string): void {
  const next = retirerAnneau(props.spec, anneauId, props.discovery)
  if (next !== props.spec) emit('update:spec', next)
}
function surLibelleAnneau(anneauId: string, libelle: string | null): void {
  const next = definirLibelleAnneau(props.spec, anneauId, libelle)
  if (next !== props.spec) emit('update:spec', next)
}
function surLibelleGroupe(groupeId: string, libelle: string | null): void {
  const next = definirLibelleGroupeAnneau(props.spec, groupeId, libelle)
  if (next !== props.spec) emit('update:spec', next)
}

/* ------------------------------------------------------- sélection des parts */
function partModeleParCle(cle: string): FigureAnneauPartModel | null {
  for (const ring of props.modele?.rings ?? []) {
    const trouve = ring.parts.find((part) => part.occurrenceKey === cle)
    if (trouve) return trouve
  }
  return null
}
function raisonPart(cle: string): string | null {
  const part = partModeleParCle(cle)
  if (!part || part.value === null) return FIGURE_BARRES_NON_DISPONIBLE_LABEL
  return null
}
const selection = creerSelectionCles(raisonPart)
const clesOrdonnees = computed(() => (props.modele?.rings ?? []).flatMap((ring) => ring.parts.map((part) => part.occurrenceKey)))
watch(clesOrdonnees, (cles) => selection.synchroniser(cles), { immediate: true })
watch(() => selection.cles.slice(), (cles) => emit('selection', [...cles]))

function ciblerDepuisOccurrence(cle: string): void {
  const part = partModeleParCle(cle)
  const sourceKey = part?.sourceKey ?? cle.split('#')[0]!
  const cible = parserClePartAnneau(sourceKey)
  if (cible) emit('ciblerAnneau', cible.anneauId)
}
function surSelectionSegment(cle: string, modifs: { ctrl: boolean; shift: boolean }): void {
  selection.clic(cle, modifs, clesOrdonnees.value)
  ciblerDepuisOccurrence(cle)
}
function surToucheSegment(cle: string, touche: ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown', modifs: { shift: boolean }): void {
  selection.touche(cle, touche, clesOrdonnees.value, { shift: modifs.shift })
  ciblerDepuisOccurrence(cle)
}
function surClicAilleurs(): void {
  selection.clicAilleurs()
}

const noteCible = computed(() => {
  if (props.cible.kind === 'nouvelle') return FIGURE_ANNEAU_CIBLE_NOUVEAU_TEXT
  if (props.cible.kind === 'groupe') {
    const nom = groupeModele(props.cible.groupeId)?.name ?? null
    return figureAnneauCibleGroupeLabel(nom)
  }
  const ring = ringModele(props.cible.anneauId)
  return figureAnneauCibleAnneauLabel(ring?.label ?? null)
})

const partsSelectionnees = computed(() => new Set(selection.cles))
/** Une part écrite est sélectionnée si l'une de ses occurrences l'est (un générateur en déploie plusieurs). */
function partSelectionnee(anneauId: string, partIndex: number): boolean {
  const sourceKey = sourceKeyDe(anneauId, partIndex)
  return partsSelectionnees.value.has(sourceKey)
    || selection.cles.some((cle) => cle.startsWith(`${sourceKey}#`))
}

function nomGroupeAffiche(groupe: FigureAnneauGroupe, groupeId: string, index: number): string {
  return groupeModele(groupeId)?.name ?? groupe.libelle?.trim() ?? figureAnneauGroupeLabel(index + 1)
}
</script>

<template>
  <div class="anneau-canvas" data-anneau-canvas>
    <div class="anneau-canvas__entete">
      <GroupeControles :label="FIGURE_ANNEAU_ECHELLE_LABEL">
        <BoutonToile
          data-echelle-anneau="chacun-le-sien"
          :presse="props.spec.echelle === 'chacun-le-sien'"
          @click="choisirEchelle('chacun-le-sien')"
        >{{ FIGURE_ANNEAU_ECHELLE_CHACUN_LABEL }}</BoutonToile>
        <BoutonToile
          v-if="echelleCommuneOfferte || props.spec.echelle === 'commun'"
          data-echelle-anneau="commun"
          :presse="props.spec.echelle === 'commun'"
          :title="FIGURE_ANNEAU_ECHELLE_COMMUN_AIDE_TEXT"
          @click="choisirEchelle('commun')"
        >{{ FIGURE_ANNEAU_ECHELLE_COMMUN_LABEL }}</BoutonToile>
      </GroupeControles>

      <GroupeControles :label="FIGURE_ANNEAU_TRI_LABEL">
        <BoutonToile
          v-for="option in optionsTri"
          :key="option.valeur"
          :data-tri-anneau="option.valeur"
          :presse="props.spec.tri === option.valeur"
          :aria-label="`${FIGURE_ANNEAU_TRI_LABEL} : ${option.label}`"
          :title="`${FIGURE_BARRES_TRIER_LABEL} — ${option.label}`"
          @click="choisirTri(option.valeur)"
        ><component :is="option.icone" :size="16" aria-hidden="true" /></BoutonToile>
      </GroupeControles>
    </div>

    <div v-if="props.modele" class="anneau-canvas__dessin" data-dessin contenteditable="false">
      <CahierAnneauChart
        :anneau="props.modele"
        :title="props.modele ? '' : FIGURE_ANNEAU_LABEL"
        selectable
        :selected-keys="selection.cles"
        :loading="props.loading"
        @select-segment="surSelectionSegment"
        @touche-segment="surToucheSegment"
        @clic-ailleurs="surClicAilleurs"
      />
    </div>
    <p v-else class="anneau-canvas__hint">{{ props.loading ? '…' : FIGURE_ANNEAU_HINT_TEXT }}</p>

    <section
      v-for="groupeEcrit in groupesEcrits"
      :key="groupeEcrit.id"
      class="anneau-canvas__groupe"
      :data-groupe-anneau="groupeEcrit.id"
    >
      <header class="anneau-canvas__groupe-entete">
        <label class="anneau-canvas__nom-groupe">
          <span>{{ FIGURE_ANNEAU_LIBELLE_GROUPE_LABEL }}</span>
          <input
            type="text"
            maxlength="120"
            data-libelle-groupe-anneau
            :value="groupeEcrit.groupe.libelle ?? ''"
            :placeholder="nomGroupeAffiche(groupeEcrit.groupe, groupeEcrit.id, groupeEcrit.index)"
            :aria-label="FIGURE_ANNEAU_LIBELLE_GROUPE_LABEL"
            @change="surLibelleGroupe(groupeEcrit.id, ($event.target as HTMLInputElement).value || null)"
          />
        </label>
        <BoutonToile
          v-if="groupeEcrit.groupe.rings.length < FIGURE_ANNEAU_MAX_CONCENTRIQUES"
          data-ajouter-dans-groupe-anneau
          :presse="props.cible.kind === 'groupe' && props.cible.groupeId === groupeEcrit.id"
          @click="emit('ciblerGroupe', groupeEcrit.id)"
        >{{ FIGURE_TOILE_AJOUTER_DANS_GROUPE_LABEL }}</BoutonToile>
        <template v-else>
          <BoutonToile
            data-ajouter-nouveau-groupe
            :presse="props.cible.kind === 'nouvelle'"
            @click="emit('ciblerNouvelle')"
          >{{ FIGURE_ANNEAU_AJOUTER_NOUVEAU_GROUPE_LABEL }}</BoutonToile>
          <span class="anneau-canvas__aide" data-groupe-plein>{{ FIGURE_ANNEAU_GROUPE_PLEIN_TEXT }}</span>
        </template>
      </header>

      <section
        v-for="ringEcrit in groupeEcrit.rings"
        :key="ringEcrit.id"
        class="anneau-canvas__anneau"
        :data-anneau="ringEcrit.id"
      >
        <header class="anneau-canvas__anneau-entete">
          <label class="anneau-canvas__nom-anneau">
            <span>{{ figureAnneauLabel(ringEcrit.index + 1) }}</span>
            <input
              type="text"
              maxlength="120"
              data-libelle-anneau
              :value="ringEcrit.anneau.label ?? ''"
              :placeholder="ringModele(ringEcrit.id)?.label ?? figureAnneauLabel(ringEcrit.index + 1)"
              :aria-label="figureAnneauLabel(ringEcrit.index + 1)"
              @change="surLibelleAnneau(ringEcrit.id, ($event.target as HTMLInputElement).value || null)"
            />
          </label>
          <BoutonToile
            data-empiler-anneau
            :presse="props.cible.kind === 'anneau' && props.cible.anneauId === ringEcrit.id"
            @click="emit('ciblerAnneau', ringEcrit.id)"
          >{{ FIGURE_TOILE_EMPILER_LABEL }}</BoutonToile>
          <button
            type="button"
            class="anneau-canvas__action"
            data-retirer-anneau
            :aria-label="`${FIGURE_ANNEAU_RETIRER_ANNEAU_LABEL} — ${ringModele(ringEcrit.id)?.label ?? figureAnneauLabel(ringEcrit.index + 1)}`"
            @click="surRetirerAnneau(ringEcrit.id)"
          >{{ FIGURE_ANNEAU_RETIRER_ANNEAU_LABEL }}</button>
        </header>

        <ControlesCercleComplet
          :anneau="ringEcrit.anneau"
          :anneau-id="ringEcrit.id"
          :libelle="ringModele(ringEcrit.id)?.label ?? figureAnneauLabel(ringEcrit.index + 1)"
          :reference="props.reference"
          :cahier="props.cahier"
          :discovery="props.discovery"
          :cellule-courante="props.celluleCourante"
          @changer-tour="(tour) => choisirTour(ringEcrit.id, tour)"
        />

        <ul class="anneau-canvas__parts">
          <LigneSegmentToile
            v-for="(part, partIndex) in ringEcrit.anneau.parts"
            :key="partIndex"
            :nom="libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1)"
            :valeur="valeurAffichee(partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)))"
            :filtre-resume="resumeFiltrePart(part)"
            :binding="part.territory"
            :alpha="part.alpha"
            :reference="props.reference"
            :cahier="props.cahier"
            :libelle-retirer="FIGURE_ANNEAU_RETIRER_PART_LABEL"
            :libelle-retirer-filtre="FIGURE_BARRES_FILTRE_RETIRER_LABEL"
            :ariaTerritoire="figureTerritoireAriaLabel(libelleTerritoireBinding(part.territory, props.reference))"
            :ariaAlpha="`${FIGURE_TERRITOIRE_ALPHA_LABEL} — ${libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1)}`"
            :ariaRetirer="`${FIGURE_ANNEAU_RETIRER_PART_LABEL} — ${libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1)}`"
            :ariaRetirerFiltre="`${FIGURE_BARRES_FILTRE_RETIRER_LABEL} — ${libellePart(part, partModele(ringEcrit.id, sourceKeyDe(ringEcrit.id, partIndex)), partIndex + 1)}`"
            :selectionnee="partSelectionnee(ringEcrit.id, partIndex)"
            :attributs-ligne="{ 'data-part': sourceKeyDe(ringEcrit.id, partIndex) }"
            :attributs-filtre="{ 'data-filtre-part': '' }"
            :attributs-alpha="{ 'data-alpha-part': '' }"
            :attributs-retirer-filtre="{ 'data-retirer-filtre-part': '' }"
            :attributs-retirer="{ 'data-retirer-part': '' }"
            @choisir-territoire="(binding) => surTerritoirePart(ringEcrit.id, partIndex, binding)"
            @changer-alpha="(valeur) => surAlpha(ringEcrit.id, partIndex, valeur)"
            @retirer-filtre="surRetirerFiltrePart(sourceKeyDe(ringEcrit.id, partIndex))"
            @retirer="surRetraitPart(ringEcrit.id, partIndex)"
          />
        </ul>
      </section>
    </section>

    <p v-if="!groupesEcrits.length" class="anneau-canvas__hint">{{ FIGURE_ANNEAU_HINT_TEXT }}</p>
    <NoteCibleToile :texte="noteCible" />
  </div>
</template>

<style scoped>
.anneau-canvas { display: grid; gap: var(--space-2, 8px); min-width: 0; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: var(--space-2, 8px); }
.anneau-canvas__entete { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.anneau-canvas__dessin { min-width: 0; }
.anneau-canvas__groupe { min-width: 0; display: grid; gap: 6px; }
.anneau-canvas__groupe-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 4px 0; border-bottom: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); }
.anneau-canvas__nom-groupe, .anneau-canvas__nom-anneau { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: 1 1 12rem; font: var(--type-figure-legend); color: var(--text-secondary); }
.anneau-canvas__nom-groupe input, .anneau-canvas__nom-anneau input { flex: 1 1 8rem; min-width: 0; min-height: 1.8rem; padding: 0.15rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 400 0.82rem/1.3 var(--font-body); }
.anneau-canvas__anneau { min-width: 0; display: grid; gap: 6px; padding: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 16%, transparent); background: color-mix(in srgb, var(--paper) 92%, var(--cahier-default)); }
.anneau-canvas__anneau-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.anneau-canvas__parts { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; min-width: 0; }
.anneau-canvas__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.anneau-canvas__action:disabled { opacity: 0.45; cursor: not-allowed; }
.anneau-canvas__hint, .anneau-canvas__aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
</style>
