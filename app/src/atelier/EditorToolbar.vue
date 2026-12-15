<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ALargeSmall,
  AlignCenter, AlignJustify, AlignLeft, AlignRight,
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
  ArrowDownWideNarrow, ArrowUpNarrowWide,
  Baseline, Bold, ChartBar, ChartColumn, ChartLine, ChartScatter, ChevronDown, ChevronRight, Columns3, Combine, Copy, Database, Eye, GripVertical, Highlighter, Image as ImageIcon,
  Italic, LayoutGrid, LetterText, List, ListOrdered, Minus, PaintBucket, Palette, PanelBottom, PanelLeft, PanelRight, PanelTop, Plus,
  Redo2, Rows3, Split, Square, Table as TableIcon, Trash2, Underline, Undo2,
} from 'lucide-vue-next'
import type { Editor } from '@tiptap/core'
import type { CahierFigureSpec, FigureDisplay, FigureEncoding } from '@/cahier/figure/types'
import { FIGURE_ENCODINGS } from '@/cahier/figure/types'
import { celluleLabel, celluleTexte, celluleUnit } from '@/atelier/celluleLabels'
import { attributReference } from '@/cahier/figure/referencesCouleur'
import { type ChangementBarres } from '@/cahier/figure/barres/brouillon'
import { type ChangementCourbe } from '@/cahier/figure/courbe/brouillon'
import { sousBarres } from '@/cahier/figure/barres/types'
import { verbaliserFiltre } from '@/cahier/figure/core/filtre'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import BlocRepere from '@/cahier/figure/repere/BlocRepere.vue'
import { valeurRepereParDefaut } from '@/cahier/figure/repere/libelle'
import type { FigureRepere } from '@/cahier/figure/repere/types'
import {
  INTERLIGNE_AUCUNE_LABEL, INTERLIGNE_LABEL, POLICE_LABEL, TAILLE_TEXTE_LABEL, interligneLabel, interligneValeurLabel, tailleTexteLabel,
  FIGURE_CHOISIR_LABEL,
  FIGURE_CATEGORIES_LABEL, FIGURE_CLASSES_INFINI_LABEL, FIGURE_CLASSES_NOMBRE_LABEL,
  FIGURE_COULEUR_CATEGORIE_LABEL, FIGURE_COULEUR_REPERE_LABEL,
  FIGURE_ECHELLE_SEQUENTIELLE_LABEL, FIGURE_ECHELLE_DIVERGENTE_LABEL,
  FIGURE_PERSONNALISE_LABEL, FIGURE_TEINTES_PANEL_LABEL,
  FIGURE_TEINTES_LABEL, FIGURE_TEINTE_BAS_LABEL,
  FIGURE_TEINTE_DEBUT_LABEL, FIGURE_TEINTE_FIN_LABEL, FIGURE_TEINTE_HAUT_LABEL,
  FIGURE_AJOUTER_ARRET_LABEL, FIGURE_ARRETS_MAX_LABEL, FIGURE_RETIRER_ARRET_LABEL, FIGURE_TEINTE_ARRET_LABEL,
  FIGURE_ENCODING_COURT_LABELS, FIGURE_MILIEU_LABEL, FIGURE_MILIEU_ETENDUE_LABEL, FIGURE_MILIEU_VALEUR_LABEL, FIGURE_MILIEU_ZERO_LABEL,
  FIGURE_REGLAGES_AVANCES_LABEL, FIGURE_RETIRER_VARIABLE_LABEL,
  FIGURE_SECTION_AFFICHER_LABEL, FIGURE_SECTION_COULEURS_LABEL, FIGURE_SECTION_FILTRE_LABEL, FIGURE_FILTRE_AUCUN_LABEL,
  FIGURE_AFFICHER_TITRES_AXES_LABEL, FIGURE_ELEMENT_SOUS_TITRE_LABEL, FIGURE_ELEMENT_TITRE_LABEL, FIGURE_LEGENDE_LABEL, SOURCES_LABEL,
  FIGURE_SECTION_DONNEES_LABEL, FIGURE_SECTION_MISE_EN_PAGE_LABEL, FIGURE_VALEUR_SEUIL_LABEL,
  FIGURE_BARRES_COLONNES_LABEL, FIGURE_BARRES_COULEUR_SOURCE_LABEL, FIGURE_BARRES_ECHELLE_POURCENT_LABEL,
  FIGURE_BARRES_LIGNES_LABEL, FIGURE_BARRES_MODIFIER_LABEL, FIGURE_BARRES_NOM_SOURCE_LABEL,
  FIGURE_BARRES_ORIENTATION_LABEL, FIGURE_BARRES_REPERE_LABEL, FIGURE_REPERE_AXE_X_LABEL, FIGURE_REPERE_AXE_Y_LABEL, FIGURE_SECTION_BARRES_LABEL,
  FIGURE_BARRES_SOURCE_CELLULE_LABEL, FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL, FIGURE_BARRES_TRIER_LABEL,
  FIGURE_BARRES_TRI_ASCENDANT_LABEL, FIGURE_BARRES_TRI_DESCENDANT_LABEL, FIGURE_BARRES_TRI_MANUEL_LABEL,
  FIGURE_BARRES_ETIQUETTES_INCLINEES_LABEL,
  FIGURE_BARRES_LARGEUR_LABEL, FIGURE_BARRES_LARGEUR_FINE_LABEL, FIGURE_BARRES_LARGEUR_MOYENNE_LABEL, FIGURE_BARRES_LARGEUR_LARGE_LABEL,
  FIGURE_SECTION_COURBE_LABEL,
} from '@/cahier/content'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import {
  CLASSES_ECHELLE, MAX_ARRETS_SEQUENTIELLE, echelleAvecArrets, echelleAvecKind,
  echelleEffective, estDivergente,
  PRESETS_PALETTES_CATEGORIELLES, teintesDeLaChaine,
  type PresetPaletteCategorielle,
} from '@/cahier/figure/echellesCouleur'
import { couleurAuRang, echelleNumerique } from '@/cahier/figure/grammar'
import EchelleCouleurBar from '@/cahier/figure/EchelleCouleurBar.vue'
import PanneauAncre from './PanneauAncre.vue'
import PresetsCouleur from './PresetsCouleur.vue'
import { INTERLIGNES, PADDINGS_CELLULE } from '@/cahier/document'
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
  figureMarkColor?: string | null
  figureCategories?: Array<{ key: string; label: string; color: string }>
  figureColourType?: 'numerique' | 'categoriel' | null
  figureColourDomain?: { min: number; max: number } | null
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
  setFigureAttr: [name: string, value: unknown]
  setFigureMarkColor: [color: string | null]
  setFigureCategoryColor: [key: string, color: string | null]
  setFigureColours: [change: { scale?: unknown | null; categories?: Record<string, string> | null }]
  removeFigureEncoding: [encoding: FigureEncoding]
  removeFigureFilter: []
  editFigure: [encoding?: FigureEncoding]
  removeFigure: []
  duplicateFigure: []
  setFigureDisplay: [key: keyof FigureDisplay, value: boolean]
  setFigureBars: [change: ChangementBarres]
  setFigureCourbe: [change: ChangementCourbe]
  setFigureRepere: [axe: 'x' | 'y', repere: FigureRepere | null]
  choisirVariableRepere: [axe: 'x' | 'y']
}>()

const ouvert = ref('')
/** Aucune section ouverte par défaut (#1391 retour propriétaire) : Données comprise ; tout s'ouvre au clic. */
const figureSectionsOuvertes = ref<Set<string>>(new Set())
const figurePanelOpen = ref(false)
const categorieOuverte = ref<string | null>(null)
/** La couleur courante de la catégorie ouverte : celle que les pastilles préréglées soulignent (#1452 revue). */
const couleurCategorieOuverte = computed(() => (props.figureCategories ?? []).find((x) => x.key === categorieOuverte.value)?.color ?? null)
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
function toggle(name: string) { if (ouvert.value === name) { ouvert.value = ''; categorieOuverte.value = null } else { ouvert.value = name; if (name !== 'figureCategory') categorieOuverte.value = null } }
function pick(action: () => void) { action(); ouvert.value = ''; categorieOuverte.value = null }
const figurePrereglageLabel = computed(() => {
  const id = (props.figureAttrs as { spec?: { prereglage?: string } } | null)?.spec?.prereglage
  return FIGURE_PREREGLAGES.find((p) => p.id === id)?.label ?? ''
})

const figureSpec = computed(() => (props.figureAttrs?.spec ?? null) as CahierFigureSpec | null)

/** Le résumé de la rangée « Filtre » des Données (#1089 revue) : la verbalisation, ou « aucun ». */
const resumeFiltre = computed(() => {
  const filtre = figureSpec.value?.filtre
  if (!filtre || !Object.keys(filtre.conditions).length) return FIGURE_FILTRE_AUCUN_LABEL
  return verbaliserFiltre(filtre, { discovery: props.figureDiscovery ?? [], reference: props.figureReference ?? [] })
    ?? filtre.expression
    ?? FIGURE_FILTRE_AUCUN_LABEL
})

/* ------------------------------------------------- barres (#1369) */

const barsSpec = computed(() => figureSpec.value?.bars ?? null)
const estFigureBarres = computed(() => figureSpec.value?.mark === 'bar' && barsSpec.value !== null)
const courbeSpec = computed(() => figureSpec.value?.courbe ?? null)
const estFigureCourbe = computed(() => figureSpec.value?.mark === 'line' && courbeSpec.value !== null)
/** La toile (`Barres` ou `Courbe`) : mêmes règles de panneau Données et de repère. */
const estFigureToile = computed(() => estFigureBarres.value || estFigureCourbe.value)
/** L'unité de la première barre : le verrou de la toile et l'échelle 0–100 %. */
const uniteBarres = computed(() => {
  const premier = barsSpec.value ? sousBarres(barsSpec.value)[0]?.barre.segments[0] : undefined
  if (!premier) return null
  const ressource = (props.figureDiscovery ?? []).find((r) => r.resource_id === premier.cell.resource)
  return celluleUnit(ressource as any, premier.cell)
})
/** L'unité verrouillée de la Courbe : celle de sa première série (#1471). */
const uniteCourbe = computed(() => {
  const premiere = courbeSpec.value?.series[0]
  if (!premiere) return null
  const ressource = (props.figureDiscovery ?? []).find((r) => r.resource_id === premiere.cell.resource)
  const axe = courbeSpec.value?.axe
  const valeurAxe = axe
    ? ressource?.cellule?.coordinates.find((c) => c.name === axe)?.values[0]?.value
    : undefined
  const cell = axe && valeurAxe !== undefined
    ? { ...premiere.cell, coordinates: { ...premiere.cell.coordinates, [axe]: valeurAxe } }
    : premiere.cell
  return celluleUnit(ressource as any, cell)
})
const echellePourcentDisponible = computed(() => estFigureBarres.value && uniteBarres.value?.trim() === '%')
/** L'axe de mesure des Barres (#1369 r15) : colonnes → y, lignes → x. La Courbe : y toujours (#1471). */
const axeMesureBarres = computed(() => (estFigureCourbe.value
  ? 'y'
  : barsSpec.value?.orientation === 'lignes' ? 'x' : 'y') as 'x' | 'y')
/** Les axes qui portent un bloc repère : les deux pour un Nuage, l'axe de mesure pour les Barres et la Courbe. */
const axesRepereDisponibles = computed(() => (estFigureToile.value ? [axeMesureBarres.value] as const : ['x', 'y'] as const))
function reperePourAxe(axe: 'x' | 'y'): FigureRepere | null {
  if (estFigureCourbe.value) return axe === 'y' ? courbeSpec.value?.reperes?.y ?? null : null
  return estFigureBarres.value
    ? (axe === axeMesureBarres.value ? barsSpec.value?.reperes?.[axe] ?? null : null)
    : figureSpec.value?.reperes?.[axe] ?? null
}
function repereUnitePourAxe(axe: 'x' | 'y'): string | null {
  if (estFigureCourbe.value) return axe === 'y' ? uniteCourbe.value : null
  if (estFigureBarres.value) return uniteBarres.value
  const celluleAxe = figureSpec.value?.encodings[axe]
  if (!celluleAxe) return null
  const ressource = (props.figureDiscovery ?? []).find((r) => r.resource_id === celluleAxe.resource)
  return celluleUnit(ressource as any, celluleAxe)
}
function repereEtenduePourAxe(axe: 'x' | 'y') {
  if (estFigureCourbe.value) return axe === 'y' ? props.figureCourbeAxis ?? null : null
  if (estFigureBarres.value) return props.figureBarsAxis ?? null
  return axe === 'x' ? props.figureXAxis ?? null : props.figureYAxis ?? null
}
function onRepereChange(axe: 'x' | 'y', valeur: FigureRepere | null): void {
  if (estFigureCourbe.value) emit('setFigureCourbe', { reperes: { [axe]: valeur } })
  else if (estFigureBarres.value) changerBarres({ reperes: { [axe]: valeur } })
  else emit('setFigureRepere', axe, valeur)
}
/** Le libellé de la Cellule variable d'un axe, ou null en mode fixe (#1369 r16). */
function repereCelluleLabel(axe: 'x' | 'y'): string | null {
  const repere = reperePourAxe(axe)
  if (!repere || !('cellule' in repere)) return null
  const ressource = (props.figureDiscovery ?? []).find((r) => r.resource_id === repere.cellule.resource)
  return celluleTexte(ressource as any, repere.cellule)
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
function changerCourbe(change: ChangementCourbe): void { emit('setFigureCourbe', change) }

const figureDisplay = computed(() => {
  const spec = figureSpec.value
  const d: Partial<FigureDisplay> = spec?.display ?? {}
  return {
    title: d.title !== false,
    subtitle: d.subtitle !== false,
    axisTitles: d.axisTitles !== false,
    legend: d.legend !== false,
    sources: d.sources !== false,
  }
})

/** Les encodages que le Préréglage de la Figure déclare requis : jamais retirables. */
const encodagesRequis = computed<readonly FigureEncoding[]>(() =>
  FIGURE_PREREGLAGES.find((p) => p.id === figureSpec.value?.prereglage)?.encodings ?? [])
const figureColourCell = computed(() => figureSpec.value?.encodings.colour ?? null)
const figureColourScale = computed(() => figureSpec.value?.colours?.scale ?? null)

/* ------------------------------------------------- échelles de couleur (#1336, #1391) */

/** L'échelle en vigueur, résolue en chaîne : celle du document, sinon le défaut affiché. */
const echelle = computed(() => echelleEffective(figureColourScale.value))
const echelleDivergente = computed(() => estDivergente(echelle.value))
const echelleKind = computed(() => echelle.value.kind ?? 'sequentielle')
/** Le mode catégoriel : le type vient des données de la Couleur, pas d'une liste. Une Figure de Barres est toujours catégorielle (#1369). */
const categoriel = computed(() => props.figureColourType === 'categoriel' || estFigureBarres.value || estFigureCourbe.value)
const teintesPerso = computed(() => teintesDeLaChaine(echelle.value))
/** L'arrêt dont la grille d'atomes est dépliée sous sa rangée (#1391). */
const arretOuvert = ref<number | null>(null)
const reglagesOuverts = ref(false)

/** La même échelle que la Figure : la barre de la boîte à outils ne diverge jamais. */
const modeleBarre = computed(() => echelleNumerique(
  props.figureColourDomain?.min ?? 0,
  props.figureColourDomain?.max ?? 1,
  echelle.value,
))
const barreCouleurs = computed(() => (categoriel.value
  ? (props.figureCategories ?? []).map((categorie) => categorie.color)
  : modeleBarre.value.colors))

function changerEchelle(scale: unknown, categories: Record<string, string> | null = null) {
  emit('setFigureColours', { scale, categories })
}
/** Séquentielle ↔ divergente (#1391) : premier/dernier arrêts conservés, centre gris chaud inséré ou retiré. */
function changerKind(kind: 'sequentielle' | 'divergente') {
  if (kind === echelleKind.value) return
  arretOuvert.value = null
  changerEchelle(echelleAvecKind(kind, echelle.value))
}
/** Un arrêt de plus, inséré avant « Fin » au mélange de ses voisins, grille ouverte dessus. */
function ajouterArret() {
  const colors = [...teintesPerso.value]
  if (echelleDivergente.value || colors.length >= MAX_ARRETS_SEQUENTIELLE) return
  const position = ((colors.length - 2) / (colors.length - 1) + 1) / 2
  const milieu = couleurAuRang(colors, 0.5, position, 'sequentielle')
  const next = [...colors.slice(0, -1), milieu, colors[colors.length - 1]!]
  arretOuvert.value = next.length - 2
  changerEchelle(echelleAvecArrets(next, 'sequentielle', echelle.value))
}
/** Un arrêt médian retiré (jamais Début ni Fin, jamais le centre d'une divergente). */
function retirerArret(index: number) {
  const colors = teintesPerso.value.filter((_, i) => i !== index)
  arretOuvert.value = null
  changerEchelle(echelleAvecArrets(colors, echelleKind.value, echelle.value))
}
function basculerArret(index: number) {
  arretOuvert.value = arretOuvert.value === index ? null : index
}
function choisirClasses(classes: number) {
  changerEchelle({ ...echelle.value, mode: 'classes', classes })
}
function choisirMode(mode: 'classes' | 'continu') {
  changerEchelle({ ...echelle.value, mode })
}
function choisirCentre(kind: 'milieu' | 'zero' | 'value', value?: number) {
  const center = kind === 'value'
    ? { kind, value: Number.isFinite(value as number) ? (value as number) : 0 }
    : { kind }
  changerEchelle({ ...echelle.value, center })
}
function onCentreValeur(ev: Event) {
  const v = Number((ev.target as HTMLInputElement).value)
  if (Number.isFinite(v)) choisirCentre('value', v)
}
function setTeinte(index: number, color: string) {
  const colors = [...teintesPerso.value]
  colors[index] = color
  changerEchelle(echelleAvecArrets(colors, echelleKind.value, echelle.value))
}
/** L'ensemble catégoriel actuellement appliqué aux catégories : sa rangée est ceinturée. */
function paletteSelectionnee(preset: PresetPaletteCategorielle): boolean {
  const categories = props.figureCategories ?? []
  if (!categories.length || !preset.colors.length) return false
  return categories.every((categorie, index) =>
    categorie.color.toLowerCase() === preset.colors[index % preset.colors.length]!.toLowerCase())
}
function choisirPalette(presetId: string) {
  const preset = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === presetId)
  const categories = props.figureCategories ?? []
  if (!preset || !categories.length) return
  const categoriesColors: Record<string, string> = {}
  categories.forEach((categorie, index) => {
    categoriesColors[categorie.key] = preset.colors[index % preset.colors.length]!
  })
  changerEchelle(null, categoriesColors)
  ouvert.value = ''
}
/** « Personnalisé… » d'une Couleur catégorielle : la pipette de la 1re catégorie. */
function ouvrirPersonnaliseCategoriel() {
  const premiere = props.figureCategories?.[0]
  ouvert.value = ''
  if (!premiere) return
  categorieOuverte.value = premiere.key
  ouvert.value = 'figureCategory'
}
function teinteHex(color: string | undefined, fallback: string): string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback
}
function libelleTeinte(index: number): string {
  if (echelleDivergente.value) {
    return [FIGURE_TEINTE_BAS_LABEL, FIGURE_MILIEU_LABEL, FIGURE_TEINTE_HAUT_LABEL][index] ?? ''
  }
  if (index === 0) return FIGURE_TEINTE_DEBUT_LABEL
  if (index === teintesPerso.value.length - 1) return FIGURE_TEINTE_FIN_LABEL
  return FIGURE_TEINTE_ARRET_LABEL
}
const centre = computed<import('@/cahier/figure/types').FigureColourScaleCenter>(() => echelle.value.center ?? { kind: 'milieu' })
const valeurCentre = computed(() => (centre.value.kind === 'value' ? centre.value.value : 0))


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
  if ('kind' in cell) return attributReference(cell.attribute)?.label ?? FIGURE_CHOISIR_LABEL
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
        <button type="button" class="ed-btn" title="Insérer une figure" aria-label="Insérer une figure" @mousedown.prevent @click="emit('insertFigure')"><ChartScatter :size="16" /></button>
        <button type="button" class="ed-btn" title="Insérer une image" aria-label="Insérer une image" @mousedown.prevent @click="emit('insertImage')"><ImageIcon :size="16" /></button>
        <button type="button" class="ed-btn" :disabled="inTable" :aria-pressed="ouvert === 'table'" title="Insérer un tableau" aria-label="Insérer un tableau" data-popover @mousedown.prevent @click="basculer('table')"><TableIcon :size="16" /></button>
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
        <button type="button" class="ed-btn" title="Dupliquer la figure" aria-label="Dupliquer la figure" @mousedown.prevent @click="emit('duplicateFigure')"><Copy :size="16" /></button>
        <button type="button" class="ed-btn ed-btn--danger" title="Supprimer la figure" aria-label="Supprimer la figure" @mousedown.prevent @click="emit('removeFigure')"><Trash2 :size="16" /></button>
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
              <button v-if="estFigureBarres" type="button" class="ed-btn ed-btn--text ed-btn--bloc" data-barres-modifier @mousedown.prevent @click="emit('editFigure')">{{ FIGURE_BARRES_MODIFIER_LABEL }}</button>
              <button v-else-if="estFigureCourbe" type="button" class="ed-btn ed-btn--text ed-btn--bloc" data-courbe-modifier @mousedown.prevent @click="emit('editFigure')">{{ FIGURE_BARRES_MODIFIER_LABEL }}</button>
              <template v-else>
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
                  v-if="figureSpec?.filtre && Object.keys(figureSpec.filtre.conditions).length > 0"
                  type="button"
                  class="ed-figure-row__retirer"
                  :aria-label="`${FIGURE_RETIRER_VARIABLE_LABEL} ${FIGURE_SECTION_FILTRE_LABEL}`"
                  @mousedown.prevent
                  @click="emit('removeFigureFilter')"
                >{{ FIGURE_RETIRER_VARIABLE_LABEL }}</button>
              </div>
            </div>
          </div>

          <div v-if="estFigureBarres" class="ed-figure-section-wrap" data-section-barres>
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('barres')" @mousedown.prevent @click="basculerSection('barres')">
              <ChartColumn :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_BARRES_LABEL }}</span>
              <component :is="sectionOuverte('barres') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('barres')" class="ed-figure-section ed-figure-section--colonne" role="group" :aria-label="FIGURE_SECTION_BARRES_LABEL">
              <div class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_BARRES_ORIENTATION_LABEL }}</span>
                <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_ORIENTATION_LABEL">
                  <button type="button" class="ed-btn" data-orientation-barres="colonnes" :aria-pressed="barsSpec?.orientation === 'colonnes'" :aria-label="FIGURE_BARRES_COLONNES_LABEL" :title="FIGURE_BARRES_COLONNES_LABEL" @mousedown.prevent @click="changerBarres({ orientation: 'colonnes' })"><ChartColumn :size="16" aria-hidden="true" /></button>
                  <button type="button" class="ed-btn" data-orientation-barres="lignes" :aria-pressed="barsSpec?.orientation === 'lignes'" :aria-label="FIGURE_BARRES_LIGNES_LABEL" :title="FIGURE_BARRES_LIGNES_LABEL" @mousedown.prevent @click="changerBarres({ orientation: 'lignes' })"><ChartBar :size="16" aria-hidden="true" /></button>
                </div>
              </div>

              <div class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_BARRES_TRIER_LABEL }}</span>
                <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_TRIER_LABEL">
                  <button type="button" class="ed-btn" data-tri="descendant" :aria-pressed="barsSpec?.sort === 'descendant'" :aria-label="FIGURE_BARRES_TRI_DESCENDANT_LABEL" :title="FIGURE_BARRES_TRI_DESCENDANT_LABEL" @mousedown.prevent @click="changerBarres({ sort: 'descendant' })"><ArrowDownWideNarrow :size="16" aria-hidden="true" /></button>
                  <button type="button" class="ed-btn" data-tri="ascendant" :aria-pressed="barsSpec?.sort === 'ascendant'" :aria-label="FIGURE_BARRES_TRI_ASCENDANT_LABEL" :title="FIGURE_BARRES_TRI_ASCENDANT_LABEL" @mousedown.prevent @click="changerBarres({ sort: 'ascendant' })"><ArrowUpNarrowWide :size="16" aria-hidden="true" /></button>
                  <button type="button" class="ed-btn" data-tri="manuel" :aria-pressed="barsSpec?.sort === 'manuel'" :aria-label="FIGURE_BARRES_TRI_MANUEL_LABEL" :title="FIGURE_BARRES_TRI_MANUEL_LABEL" @mousedown.prevent @click="changerBarres({ sort: 'manuel' })"><GripVertical :size="16" aria-hidden="true" /></button>
                </div>
              </div>

              <button v-if="echellePourcentDisponible" type="button" class="ed-btn ed-btn--text" data-echelle-pourcent :aria-pressed="barsSpec?.percentScale ?? false" @mousedown.prevent @click="changerBarres({ percentScale: !barsSpec?.percentScale })">{{ FIGURE_BARRES_ECHELLE_POURCENT_LABEL }}</button>

              <button v-if="barsSpec?.orientation === 'colonnes'" type="button" class="ed-btn ed-btn--text" data-etiquettes-inclinees :aria-pressed="barsSpec?.inclineLabels ?? false" @mousedown.prevent @click="changerBarres({ inclineLabels: !barsSpec?.inclineLabels })">{{ FIGURE_BARRES_ETIQUETTES_INCLINEES_LABEL }}</button>

              <div class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_BARRES_LARGEUR_LABEL }}</span>
                <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_LARGEUR_LABEL">
                  <button type="button" class="ed-btn ed-btn--text" data-largeur-barre="fine" :aria-pressed="(barsSpec?.barWidth ?? 'moyenne') === 'fine'" @mousedown.prevent @click="changerBarres({ barWidth: 'fine' })">{{ FIGURE_BARRES_LARGEUR_FINE_LABEL }}</button>
                  <button type="button" class="ed-btn ed-btn--text" data-largeur-barre="moyenne" :aria-pressed="(barsSpec?.barWidth ?? 'moyenne') === 'moyenne'" @mousedown.prevent @click="changerBarres({ barWidth: 'moyenne' })">{{ FIGURE_BARRES_LARGEUR_MOYENNE_LABEL }}</button>
                  <button type="button" class="ed-btn ed-btn--text" data-largeur-barre="large" :aria-pressed="(barsSpec?.barWidth ?? 'moyenne') === 'large'" @mousedown.prevent @click="changerBarres({ barWidth: 'large' })">{{ FIGURE_BARRES_LARGEUR_LARGE_LABEL }}</button>
                </div>
              </div>

              <div class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_BARRES_NOM_SOURCE_LABEL }}</span>
                <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_NOM_SOURCE_LABEL">
                  <button type="button" class="ed-btn ed-btn--text" data-nom-source="cellule" :aria-pressed="barsSpec?.nameSource === 'cellule'" @mousedown.prevent @click="changerBarres({ nameSource: 'cellule' })">{{ FIGURE_BARRES_SOURCE_CELLULE_LABEL }}</button>
                  <button type="button" class="ed-btn ed-btn--text" data-nom-source="territoire" :aria-pressed="barsSpec?.nameSource === 'territoire'" @mousedown.prevent @click="changerBarres({ nameSource: 'territoire' })">{{ FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL }}</button>
                </div>
              </div>

              <div class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_BARRES_COULEUR_SOURCE_LABEL }}</span>
                <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_COULEUR_SOURCE_LABEL">
                  <button type="button" class="ed-btn ed-btn--text" data-couleur-source="cellule" :aria-pressed="barsSpec?.colourSource === 'cellule'" @mousedown.prevent @click="changerBarres({ colourSource: 'cellule' })">{{ FIGURE_BARRES_SOURCE_CELLULE_LABEL }}</button>
                  <button type="button" class="ed-btn ed-btn--text" data-couleur-source="territoire" :aria-pressed="barsSpec?.colourSource === 'territoire'" @mousedown.prevent @click="changerBarres({ colourSource: 'territoire' })">{{ FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL }}</button>
                </div>
              </div>
            </div>
          </div>

          <div v-if="estFigureCourbe" class="ed-figure-section-wrap" data-section-courbe>
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('courbe')" @mousedown.prevent @click="basculerSection('courbe')">
              <ChartLine :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_COURBE_LABEL }}</span>
              <component :is="sectionOuverte('courbe') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('courbe')" class="ed-figure-section ed-figure-section--colonne" role="group" :aria-label="FIGURE_SECTION_COURBE_LABEL">
              <div class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_BARRES_NOM_SOURCE_LABEL }}</span>
                <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_NOM_SOURCE_LABEL">
                  <button type="button" class="ed-btn ed-btn--text" data-nom-source="cellule" :aria-pressed="courbeSpec?.nameSource === 'cellule'" @mousedown.prevent @click="changerCourbe({ nameSource: 'cellule' })">{{ FIGURE_BARRES_SOURCE_CELLULE_LABEL }}</button>
                  <button type="button" class="ed-btn ed-btn--text" data-nom-source="territoire" :aria-pressed="courbeSpec?.nameSource === 'territoire'" @mousedown.prevent @click="changerCourbe({ nameSource: 'territoire' })">{{ FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL }}</button>
                </div>
              </div>
              <div class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_BARRES_COULEUR_SOURCE_LABEL }}</span>
                <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_COULEUR_SOURCE_LABEL">
                  <button type="button" class="ed-btn ed-btn--text" data-couleur-source="cellule" :aria-pressed="courbeSpec?.colourSource === 'cellule'" @mousedown.prevent @click="changerCourbe({ colourSource: 'cellule' })">{{ FIGURE_BARRES_SOURCE_CELLULE_LABEL }}</button>
                  <button type="button" class="ed-btn ed-btn--text" data-couleur-source="territoire" :aria-pressed="courbeSpec?.colourSource === 'territoire'" @mousedown.prevent @click="changerCourbe({ colourSource: 'territoire' })">{{ FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL }}</button>
                </div>
              </div>
              <button type="button" class="ed-btn ed-btn--text" data-etiquettes-inclinees :aria-pressed="courbeSpec?.inclineLabels ?? false" @mousedown.prevent @click="changerCourbe({ inclineLabels: !courbeSpec?.inclineLabels })">{{ FIGURE_BARRES_ETIQUETTES_INCLINEES_LABEL }}</button>
            </div>
          </div>

          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('afficher')" @mousedown.prevent @click="basculerSection('afficher')">
              <Eye :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_AFFICHER_LABEL }}</span>
              <component :is="sectionOuverte('afficher') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('afficher')" class="ed-figure-section" role="group" :aria-label="FIGURE_SECTION_AFFICHER_LABEL">
              <button type="button" class="ed-btn ed-btn--text" data-afficher="title" :aria-pressed="figureDisplay.title" @mousedown.prevent @click="emit('setFigureDisplay', 'title', !figureDisplay.title)">{{ FIGURE_ELEMENT_TITRE_LABEL }}</button>
              <button type="button" class="ed-btn ed-btn--text" data-afficher="subtitle" :aria-pressed="figureDisplay.subtitle" @mousedown.prevent @click="emit('setFigureDisplay', 'subtitle', !figureDisplay.subtitle)">{{ FIGURE_ELEMENT_SOUS_TITRE_LABEL }}</button>
              <button type="button" class="ed-btn ed-btn--text" data-afficher="axisTitles" :aria-pressed="figureDisplay.axisTitles" @mousedown.prevent @click="emit('setFigureDisplay', 'axisTitles', !figureDisplay.axisTitles)">{{ FIGURE_AFFICHER_TITRES_AXES_LABEL }}</button>
              <button type="button" class="ed-btn ed-btn--text" data-afficher="legend" :aria-pressed="figureDisplay.legend" @mousedown.prevent @click="emit('setFigureDisplay', 'legend', !figureDisplay.legend)">{{ FIGURE_LEGENDE_LABEL }}</button>
              <button type="button" class="ed-btn ed-btn--text" data-afficher="sources" :aria-pressed="figureDisplay.sources" @mousedown.prevent @click="emit('setFigureDisplay', 'sources', !figureDisplay.sources)">{{ SOURCES_LABEL }}</button>
            </div>
          </div>

          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('mise-en-page')" @mousedown.prevent @click="basculerSection('mise-en-page')">
              <LayoutGrid :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_MISE_EN_PAGE_LABEL }}</span>
              <component :is="sectionOuverte('mise-en-page') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('mise-en-page')" class="ed-figure-section" role="group" :aria-label="FIGURE_SECTION_MISE_EN_PAGE_LABEL">
              <div class="ed-group" aria-label="Largeur">
                <span class="ed-panel__label">Largeur</span>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="(figureAttrs?.width ?? 'full') === 'full'" title="Pleine largeur" aria-label="Pleine largeur" @mousedown.prevent @click="emit('setFigureAttr','width','full')">100%</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.width === 'two-thirds'" title="Deux tiers" aria-label="Deux tiers" @mousedown.prevent @click="emit('setFigureAttr','width','two-thirds')">2/3</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.width === 'half'" title="Moitié" aria-label="Moitié" @mousedown.prevent @click="emit('setFigureAttr','width','half')">1/2</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.width === 'third'" title="Tiers" aria-label="Tiers" @mousedown.prevent @click="emit('setFigureAttr','width','third')">1/3</button>
              </div>
              <div class="ed-group" aria-label="Alignement">
                <span class="ed-panel__label">Alignement</span>
                <button type="button" class="ed-btn" :aria-pressed="(figureAttrs?.align ?? 'left') === 'left'" title="Aligner à gauche" aria-label="Aligner la figure à gauche" @mousedown.prevent @click="emit('setFigureAttr','align','left')"><AlignLeft :size="16" /></button>
                <button type="button" class="ed-btn" :aria-pressed="figureAttrs?.align === 'center'" title="Centrer" aria-label="Centrer la figure" @mousedown.prevent @click="emit('setFigureAttr','align','center')"><AlignCenter :size="16" /></button>
                <button type="button" class="ed-btn" :aria-pressed="figureAttrs?.align === 'right'" title="Aligner à droite" aria-label="Aligner la figure à droite" @mousedown.prevent @click="emit('setFigureAttr','align','right')"><AlignRight :size="16" /></button>
              </div>
              <div class="ed-group" aria-label="Hauteur">
                <span class="ed-panel__label">Hauteur</span>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.height === 'compact'" title="Compacte" aria-label="Hauteur compacte" @mousedown.prevent @click="emit('setFigureAttr','height','compact')">Compacte</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="(figureAttrs?.height ?? 'normal') === 'normal'" title="Normale" aria-label="Hauteur normale" @mousedown.prevent @click="emit('setFigureAttr','height','normal')">Normale</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="figureAttrs?.height === 'tall'" title="Haute" aria-label="Hauteur haute" @mousedown.prevent @click="emit('setFigureAttr','height','tall')">Haute</button>
              </div>
            </div>
          </div>

          <div class="ed-figure-section-wrap">
            <button type="button" class="ed-btn ed-btn--text ed-btn--section" :aria-expanded="sectionOuverte('couleurs')" @mousedown.prevent @click="basculerSection('couleurs')">
              <Palette :size="14" />
              <span class="ed-section-name">{{ FIGURE_SECTION_COULEURS_LABEL }}</span>
              <component :is="sectionOuverte('couleurs') ? ChevronDown : ChevronRight" class="ed-section-chevron" :size="14" aria-hidden="true" />
            </button>
            <div v-if="sectionOuverte('couleurs')" class="ed-figure-section" role="group" :aria-label="FIGURE_SECTION_COULEURS_LABEL">
              <div v-if="!figureColourCell && !estFigureToile" class="ed-group" aria-label="Couleur">
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="ouvert === 'figureColor'" :aria-label="FIGURE_COULEUR_REPERE_LABEL" data-popover @mousedown.prevent @click="toggle('figureColor')">{{ FIGURE_COULEUR_REPERE_LABEL }} <span class="ed-swatch ed-swatch--inline" :style="{ background: (figureMarkColor as string) || 'var(--cahier-theme-strong)' }"></span></button>
              </div>

              <!-- Panneaux de couleur DANS la section (#1369) : jamais flottants au pied
                   de la boîte, où le défilement propre les cachait sous le pli. -->
              <PanneauAncre :ouvert="isFigure && ouvert === 'figureColor'" :ancre="declencheur" @fermer="ouvert = ''">
              <div v-if="isFigure && ouvert === 'figureColor'" class="ed-panel ed-panel--colors" role="group" :aria-label="FIGURE_COULEUR_REPERE_LABEL">
                <PresetsCouleur :selection="figureMarkColor" @choisir="(hex) => pick(() => emit('setFigureMarkColor', hex))" />
                <div class="ed-panel__actions">
                  <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setFigureMarkColor', null))">Par défaut</button>
                  <label class="ed-custom-color">Personnalisée… <input type="color" :value="typeof figureMarkColor === 'string' && figureMarkColor.startsWith('#') ? figureMarkColor : '#57726f'" @change="emit('setFigureMarkColor', ($event.target as HTMLInputElement).value)" /></label>
                </div>
              </div>
              </PanneauAncre>

              <div v-if="figureColourCell || estFigureToile" class="ed-scale" aria-label="Échelle de couleur">
                <div class="ed-field">
                  <span class="ed-panel__label">{{ FIGURE_TEINTES_LABEL }}</span>
                  <button type="button" class="ed-scale__barre" data-popover :aria-expanded="ouvert === 'figureScale'" :aria-label="FIGURE_TEINTES_LABEL" @mousedown.prevent @click="toggle('figureScale')">
                    <EchelleCouleurBar :colors="barreCouleurs" :mode="echelle.mode" compact />
                  </button>
                </div>

                <PanneauAncre :ouvert="isFigure && ouvert === 'figureScale'" :ancre="declencheur" @fermer="ouvert = ''" large>
                <div v-if="isFigure && ouvert === 'figureScale'" class="ed-panel ed-panel--colors ed-panel--echelle" role="group" :aria-label="FIGURE_TEINTES_PANEL_LABEL">
                  <template v-if="!categoriel">
                    <div class="ed-segmented" role="group" :aria-label="FIGURE_TEINTES_LABEL">
                      <button type="button" class="ed-btn ed-btn--text" data-echelle-kind="sequentielle" :aria-pressed="echelleKind === 'sequentielle'" @mousedown.prevent @click="changerKind('sequentielle')">{{ FIGURE_ECHELLE_SEQUENTIELLE_LABEL }}</button>
                      <button type="button" class="ed-btn ed-btn--text" data-echelle-kind="divergente" :aria-pressed="echelleKind === 'divergente'" @mousedown.prevent @click="changerKind('divergente')">{{ FIGURE_ECHELLE_DIVERGENTE_LABEL }}</button>
                    </div>
                    <div class="ed-arrets">
                      <div v-for="(teinte, index) in teintesPerso" :key="index" class="ed-arret">
                        <div class="ed-arret__rang">
                          <button
                            type="button"
                            class="ed-btn ed-btn--text ed-arret__stop"
                            :data-arret="index"
                            :aria-expanded="arretOuvert === index"
                            :title="`${libelleTeinte(index)} — ${teinte}`"
                            :aria-label="`${libelleTeinte(index)} — ${teinte}`"
                            @mousedown.prevent
                            @click="basculerArret(index)"
                          >
                            {{ libelleTeinte(index) }} <span class="ed-swatch ed-swatch--inline" :style="{ background: teinte }"></span>
                          </button>
                          <button
                            v-if="!echelleDivergente && index > 0 && index < teintesPerso.length - 1"
                            type="button"
                            class="ed-btn ed-btn--text ed-arret__retirer"
                            :data-retirer-arret="index"
                            :aria-label="`${FIGURE_RETIRER_ARRET_LABEL} : ${libelleTeinte(index)}`"
                            :title="FIGURE_RETIRER_ARRET_LABEL"
                            @mousedown.prevent
                            @click="retirerArret(index)"
                          >×</button>
                        </div>
                        <div v-if="arretOuvert === index" class="ed-atomes" role="group" :aria-label="libelleTeinte(index)">
                          <PresetsCouleur :selection="teinte" @choisir="(hex) => setTeinte(index, hex)" />
                          <div class="ed-atomes__personnalise-rang">
                            <label class="ed-custom-color ed-atomes__personnalise" :title="FIGURE_PERSONNALISE_LABEL">{{ FIGURE_PERSONNALISE_LABEL }}<input type="color" :value="teinteHex(teinte, '#f2efe9')" @change="setTeinte(index, ($event.target as HTMLInputElement).value)" /></label>
                          </div>
                        </div>
                      </div>
                    </div>
                    <button
                      v-if="!echelleDivergente"
                      type="button"
                      class="ed-btn ed-arret__ajouter"
                      data-ajouter-arret
                      :disabled="teintesPerso.length >= MAX_ARRETS_SEQUENTIELLE"
                      :title="teintesPerso.length >= MAX_ARRETS_SEQUENTIELLE ? FIGURE_ARRETS_MAX_LABEL : undefined"
                      @mousedown.prevent
                      @click="ajouterArret"
                    ><Plus :size="16" aria-hidden="true" />{{ FIGURE_AJOUTER_ARRET_LABEL }}</button>
                  </template>
                  <template v-else>
                    <div class="ed-presets ed-presets--strips">
                      <button
                        v-for="palette in PRESETS_PALETTES_CATEGORIELLES"
                        :key="palette.id"
                        type="button"
                        class="ed-preset ed-preset--strip"
                        :data-palette-categorielle="palette.id"
                        :title="`${palette.label} — ${palette.colors.join(' ')}`"
                        :aria-label="palette.label"
                        :aria-pressed="paletteSelectionnee(palette)"
                        @mousedown.prevent
                        @click="choisirPalette(palette.id)"
                      >
                        <EchelleCouleurBar :colors="palette.colors" compact />
                      </button>
                    </div>
                    <button
                      type="button"
                      class="ed-preset ed-preset--custom"
                      @mousedown.prevent
                      @click="ouvrirPersonnaliseCategoriel()"
                    >{{ FIGURE_PERSONNALISE_LABEL }}</button>
                  </template>
                </div>
                </PanneauAncre>

                <template v-if="!categoriel">
                  <div class="ed-field">
                    <div class="ed-classes__rang">
                      <span class="ed-panel__label">{{ FIGURE_CLASSES_NOMBRE_LABEL }}</span>
                      <button
                        type="button"
                        class="ed-btn ed-btn--text ed-classes__bouton"
                        data-classes-bouton data-popover
                        :aria-haspopup="true"
                        :aria-expanded="ouvert === 'figureClasses'"
                        :aria-label="FIGURE_CLASSES_NOMBRE_LABEL"
                        :title="FIGURE_CLASSES_NOMBRE_LABEL"
                        @mousedown.prevent
                        @click="basculer('figureClasses')"
                      >
                        {{ echelle.mode === 'continu' ? FIGURE_CLASSES_INFINI_LABEL : echelle.classes }}
                        <component :is="ouvert === 'figureClasses' ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />
                      </button>
                    </div>
                    <PanneauAncre :ouvert="ouvert === 'figureClasses'" :ancre="declencheur" @fermer="ouvert = ''">
                    <div v-if="ouvert === 'figureClasses'" class="ed-panel ed-panel--classes" role="group" :aria-label="FIGURE_CLASSES_NOMBRE_LABEL">
                      <div class="ed-size-grid">
                        <button v-for="n in CLASSES_ECHELLE" :key="n" type="button" class="ed-btn ed-btn--text" :data-classes-option="n" :aria-pressed="echelle.mode === 'classes' && echelle.classes === n" :aria-label="`${FIGURE_CLASSES_NOMBRE_LABEL} : ${n}`" @mousedown.prevent @click="pick(() => choisirClasses(n))">{{ n }}</button>
                        <button type="button" class="ed-btn ed-btn--text" data-classes-option="infini" :aria-pressed="echelle.mode === 'continu'" :aria-label="FIGURE_CLASSES_INFINI_LABEL" :title="FIGURE_CLASSES_INFINI_LABEL" @mousedown.prevent @click="pick(() => choisirMode('continu'))">{{ FIGURE_CLASSES_INFINI_LABEL }}</button>
                      </div>
                    </div>
                    </PanneauAncre>
                  </div>
                  <div v-if="echelleDivergente" class="ed-field">
                    <button type="button" class="ed-btn ed-btn--text ed-reglages" :aria-expanded="reglagesOuverts" @mousedown.prevent @click="reglagesOuverts = !reglagesOuverts">
                      <component :is="reglagesOuverts ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />
                      {{ FIGURE_REGLAGES_AVANCES_LABEL }}
                    </button>
                    <template v-if="reglagesOuverts">
                      <span class="ed-panel__label">{{ FIGURE_MILIEU_LABEL }}</span>
                      <div class="ed-segmented ed-segmented--three">
                        <button type="button" class="ed-btn ed-btn--text" :aria-pressed="centre.kind === 'milieu'" @mousedown.prevent @click="choisirCentre('milieu')">{{ FIGURE_MILIEU_ETENDUE_LABEL }}</button>
                        <button type="button" class="ed-btn ed-btn--text" :aria-pressed="centre.kind === 'zero'" @mousedown.prevent @click="choisirCentre('zero')">{{ FIGURE_MILIEU_ZERO_LABEL }}</button>
                        <button type="button" class="ed-btn ed-btn--text" :aria-pressed="centre.kind === 'value'" @mousedown.prevent @click="choisirCentre('value', valeurCentre)">{{ FIGURE_MILIEU_VALEUR_LABEL }}</button>
                      </div>
                      <label v-if="centre.kind === 'value'" class="ed-field">
                        <span class="ed-panel__label">{{ FIGURE_VALEUR_SEUIL_LABEL }}</span>
                        <input class="ed-field__input" type="number" step="any" :value="valeurCentre" @change="onCentreValeur" />
                      </label>
                    </template>
                  </div>
                </template>

                <div v-else-if="(figureCategories?.length ?? 0) > 0" class="ed-field">
                  <span class="ed-panel__label">{{ FIGURE_CATEGORIES_LABEL }}</span>
                  <div class="ed-group ed-group--categories" :aria-label="FIGURE_CATEGORIES_LABEL">
                    <button v-for="cat in figureCategories" :key="cat.key" type="button" class="ed-btn ed-btn--text ed-btn--category" data-popover :title="`${cat.label} — ${cat.color}`" :aria-label="`${cat.label} — ${cat.color}`" :aria-pressed="ouvert === 'figureCategory' && categorieOuverte === cat.key" @mousedown.prevent @click="categorieOuverte = cat.key; toggle('figureCategory')">
                      <span class="ed-swatch ed-swatch--inline" :style="{ background: cat.color }"></span>
                      <span>{{ cat.label }}</span>
                    </button>
                  </div>
                  <PanneauAncre large compact :ouvert="Boolean(isFigure && ouvert === 'figureCategory' && categorieOuverte)" :ancre="declencheur" @fermer="ouvert = ''">
                  <div v-if="isFigure && ouvert === 'figureCategory' && categorieOuverte" class="ed-panel ed-panel--colors ed-panel--compact" role="group" :aria-label="FIGURE_COULEUR_CATEGORIE_LABEL">
                    <PresetsCouleur :selection="couleurCategorieOuverte" @choisir="(hex) => pick(() => emit('setFigureCategoryColor', categorieOuverte as string, hex))" />
                    <div class="ed-panel__actions">
                      <button type="button" class="ed-btn ed-btn--text" @mousedown.prevent @click="pick(() => emit('setFigureCategoryColor', categorieOuverte as string, null))">Par défaut</button>
                      <label class="ed-custom-color">Personnalisée… <input type="color" @change="emit('setFigureCategoryColor', categorieOuverte as string, ($event.target as HTMLInputElement).value)" /></label>
                    </div>
                  </div>
                  </PanneauAncre>
                </div>
              </div>
            </div>
          </div>

          <!-- Le repère partagé vit au même endroit pour tous les types de Figure (#1369). -->
          <div class="ed-figure-section-wrap" data-section-repere>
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

<style scoped>
/* One column that may shrink below its content: a long data name is truncated, never widens the toolbox. */
.ed-toolbar { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px; background: var(--editorial-paper, var(--paper, #fff)); border: 1px solid var(--editorial-page-border-color, #ddd); box-sizing: border-box; width: 100%; min-width: 0; color: var(--editorial-ink, var(--ink, #1b1b1b)); }
.ed-toolbar__main, .ed-toolbar__context { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.ed-toolbar__context { border-top: 1px solid var(--editorial-page-border-color, #ddd); padding-top: 8px; }
.ed-toolbar__context--figure { flex-direction: column; align-items: stretch; }
.ed-figure-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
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
.ed-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.ed-group__label { display: inline-flex; align-items: center; color: var(--editorial-muted, var(--muted, #666)); padding: 0 2px; }
.ed-btn { min-height: 32px; min-width: 32px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 1px solid transparent; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; position: relative; }
.ed-btn:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 6%, transparent); }
.ed-btn[aria-pressed="true"] { background: color-mix(in srgb, var(--accent-primary, #b3261e) 12%, transparent); border-color: color-mix(in srgb, var(--accent-primary, #b3261e) 30%, transparent); }
.ed-btn:disabled { opacity: 0.45; cursor: default; }
.ed-btn--text { min-width: auto; padding: 0 8px; }
.ed-btn--danger { color: var(--red, #b3261e); }
.ed-btn--color { flex-direction: column; gap: 2px; padding-top: 4px; padding-bottom: 3px; }
.ed-color-bar { width: 16px; height: 3px; border-radius: 1px; display: block; }
.ed-font__select { min-height: 32px; max-width: 160px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-font__select option { font-size: 14px; }
.ed-panel { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0 0; border-top: 1px solid color-mix(in srgb, var(--editorial-page-border-color, #ddd) 60%, transparent); }
/* Panneau ouvert depuis le flux principal : sa propre rangée, sous son bouton (#1400 r5). */
.ed-toolbar__main > .ed-panel { flex: 1 1 100%; }
/* Tailles du texte : grille fixe 5 colonnes = deux rangées, à la largeur du panneau (#1400 r5, r7). */
.ed-size-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; width: 100%; }
.ed-size-grid .ed-btn { min-width: 0; padding: 0 2px; font-size: 11px; line-height: 1.2; }
.ed-panel__label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-panel--colors { align-items: flex-start; }
.ed-color-group { display: grid; gap: 4px; min-width: 120px; }
.ed-color-group__label { font-size: 11px; color: var(--editorial-muted, var(--muted, #666)); }
.ed-panel__actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ed-pop__row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.ed-pop__row--wrap { flex-wrap: wrap; }
.ed-pop__row input[type="number"] { width: 56px; }
.ed-swatch { width: 22px; height: 22px; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; cursor: pointer; background: transparent; }
.ed-custom-color { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.ed-custom-color input[type="color"] { width: 28px; height: 28px; padding: 0; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; }
.ed-scale { display: grid; gap: 8px; min-width: 0; width: 100%; }
.ed-scale__barre { display: block; width: 100%; padding: 4px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; cursor: pointer; }
.ed-scale__barre:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 5%, transparent); }
.ed-presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; width: 100%; }
.ed-preset { display: grid; gap: 3px; padding: 4px 6px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 12px; text-align: left; cursor: pointer; min-width: 0; }
.ed-preset[aria-pressed="true"] { border-color: var(--accent-primary, #b3261e); outline: 1px solid var(--accent-primary, #b3261e); }
.ed-preset:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 5%, transparent); }
.ed-preset__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-preset--custom { flex: 1 1 100%; width: 100%; min-width: 0; }
.ed-reglages { justify-self: start; gap: 4px; }
.ed-figure-row-wrap { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px; min-width: 0; }
.ed-figure-row-wrap > .ed-figure-row { min-width: 0; }
.ed-figure-row__retirer { padding: 2px 6px; border: 0; background: transparent; color: var(--editorial-muted, var(--muted, #666)); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.ed-figure-row__retirer:hover { color: var(--red, #b3261e); text-decoration: underline; }
.ed-field { display: grid; gap: 4px; min-width: 0; }
.ed-segmented { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; min-width: 0; }
.ed-segmented .ed-btn { min-width: 0; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
/* La section Barres : une colonne, chaque champ dans les 210 px de la boîte. */
.ed-figure-section--colonne { flex-direction: column; align-items: stretch; flex-wrap: nowrap; gap: 8px; }
.ed-btn--bloc { justify-content: flex-start; width: 100%; box-sizing: border-box; }
.ed-repere { display: grid; gap: 8px; min-width: 0; padding-inline-start: 0; }
.ed-segmented--three { grid-auto-columns: auto; }
.ed-segmented--three .ed-btn { padding: 0 2px; font-size: 11px; letter-spacing: -0.01em; }
.ed-field__input { width: 64px; min-height: 32px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-field__input--fluide { width: 100%; max-width: 100%; }
.ed-scale__colors { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; }
.ed-scale__colors .ed-custom-color { display: grid; gap: 2px; justify-items: start; font-size: 12px; color: var(--editorial-muted, var(--muted, #666)); }
/* Chaîne d'arrêts (#1391) : rangées d'arrêts, grille d'atomes dépliée sous la rangée. */
.ed-arrets { display: grid; gap: 4px; width: 100%; min-width: 0; }
.ed-arret { display: grid; gap: 4px; min-width: 0; }
.ed-arret__rang { display: flex; align-items: center; gap: 4px; }
.ed-arret__stop { justify-content: flex-start; }
.ed-arret__stop[aria-expanded="true"] { background: color-mix(in srgb, var(--accent-primary, #b3261e) 12%, transparent); border-color: color-mix(in srgb, var(--accent-primary, #b3261e) 30%, transparent); }
.ed-arret__retirer { color: var(--editorial-muted, var(--muted, #666)); }
/* Rangée pleine largeur sous Fin (#1391 retour) : même poids visuel que les
   autres boutons de la boîte, jamais un simple lien texte. */
.ed-arret__ajouter { width: 100%; justify-content: flex-start; gap: 6px; border: 1px solid var(--editorial-page-border-color, #ddd); margin-top: 2px; }
.ed-classes__rang { display: flex; align-items: center; gap: 8px; }
.ed-classes__bouton { border: 1px solid var(--editorial-page-border-color, #ddd); min-width: 52px; justify-content: space-between; }
.ed-panel--classes { width: 100%; }
/* Dans la surimpression ancrée, le panneau perd sa bordure de séparation en flux. */
.panneau-ancre .ed-panel { border-top: 0; padding: 0; }
/* Éditeur d'arrêt en flux (#1391, grille unique #1458) : pleine largeur du
   panneau, aucun nom visible — la grille plate partagée (atomes + presets
   dédoublonnés) au-dessus de la tuile libre, libellés portés par les
   infobulles et aria-label des pastilles. Rien ne dépasse la boîte. */
.ed-atomes { display: grid; gap: 6px; width: 100%; min-width: 0; box-sizing: border-box; padding: 6px; border: 1px solid var(--editorial-page-border-color, #ddd); }
.ed-atomes__personnalise-rang { display: flex; justify-content: flex-end; padding-top: 2px; }
.ed-atomes__personnalise { font-size: 11px; }
.ed-atomes__personnalise input[type="color"] { width: 24px; height: 24px; }
/* Panneau de catégorie resserré (#1452 revue) : modificateur seul, les autres panneaux gardent leur densité. */
.ed-panel--compact { gap: 4px; }
.ed-panel--compact .ed-panel__actions { gap: 4px; }
.ed-panel--compact .ed-custom-color input[type="color"] { width: 22px; height: 22px; }
.ed-presets--strips { grid-template-columns: minmax(0, 1fr); }
.ed-preset--strip { padding: 6px; }
@media (max-width: 760px) {
  .ed-toolbar { border-left: 0; border-right: 0; border-bottom: 0; display: flex; flex-wrap: nowrap; align-items: flex-start; gap: 8px; overflow-x: auto; overflow-y: auto; -webkit-overflow-scrolling: touch; max-height: 60vh; }
  .ed-toolbar__main, .ed-toolbar__context { flex-wrap: nowrap; flex: 0 0 auto; }
  .ed-panel { flex: 0 0 auto; border-top: 0; border-left: 1px solid color-mix(in srgb, var(--editorial-page-border-color, #ddd) 60%, transparent); padding: 0 0 0 8px; max-width: 320px; }
  .ed-toolbar__main > .ed-panel { flex: 0 0 auto; }
  .ed-group { flex-wrap: nowrap; flex: 0 0 auto; }
  .ed-btn { min-height: 44px; min-width: 44px; }
  .ed-scale { width: 100%; }
}
</style>
