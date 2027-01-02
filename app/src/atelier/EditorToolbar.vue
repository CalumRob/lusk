<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ALargeSmall,
  AlignCenter, AlignJustify, AlignLeft, AlignRight,
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
  Baseline, Bold, ChartScatter, ChevronDown, ChevronRight, ChevronUp, Columns3, Combine, Copy, Database, GitBranch, GitBranchPlus, Highlighter, Image as ImageIcon,
  Italic, LetterText, List, ListOrdered, Minus, PaintBucket, PanelBottom, PanelLeft, PanelRight, PanelTop, Plus,
  Redo2, Rows3, Split, Square, Table as TableIcon, Trash2, Underline, Undo2,
} from 'lucide-vue-next'
import type { Editor } from '@tiptap/core'
import type { CahierFigureSpec, FigureEncoding } from '@/cahier/figure/types'
import { FIGURE_ENCODINGS } from '@/cahier/figure/types'
import { celluleLabel, celluleTexte, celluleUnit } from '@/atelier/celluleLabels'
import { attributReference } from '@/cahier/figure/referencesCouleur'
import { uniteVerrouillee, type ChangementBarres } from '@/cahier/figure/barres/brouillon'
import { type ChangementCourbe, uniteCourbeVerrouillee } from '@/cahier/figure/courbe/brouillon'
import { estFigureToile as estFigureToileSpec } from '@/cahier/figure/estFigureToile'
import { verbaliserFiltre } from '@/cahier/figure/core/filtre'
import { LISTE_CONDITIONS_VIDE, resoudreFiltreDepuisListe, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CategorieFigureCouleur } from '@/cahier/figure/couleurFigure'
import type { ChangementCouleurs } from '@/cahier/figure/operations'
import type { CleDimensionPresentation } from '@/cahier/figure/miseEnPageStyle'
import { variantesCouleurFigure, type VarianteCouleurFigure } from '@/cahier/figure/variantesCouleur'
import EchelleCouleurBar from '@/cahier/figure/EchelleCouleurBar.vue'
import type { Territoire } from '@/payload/types'
import BlocRepere from '@/cahier/figure/repere/BlocRepere.vue'
import { valeurRepereParDefaut } from '@/cahier/figure/repere/libelle'
import type { FigureRepere } from '@/cahier/figure/repere/types'
import {
  INTERLIGNE_AUCUNE_LABEL, INTERLIGNE_LABEL, POLICE_LABEL, TAILLE_TEXTE_LABEL, interligneLabel, interligneValeurLabel, tailleTexteLabel,
  FIGURE_CHOISIR_LABEL,
  FIGURE_ENCODING_COURT_LABELS, FIGURE_RETIRER_VARIABLE_LABEL,
  FIGURE_SECTION_FILTRE_LABEL, FIGURE_FILTRE_AUCUN_LABEL,
  FIGURE_SECTION_DONNEES_LABEL,
  FIGURE_PRESENTATION_LABEL,
  FIGURE_INSERER_LABEL, FIGURE_MODIFIER_FIGURE_LABEL,
  FIGURE_BARRES_REPERE_LABEL, FIGURE_REPERE_AXE_X_LABEL, FIGURE_REPERE_AXE_Y_LABEL,
  FIGURE_VARIANTES_COULEUR_LABEL, FIGURE_VARIANTE_PLUS_LABEL, figureVariantePlusAriaLabel,
  CHOIX_AJOUTER_BRANCHE_LABEL, CHOIX_BRANCHE_NOM_LABEL, CHOIX_DESCENDRE_BRANCHE_LABEL, CHOIX_GROUPE_LABEL,
  CHOIX_INSERER_LABEL, CHOIX_METTRE_SOUS_CONDITION_LABEL, CHOIX_MONTER_BRANCHE_LABEL, CHOIX_RETIRER_BRANCHE_LABEL,
} from '@/cahier/content'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import PanneauAncre from './PanneauAncre.vue'
import PresetsCouleur from './PresetsCouleur.vue'
import {
  BRANCHE_NOM_LONGUEUR_MAX, INTERLIGNES, PADDINGS_CELLULE,
} from '@/cahier/document'
import { POLICES_DECLAREES } from '@/cahier/fonts'

const props = defineProps<{
  editor: Editor
  inTable: boolean
  canUndo: boolean
  canRedo: boolean
  isBold: boolean
  isItalic: boolean
  isUnderline: boolean
  isBullet: boolean
  isOrdered: boolean
  textColor?: string | null
  highlightColor?: string | null
  fontSize?: string | null
  fontFamily?: string | null
  lineHeight?: string | null
  lineHeightMixed?: boolean
  textAlign?: string
  isFigure?: boolean
  figureAttrs?: Record<string, unknown> | null
  figureDiscovery?: readonly FigureDiscoveryResource[]
  /** L'étendue de l'axe des valeurs d'une Figure de Barres : la ligne de repère naît dedans. */
  figureBarsAxis?: { minimum: number; maximum: number } | null
  /** L'étendue de l'axe des valeurs d'une Figure Courbe (#1471). */
  figureCourbeAxis?: { minimum: number; maximum: number } | null
  /** L'étendue de l'axe Y d'un Nuage : son repère naît en son milieu (#1369). */
  figureYAxis?: { minimum: number; maximum: number } | null
  /** L'étendue de l'axe X d'un Nuage : son repère peut basculer dessus (#1369 r15). */
  figureXAxis?: { minimum: number; maximum: number } | null
  /** La référence territoriale : catégories des prédicats de référence (#1089). */
  figureReference?: readonly Territoire[]
  /** La liste des Conditions du Cahier (#1654) : le résumé du filtre s'y résout. */
  conditionsDuCahier?: ListeConditionsCahier
  /** L'état du Choix au curseur (#1657) : null hors Choix. */
  choix?: { indexBranche: number; totalBranches: number; estSinon: boolean; nom: string } | null
  /** Raison de refus d'insertion d'un Choix ici (imbriqué, tableau), ou null. */
  choixRefus?: string | null
  /** Couleurs résolues par l'hôte pour les variantes rapides (#1614). */
  figureMarkColor?: string | null
  figureCategories?: readonly CategorieFigureCouleur[]
  figureColourType?: 'numerique' | 'categoriel' | null
}>()
const emit = defineEmits<{
  bold: []; italic: []; underline: []; bullet: []; ordered: []; undo: []; redo: []; table: [rows: number, cols: number]
  addRowBefore: []; addRowAfter: []; deleteRow: []
  addColumnBefore: []; addColumnAfter: []; deleteColumn: []
  mergeCells: []; splitCell: []; scinderColonnes: []; scinderLignes: []; deleteTable: []
  setCell: [name: string, value: unknown]
  insertFigure: []; insertImage: []
  setTextColor: [color: string | null]
  setHighlight: [color: string | null]
  setFontSize: [px: number]
  setFontFamily: [family: string | null]
  setLineHeight: [lineHeight: string | null]
  setTextAlign: [align: string]
  removeFigureEncoding: [encoding: FigureEncoding]
  removeFigureFilter: []
  editFigure: [encoding?: FigureEncoding]
  removeFigure: []
  duplicateFigure: []
  openPresentation: [dimension?: CleDimensionPresentation]
  setFigureMarkColor: [color: string | null]
  setFigureColours: [change: ChangementCouleurs]
  setFigureBars: [change: ChangementBarres]
  setFigureCourbe: [change: ChangementCourbe]
  setFigureRepere: [axe: 'x' | 'y', repere: FigureRepere | null]
  choisirVariableRepere: [axe: 'x' | 'y']
  insertChoix: []
  mettreSousCondition: []
  addBranche: []
  removeBranche: []
  moveBranche: [delta: -1 | 1]
  renameBranche: [nom: string]
}>()

/** Choix et Règles : création et édition sur le serveur de développement seulement (ADR-0059 décision 7). */
const choixDev = import.meta.env.DEV

/** La valeur saisie dans l'<input> qui a émis l'événement, lue sans assertion (revue r4). */
function valeurSaisie(event: Event): string {
  return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : ''
}

const ouvert = ref('')
/** Aucune section ouverte par défaut (#1391 retour propriétaire) : Données comprise ; tout s'ouvre au clic. */
const figureSectionsOuvertes = ref<Set<string>>(new Set())
const figurePanelOpen = ref(false)
const isPhone = ref(false)
let mediaQuery: MediaQueryList | null = null
function syncPhone() { isPhone.value = typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches }
const toolbarRoot = ref<HTMLElement | null>(null)
/** Le déclencheur du panneau ouvert, capturé au clic (#1391 retour : surimpression ancrée). */
const declencheur = ref<HTMLElement | null>(null)
function capturerDeclencheur(ev: MouseEvent): void {
  const bouton = (ev.target as HTMLElement).closest?.('[data-popover]')
  if (bouton) declencheur.value = bouton as HTMLElement
}
/** Un clic hors de la boîte referme son panneau ouvert (#1400) ; les panneaux téléportés au body sont « dans la boîte » pour ce clic. */
function onDocumentClick(ev: MouseEvent) {
  const cible = ev.target as HTMLElement
  if (cible.closest?.('.panneau-ancre')) return
  if (!toolbarRoot.value?.contains(ev.target as Node)) ouvert.value = ''
}
onMounted(() => { mediaQuery = window.matchMedia('(max-width: 760px)'); syncPhone(); mediaQuery.addEventListener('change', syncPhone); document.addEventListener('click', onDocumentClick) })
onBeforeUnmount(() => { mediaQuery?.removeEventListener('change', syncPhone); document.removeEventListener('click', onDocumentClick) })
const rows = ref(2)
const cols = ref(2)
function basculerFigurePanneau() {
  figurePanelOpen.value = !figurePanelOpen.value
  if (!figurePanelOpen.value) return
  nextTick(() => {
    document.querySelector('[data-cahier-figure]')?.scrollIntoView({ block: 'center', behavior: 'auto' })
  })
}
function basculer(n: string) { ouvert.value = ouvert.value === n ? '' : n }
function basculerSection(n: string) {
  const next = new Set(figureSectionsOuvertes.value)
  if (next.has(n)) next.delete(n); else next.add(n)
  figureSectionsOuvertes.value = next
}
function sectionOuverte(n: string) { return figureSectionsOuvertes.value.has(n) }
function pick(action: () => void) { action(); ouvert.value = '' }
const figurePrereglageLabel = computed(() => {
  const id = (props.figureAttrs as { spec?: { prereglage?: string } } | null)?.spec?.prereglage
  return FIGURE_PREREGLAGES.find((p) => p.id === id)?.label ?? ''
})

const figureSpec = computed(() => (props.figureAttrs?.spec ?? null) as CahierFigureSpec | null)

/** Les variantes de couleur rapides de la Figure sélectionnée (#1614) : même loi que la dimension Couleurs. */
const variantesCouleur = computed(() => {
  if (!props.isFigure) return []
  return variantesCouleurFigure(figureSpec.value, {
    categories: props.figureCategories ?? [],
    colourType: props.figureColourType ?? null,
    ...(props.figureMarkColor !== undefined ? { markColor: props.figureMarkColor } : {}),
  })
})
function appliquerVariante(variante: VarianteCouleurFigure): void {
  // Comme `changerKind` du dialogue : recliquer le dégradé déjà actif n'écrit rien (pas de pas d'annulation vide).
  if (variante.mode === 'numerique' && variante.active) return
  if (variante.mode === 'marque') emit('setFigureMarkColor', variante.color)
  else emit('setFigureColours', variante.change)
}

/** Le résumé de la rangée « Filtre » des Données (#1089 revue) : la verbalisation, ou « aucun ». */
const resumeFiltre = computed(() => {
  const filtre = figureSpec.value?.filtre
  if (!filtre?.trim()) return FIGURE_FILTRE_AUCUN_LABEL
  const resolu = resoudreFiltreDepuisListe(filtre, props.conditionsDuCahier ?? LISTE_CONDITIONS_VIDE)
  return verbaliserFiltre(resolu.filtre, { discovery: props.figureDiscovery ?? [], reference: props.figureReference ?? [] })
    ?? (resolu.erreur?.message ?? filtre)
})

/* ------------------------------------------------- barres (#1369) */

const barsSpec = computed(() => figureSpec.value?.bars ?? null)
const estFigureBarres = computed(() => figureSpec.value?.mark === 'bar' && barsSpec.value !== null)
const courbeSpec = computed(() => figureSpec.value?.courbe ?? null)
const estFigureCourbe = computed(() => figureSpec.value?.mark === 'line' && courbeSpec.value !== null)
/** La toile (`Barres`, `Courbes` ou `Anneau`) : la loi partagée avec la Présentation (#1610). */
const estFigureToile = computed(() => estFigureToileSpec(figureSpec.value))
/** Les toiles qui portent un bloc repère : Barres et Courbe (l'Anneau n'en porte pas). */
const estFigureToileAvecRepere = computed(() => estFigureBarres.value || estFigureCourbe.value)
/** L'unité de la première barre : le verrou de la toile (même loi que la découverte). */
const uniteBarres = computed(() => uniteVerrouillee(barsSpec.value, props.figureDiscovery ?? []))
/** L'unité verrouillée de la Courbe : celle de sa première série — le helper unique (#1471). */
const uniteCourbe = computed(() => uniteCourbeVerrouillee(courbeSpec.value, props.figureDiscovery ?? []))
/** L'axe de mesure des Barres (#1369 r15) : colonnes → y, lignes → x. La Courbe : y toujours (#1471). */
const axeMesureBarres = computed(() => (estFigureCourbe.value
  ? 'y'
  : barsSpec.value?.orientation === 'lignes' ? 'x' : 'y') as 'x' | 'y')
/** Les axes qui portent un bloc repère : aucun pour l'Anneau, les deux pour un Nuage, l'axe de mesure pour les Barres et la Courbe. */
const axesRepereDisponibles = computed(() => (estFigureToile.value
  ? (estFigureToileAvecRepere.value ? [axeMesureBarres.value] as const : [] as const)
  : ['x', 'y'] as const))
function reperePourAxe(axe: 'x' | 'y'): FigureRepere | null {
  if (estFigureToile.value) {
    if (!estFigureToileAvecRepere.value || axe !== axeMesureBarres.value) return null
    return estFigureCourbe.value
      ? courbeSpec.value?.reperes?.[axe] ?? null
      : barsSpec.value?.reperes?.[axe] ?? null
  }
  return figureSpec.value?.reperes?.[axe] ?? null
}
function repereUnitePourAxe(axe: 'x' | 'y'): string | null {
  if (estFigureToile.value) {
    if (!estFigureToileAvecRepere.value) return null
    return estFigureCourbe.value ? (axe === 'y' ? uniteCourbe.value : null) : uniteBarres.value
  }
  const celluleAxe = figureSpec.value?.encodings[axe]
  if (!celluleAxe) return null
  const ressource = (props.figureDiscovery ?? []).find((r) => r.resource_id === celluleAxe.resource)
  return celluleUnit(ressource, celluleAxe)
}
function repereEtenduePourAxe(axe: 'x' | 'y') {
  if (estFigureToile.value) {
    if (!estFigureToileAvecRepere.value) return null
    return estFigureCourbe.value
      ? (axe === 'y' ? props.figureCourbeAxis ?? null : null)
      : props.figureBarsAxis ?? null
  }
  return axe === 'x' ? props.figureXAxis ?? null : props.figureYAxis ?? null
}
function onRepereChange(axe: 'x' | 'y', valeur: FigureRepere | null): void {
  if (estFigureToile.value) {
    if (!estFigureToileAvecRepere.value) return
    if (estFigureCourbe.value) emit('setFigureCourbe', { reperes: { [axe]: valeur } })
    else changerBarres({ reperes: { [axe]: valeur } })
    return
  }
  emit('setFigureRepere', axe, valeur)
}
/** Le libellé de la Cellule variable d'un axe, ou null en mode fixe (#1369 r16). */
function repereCelluleLabel(axe: 'x' | 'y'): string | null {
  const repere = reperePourAxe(axe)
  if (!repere || !('cellule' in repere)) return null
  const ressource = (props.figureDiscovery ?? []).find((r) => r.resource_id === repere.cellule.resource)
  return celluleTexte(ressource, repere.cellule)
}
/** « Choisir une variable… » remonte : le dialogue vit dans la vue (#1369 r16). */
function onChoisirVariableRepere(axe: 'x' | 'y'): void {
  emit('choisirVariableRepere', axe)
}
/** Bascule d'un axe (#1369 r16) : bouton toggle, l'allumage naît au milieu de l'axe. */
function basculerRepere(axe: 'x' | 'y'): void {
  if (reperePourAxe(axe)) onRepereChange(axe, null)
  else onRepereChange(axe, { value: valeurRepereParDefaut(repereEtenduePourAxe(axe)), axis: axe })
}

function changerBarres(change: ChangementBarres): void { emit('setFigureBars', change) }

/** Un bouton de figure, un sens par état (#1578) : insérer sans figure, modifier la figure sélectionnée. */
const libelleBoutonFigure = computed(() => (props.isFigure ? FIGURE_MODIFIER_FIGURE_LABEL : FIGURE_INSERER_LABEL))
function surBoutonFigure(): void {
  if (props.isFigure) emit('editFigure')
  else emit('insertFigure')
}

/** Les encodages que le Préréglage de la Figure déclare requis : jamais retirables. */
const encodagesRequis = computed<readonly FigureEncoding[]>(() =>
  FIGURE_PREREGLAGES.find((p) => p.id === figureSpec.value?.prereglage)?.encodings ?? [])
type CellAttrs = Record<string, unknown>
function selectedCellAttrs(): CellAttrs[] {
  const ed = props.editor
  if (!ed) return []
  const sel = ed.state.selection as unknown as { forEachCell?: (fn: (node: { attrs?: CellAttrs }) => void) => void; $from: { depth: number; node: (d: number) => { type: { name: string }; attrs?: CellAttrs } } }
  const out: CellAttrs[] = []
  if (typeof sel.forEachCell === 'function') {
    sel.forEachCell((node) => out.push((node.attrs ?? {}) as CellAttrs))
    return out
  }
  for (let d = sel.$from.depth; d > 0; d--) {
    const node = sel.$from.node(d)
    if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') { out.push((node.attrs ?? {}) as CellAttrs); break }
  }
  return out
}

const cellBorderState = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  const sides = ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'] as const
  const out = {} as Record<(typeof sides)[number], boolean | 'mixed'>
  for (const s of sides) {
    if (all.length === 0) { out[s] = true; continue }
    const vals = all.map(a => a[s] !== false)
    const allTrue = vals.every(Boolean)
    const allFalse = vals.every(v => !v)
    out[s] = allTrue ? true : allFalse ? false : 'mixed'
  }
  return out
})
const cellPadding = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return 'normal'
  const v = String(all[0].padding ?? 'normal')
  return all.every(a => String(a.padding ?? 'normal') === v) ? v : ''
})
const cellVAlign = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return 'top'
  const v = String(all[0].verticalAlign ?? 'top')
  return all.every(a => String(a.verticalAlign ?? 'top') === v) ? v : ''
})
const borderWidth = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return 1
  const v = Number(all[0].borderWidth ?? 1)
  return all.every(a => Number(a.borderWidth ?? 1) === v) ? v : 1
})
const borderColor = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return null
  const v = (all[0].borderColor ?? null) as string | null
  return all.every(a => (a.borderColor ?? null) === v) ? v : null
})
const cellBackground = computed(() => {
  void props.editor?.state?.selection
  const all = selectedCellAttrs()
  if (all.length === 0) return null
  const v = (all[0].background ?? null) as string | null
  return all.every(a => (a.background ?? null) === v) ? v : null
})

function onBorderSide(side: 'borderTop' | 'borderRight' | 'borderBottom' | 'borderLeft', ev: Event) {
  emit('setCell', side, (ev.target as HTMLInputElement).checked)
}

/** L'échelle de tailles du panneau (#1400 r2), dans le clamp 10–72 px de `setFontSize`. */
const TAILLES_TEXTE = [10, 12, 14, 16, 18, 20, 24, 28, 36, 48] as const
/** La taille posée à la sélection, ou rien quand elle n'est pas posée/mélangée. */
const tailleCourante = computed(() => {
  const m = String(props.fontSize || '').match(/^(\d+(?:\.\d+)?)px$/)
  return m ? Math.round(Number(m[1])) : null
})

function onFontFamilyChange(ev: Event) {
  const v = (ev.target as HTMLSelectElement).value
  emit('setFontFamily', v || null)
}

const paddingLabels: Record<string, string> = { none: 'Aucune', small: 'Petite', normal: 'Normale' }

/** The reader-facing name of an encoding's Cellule, through the one labelling module. */
const encodingLabel = (enc: FigureEncoding): string => {
  const cell = figureSpec.value?.encodings?.[enc]
  if (!cell) return FIGURE_CHOISIR_LABEL
  if ('kind' in cell && (cell as { kind: string }).kind === 'reference') return attributReference((cell as { attribute: string }).attribute)?.label ?? FIGURE_CHOISIR_LABEL
  if ('kind' in cell) return FIGURE_CHOISIR_LABEL
  const res = (props.figureDiscovery ?? []).find((r) => r.resource_id === cell.resource)
  const lbl = celluleLabel(res as any, cell)
  return [lbl.resourceLabel, ...lbl.coordinateLabels].filter(Boolean).join(' · ') || FIGURE_CHOISIR_LABEL
}
</script>

<template>
  <div ref="toolbarRoot" class="ed-toolbar" role="toolbar" aria-label="Mise en forme" @keydown.escape="ouvert = ''" @click.capture="capturerDeclencheur">
    <div class="ed-toolbar__main">
      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="isBold" title="Gras" aria-label="Gras" @mousedown.prevent @click="emit('bold')"><Bold :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="isItalic" title="Italique" aria-label="Italique" @mousedown.prevent @click="emit('italic')"><Italic :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="isUnderline" title="Souligner" aria-label="Souligner" @mousedown.prevent @click="emit('underline')"><Underline :size="16" /></button>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'textColor'" title="Couleur du texte" aria-label="Couleur du texte" data-popover @mousedown.prevent @click="basculer('textColor')">
          <Baseline :size="16" />
          <span class="ed-color-bar" :style="{ background: textColor || 'currentColor' }"></span>
        </button>
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'highlight'" title="Surlignage" aria-label="Surlignage" data-popover @mousedown.prevent @click="basculer('highlight')">
          <Highlighter :size="16" />
          <span class="ed-color-bar" :style="{ background: highlightColor || 'transparent', boxShadow: highlightColor ? 'none' : 'inset 0 0 0 1px currentColor' }"></span>
        </button>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="ouvert === 'fontSize'" aria-haspopup="true" :aria-expanded="ouvert === 'fontSize'" :title="TAILLE_TEXTE_LABEL" :aria-label="TAILLE_TEXTE_LABEL" data-popover @mousedown.prevent @click="basculer('fontSize')"><ALargeSmall :size="16" /></button>
      </div>

      <PanneauAncre :ouvert="ouvert === 'fontSize'" :ancre="declencheur" @fermer="ouvert = ''">
      <div v-if="ouvert === 'fontSize'" class="ed-panel" role="group" :aria-label="TAILLE_TEXTE_LABEL">
        <span class="ed-panel__label">{{ TAILLE_TEXTE_LABEL }}</span>
        <div class="ed-size-grid">
          <button v-for="px in TAILLES_TEXTE" :key="px" type="button" class="ed-btn ed-btn--text" :data-taille-option="px" :aria-pressed="tailleCourante === px" :title="tailleTexteLabel(px)" :aria-label="tailleTexteLabel(px)" @mousedown.prevent @click="pick(() => emit('setFontSize', px))">{{ px }}</button>
        </div>
      </div>
      </PanneauAncre>

      <div class="ed-group ed-font" :aria-label="POLICE_LABEL">
        <select class="ed-font__select" :value="fontFamily ?? ''" :title="POLICE_LABEL" :aria-label="POLICE_LABEL" @change="onFontFamilyChange">
          <option value="" :style="{ fontFamily: 'inherit' }"></option>
          <option v-for="p in POLICES_DECLAREES" :key="p.id" :value="p.cssValue" :style="{ fontFamily: p.cssValue }">{{ p.label }}</option>
        </select>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="(textAlign || 'left') === 'left'" title="Aligner à gauche" aria-label="Aligner à gauche" @mousedown.prevent @click="emit('setTextAlign', 'left')"><AlignLeft :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="textAlign === 'center'" title="Centrer" aria-label="Centrer" @mousedown.prevent @click="emit('setTextAlign', 'center')"><AlignCenter :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="textAlign === 'right'" title="Aligner à droite" aria-label="Aligner à droite" @mousedown.prevent @click="emit('setTextAlign', 'right')"><AlignRight :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="textAlign === 'justify'" title="Justifier" aria-label="Justifier" @mousedown.prevent @click="emit('setTextAlign', 'justify')"><AlignJustify :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="ouvert === 'lineHeight'" aria-haspopup="true" :aria-expanded="ouvert === 'lineHeight'" :title="INTERLIGNE_LABEL" :aria-label="INTERLIGNE_LABEL" data-popover @mousedown.prevent @click="basculer('lineHeight')"><LetterText :size="16" /></button>
      </div>

      <PanneauAncre :ouvert="ouvert === 'lineHeight'" :ancre="declencheur" @fermer="ouvert = ''">
      <div v-if="ouvert === 'lineHeight'" class="ed-panel" role="group" :aria-label="INTERLIGNE_LABEL">
        <span class="ed-panel__label">{{ INTERLIGNE_LABEL }}</span>
        <div class="ed-group">
          <button type="button" class="ed-btn ed-btn--text" data-interligne-option="" :aria-pressed="!lineHeightMixed && !lineHeight" :title="interligneLabel(null)" :aria-label="interligneLabel(null)" @mousedown.prevent @click="pick(() => emit('setLineHeight', null))">{{ INTERLIGNE_AUCUNE_LABEL }}</button>
          <button v-for="lh in INTERLIGNES" :key="lh" type="button" class="ed-btn ed-btn--text" :data-interligne-option="lh" :aria-pressed="!lineHeightMixed && lineHeight === lh" :title="interligneLabel(lh)" :aria-label="interligneLabel(lh)" @mousedown.prevent @click="pick(() => emit('setLineHeight', lh))">{{ interligneValeurLabel(lh) }}</button>
        </div>
      </div>
      </PanneauAncre>

      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="isBullet" title="Liste à puces" aria-label="Liste à puces" @mousedown.prevent @click="emit('bullet')"><List :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="isOrdered" title="Liste numérotée" aria-label="Liste numérotée" @mousedown.prevent @click="emit('ordered')"><ListOrdered :size="16" /></button>
      </div>

      <div class="ed-group">
        <button
          type="button"
          class="ed-btn"
          data-figure-bouton
          :title="libelleBoutonFigure"
          :aria-label="libelleBoutonFigure"
          @mousedown.prevent
          @click="surBoutonFigure"
        ><ChartScatter :size="16" /></button>
        <button type="button" class="ed-btn" title="Insérer une image" aria-label="Insérer une image" @mousedown.prevent @click="emit('insertImage')"><ImageIcon :size="16" /></button>
        <button type="button" class="ed-btn" :disabled="inTable" :aria-pressed="ouvert === 'table'" title="Insérer un tableau" aria-label="Insérer un tableau" data-popover @mousedown.prevent @click="basculer('table')"><TableIcon :size="16" /></button>
        <button
          v-if="choixDev"
          type="button"
          class="ed-btn"
          data-choix-inserer
          :disabled="Boolean(choixRefus)"
          :title="choixRefus ?? CHOIX_INSERER_LABEL"
          :aria-label="CHOIX_INSERER_LABEL"
          @mousedown.prevent
          @click="emit('insertChoix')"
        ><GitBranch :size="16" /></button>
        <button
          v-if="choixDev"
          type="button"
          class="ed-btn"
          data-choix-mettre-sous-condition
          :disabled="Boolean(choixRefus)"
          :title="choixRefus ?? CHOIX_METTRE_SOUS_CONDITION_LABEL"
          :aria-label="CHOIX_METTRE_SOUS_CONDITION_LABEL"
          @mousedown.prevent
          @click="emit('mettreSousCondition')"
        ><GitBranchPlus :size="16" /></button>
      </div>

      <div class="ed-group">
        <button type="button" class="ed-btn" :disabled="!canUndo" title="Annuler" aria-label="Annuler" @mousedown.prevent @click="emit('undo')"><Undo2 :size="16" /></button>
        <button type="button" class="ed-btn" :disabled="!canRedo" title="Rétablir" aria-label="Rétablir" @mousedown.prevent @click="emit('redo')"><Redo2 :size="16" /></button>
      </div>

    </div>

    <div v-if="isFigure" class="ed-toolbar__context ed-toolbar__context--figure" role="group" aria-label="Figure">
      <div class="ed-figure-head">
        <span v-if="!isPhone" class="ed-context-label">Figure</span>
        <button v-if="isPhone" type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="figurePanelOpen" @mousedown.prevent @click="basculerFigurePanneau">Figure</button>
        <button
          type="button"
          class="ed-btn ed-btn--text"
          data-figure-presentation
          :title="FIGURE_PRESENTATION_LABEL"
          :aria-label="FIGURE_PRESENTATION_LABEL"
          @mousedown.prevent
          @click="emit('openPresentation')"
        >{{ FIGURE_PRESENTATION_LABEL }}</button>
        <button type="button" class="ed-btn" title="Dupliquer la figure" aria-label="Dupliquer la figure" @mousedown.prevent @click="emit('duplicateFigure')"><Copy :size="16" /></button>
        <button type="button" class="ed-btn ed-btn--danger" title="Supprimer la figure" aria-label="Supprimer la figure" @mousedown.prevent @click="emit('removeFigure')"><Trash2 :size="16" /></button>
      </div>

      <div
        v-if="variantesCouleur.length && (!isPhone || figurePanelOpen)"
        class="ed-variantes"
        role="group"
        :aria-label="FIGURE_VARIANTES_COULEUR_LABEL"
        data-variantes-couleur
      >
        <span class="ed-variantes__label">{{ FIGURE_VARIANTES_COULEUR_LABEL }}</span>
        <button
          v-for="variante in variantesCouleur"
          :key="variante.id"
          type="button"
          class="ed-btn ed-preset ed-preset--strip ed-variante"
          :data-variante-couleur="variante.id"
          :data-variante-mode="variante.mode"
          :aria-pressed="variante.active"
          :aria-label="variante.ariaLabel"
          :title="variante.title"
          @mousedown.prevent
          @click="appliquerVariante(variante)"
        >
          <span
            v-if="variante.mode === 'marque'"
            class="ed-variante__pastille"
            :style="{ background: variante.colors[0] }"
            aria-hidden="true"
          />
          <EchelleCouleurBar v-else :colors="variante.colors" compact />
        </button>
        <button
          type="button"
          class="ed-btn ed-btn--text ed-variante__plus"
          data-variante-plus
          :aria-label="figureVariantePlusAriaLabel()"
          @mousedown.prevent
          @click="emit('openPresentation', 'couleurs')"
        >{{ FIGURE_VARIANTE_PLUS_LABEL }}</button>
      </div>

      <div v-if="!isPhone || figurePanelOpen" class="ed-figure-panel">
        <div class="ed-figure-sections">
          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('donnees')" @mousedown.prevent @click="basculerSection('donnees')">
              <Database :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_DONNEES_LABEL }}</span>
              <component :is="sectionOuverte('donnees') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('donnees')" class="ed-figure-section ed-figure-section--donnees" role="group" :aria-label="FIGURE_SECTION_DONNEES_LABEL">
              <p class="ed-figure-type">{{ figurePrereglageLabel }}</p>
              <template v-if="!estFigureToile">
              <div v-for="enc in FIGURE_ENCODINGS" :key="enc" class="ed-figure-row-wrap">
                <button
                  type="button"
                  class="ed-figure-row"
                  :title="encodingLabel(enc as FigureEncoding)"
                  :aria-label="`${FIGURE_ENCODING_COURT_LABELS[enc as FigureEncoding]} : ${encodingLabel(enc as FigureEncoding)}`"
                  @mousedown.prevent
                  @click="emit('editFigure', enc as FigureEncoding)"
                >
                  <span class="ed-figure-row__label">{{ FIGURE_ENCODING_COURT_LABELS[enc as FigureEncoding] }} :</span>
                  <span class="ed-figure-row__value">{{ encodingLabel(enc as FigureEncoding) }}</span>
                </button>
                <button
                  v-if="figureSpec?.encodings?.[enc] && !encodagesRequis.includes(enc as FigureEncoding)"
                  type="button"
                  class="ed-figure-row__retirer"
                  :aria-label="`${FIGURE_RETIRER_VARIABLE_LABEL} ${FIGURE_ENCODING_COURT_LABELS[enc as FigureEncoding]}`"
                  @mousedown.prevent
                  @click="emit('removeFigureEncoding', enc as FigureEncoding)"
                >{{ FIGURE_RETIRER_VARIABLE_LABEL }}</button>
              </div>
              </template>
              <div class="ed-figure-row-wrap">
                <button
                  type="button"
                  class="ed-figure-row"
                  data-filtre-ligne
                  :aria-label="`${FIGURE_SECTION_FILTRE_LABEL} : ${resumeFiltre}`"
                  @mousedown.prevent
                  @click="emit('editFigure', 'filtre' as FigureEncoding)"
                >
                  <span class="ed-figure-row__label">{{ FIGURE_SECTION_FILTRE_LABEL }} :</span>
                  <span class="ed-figure-row__value">{{ resumeFiltre }}</span>
                </button>
                <button
                  v-if="figureSpec?.filtre?.trim()"
                  type="button"
                  class="ed-figure-row__retirer"
                  :aria-label="`${FIGURE_RETIRER_VARIABLE_LABEL} ${FIGURE_SECTION_FILTRE_LABEL}`"
                  @mousedown.prevent
                  @click="emit('removeFigureFilter')"
                >{{ FIGURE_RETIRER_VARIABLE_LABEL }}</button>
              </div>
            </div>
          </div>

          <!-- Le repère partagé vit au même endroit pour les figures du Nuage, des Barres et de la Courbe ; l'Anneau n'en porte pas (#1369). -->
          <div v-if="!estFigureToile || estFigureToileAvecRepere" class="ed-figure-section-wrap" data-section-repere>
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('repere')" @mousedown.prevent @click="basculerSection('repere')">
              <Minus :size="14" />
              <span class="ed-section-name">{{ FIGURE_BARRES_REPERE_LABEL }}</span>
              <component :is="sectionOuverte('repere') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('repere')" class="ed-figure-section" role="group" :aria-label="FIGURE_BARRES_REPERE_LABEL">
              <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_REPERE_LABEL">
                <button
                  v-for="axe in axesRepereDisponibles"
                  :key="axe"
                  type="button"
                  class="ed-btn ed-btn--text"
                  :data-repere-bascule="axe"
                  :aria-pressed="reperePourAxe(axe) !== null"
                  @mousedown.prevent
                  @click="basculerRepere(axe)"
                >{{ axe === 'x' ? FIGURE_REPERE_AXE_X_LABEL : FIGURE_REPERE_AXE_Y_LABEL }}</button>
              </div>
              <BlocRepere
                v-for="axe in axesRepereDisponibles.filter((a) => reperePourAxe(a))"
                :key="axe"
                :titre="axe === 'x' ? FIGURE_REPERE_AXE_X_LABEL : FIGURE_REPERE_AXE_Y_LABEL"
                :repere="reperePourAxe(axe)!"
                :unite="repereUnitePourAxe(axe)"
                :axe="repereEtenduePourAxe(axe)"
                :axis="axe"
                :libelle-cellule="repereCelluleLabel(axe)"
                @change="onRepereChange(axe, $event)"
                @choisir-variable="onChoisirVariableRepere(axe)"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Le contexte Choix (#1657) : même grammaire que les contextes Figure et
         Tableau ci-dessus — apparaître au curseur dans une Branche, jamais un
         groupe ajouté à part dans la boîte. -->
    <div v-if="choixDev && choix" class="ed-toolbar__context ed-toolbar__context--choix" role="group" :aria-label="CHOIX_GROUPE_LABEL" data-choix-contexte>
      <span class="ed-context-label">{{ CHOIX_GROUPE_LABEL }}</span>
      <div class="ed-group ed-choix-actions" data-choix-actions>
        <button type="button" class="ed-btn" data-choix-ajouter-branche :title="CHOIX_AJOUTER_BRANCHE_LABEL" :aria-label="CHOIX_AJOUTER_BRANCHE_LABEL" @mousedown.prevent @click="emit('addBranche')"><Plus :size="16" /></button>
        <button
          type="button"
          class="ed-btn"
          data-choix-monter-branche
          :title="CHOIX_MONTER_BRANCHE_LABEL"
          :aria-label="CHOIX_MONTER_BRANCHE_LABEL"
          :disabled="choix.estSinon || choix.indexBranche === 0"
          @mousedown.prevent
          @click="emit('moveBranche', -1)"
        ><ChevronUp :size="16" /></button>
        <button
          type="button"
          class="ed-btn"
          data-choix-descendre-branche
          :title="CHOIX_DESCENDRE_BRANCHE_LABEL"
          :aria-label="CHOIX_DESCENDRE_BRANCHE_LABEL"
          :disabled="choix.estSinon || choix.indexBranche >= choix.totalBranches - 2"
          @mousedown.prevent
          @click="emit('moveBranche', 1)"
        ><ChevronDown :size="16" /></button>
        <button
          type="button"
          class="ed-btn ed-btn--danger"
          data-choix-retirer-branche
          :title="CHOIX_RETIRER_BRANCHE_LABEL"
          :aria-label="CHOIX_RETIRER_BRANCHE_LABEL"
          :disabled="choix.estSinon || choix.totalBranches <= 2"
          @mousedown.prevent
          @click="emit('removeBranche')"
        ><Trash2 :size="16" /></button>
      </div>
      <label class="ed-pop__row ed-choix-nom-rang">
        <span>{{ CHOIX_BRANCHE_NOM_LABEL }}</span>
        <input
          type="text"
          class="ed-choix-nom ed-choix-nom--fluide"
          data-choix-nom-branche
          :aria-label="CHOIX_BRANCHE_NOM_LABEL"
          :maxlength="BRANCHE_NOM_LONGUEUR_MAX"
          :value="choix.nom"
          @input="(event) => emit('renameBranche', valeurSaisie(event))"
        />
      </label>
    </div>

    <PanneauAncre :ouvert="ouvert === 'textColor'" :ancre="declencheur" @fermer="ouvert = ''">
    <div v-if="ouvert === 'textColor'" class="ed-panel ed-panel--colors" role="group" aria-label="Couleur du texte">
      <span class="ed-panel__label">Couleur du texte</span>
      <PresetsCouleur :selection="textColor" @choisir="(hex) => pick(() => emit('setTextColor', hex))" />
      <div class="ed-panel__actions">
        <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setTextColor', null))">Aucune</button>
        <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof textColor === 'string' && textColor.startsWith('#') ? textColor : '#1b1b1b'" @change="emit('setTextColor', ($event.target as HTMLInputElement).value)" /></label>
      </div>
    </div>
    </PanneauAncre>

    <PanneauAncre :ouvert="ouvert === 'highlight'" :ancre="declencheur" @fermer="ouvert = ''">
    <div v-if="ouvert === 'highlight'" class="ed-panel ed-panel--colors" role="group" aria-label="Surlignage">
      <span class="ed-panel__label">Surlignage</span>
      <PresetsCouleur :selection="highlightColor" @choisir="(hex) => pick(() => emit('setHighlight', hex))" />
      <div class="ed-panel__actions">
        <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setHighlight', null))">Aucun</button>
        <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof highlightColor === 'string' && highlightColor.startsWith('#') ? highlightColor : '#fff59d'" @change="emit('setHighlight', ($event.target as HTMLInputElement).value)" /></label>
      </div>
    </div>
    </PanneauAncre>

    <PanneauAncre :ouvert="ouvert === 'table'" :ancre="declencheur" @fermer="ouvert = ''">
    <div v-if="ouvert === 'table'" class="ed-panel" role="group" aria-label="Insérer un tableau">
      <span class="ed-panel__label">Insérer un tableau</span>
      <label class="ed-pop__row">Lignes <input type="number" min="1" max="10" v-model.number="rows" /></label>
      <label class="ed-pop__row">Colonnes <input type="number" min="1" max="10" v-model.number="cols" /></label>
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('table', rows, cols))">Insérer</button>
    </div>
    </PanneauAncre>

    <div v-if="inTable" class="ed-toolbar__context" role="group" aria-label="Tableau">
      <span class="ed-context-label">Tableau</span>
      <div class="ed-group" aria-label="Lignes">
        <span class="ed-group__label"><Rows3 :size="14" /></span>
        <button type="button" class="ed-btn" title="Ajouter une ligne avant" aria-label="Ajouter une ligne avant" @mousedown.prevent @click="emit('addRowBefore')"><PanelTop :size="16" /></button>
        <button type="button" class="ed-btn" title="Ajouter une ligne après" aria-label="Ajouter une ligne après" @mousedown.prevent @click="emit('addRowAfter')"><PanelBottom :size="16" /></button>
        <button type="button" class="ed-btn" title="Supprimer la ligne" aria-label="Supprimer la ligne" @mousedown.prevent @click="emit('deleteRow')"><Trash2 :size="16" /></button>
      </div>
      <div class="ed-group" aria-label="Colonnes">
        <span class="ed-group__label"><Columns3 :size="14" /></span>
        <button type="button" class="ed-btn" title="Ajouter une colonne avant" aria-label="Ajouter une colonne avant" @mousedown.prevent @click="emit('addColumnBefore')"><PanelLeft :size="16" /></button>
        <button type="button" class="ed-btn" title="Ajouter une colonne après" aria-label="Ajouter une colonne après" @mousedown.prevent @click="emit('addColumnAfter')"><PanelRight :size="16" /></button>
        <button type="button" class="ed-btn" title="Supprimer la colonne" aria-label="Supprimer la colonne" @mousedown.prevent @click="emit('deleteColumn')"><Trash2 :size="16" /></button>
      </div>
      <div class="ed-group" aria-label="Fusion">
        <button type="button" class="ed-btn" title="Fusionner les cellules" aria-label="Fusionner les cellules" @mousedown.prevent @click="emit('mergeCells')"><Combine :size="16" /></button>
        <button type="button" class="ed-btn" title="Scinder en colonnes" aria-label="Scinder en colonnes" @mousedown.prevent @click="emit('scinderColonnes')"><Split :size="16" /></button>
        <button type="button" class="ed-btn" title="Scinder en lignes" aria-label="Scinder en lignes" @mousedown.prevent @click="emit('scinderLignes')"><Rows3 :size="16" /></button>
        <button type="button" class="ed-btn ed-btn--text" title="Annuler la fusion" aria-label="Annuler la fusion" @mousedown.prevent @click="emit('splitCell')">Défusionner</button>
      </div>
      <div class="ed-group" aria-label="Cellule">
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'fill'" title="Remplissage" aria-label="Remplissage" data-popover @mousedown.prevent @click="basculer('fill')">
          <PaintBucket :size="16" />
          <span class="ed-color-bar" :style="{ background: cellBackground || 'transparent', boxShadow: cellBackground ? 'none' : 'inset 0 0 0 1px currentColor' }"></span>
        </button>
        <button type="button" class="ed-btn ed-btn--color" :aria-pressed="ouvert === 'border'" title="Bordure" aria-label="Bordure" data-popover @mousedown.prevent @click="basculer('border')">
          <Square :size="16" />
          <span class="ed-color-bar" :style="{ background: borderColor || 'currentColor' }"></span>
        </button>
        <button type="button" class="ed-btn ed-btn--text" :aria-pressed="ouvert === 'padding'" title="Marge intérieure" aria-label="Marge intérieure" data-popover @mousedown.prevent @click="basculer('padding')">Marge</button>
        <button type="button" class="ed-btn" :aria-pressed="ouvert === 'valign'" title="Alignement vertical" aria-label="Alignement vertical" data-popover @mousedown.prevent @click="basculer('valign')"><AlignVerticalJustifyCenter :size="16" /></button>
        <button type="button" class="ed-btn ed-btn--danger" title="Supprimer le tableau" aria-label="Supprimer le tableau" @mousedown.prevent @click="emit('deleteTable')"><Trash2 :size="16" /></button>
      </div>
    </div>

    <PanneauAncre :ouvert="inTable && ouvert === 'fill'" :ancre="declencheur" @fermer="ouvert = ''">
    <div v-if="inTable && ouvert === 'fill'" class="ed-panel" role="group" aria-label="Remplissage">
      <span class="ed-panel__label">Remplissage</span>
      <PresetsCouleur :selection="cellBackground" @choisir="(hex) => pick(() => emit('setCell', 'background', hex))" />
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setCell', 'background', null))">Aucune</button>
      <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof cellBackground === 'string' && cellBackground.startsWith('#') ? cellBackground : '#ffffff'" @change="emit('setCell', 'background', ($event.target as HTMLInputElement).value)" /></label>
    </div>
    </PanneauAncre>

    <PanneauAncre :ouvert="inTable && ouvert === 'border'" :ancre="declencheur" @fermer="ouvert = ''">
    <div v-if="inTable && ouvert === 'border'" class="ed-panel" role="group" aria-label="Bordure">
      <span class="ed-panel__label">Bordure</span>
      <div class="ed-pop__row ed-pop__row--wrap">
        <label><input type="checkbox" :checked="cellBorderState.borderTop === true" :indeterminate="cellBorderState.borderTop === 'mixed'" @change="onBorderSide('borderTop', $event)" /> Haut</label>
        <label><input type="checkbox" :checked="cellBorderState.borderRight === true" :indeterminate="cellBorderState.borderRight === 'mixed'" @change="onBorderSide('borderRight', $event)" /> Droite</label>
        <label><input type="checkbox" :checked="cellBorderState.borderBottom === true" :indeterminate="cellBorderState.borderBottom === 'mixed'" @change="onBorderSide('borderBottom', $event)" /> Bas</label>
        <label><input type="checkbox" :checked="cellBorderState.borderLeft === true" :indeterminate="cellBorderState.borderLeft === 'mixed'" @change="onBorderSide('borderLeft', $event)" /> Gauche</label>
      </div>
      <PresetsCouleur :selection="borderColor" @choisir="(hex) => emit('setCell', 'borderColor', hex)" />
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setCell', 'borderColor', null))">Aucune</button>
      <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof borderColor === 'string' && borderColor.startsWith('#') ? borderColor : '#1b1b1b'" @change="emit('setCell', 'borderColor', ($event.target as HTMLInputElement).value)" /></label>
      <label class="ed-pop__row">Largeur <input type="number" min="1" max="3" :value="borderWidth" @change="emit('setCell', 'borderWidth', Number(($event.target as HTMLInputElement).value))" /></label>
      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => { emit('setCell','borderTop',false); emit('setCell','borderRight',false); emit('setCell','borderBottom',false); emit('setCell','borderLeft',false) })">Aucune bordure</button>
    </div>
    </PanneauAncre>

    <PanneauAncre :ouvert="inTable && ouvert === 'padding'" :ancre="declencheur" @fermer="ouvert = ''">
    <div v-if="inTable && ouvert === 'padding'" class="ed-panel" role="group" aria-label="Marge intérieure">
      <span class="ed-panel__label">Marge intérieure</span>
      <div class="ed-group">
        <button v-for="p in PADDINGS_CELLULE" :key="p" type="button" class="ed-btn ed-btn--text" :aria-pressed="cellPadding === p" @mousedown.prevent @click="pick(() => emit('setCell', 'padding', p))">{{ paddingLabels[p] ?? p }}</button>
      </div>
    </div>
    </PanneauAncre>

    <PanneauAncre :ouvert="inTable && ouvert === 'valign'" :ancre="declencheur" @fermer="ouvert = ''">
    <div v-if="inTable && ouvert === 'valign'" class="ed-panel" role="group" aria-label="Alignement vertical">
      <span class="ed-panel__label">Alignement vertical</span>
      <div class="ed-group">
        <button type="button" class="ed-btn" :aria-pressed="cellVAlign === 'top'" title="Haut" aria-label="Haut" @mousedown.prevent @click="pick(() => emit('setCell', 'verticalAlign', 'top'))"><AlignVerticalJustifyStart :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="cellVAlign === 'middle'" title="Milieu" aria-label="Milieu" @mousedown.prevent @click="pick(() => emit('setCell', 'verticalAlign', 'middle'))"><AlignVerticalJustifyCenter :size="16" /></button>
        <button type="button" class="ed-btn" :aria-pressed="cellVAlign === 'bottom'" title="Bas" aria-label="Bas" @mousedown.prevent @click="pick(() => emit('setCell', 'verticalAlign', 'bottom'))"><AlignVerticalJustifyEnd :size="16" /></button>
      </div>
    </div>
    </PanneauAncre>
  </div>
</template>

<style scoped src="@/atelier/edControls.css"></style>

<style scoped>
/* One column that may shrink below its content: a long data name is truncated, never widens the toolbox. */
.ed-toolbar { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px; background: var(--editorial-paper, var(--paper, #fff)); border: 1px solid var(--editorial-page-border-color, #ddd); box-sizing: border-box; width: 100%; min-width: 0; color: var(--editorial-ink, var(--ink, #1b1b1b)); }
.ed-toolbar__main, .ed-toolbar__context { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.ed-toolbar__context { border-top: 1px solid var(--editorial-page-border-color, #ddd); padding-top: 8px; }
.ed-toolbar__context--figure { flex-direction: column; align-items: stretch; }
.ed-figure-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ed-variantes { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
.ed-variantes__label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted)); flex: 0 0 auto; }
/* Grille à colonne définie (#1614 retour) : dans le bouton flex/grille implicite,
   la barre `.echelle-couleur { width: 100% }` se résolvait contre une largeur
   indéfinie (max-content des cases = 0) et l’aperçu de palette était vide. */
.ed-variante { display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; box-sizing: border-box; flex: 1 1 44px; max-width: 72px; min-width: 44px; padding: 6px; }
.ed-variante .echelle-couleur { width: 100%; min-width: 0; }
.ed-variante__pastille { display: block; width: 22px; height: 22px; margin-inline: auto; border: 1px solid var(--editorial-page-border-color); }
.ed-variante__plus { flex: 0 0 auto; white-space: nowrap; }
.ed-figure-sections { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; min-width: 0; }
.ed-figure-panel { display: block; min-width: 0; }
.ed-figure-section-wrap > .ed-btn--section { width: 100%; justify-content: flex-start; padding: 0 4px; text-align: left; }
.ed-section-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-section-chevron { margin-left: auto; flex: 0 0 auto; color: var(--editorial-muted, var(--muted, #666)); }
@media (max-width: 760px) {
  .ed-figure-panel { position: fixed; left: 0; right: 0; bottom: 64px; max-height: 60vh; overflow: auto; background: var(--editorial-paper, var(--paper, #fff)); border-top: 1px solid var(--editorial-page-border-color, #ddd); padding: 10px; z-index: 130; box-shadow: 0 -4px 16px rgba(0,0,0,0.08); }
  .ed-figure-sections { flex-direction: column; flex-wrap: nowrap; }
  /* The figure command must be reachable at rest in the scrolling phone bar. */
  .ed-toolbar__context--figure { order: -1; }
}
.ed-figure-section-wrap { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; min-width: 0; }
.ed-figure-section { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 0; min-width: 0; }
.ed-btn--section { font-weight: 600; gap: 6px; justify-content: flex-start; }
.ed-figure-section--donnees { flex-direction: column; align-items: stretch; }
.ed-figure-type { margin: 0; font-size: 12px; color: var(--editorial-muted, var(--muted, #666)); }
.ed-figure-row { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px; align-items: baseline; width: 100%; min-width: 0; box-sizing: border-box; padding: 4px 0; border: 0; background: transparent; color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.ed-figure-row:hover, .ed-figure-row:focus-visible { text-decoration: underline; outline: none; }
.ed-figure-row__label { color: var(--editorial-muted, var(--muted, #666)); flex: 0 0 auto; }
.ed-figure-row__value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-context-label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-group__label { display: inline-flex; align-items: center; color: var(--editorial-muted, var(--muted, #666)); padding: 0 2px; }
.ed-btn--danger { color: var(--red, #b3261e); }
.ed-btn--color { flex-direction: column; gap: 2px; padding-top: 4px; padding-bottom: 3px; }
.ed-color-bar { width: 16px; height: 3px; border-radius: 1px; display: block; }
.ed-font__select { min-height: 32px; max-width: 160px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-font__select option { font-size: 14px; }
/* Panneau ouvert depuis le flux principal : sa propre rangée, sous son bouton (#1400 r5). */
.ed-toolbar__main > .ed-panel { flex: 1 1 100%; }
.ed-color-group { display: grid; gap: 4px; min-width: 120px; }
.ed-color-group__label { font-size: 11px; color: var(--editorial-muted, var(--muted, #666)); }
.ed-pop__row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
/* Le contexte Choix tient dans la colonne de la boîte (revue r5, retour propriétaire) : colonne
   bornée comme le contexte Figure, actions en boutons icônes labellisés (grille de la boîte), et
   champ de nom FLUIDE sous son libellé — jamais de dépassement horizontal à 210 px comme au
   téléphone ; le nom tapé défile dans son champ, le libellé reste entier au-dessus. */
.ed-toolbar__context--choix { flex-direction: column; align-items: stretch; max-width: 100%; }
.ed-choix-actions { flex-wrap: wrap; }
.ed-choix-nom-rang { flex-direction: column; align-items: stretch; min-width: 0; }
.ed-choix-nom-rang > span { color: var(--editorial-muted, var(--muted, #666)); }
.ed-choix-nom--fluide { width: 100%; min-width: 0; box-sizing: border-box; flex: 0 1 auto; }
.ed-toolbar__context .ed-pop__row > span { flex: 0 0 auto; white-space: nowrap; }
.ed-pop__row--wrap { flex-wrap: wrap; }
.ed-pop__row input[type="number"] { width: 56px; }
/* Dans la surimpression ancrée, le panneau perd sa bordure de séparation en flux. */
.panneau-ancre .ed-panel { border-top: 0; padding: 0; }
.ed-figure-row-wrap { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px; min-width: 0; }
.ed-figure-row-wrap > .ed-figure-row { min-width: 0; }
.ed-figure-row__retirer { padding: 2px 6px; border: 0; background: transparent; color: var(--editorial-muted, var(--muted, #666)); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.ed-figure-row__retirer:hover { color: var(--red, #b3261e); text-decoration: underline; }
.ed-repere { display: grid; gap: 8px; min-width: 0; padding-inline-start: 0; }
@media (max-width: 760px) {
  .ed-toolbar { border-left: 0; border-right: 0; border-bottom: 0; display: flex; flex-wrap: nowrap; align-items: flex-start; gap: 8px; overflow-x: auto; overflow-y: auto; -webkit-overflow-scrolling: touch; max-height: 60vh; }
  .ed-toolbar__main, .ed-toolbar__context { flex-wrap: nowrap; flex: 0 0 auto; }
  /* Le contexte Choix reste une colonne bornée dans la barre défilante (r5) : ses rangées
     s'enroulent dans leur propre largeur au lieu d'étirer la barre. */
  .ed-toolbar__context--choix { flex-direction: column; align-items: stretch; flex-wrap: wrap; width: 200px; }
  .ed-panel { flex: 0 0 auto; border-top: 0; border-left: 1px solid color-mix(in srgb, var(--editorial-page-border-color, #ddd) 60%, transparent); padding: 0 0 0 8px; max-width: 320px; }
  .ed-toolbar__main > .ed-panel { flex: 0 0 auto; }
  .ed-group { flex-wrap: nowrap; flex: 0 0 auto; }
  .ed-btn { min-height: 44px; min-width: 44px; }
}
</style>
