<script setup lang="ts">
import { computed, getCurrentInstance, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Ref } from 'vue'
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'

import type { CelluleRefRead } from '@/cellules'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import { nextFigureId, type AlignementFigure, type HauteurFigure, type LargeurFigure } from '@/cahier/document'
import { setFigureAttrs } from './figureAttrs'
import { META_SELECTION_FIGURE_TACTILE } from './figureSelection'
import { NodeSelection } from '@tiptap/pm/state'
import { renommerCategorieFigure } from '@/cahier/figure/axesPresentation'
import type { CahierFigureSpec, CahierFigureSpecResolu, ErreurFigure } from '@/cahier/figure/types'
import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import type { FigureModel, FigurePoint, FigureTerritory } from '@/cahier/figure/grammar'
import { composeFigure, lignesInfobulleNuage, recolourFigure } from '@/cahier/figure/grammar'
import { figureReadLevel, figureReads } from '@/cahier/figure/read'
import { cohortKey } from '@/atelier/figureReadPlan'
import CahierColourScaleLegend from '@/cahier/figure/CahierColourScaleLegend.vue'
import { CAHIER_SCATTER_HEIGHTS, scatterAxisTitleGeometry, type CahierScatterPoint, type CahierScatterTooltipContent, type ScatterTitleBox } from '@/cahier/figure/marks/cahierScatterGeometry'
import { NOMS_TYPES } from '@/fiche/onglets'
import { FIGURE_VALEURS_CHARGEMENT_TEXT, figurePlotLabel } from '@/cahier/content'
import type { FaitsRegles } from '@/cahier/regles/visibilitePage'
import { descripteurRenduOptionnel, styleVariablesGlyphesLegende } from '@/cahier/figure/renduMarque'
import { ecartHauteurDessinFigure, resoudreEspacementFigure } from '@/cahier/figure/espacement'

interface AttrsFigure {
  spec: CahierFigureSpec | null
  id?: string | null
  width?: LargeurFigure
  align?: AlignementFigure
  height?: HauteurFigure
}

export interface FigureContext {
  reference: { value: readonly Territoire[] | null }
  cohorts: { value: readonly AdmittedCohort[] }
  discovery: { value: readonly FigureDiscoveryResource[] | null }
  loading: { value: boolean }
  editable: { value: boolean }
  /**
   * Lecture de Cellules hors plan critique courant (brouillons du panneau des
   * Conditions), par le MÊME planificateur et la même acquisition que la vue
   * (revue round 9) ; absente = l'appelant garde ses cohortes courantes.
   */
  demanderLectures?: (reads: readonly CelluleRefRead[]) => Promise<void>
  /**
   * L'échec propre à chaque figure (#1653 revue round 3) : seule la figure
   * dont un fait a échoué reçoit un texte d'erreur, rendu par la marque avec
   * « Réessayer » (`reessayer`) ; les autres figures ne reçoivent rien.
   */
  reessayer?: () => void
  /** La liste des Conditions du Cahier (#1654) : les expressions des figures se résolvent dessus. */
  conditionsDuCahier?: { value: ListeConditionsCahier }
  /**
   * Synchronise la liste (et les Règles de Page et de Modèle) portées par
   * les attributs du nœud racine de l'éditeur vers le Cahier (#1654 revue,
   * #1655) : appelée à chaque transaction qui les change — Valider, panneau,
   * collage, annuler/rétablir — pour que l'annulation Tiptap restaure liste
   * et document ensemble. Le troisième argument n’est présent que quand
   * l’hôte porte une Règle de Modèle.
   */
  synchroniserConditions?: (liste: ListeConditionsCahier, regle: string | null, regleModele?: string | null) => void
  /** L'identité du Cahier courant (presse-papiers de figures, #1654 revue). */
  cahierId?: { value: string }
  /** Le territoire du Cahier courant (#1657) : les Choix l'évaluent sur lui. */
  territoire?: { value: Territoire | null }
  /** Les faits réglés de l'Évaluation (#1657) : « en attente » d'un Choix, même loi que les Règles. */
  faitsRegles?: () => FaitsRegles
  erreurFigure?: (spec: CahierFigureSpecResolu) => ErreurFigure | null
  /** Chargement propre aux lectures de brouillon du panneau — jamais celui de la Page (round 10). */
  loadingBrouillon?: { value: boolean }
  /** Erreur propre aux lectures de brouillon, montrée dans le panneau seulement. */
  erreurBrouillon?: { value: string | null }
  /** Réchauffement des métadonnées par le panneau de Règle (#1657, même seam que la Page). */
  assurerMetadonnees?: () => Promise<void>
  referenceEnChargement?: { value: boolean }
  catalogueEnChargement?: { value: boolean }
  erreurReference?: { value: string | null }
  erreurCatalogue?: { value: string | null }
}

const props = defineProps(nodeViewProps)
const ctx = inject<FigureContext | null>('cahierFigureContext', null)
const wrapper = ref<{ $el?: HTMLElement } | null>(null)

function shouldSelectFigure(event: Event): boolean {
  if ('button' in event && (event as MouseEvent).button !== 0) return false
  const raw = event.target as Node | null
  const target = (raw instanceof Element ? raw : raw?.parentElement) as HTMLElement | null
  if (!target) return false
  // Clicks inside editable figure texts keep normal caret placement.
  if (target.closest('.cahier-figure-texts')) return false
  // Une étiquette de barre ou de créneau éditable reçoit son propre clic (caret + saisie) (#1452 revue).
  if (target.closest('[data-nom-barre], [data-nom-groupe], [data-edition-nom-boite]')) return false
  // Keep native controls/links working.
  if (target.closest('button, a, input, select, textarea')) return false
  return typeof props.getPos === 'function'
}

function selectFigureNode(event: Event): void {
  const pos = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof pos !== 'number') return
  const pointerType = (event as { pointerType?: string }).pointerType
  if (pointerType === 'touch' || pointerType === 'pen') {
    // Toucher tactile : la NodeSelection de la Figure ne doit laisser aucune
    // plage DOM native sur ses textes (#1589) — le mécanisme de l'éditeur
    // (figureSelection.ts) la garde vide tant que la Figure demeure sélectionnée.
    const ed = props.editor
    const tr = ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos))
    tr.setMeta(META_SELECTION_FIGURE_TACTILE, true)
    ed.view.dispatch(tr)
    return
  }
  props.editor.commands.setNodeSelection(pos)
}

function onFigurePointerDown(event: PointerEvent): void {
  // Souris : rien — le mousedown compatible doit atteindre ProseMirror, dont
  // MouseDown amorce le glisser du nœud draggable (mightDrag, sans sélection de
  // texte née du canvas, #1452) ; un preventDefault ici tuerait ce mousedown
  // avant sa naissance (#1646). Tactile/pen seulement : sélection tactile de la
  // Figure (#1589), sans plage DOM native sur ses textes.
  if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
  if (!shouldSelectFigure(event)) return
  selectFigureNode(event)
  event.preventDefault()
  event.stopPropagation()
}

function onFigureDragStart(event: DragEvent): void {
  // Un dragstart né dans un texte de la Figure porte la Figure entière (#1646) :
  // jamais le seul texte sélectionné, qui se déposait en copie dans la cible.
  // En capture, avant le handler dragstart de ProseMirror (bulle sur son
  // domaine), pour qu'il sérialise la NodeSelection posée ici. Le clic (caret)
  // et la sélection de texte en cours ne produisent pas de dragstart : ils
  // restent inchangés. Hors textes, la poignée Tiptap du domaine
  // (data-drag-handle) possède déjà ce geste ; les contrôles natifs gardent
  // tous leurs événements, drags compris (stopEventFigure, editorSchema) —
  // pour un drag né dans un contrôle hors textes, l'arrêt ici, en capture,
  // précède aussi l'écouteur bulle du domaine (onDragStart de Tiptap) :
  // ni sa NodeSelection ni son image de Figure ne doivent saisir le drag.
  if (typeof props.getPos !== 'function') return
  const raw = event.target as Node | null
  const target = (raw instanceof Element ? raw : raw?.parentElement) as HTMLElement | null
  if (!target) return
  const dansTextes = target.closest('.cahier-figure-texts')
  if (!dansTextes && target.closest('button, a, input, select, textarea')) {
    event.stopPropagation()
    return
  }
  if (!dansTextes) return
  const pos = props.getPos()
  const sel = props.editor.state.selection
  if (sel instanceof NodeSelection && sel.from === pos) return
  selectFigureNode(event)
}

function onFigureClick(event: MouseEvent): void {
  if (!shouldSelectFigure(event)) return
  selectFigureNode(event)
  // Prevent ProseMirror from moving selection away from the node on click/tap.
  event.preventDefault()
  event.stopPropagation()
}

let boundEl: HTMLElement | null = null
function resolveWrapperEl(): HTMLElement | null {
  const direct = wrapper.value?.$el ?? wrapper.value
  if (direct instanceof HTMLElement) return direct
  const inst = getCurrentInstance()?.proxy?.$el
  if (inst instanceof HTMLElement) return inst
  const byUid = document.querySelector(`[data-figure-uid="${uid.value}"]`)
  return byUid instanceof HTMLElement ? byUid : null
}

onMounted(() => {
  boundEl = resolveWrapperEl()
  if (boundEl) {
    boundEl.addEventListener('pointerdown', onFigurePointerDown, { capture: true })
    boundEl.addEventListener('dragstart', onFigureDragStart, { capture: true })
    boundEl.addEventListener('click', onFigureClick, { capture: true })
  }
})
onBeforeUnmount(() => {
  if (boundEl) {
    boundEl.removeEventListener('pointerdown', onFigurePointerDown, { capture: true })
    boundEl.removeEventListener('dragstart', onFigureDragStart, { capture: true })
    boundEl.removeEventListener('click', onFigureClick, { capture: true })
  }
  boundEl = null
})

const attrs = computed(() => props.node.attrs as AttrsFigure)
const spec = computed(() => attrs.value.spec)
/** La spec résolue sur la liste du Cahier (#1654) — le moteur ne voit jamais la forme stockée. */
const specResolue = computed<CahierFigureSpecResolu | null>(() =>
  spec.value ? resoudreSpecFigure(spec.value, ctx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE) : null)
// Stable local fallback for display only; the document id is assigned at insertion/conversion/load.
const localId = attrs.value.id || nextFigureId()
const width = computed<LargeurFigure>(() => attrs.value.width ?? 'full')
const align = computed<AlignementFigure>(() => attrs.value.align ?? 'left')
const height = computed(() => attrs.value.height ?? 'normal')
/** La densité résolue (#1613) : même loi que l'Aperçu, lue sur la spec vivante. */
const espacement = computed(() => resoudreEspacementFigure(spec.value))
const figureStyle = computed(() => {
  const w = width.value
  const a = align.value
  const h = height.value
  const maxWidth = w === 'third' ? '33%' : w === 'half' ? '50%' : w === 'two-thirds' ? '66.666%' : '100%'
  const marginLeft = a === 'center' ? 'auto' : a === 'right' ? 'auto' : '0'
  const marginRight = a === 'center' ? 'auto' : a === 'right' ? '0' : 'auto'
  const minHeight = h === 'compact' ? '180px' : h === 'tall' ? '520px' : '320px'
  return { maxWidth, marginLeft, marginRight, minHeight, width: '100%' } as Record<string, string>
})
const uid = computed(() => {
  const prereglage = spec.value?.prereglage ?? 'figure'
  return `fig-${prereglage}-${attrs.value.id || localId}`
})

/** Présence des nœuds de texte de la Figure (la présence est la vérité, #1607). */
function aEnfant(type: string): boolean {
  for (let i = 0; i < props.node.childCount; i += 1) {
    if (props.node.child(i).type.name === type) return true
  }
  return false
}
const legendPresent = computed(() => aEnfant('figureLegend'))
const chartFirst = computed(() => !aEnfant('figureTitle') && !aEnfant('figureSubtitle'))
const axisYPresent = computed(() => aEnfant('figureAxisY'))

const cahierTerritoire = inject<Ref<Territoire | null>>('cahierTerritoire', ref<Territoire | null>(null))
// Aucun groupe de comparaison de Page ne restreint plus les lignes (#1465) :
// le territoire du Cahier reste focal pour la seule mise en évidence, et
// seulement quand la Figure lit à sa maille (#1274). Filtré hors population,
// il est absent comme les autres lignes.
const focusTerritoryId = computed<string | null>(() => {
  const territoire = cahierTerritoire?.value ?? null
  if (!territoire || !spec.value) return null
  return territoire.type === figureReadLevel(spec.value) ? territoire.territoire : null
})
const modele = shallowRef<FigureModel | null>(null)
let lastComposeKey = ''
let lastColoursKey = ''
let lastComposeRefs: readonly unknown[] = []
let lastCohortSig = ''

let lastTerritoireSig: string | null = null
function cohortSig(s: CahierFigureSpecResolu, cohorts: readonly AdmittedCohort[]): string {
  const byKey = new Map(cohorts.map((cohort) => [cohortKey(cohort.cell, cohort.level), cohort]))
  return figureReads(s, cahierTerritoire?.value?.type ?? null, ctx?.discovery.value ?? []).map((read) => {
    const cohort = byKey.get(cohortKey(read.cell, read.level))
    return cohort ? `${cohort.key}:${cohort.availability.status}:${cohort.values.length}|` : 'none|'
  }).join('')
}
function buildModel(): void {
  const s = specResolue.value
  const reference = ctx?.reference.value as readonly Territoire[] | null | undefined
  const discovery = ctx?.discovery.value as readonly FigureDiscoveryResource[] | null | undefined
  const cohorts = (ctx?.cohorts.value ?? []) as readonly AdmittedCohort[]
  if (!s || !ctx || !reference || !discovery) { modele.value = null; return }
  modele.value = composeFigure({ spec: s, reference, cohorts, discovery,
    focusTerritoryId: focusTerritoryId.value,
    cahierTerritory: cahierTerritoire?.value ?? null })
}
const myCohortSig = computed(() => {
  const s = specResolue.value
  if (!s) return ''
  return cohortSig(s, (ctx?.cohorts.value ?? []) as readonly AdmittedCohort[])
})
watch(
  () => {
    const s = spec.value
    if (!s || !ctx) return null
    return [s.prereglage, s.mark, s.rows, s.encodings, s.texts, s.bars, s.courbe, s.anneau, s.reperes, s.colours, s.axes, s.display?.points === true, s.display?.names !== false, ctx.reference.value, myCohortSig.value, ctx.discovery.value,
      cahierTerritoire?.value?.territoire ?? null, cahierTerritoire?.value?.type ?? null, ctx?.conditionsDuCahier?.value ?? null] as const
  },
  () => {
    const s = spec.value
    const reference = ctx?.reference.value as readonly Territoire[] | null | undefined
    const discovery = ctx?.discovery.value as readonly FigureDiscoveryResource[] | null | undefined
    if (!s || !ctx || !reference || !discovery) { modele.value = null; lastComposeKey = ''; lastColoursKey = ''; lastComposeRefs = []; lastCohortSig = ''; return }
    // Spec-data key is small; context uses identity to avoid serialising 1200+ points on each display toggle.
    // `s.filtre` n'est que le texte de l'expression (« A ») : modifier la borne de
    // la Condition partagée A ne le change pas. Le filtre RÉSOLU sur la liste du
    // Cahier porte ce qui filtre vraiment (#1654, revue propriétaire).
    const key = JSON.stringify([s.prereglage, s.mark, s.rows, s.encodings, s.texts, s.bars ?? null, s.courbe ?? null, s.anneau ?? null, s.reperes ?? null, s.filtre ?? null, specResolue.value?.filtre ?? null, specResolue.value?.bars ?? null, specResolue.value?.anneau ?? null, s.axes ?? null, s.display?.points === true, s.display?.names !== false])
    const coloursKey = JSON.stringify(s.colours ?? null)
    const refs = [ctx.reference.value, ctx.discovery.value] as const
    const sig = myCohortSig.value
    const territoireSig = JSON.stringify([focusTerritoryId.value])
    // Le territoire du Cahier change la mise en évidence affichée : recomposer, pas recolorer.
    const sameData = refs[0] === lastComposeRefs[0] && refs[1] === lastComposeRefs[1] &&
      sig === lastCohortSig && territoireSig === lastTerritoireSig
    if (key === lastComposeKey && sameData) {
      if (coloursKey === lastColoursKey) return
      lastColoursKey = coloursKey
      // Une échelle change, pas les données : on recolore le modèle déjà composé.
      const recoloured = modele.value && specResolue.value ? recolourFigure(modele.value, specResolue.value) : null
      if (recoloured) { modele.value = recoloured; return }
      buildModel()
      return
    }
    lastComposeKey = key
    lastColoursKey = coloursKey
    lastComposeRefs = refs
    lastCohortSig = sig
    lastTerritoireSig = territoireSig
    buildModel()
  },
  { immediate: true },
)

const territoires = computed(() => new Map((modele.value?.points ?? []).map((point) => [point.key, point.territory])))

const markColor = computed(() => spec.value?.colours?.mark ?? 'var(--cahier-theme-strong)')
/**
 * Les teintes des glyphes d'entrée de légende, par rang (#1369) : la vue des
 * entrées les lit via `--figure-legend-entry-N`, le glyphe reste hors texte.
 */
const markStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = { '--cahier-figure-mark-color': markColor.value }
  const s = specResolue.value
  const m = modele.value
  if (s && m) Object.assign(style, styleVariablesGlyphesLegende(s, m))
  return style
})
const scatterPoints = computed<CahierScatterPoint[]>(() => (modele.value?.points ?? []).map((point: FigurePoint) => ({
  key: point.key, x: point.x, y: point.y, isFocal: Boolean(point.isFocal), fill: point.fill ?? markColor.value,
  horsEtendue: point.horsEtendue,
})))
function describe(point: CahierScatterPoint): CahierScatterTooltipContent {
  const territoire: FigureTerritory | undefined = territoires.value.get(point.key)
  return {
    title: territoire?.nom ?? point.key,
    subtitle: modele.value ? NOMS_TYPES[modele.value.level] ?? '' : '',
    // Même constructeur qu'en Aperçu (CahierFigure) : les lectures ne divergent jamais.
    rows: modele.value
      ? lignesInfobulleNuage(modele.value, Boolean(spec.value?.encodings.colour), point)
      : [],
  }
}
const domainKey = computed(() => JSON.stringify(spec.value?.encodings ?? {}))
/** L'échec propre à cette figure, et lui seul (#1653 revue round 3). */
const erreurFigureSpec = computed(() =>
  specResolue.value && ctx?.erreurFigure ? ctx.erreurFigure(specResolue.value) : null,
)
const plotLabel = computed(() => figurePlotLabel(modele.value?.points.length ?? 0, modele.value?.title ?? 'Figure'))

const rendu = computed(() => {
  const m = modele.value
  if (!m) return null
  const d = descripteurRenduOptionnel(m.mark)
  if (!d || !d.peutRendre(m)) return null
  return d
})

const propsRendu = computed<Record<string, unknown> | null>(() => {
  const d = rendu.value
  const s = specResolue.value
  const m = modele.value
  if (!d || !s || !m) return null
  return d.propsEditeur({
    uid: uid.value,
    spec: s,
    modele: m,
    axisYText: axisYText.value,
    height: height.value,
    espacement: espacement.value,
    plotLabel: plotLabel.value,
    loading: Boolean(ctx?.loading.value),
    erreur: erreurFigureSpec.value?.message ?? null,
    // « Réessayer » seulement quand relire peut réparer (jamais pour une erreur de définition du filtre).
    surReessayer: erreurFigureSpec.value?.reessayable ? ctx?.reessayer : undefined,
    editable: Boolean(ctx?.editable.value),
    domainKey: domainKey.value,
    scatterPoints: scatterPoints.value,
    describe,
    onGeometry,
    onEditBarLabel,
    onEditGroupLabel,
  })
})

function childText(type: string): string {
  for (let i = 0; i < props.node.childCount; i += 1) {
    const child = props.node.child(i)
    if (child.type.name === type) return child.textContent
  }
  return ''
}

/**
 * Le titre que le rail réserve : le texte réel du nœud. Sans nœud
 * `figureAxisY`, aucun rail n'est réservé (#1607) ; un nœud présent mais
 * encore vide et automatique prend le défaut du modèle.
 */
const axisYText = computed(() => {
  if (!axisYPresent.value) return ''
  let auto = true
  for (let i = 0; i < props.node.childCount; i += 1) {
    const child = props.node.child(i)
    if (child.type.name === 'figureAxisY') { auto = (child.attrs as { auto?: boolean }).auto !== false; break }
  }
  const text = childText('figureAxisY').trim()
  if (text) return text
  return auto ? (modele.value?.axes?.y?.title ?? '') : ''
})
/** La boîte du titre d'axe Y vient de la géométrie du nuage, pas de nombres écrits ici. */
const titleBox = ref<ScatterTitleBox>(scatterAxisTitleGeometry(
  CAHIER_SCATTER_HEIGHTS[height.value] + ecartHauteurDessinFigure(espacement.value),
))
function onGeometry(box: ScatterTitleBox) { titleBox.value = box }

/**
 * Écrit la spec de cette Figure (#1369) : même chemin partagé que les options
 * de la boîte à outils (`setFigureAttrs` — marqueur auto-suppresse et
 * restauration de la sélection du nœud inclus).
 */
function mettreAJourSpec(next: CahierFigureSpec): void {
  const pos = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof pos !== 'number' || !props.node.attrs) return
  setFigureAttrs(props.editor, pos, { ...props.node.attrs, spec: next })
}

function onEditBarLabel(barId: string, libelle: string | null): void {
  const current = spec.value
  if (!current?.bars) return
  const axe = current.bars.orientation === 'lignes' ? 'y' : 'x'
  mettreAJourSpec(renommerCategorieFigure(current, axe, barId, libelle))
}

function onEditGroupLabel(groupeId: string, libelle: string | null): void {
  const current = spec.value
  if (!current?.bars) return
  const axe = current.bars.orientation === 'lignes' ? 'y' : 'x'
  mettreAJourSpec(renommerCategorieFigure(current, axe, groupeId, libelle))
}
const layoutStyle = computed<Record<string, string>>(() => ({
  '--figure-plot-height': `${titleBox.value.plotHeight}px`,
  '--figure-axis-y-bottom': `${titleBox.value.bottomMargin}px`,
}))
</script>

<template>
  <!-- data-drag-handle sur tout le domaine (#1646) : la poignée de Tiptap.
       Sans elle, son stopEvent prévenait le dragstart (cible = domaine) ou le
       laissait au navigateur (cible intérieure) — ProseMirror ne sérialisait
       jamais le nœud et le dépôt copiant les textes en résultait.
       Le stopEvent surchargé du schéma (editorSchema) laisse aussi passer
       la presse née dans les marges, que le défaut Tiptap avalait
       (revue #1646). -->
  <NodeViewWrapper
    ref="wrapper"
    as="figure"
    class="cahier-figure-node"
    data-cahier-figure
    data-drag-handle
    :data-figure-uid="uid"
    :style="[figureStyle, layoutStyle, markStyle]"
    :data-largeur="width"
    :data-align="align"
    :data-hauteur="height"
    :data-espacement="espacement"
    :data-chart-first="chartFirst ? '' : undefined"
    :data-colour-scale="legendPresent && modele?.colourLegend ? '' : undefined"
    :data-mark="modele?.mark"
  >
    <div v-if="spec" class="cahier-figure-grid">
      <NodeViewContent class="cahier-figure-texts" />

      <!-- Zone objet non éditable (#1452 revue) : aucun caret ni sélection de texte ne naît du graphique ;
           les seuls lieux de caret de la Figure sont les textes de .cahier-figure-texts. -->
      <div class="cahier-figure-chart-area" contenteditable="false">
        <component
          :is="rendu.composant"
          v-if="rendu && propsRendu"
          v-bind="propsRendu"
        >
          <!-- The rotated title is the editable text node; the frame reserves
               its rail from `y-title` but draws no second copy. -->
          <template v-if="rendu.slotTitreY" #y-title />
        </component>
        <p v-else-if="modele" class="cahier-figure__non-rendue">Ce type de figure n'est pas encore disponible.</p>
        <p v-else class="cahier-figure-node__placeholder">{{ ctx?.loading.value ? FIGURE_VALEURS_CHARGEMENT_TEXT : 'Figure' }}</p>
      </div>

      <!-- L'échelle de couleur est la légende : elle vit avec son nœud (#1607). -->
      <CahierColourScaleLegend v-if="modele && legendPresent && modele.colourLegend" :legend="modele.colourLegend" />

    </div>
    <figcaption v-else class="cahier-figure-node__placeholder">Figure</figcaption>
  </NodeViewWrapper>
</template>

<style scoped>
/* Zone graphique = objet, jamais un lieu de caret (#1452 revue) : pas de sélection de texte au glisser,
   curseur pointeur (la Figure se sélectionne, elle ne s'édite pas là). Les libellés éditables du
   graphique gardent leur propre curseur texte (règle du composant de graphique). */
.cahier-figure-chart-area { user-select: none; cursor: pointer; }
.cahier-figure-chart-area :deep(svg) { user-select: none; }
.cahier-figure-node[data-mark="number"] :deep([data-figure-text="figureAxisX"]),
.cahier-figure-node[data-mark="number"] :deep([data-figure-text="figureAxisY"]),
.cahier-figure-node[data-mark="number"] :deep([data-figure-text="figureLegend"]) { display: none; }
</style>
