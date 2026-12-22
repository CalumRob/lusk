<script setup lang="ts">
/**
 * Le dialogue « Présentation de la figure » (#1608, #1609).
 *
 * Deuxième consommateur du squelette partagé (#1606) : en-tête « Type » fixe
 * (la marque de la Figure, jamais modifiable) et la vraie bande
 * `OngletsDonnees` avec les dimensions (Textes, Mise en page, Dessin) et leurs
 * résumés vivants ; aperçu plein largeur en tête du corps, rendu par le même
 * `DocumentRenderer` que le document et l'Aperçu, à partir du nœud de Figure
 * vivant ; liste des lignes de la dimension active et détail de la ligne
 * sélectionnée ; pied avec « Réinitialiser la présentation », statut et
 * « Fermer ».
 *
 * Toute changement est appliqué en direct par l'hôte (aucun brouillon) : le
 * dialogue émet les opérations, l'Atelier les confie à l'éditeur (une
 * transaction annulable chacune).
 */
import { computed, ref, watch } from 'vue'
import { AlignCenter, AlignLeft, AlignRight, ChartBar, ChartColumn, Check, Plus } from 'lucide-vue-next'

import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import type { AdmittedCohort } from '@/atelier/types'
import {
  ALIGNEMENTS_FIGURE,
  HAUTEURS_FIGURE,
  LARGEURS_FIGURE,
} from '@/cahier/document'
import type { CahierDocument, CahierNode, NoeudContenuFigure } from '@/cahier/document'
import type { Territoire } from '@/payload/types'
import type { FigureDiscoveryResource } from './discovery'
import {
  APERCU_LABEL,
  FIGURE_BARRES_ECHELLE_POURCENT_LABEL,
  FIGURE_DESSIN_AUCUN_REGLAGE_LABEL,
  FIGURE_DESSIN_ECHELLE_ACTIVEE_LABEL,
  FIGURE_DESSIN_ECHELLE_DESACTIVEE_LABEL,
  FIGURE_DESSIN_LARGEUR_LABEL,
  FIGURE_DESSIN_LARGEUR_LABELS,
  FIGURE_DESSIN_NOM_SOURCE_LABEL,
  FIGURE_DESSIN_ORIENTATION_LABEL,
  FIGURE_DESSIN_ORIENTATION_LABELS,
  FIGURE_DESSIN_SOURCE_LABELS,
  FIGURE_DIMENSION_DESSIN_LABEL,
  FIGURE_DIMENSION_MISE_EN_PAGE_LABEL,
  FIGURE_DIMENSION_TEXTES_LABEL,
  FIGURE_ELEMENT_NOMS_BARRES_LABEL,
  FIGURE_ELEMENT_NOMS_GROUPE_LABEL,
  FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  FIGURE_ELEMENT_TITRE_AXE_X_LABEL,
  FIGURE_ELEMENT_TITRE_AXE_Y_LABEL,
  FIGURE_ELEMENT_TITRE_LABEL,
  FIGURE_LEGENDE_LABEL,
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS,
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL,
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS,
  FIGURE_MISE_EN_PAGE_HAUTEUR_ACTIONS,
  FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL,
  FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS,
  FIGURE_MISE_EN_PAGE_LARGEUR_LABEL,
  FIGURE_MISE_EN_PAGE_LARGEUR_LABELS,
  FIGURE_MISE_EN_PAGE_LARGEUR_TITRES,
  FIGURE_NUE_LABEL,
  FIGURE_POINTS_LABEL,
  FIGURE_PRESENTATION_APPLIQUE_TEXT,
  FIGURE_PRESENTATION_AFFICHE_LABEL,
  FIGURE_PRESENTATION_AFFICHER_ACTION_LABEL,
  FIGURE_PRESENTATION_DIALOG_LABEL,
  FIGURE_PRESENTATION_DIMENSIONS_LABEL,
  FIGURE_PRESENTATION_FERMER_LABEL,
  FIGURE_PRESENTATION_FIGURE_NUE_LABEL,
  FIGURE_PRESENTATION_INDISPONIBLE_LABEL,
  FIGURE_PRESENTATION_MASQUE_LABEL,
  FIGURE_PRESENTATION_MASQUER_ACTION_LABEL,
  FIGURE_PRESENTATION_REINITIALISER_LABEL,
  FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
  FIGURE_PRESENTATION_TYPE_ABSENT_LABEL,
  FIGURE_PRESENTATION_TYPE_LABEL,
  SOURCES_LABEL,
  figureMarkTypeLabel,
  figurePresentationBasculeLabel,
  figurePresentationNueActionLabel,
  figurePresentationResumeDessin,
  figurePresentationResumeMiseEnPage,
  figurePresentationResumeTextes,
} from '@/cahier/content'
import { FIGURE_PREREGLAGES } from './prereglages'
import SqueletteDialogueFigure from './dialogue/SqueletteDialogueFigure.vue'
import type { OngletDonnee } from './OngletsDonnees.vue'
import {
  canvasActif,
  clesCanvasPourMarque,
  clesTextesPourMarque,
  compterTextesAffiches,
  ELEMENT_PAR_CLE_TEXTE,
  elementsTextePourMarque,
  estFigureNue,
  tousElementsTexteFigure,
  typesEnfantsFigure,
  type CleLigneCanvas,
  type CleLignePresentation,
  type CleLigneTextes,
} from './elementsTexte'
import {
  CLES_MISE_EN_PAGE,
  clesDessinPourMarque,
  DIMENSIONS_PRESENTATION,
  etatMiseEnPage,
  type CleDimensionPresentation,
  type CleLigneDessin,
  type CleLigneMiseEnPage,
} from './presentation'
import type { ChangementBarres, ChangementCourbe } from './operations'
import {
  FIGURE_BAR_NAME_SOURCES,
  FIGURE_BAR_ORIENTATIONS,
  FIGURE_BAR_WIDTHS,
  type FigureBarNameSource,
} from './barres/types'
import type { CahierFigureSpec, FigureDisplay, FigureMark } from './types'

const props = withDefaults(defineProps<{
  open: boolean
  /** Le nœud de Figure vivant du document (source unique de la présence et de l'aperçu). */
  figureNode: CahierNode
  reference?: readonly Territoire[]
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
  loading?: boolean
  erreur?: string | null
  territoire?: Territoire | null
}>(), {
  reference: () => [],
  cohorts: () => [],
  discovery: () => [],
  loading: false,
  erreur: null,
  territoire: null,
})

const emit = defineEmits<{
  setTextElement: [elements: readonly NoeudContenuFigure[], present: boolean]
  setDisplay: [key: keyof FigureDisplay, value: boolean]
  setFigureAttr: [name: string, value: unknown]
  setFigureBars: [change: ChangementBarres]
  setFigureCourbe: [change: ChangementCourbe]
  reset: []
  close: []
}>()

const spec = computed<CahierFigureSpec | null>(() => {
  const attrs = props.figureNode.attrs as { spec?: CahierFigureSpec | null } | undefined
  return attrs?.spec ?? null
})
const marque = computed<FigureMark | null>(() => spec.value?.mark ?? null)
const display = computed<FigureDisplay>(() => spec.value?.display ?? {})
const typesPresents = computed<ReadonlySet<string>>(() => new Set(typesEnfantsFigure(props.figureNode as { content?: readonly unknown[] })))
const attrsFigure = computed<Record<string, unknown>>(() => (props.figureNode.attrs as Record<string, unknown> | undefined) ?? {})

const libelleParCleTexte: Readonly<Record<CleLigneTextes, string>> = {
  title: FIGURE_ELEMENT_TITRE_LABEL,
  subtitle: FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  axisX: FIGURE_ELEMENT_TITRE_AXE_X_LABEL,
  axisY: FIGURE_ELEMENT_TITRE_AXE_Y_LABEL,
  groupNames: FIGURE_ELEMENT_NOMS_GROUPE_LABEL,
  legend: FIGURE_LEGENDE_LABEL,
  sources: SOURCES_LABEL,
}
const libelleParCleCanvas: Readonly<Record<CleLigneCanvas, string>> = {
  points: FIGURE_POINTS_LABEL,
  names: FIGURE_ELEMENT_NOMS_BARRES_LABEL,
}
const libelleParDimension: Readonly<Record<CleDimensionPresentation, string>> = {
  textes: FIGURE_DIMENSION_TEXTES_LABEL,
  'mise-en-page': FIGURE_DIMENSION_MISE_EN_PAGE_LABEL,
  dessin: FIGURE_DIMENSION_DESSIN_LABEL,
}

type CleLigneDialogue = CleLignePresentation | CleLigneMiseEnPage | CleLigneDessin

interface LignePresentation {
  id: CleLigneDialogue
  kind: 'texte' | 'canvas' | 'nue' | 'mise-en-page' | 'dessin'
  label: string
  summary: string
  actif?: boolean
  element?: NoeudContenuFigure
  cleCanvas?: CleLigneCanvas
}

/* --------------------------------------------------------- Dimension Textes */

const lignesTextes = computed<LignePresentation[]>(() => {
  const m = marque.value
  if (!m) return []
  const presents = typesPresents.value
  const disp = display.value
  const rows: LignePresentation[] = clesTextesPourMarque(m).map((cle) => {
    const element = ELEMENT_PAR_CLE_TEXTE[cle]
    const actif = presents.has(element)
    return {
      id: cle,
      kind: 'texte',
      label: libelleParCleTexte[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      element,
    }
  })
  for (const cle of clesCanvasPourMarque(m)) {
    const actif = canvasActif(cle, disp)
    rows.push({
      id: cle,
      kind: 'canvas',
      label: libelleParCleCanvas[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      cleCanvas: cle,
    })
  }
  const nue = estFigureNue(m, presents)
  rows.push({
    id: 'nue',
    kind: 'nue',
    label: FIGURE_NUE_LABEL,
    summary: nue ? FIGURE_PRESENTATION_FIGURE_NUE_LABEL : FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
    actif: nue,
  })
  return rows
})

const resumeTextes = computed<string>(() => {
  const m = marque.value
  if (!m) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  if (estFigureNue(m, typesPresents.value)) return FIGURE_NUE_LABEL
  const { actifs, total } = compterTextesAffiches(m, typesPresents.value, display.value)
  return figurePresentationResumeTextes(actifs, total)
})

/* ---------------------------------------------------- Dimension Mise en page */

const etatMiseEnPageFigure = computed(() => etatMiseEnPage(attrsFigure.value))

const resumeMiseEnPage = computed<string>(() => {
  if (!marque.value) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  const { largeur, hauteur } = etatMiseEnPageFigure.value
  return figurePresentationResumeMiseEnPage(
    FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[largeur] ?? '',
    FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur] ?? '',
  )
})

const lignesMiseEnPage = computed<LignePresentation[]>(() => {
  if (!marque.value) return []
  const etat = etatMiseEnPageFigure.value
  return CLES_MISE_EN_PAGE.map((id) => {
    if (id === 'mise-largeur') {
      return {
        id, kind: 'mise-en-page' as const,
        label: FIGURE_MISE_EN_PAGE_LARGEUR_LABEL,
        summary: FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[etat.largeur] ?? '',
      }
    }
    if (id === 'mise-hauteur') {
      return {
        id, kind: 'mise-en-page' as const,
        label: FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL,
        summary: FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[etat.hauteur] ?? '',
      }
    }
    return {
      id, kind: 'mise-en-page' as const,
      label: FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL,
      summary: FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS[etat.alignement] ?? '',
    }
  })
})

/* --------------------------------------------------------- Dimension Dessin */

const clesDessin = computed<CleLigneDessin[]>(() => {
  const m = marque.value
  if (!m) return []
  return clesDessinPourMarque(m, spec.value, props.discovery)
})

const etatDessin = computed(() => {
  const s = spec.value
  const bars = s?.bars
  const courbe = s?.courbe
  return {
    orientation: bars?.orientation ?? 'colonnes',
    largeurBarres: bars?.barWidth ?? 'moyenne',
    nomSourceBarres: bars?.nameSource ?? 'cellule',
    nomSourceCourbe: courbe?.nameSource ?? 'cellule',
    percentScale: bars?.percentScale ?? false,
  }
})

const nomSourceCourant = computed<FigureBarNameSource>(() =>
  marque.value === 'line' ? etatDessin.value.nomSourceCourbe : etatDessin.value.nomSourceBarres)

const resumeDessin = computed<string>(() => {
  const m = marque.value
  if (!m) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  if (!clesDessin.value.length) return FIGURE_DESSIN_AUCUN_REGLAGE_LABEL
  if (m === 'bar') {
    return figurePresentationResumeDessin([
      FIGURE_DESSIN_LARGEUR_LABELS[etatDessin.value.largeurBarres] ?? '',
      FIGURE_DESSIN_SOURCE_LABELS[etatDessin.value.nomSourceBarres] ?? '',
    ])
  }
  if (m === 'line') {
    return figurePresentationResumeDessin([
      FIGURE_DESSIN_SOURCE_LABELS[etatDessin.value.nomSourceCourbe] ?? '',
    ])
  }
  return FIGURE_DESSIN_AUCUN_REGLAGE_LABEL
})

const lignesDessin = computed<LignePresentation[]>(() => {
  if (!marque.value) return []
  const etat = etatDessin.value
  return clesDessin.value.map((id) => {
    if (id === 'dessin-orientation') {
      return {
        id, kind: 'dessin' as const,
        label: FIGURE_DESSIN_ORIENTATION_LABEL,
        summary: FIGURE_DESSIN_ORIENTATION_LABELS[etat.orientation] ?? '',
      }
    }
    if (id === 'dessin-largeur') {
      return {
        id, kind: 'dessin' as const,
        label: FIGURE_DESSIN_LARGEUR_LABEL,
        summary: FIGURE_DESSIN_LARGEUR_LABELS[etat.largeurBarres] ?? '',
      }
    }
    if (id === 'dessin-nom-source') {
      return {
        id, kind: 'dessin' as const,
        label: FIGURE_DESSIN_NOM_SOURCE_LABEL,
        summary: FIGURE_DESSIN_SOURCE_LABELS[nomSourceCourant.value] ?? '',
      }
    }
    return {
      id, kind: 'dessin' as const,
      label: FIGURE_BARRES_ECHELLE_POURCENT_LABEL,
      summary: etat.percentScale ? FIGURE_DESSIN_ECHELLE_ACTIVEE_LABEL : FIGURE_DESSIN_ECHELLE_DESACTIVEE_LABEL,
    }
  })
})

/* ------------------------------------------------------------- Dimensions */

const dimensionActive = ref<CleDimensionPresentation>('textes')

const lignes = computed<LignePresentation[]>(() => {
  if (dimensionActive.value === 'mise-en-page') return lignesMiseEnPage.value
  if (dimensionActive.value === 'dessin') return lignesDessin.value
  return lignesTextes.value
})

const onglets = computed<readonly OngletDonnee[]>(() => [
  { id: 'textes', label: FIGURE_DIMENSION_TEXTES_LABEL, choix: resumeTextes.value, actif: dimensionActive.value === 'textes' },
  { id: 'mise-en-page', label: FIGURE_DIMENSION_MISE_EN_PAGE_LABEL, choix: resumeMiseEnPage.value, actif: dimensionActive.value === 'mise-en-page' },
  { id: 'dessin', label: FIGURE_DIMENSION_DESSIN_LABEL, choix: resumeDessin.value, actif: dimensionActive.value === 'dessin' },
])

const libelleType = computed<string>(() => {
  const m = marque.value
  if (m) {
    const label = figureMarkTypeLabel(m)
    if (label) return label
  }
  return FIGURE_PREREGLAGES.find((prereglage) => prereglage.id === spec.value?.prereglage)?.label
    ?? FIGURE_PRESENTATION_TYPE_ABSENT_LABEL
})

const selection = ref<CleLigneDialogue>('title')
const mobileStep = ref<'list' | 'details'>('list')

const ligneSelectionnee = computed<LignePresentation | null>(() =>
  lignes.value.find((ligne) => ligne.id === selection.value) ?? lignes.value[0] ?? null)

watch(lignes, (rows) => {
  if (!rows.some((ligne) => ligne.id === selection.value)) {
    selection.value = rows[0]?.id ?? 'title'
  }
}, { immediate: true })

watch(dimensionActive, () => { mobileStep.value = 'list' })

watch(() => props.open, (open) => {
  if (open) {
    dimensionActive.value = 'textes'
    selection.value = 'title'
    mobileStep.value = 'list'
  }
}, { immediate: true })

function choisirDimension(id: string): void {
  if ((DIMENSIONS_PRESENTATION as readonly string[]).includes(id)) {
    dimensionActive.value = id as CleDimensionPresentation
  }
}

function estLigneBascule(ligne: LignePresentation): boolean {
  return ligne.kind === 'texte' || ligne.kind === 'canvas' || ligne.kind === 'nue'
}

function libelleBascule(ligne: LignePresentation): string {
  if (ligne.kind === 'nue') return FIGURE_PRESENTATION_FIGURE_NUE_LABEL
  return figurePresentationBasculeLabel(ligne.label, ligne.actif === true)
}

function libelleActionDetail(ligne: LignePresentation): string {
  if (ligne.kind === 'nue') return figurePresentationNueActionLabel(ligne.actif === true)
  return ligne.actif ? FIGURE_PRESENTATION_MASQUER_ACTION_LABEL : FIGURE_PRESENTATION_AFFICHER_ACTION_LABEL
}

function choisir(ligne: LignePresentation): void {
  selection.value = ligne.id
  mobileStep.value = 'details'
}

function basculer(ligne: LignePresentation): void {
  if (ligne.kind === 'texte' && ligne.element) {
    emit('setTextElement', [ligne.element], !ligne.actif)
    return
  }
  if (ligne.kind === 'canvas' && ligne.cleCanvas) {
    emit('setDisplay', ligne.cleCanvas, !ligne.actif)
    return
  }
  if (ligne.kind === 'nue') {
    if (ligne.actif) {
      const m = marque.value
      if (m) emit('setTextElement', elementsTextePourMarque(m), true)
    } else {
      emit('setTextElement', [...tousElementsTexteFigure()], false)
    }
  }
}

function choisirNomSource(source: FigureBarNameSource): void {
  if (marque.value === 'line') emit('setFigureCourbe', { nameSource: source })
  else emit('setFigureBars', { nameSource: source })
}

const ICONES_ALIGNEMENT = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const
const ICONES_ORIENTATION = { colonnes: ChartColumn, lignes: ChartBar } as const

const documentApercu = computed<CahierDocument>(() => ({ type: 'doc', content: [props.figureNode] }))
</script>

<template>
  <SqueletteDialogueFigure
    v-if="props.open"
    role="dialog"
    aria-modal="true"
    :aria-label="FIGURE_PRESENTATION_DIALOG_LABEL"
    :type-label="FIGURE_PRESENTATION_TYPE_LABEL"
    :onglets="onglets"
    :aria-label-onglets="FIGURE_PRESENTATION_DIMENSIONS_LABEL"
    :mobile-step="mobileStep"
    :back-label="libelleParDimension[dimensionActive]"
    @select="choisirDimension"
    @back="mobileStep = 'list'"
  >
    <template #type>
      <span class="choix-donnees__type-btn choix-donnees__type-btn--fixe" data-presentation-type>{{ libelleType }}</span>
    </template>

    <template #toile>
      <section class="presentation-apercu" :aria-label="APERCU_LABEL" data-presentation-apercu>
        <DocumentRenderer
          :document="documentApercu"
          :reference="props.reference"
          :cohorts="props.cohorts"
          :discovery="props.discovery"
          :loading="props.loading"
          :erreur="props.erreur"
          :territoire="props.territoire"
        />
      </section>
    </template>

    <template #liste>
      <div class="choix-donnees__liste" data-presentation-liste>
        <ul v-if="lignes.length" class="choix-donnees__items">
          <li v-for="ligne in lignes" :key="ligne.id" class="choix-donnees__ligne">
            <button
              type="button"
              class="choix-donnees__item"
              :data-presentation-ligne="ligne.id"
              :aria-pressed="selection === ligne.id"
              @click="choisir(ligne)"
            >
              <span class="choix-donnees__item-label">{{ ligne.label }}</span>
              <span class="choix-donnees__item-detail">{{ ligne.summary }}</span>
            </button>
            <button
              v-if="estLigneBascule(ligne)"
              type="button"
              class="choix-donnees__bascule"
              :data-presentation-bascule="ligne.id"
              :aria-pressed="ligne.actif"
              :aria-label="libelleBascule(ligne)"
              :title="libelleBascule(ligne)"
              @click.stop="basculer(ligne)"
            >
              <Check v-if="ligne.actif" :size="14" aria-hidden="true" />
              <Plus v-else :size="14" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <p v-else-if="marque" class="choix-donnees__vide" data-presentation-vide>{{ FIGURE_DESSIN_AUCUN_REGLAGE_LABEL }}</p>
      </div>
    </template>

    <template #detail>
      <div v-if="ligneSelectionnee" class="choix-donnees__details" data-presentation-detail>
        <p class="choix-donnees__label">{{ ligneSelectionnee.label }}</p>
        <p class="choix-donnees__vide" data-presentation-etat>{{ ligneSelectionnee.summary }}</p>

        <div v-if="estLigneBascule(ligneSelectionnee)" class="choix-donnees__detail-actions">
          <button
            type="button"
            class="choix-donnees__btn choix-donnees__btn--secondaire"
            data-presentation-detail-bascule
            :aria-pressed="ligneSelectionnee.actif"
            :aria-label="libelleBascule(ligneSelectionnee)"
            @click="basculer(ligneSelectionnee)"
          >{{ libelleActionDetail(ligneSelectionnee) }}</button>
        </div>

        <template v-else-if="ligneSelectionnee.kind === 'mise-en-page'">
          <div
            v-if="ligneSelectionnee.id === 'mise-largeur'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_MISE_EN_PAGE_LARGEUR_LABEL"
            data-presentation-controle="mise-largeur"
          >
            <button
              v-for="largeur in LARGEURS_FIGURE"
              :key="largeur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="largeur"
              :title="FIGURE_MISE_EN_PAGE_LARGEUR_TITRES[largeur]"
              :aria-label="FIGURE_MISE_EN_PAGE_LARGEUR_TITRES[largeur]"
              :aria-pressed="etatMiseEnPageFigure.largeur === largeur"
              @click="emit('setFigureAttr', 'width', largeur)"
            >{{ FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[largeur] }}</button>
          </div>
          <div
            v-else-if="ligneSelectionnee.id === 'mise-hauteur'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL"
            data-presentation-controle="mise-hauteur"
          >
            <button
              v-for="hauteur in HAUTEURS_FIGURE"
              :key="hauteur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="hauteur"
              :title="FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur]"
              :aria-label="FIGURE_MISE_EN_PAGE_HAUTEUR_ACTIONS[hauteur]"
              :aria-pressed="etatMiseEnPageFigure.hauteur === hauteur"
              @click="emit('setFigureAttr', 'height', hauteur)"
            >{{ FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur] }}</button>
          </div>
          <div
            v-else
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL"
            data-presentation-controle="mise-alignement"
          >
            <button
              v-for="alignement in ALIGNEMENTS_FIGURE"
              :key="alignement"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="alignement"
              :title="FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS[alignement]"
              :aria-label="FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS[alignement]"
              :aria-pressed="etatMiseEnPageFigure.alignement === alignement"
              @click="emit('setFigureAttr', 'align', alignement)"
            >
              <component :is="ICONES_ALIGNEMENT[alignement]" :size="16" aria-hidden="true" />
            </button>
          </div>
        </template>

        <template v-else-if="ligneSelectionnee.kind === 'dessin'">
          <div
            v-if="ligneSelectionnee.id === 'dessin-orientation'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_DESSIN_ORIENTATION_LABEL"
            data-presentation-controle="dessin-orientation"
          >
            <button
              v-for="orientation in FIGURE_BAR_ORIENTATIONS"
              :key="orientation"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="orientation"
              :title="FIGURE_DESSIN_ORIENTATION_LABELS[orientation]"
              :aria-label="FIGURE_DESSIN_ORIENTATION_LABELS[orientation]"
              :aria-pressed="etatDessin.orientation === orientation"
              @click="emit('setFigureBars', { orientation })"
            >
              <component :is="ICONES_ORIENTATION[orientation]" :size="16" aria-hidden="true" />
            </button>
          </div>
          <div
            v-else-if="ligneSelectionnee.id === 'dessin-largeur'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_DESSIN_LARGEUR_LABEL"
            data-presentation-controle="dessin-largeur"
          >
            <button
              v-for="largeur in FIGURE_BAR_WIDTHS"
              :key="largeur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="largeur"
              :aria-pressed="etatDessin.largeurBarres === largeur"
              @click="emit('setFigureBars', { barWidth: largeur })"
            >{{ FIGURE_DESSIN_LARGEUR_LABELS[largeur] }}</button>
          </div>
          <div
            v-else-if="ligneSelectionnee.id === 'dessin-nom-source'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_DESSIN_NOM_SOURCE_LABEL"
            data-presentation-controle="dessin-nom-source"
          >
            <button
              v-for="source in FIGURE_BAR_NAME_SOURCES"
              :key="source"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="source"
              :aria-pressed="nomSourceCourant === source"
              @click="choisirNomSource(source)"
            >{{ FIGURE_DESSIN_SOURCE_LABELS[source] }}</button>
          </div>
          <div
            v-else
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_BARRES_ECHELLE_POURCENT_LABEL"
            data-presentation-controle="dessin-echelle-pourcent"
          >
            <button
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              data-presentation-option="echelle-pourcent"
              :aria-pressed="etatDessin.percentScale"
              @click="emit('setFigureBars', { percentScale: !etatDessin.percentScale })"
            >{{ FIGURE_BARRES_ECHELLE_POURCENT_LABEL }}</button>
          </div>
        </template>
      </div>
    </template>

    <template #pied>
      <button
        type="button"
        class="choix-donnees__btn choix-donnees__btn--secondaire"
        data-presentation-reinitialiser
        @click="emit('reset')"
      >{{ FIGURE_PRESENTATION_REINITIALISER_LABEL }}</button>
      <div class="choix-donnees__actions">
        <span class="choix-donnees__statut">{{ FIGURE_PRESENTATION_APPLIQUE_TEXT }}</span>
        <button
          type="button"
          class="choix-donnees__btn choix-donnees__btn--secondaire"
          data-presentation-fermer
          @click="emit('close')"
        >{{ FIGURE_PRESENTATION_FERMER_LABEL }}</button>
      </div>
    </template>
  </SqueletteDialogueFigure>
</template>

<style scoped>
.presentation-apercu {
  min-width: 0;
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--red-soft);
}
.presentation-apercu :deep(.cahier-figure-node) { max-width: 100%; }
</style>
