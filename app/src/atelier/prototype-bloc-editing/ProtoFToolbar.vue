<script setup lang="ts">
/**
 * PROTOTYPE — jetable. Barre d'outils F conforme DESIGN.md : barre groupée,
 * icônes + tooltip + état pressé, cibles 44 px. AUCUN popover : couleurs
 * (texte, surlignage, remplissage de cellule, bordure) + insertion tableau
 * = sections INLINE dans la boîte d'outils, en flux, sous la ligne d'icônes
 * (téléphone : dans la barre du bas, au-dessus de la ligne d'icônes).
 * Une seule section ouverte à la fois ; icône en état pressé ; Échap ferme ;
 * re-cliquer ferme ; choisir une couleur ferme. Sélection (cellule incluse)
 * préservée. Présets = tokens Cahier ; « Aucune » ; « Personnalisée… ».
 */
import { computed, ref } from 'vue'
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, AlignJustify, List, ListOrdered,
  Undo2, Redo2, Image as ImageIcon, ChartScatter, Table as TableIcon, Highlighter, Baseline, PaintBucket, Square,
  Rows3, Columns3, Combine, Split, Trash2, Minus, Plus,
} from 'lucide-vue-next'
import type { Editor } from '@tiptap/core'

import { PALETTE_COULEURS, PALETTE_SURLIGNEUR } from './modeleF'

export interface EtatBarreF {
  bold: boolean; italic: boolean; underline: boolean; h2: boolean; h3: boolean; bulletList: boolean; orderedList: boolean
  align: string; color: string; fontSize: string; highlight: string; inTable: boolean; figureSelectionnee: boolean; imageSelectionnee: boolean; imageWidth: string
  cell: { background: string; borderColor: string; borderTop: boolean; borderRight: boolean; borderBottom: boolean; borderLeft: boolean; borderWidth: number; padding: string; verticalAlign: string }
  undo: boolean; redo: boolean; dansTableauC: boolean
}

const props = defineProps<{ editor: Editor | null; etat: EtatBarreF }>()
const emit = defineEmits<{
  style: [s: string]; bold: []; italic: []; underline: []; bullet: []; ordered: []
  color: [c: string]; uncolor: []; size: [s: string]; unsize: []; align: [a: string]
  highlight: [c: string]; unhighlight: []; figure: []; image: []; table: [rows: number, cols: number]
  undo: []; redo: []
  addRowBefore: []; addRowAfter: []; deleteRow: []; addColumnBefore: []; addColumnAfter: []; deleteColumn: []
  mergeCells: []; splitCell: []; scinderColonnes: []; scinderLignes: []; deleteTable: []; setCell: [name: string, value: unknown]
  figureLargeur: [l: string]; figureDelete: []; imageWidth: [w: string]; imageAlt: [a: string]; imageDelete: []
}>()

/** Une seule section inline ouverte à la fois. */
const ouvert = ref('')
function basculer(which: string): void { ouvert.value = ouvert.value === which ? '' : which }
function choisir(event: string, ...payload: unknown[]): void { ouvert.value = ''; (emit as (e: string, ...a: unknown[]) => void)(event, ...payload) }

/* ---- taille : la boîte affiche TOUJOURS la taille effective ---- */
const tailleAffichee = computed(() => {
  const v = props.etat.fontSize || ''
  const n = parseFloat(v.replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : ''
})
function appliquerTaille(raw: string): void {
  const n = parseFloat(raw.replace(/[^0-9.]/g, ''))
  if (!Number.isFinite(n) || n <= 0) { emit('unsize'); return }
  emit('size', `${Math.round(n * 100) / 100}${raw.includes('px') ? 'px' : 'pt'}`)
}
function stepSize(dir: number): void {
  const cur = parseFloat((props.etat.fontSize || '').replace(/[^0-9.]/g, '')) || 12
  const unit = (props.etat.fontSize || '').includes('px') ? 'px' : 'pt'
  emit('size', `${Math.max(1, Math.round((cur + dir) * 100) / 100)}${unit}`)
}

/* ---- table picker ---- */
const tr = ref(2); const tc = ref(2)
</script>

<template>
  <div class="proto-f__barre" role="toolbar" aria-label="Mise en forme" @mousedown.stop.prevent @keydown.escape="ouvert = ''">
    <!-- round 4 : pas de liste Paragraphe/Titre 2/Titre 3 ; titres via saisie Markdown ## / ### -->
    <div class="proto-f__groupe proto-f__taille">
      <button type="button" class="proto-e-act" title="Réduire la taille" aria-label="Réduire la taille" @click="stepSize(-1)"><Minus :size="13" aria-hidden="true" /></button>
      <input class="proto-f__taille-input" type="text" inputmode="numeric" aria-label="Taille" title="Taille effective (pt ou px ; vide si sélection mixte)"
        :value="tailleAffichee" @change="appliquerTaille(($event.target as HTMLInputElement).value)" @keydown.enter.prevent="appliquerTaille(($event.target as HTMLInputElement).value)" />
      <button type="button" class="proto-e-act" title="Agrandir la taille" aria-label="Agrandir la taille" @click="stepSize(+1)"><Plus :size="13" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" :aria-pressed="etat.bold" title="Gras" aria-label="Gras" @click="emit('bold')"><Bold :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.italic" title="Italique" aria-label="Italique" @click="emit('italic')"><Italic :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.underline" title="Souligner" aria-label="Souligner" @click="emit('underline')"><Underline :size="15" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe proto-f__colours">
      <button type="button" class="proto-e-act" title="Couleur du texte" aria-label="Couleur du texte" :aria-pressed="ouvert === 'color'" :aria-expanded="ouvert === 'color'" @click="basculer('color')">
        <span class="proto-f__ic-couleur"><Baseline :size="15" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.color || 'currentColor' }" /></span>
      </button>
      <div v-if="ouvert === 'color'" class="proto-f__inline-section" role="group" aria-label="Couleur du texte">
        <div class="proto-f__swatches"><button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="choisir('color', c.value)" /></div>
        <button type="button" class="proto-e-act" @click="choisir('uncolor')">Aucune</button>
        <label class="proto-e-act">Personnalisée… <input type="color" aria-label="Personnalisée" @input="choisir('color', ($event.target as HTMLInputElement).value)" /></label>
      </div>
      <button type="button" class="proto-e-act" title="Surlignage" aria-label="Surlignage" :aria-pressed="ouvert === 'highlight'" :aria-expanded="ouvert === 'highlight'" @click="basculer('highlight')">
        <span class="proto-f__ic-couleur"><Highlighter :size="15" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.highlight || 'transparent' }" /></span>
      </button>
      <div v-if="ouvert === 'highlight'" class="proto-f__inline-section" role="group" aria-label="Surlignage">
        <div class="proto-f__swatches"><button v-for="c in PALETTE_SURLIGNEUR" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="choisir('highlight', c.value)" /></div>
        <button type="button" class="proto-e-act" @click="choisir('unhighlight')">Aucune</button>
        <label class="proto-e-act">Personnalisée… <input type="color" aria-label="Personnalisée" @input="choisir('highlight', ($event.target as HTMLInputElement).value)" /></label>
      </div>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" :aria-pressed="etat.align === 'left'" title="Aligner à gauche" aria-label="Aligner à gauche" @click="emit('align', 'left')"><AlignLeft :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.align === 'center'" title="Centrer" aria-label="Centrer" @click="emit('align', 'center')"><AlignCenter :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.align === 'right'" title="Aligner à droite" aria-label="Aligner à droite" @click="emit('align', 'right')"><AlignRight :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.align === 'justify'" title="Justifier" aria-label="Justifier" @click="emit('align', 'justify')"><AlignJustify :size="15" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" :aria-pressed="etat.bulletList" title="Liste à puces" aria-label="Liste à puces" @click="emit('bullet')"><List :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.orderedList" title="Liste numérotée" aria-label="Liste numérotée" @click="emit('ordered')"><ListOrdered :size="15" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" title="Insérer une image" aria-label="Insérer une image" @click="emit('image')"><ImageIcon :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" title="Insérer une figure" aria-label="Insérer une figure" @click="emit('figure')"><ChartScatter :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :disabled="etat.dansTableauC" title="Insérer un tableau" aria-label="Insérer un tableau" :aria-pressed="ouvert === 'table'" :aria-expanded="ouvert === 'table'" @click="basculer('table')"><TableIcon :size="15" aria-hidden="true" /></button>
      <div v-if="ouvert === 'table'" class="proto-f__inline-section" role="group" aria-label="Insérer un tableau">
        <div class="proto-f__menu-titre">Lignes × colonnes</div>
        <div class="proto-f__picker-row"><input type="number" min="1" max="10" v-model.number="tr" aria-label="Lignes" /> × <input type="number" min="1" max="10" v-model.number="tc" aria-label="Colonnes" /></div>
        <button type="button" class="proto-e-act" @click="choisir('table', tr, tc)">Insérer</button>
      </div>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" :disabled="!etat.undo" title="Annuler (Ctrl+Z)" aria-label="Annuler" @click="emit('undo')"><Undo2 :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :disabled="!etat.redo" title="Rétablir (Ctrl+Maj+Z)" aria-label="Rétablir" @click="emit('redo')"><Redo2 :size="15" aria-hidden="true" /></button>
    </div>
  </div>

  <div v-if="etat.figureSelectionnee" class="proto-f__contextuelle" role="toolbar" aria-label="Figure" @mousedown.stop.prevent>
    <span class="proto-f__ctx-titre">Figure</span>
    <label>Largeur
      <select class="proto-f__select" aria-label="Largeur" @change="emit('figureLargeur', ($event.target as HTMLSelectElement).value)">
        <option value="pleine">pleine</option><option value="moitie">½</option><option value="tiers">⅓</option>
      </select>
    </label>
    <button type="button" class="proto-e-act proto-e-act--danger" title="Supprimer la figure" aria-label="Supprimer la figure" @click="emit('figureDelete')"><Trash2 :size="13" aria-hidden="true" /></button>
  </div>

  <div v-if="etat.imageSelectionnee" class="proto-f__contextuelle" role="toolbar" aria-label="Image" @mousedown.stop.prevent>
    <span class="proto-f__ctx-titre">Image</span>
    <label>Largeur
      <select class="proto-f__select" aria-label="Largeur" :value="etat.imageWidth" @change="emit('imageWidth', ($event.target as HTMLSelectElement).value)">
        <option value="100%">pleine</option><option value="50%">½</option><option value="33%">⅓</option>
      </select>
    </label>
    <label>Texte alternatif <input class="proto-f__select" type="text" aria-label="Texte alternatif" required @change="emit('imageAlt', ($event.target as HTMLInputElement).value)" /></label>
    <button type="button" class="proto-e-act proto-e-act--danger" title="Supprimer l'image" aria-label="Supprimer l'image" @click="emit('imageDelete')"><Trash2 :size="13" aria-hidden="true" /></button>
  </div>

  <div v-if="etat.inTable" class="proto-f__contextuelle proto-f__tableau" role="toolbar" aria-label="Tableau" @mousedown.stop.prevent>
    <span class="proto-f__ctx-titre">Tableau</span>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" title="Ajouter une ligne avant" aria-label="Ajouter une ligne avant" @click="emit('addRowBefore')"><Rows3 :size="13" aria-hidden="true" />↑</button>
      <button type="button" class="proto-e-act" title="Ajouter une ligne après" aria-label="Ajouter une ligne après" @click="emit('addRowAfter')"><Rows3 :size="13" aria-hidden="true" />↓</button>
      <button type="button" class="proto-e-act" title="Supprimer la ligne" aria-label="Supprimer la ligne" @click="emit('deleteRow')"><Trash2 :size="13" aria-hidden="true" /><Rows3 :size="11" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" title="Ajouter une colonne avant" aria-label="Ajouter une colonne avant" @click="emit('addColumnBefore')"><Columns3 :size="13" aria-hidden="true" />←</button>
      <button type="button" class="proto-e-act" title="Ajouter une colonne après" aria-label="Ajouter une colonne après" @click="emit('addColumnAfter')"><Columns3 :size="13" aria-hidden="true" />→</button>
      <button type="button" class="proto-e-act" title="Supprimer la colonne" aria-label="Supprimer la colonne" @click="emit('deleteColumn')"><Trash2 :size="13" aria-hidden="true" /><Columns3 :size="11" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" title="Fusionner les cellules" aria-label="Fusionner les cellules" @click="emit('mergeCells')"><Combine :size="13" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" title="Scinder en deux colonnes" aria-label="Scinder en deux colonnes" @click="emit('scinderColonnes')"><Split :size="13" aria-hidden="true" />↔</button>
      <button type="button" class="proto-e-act" title="Scinder en deux lignes" aria-label="Scinder en deux lignes" @click="emit('scinderLignes')"><Split :size="13" aria-hidden="true" />↕</button>
      <button type="button" class="proto-e-act" title="Annuler la fusion" aria-label="Annuler la fusion" @click="emit('splitCell')"><Combine :size="13" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act proto-e-act--danger" title="Supprimer le tableau" aria-label="Supprimer le tableau" @click="emit('deleteTable')"><Trash2 :size="13" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe proto-f__cellstyle">
      <button type="button" class="proto-e-act" title="Remplissage" aria-label="Remplissage" :aria-pressed="ouvert === 'fill'" :aria-expanded="ouvert === 'fill'" @click="basculer('fill')"><PaintBucket :size="13" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.cell.background || 'transparent' }" /></button>
      <button type="button" class="proto-e-act" title="Bordure" aria-label="Bordure" :aria-pressed="ouvert === 'border'" :aria-expanded="ouvert === 'border'" @click="basculer('border')"><Square :size="13" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.cell.borderColor || 'transparent' }" /></button>
      <label class="proto-f__cellpad">Marge
        <select class="proto-f__select" @change="emit('setCell', 'padding', ($event.target as HTMLSelectElement).value)"><option value="none">Aucun</option><option value="small">Fin</option><option value="normal">Normal</option></select>
      </label>
      <label class="proto-f__cellpad">Vertical
        <select class="proto-f__select" @change="emit('setCell', 'verticalAlign', ($event.target as HTMLSelectElement).value)"><option value="top">Haut</option><option value="middle">Milieu</option><option value="bottom">Bas</option></select>
      </label>
      <div v-if="ouvert === 'fill'" class="proto-f__inline-section" role="group" aria-label="Remplissage">
        <div class="proto-f__swatches"><button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="choisir('setCell', 'background', c.value)" /></div>
        <button type="button" class="proto-e-act" @click="choisir('setCell', 'background', null)">Aucune</button>
        <label class="proto-e-act">Personnalisée… <input type="color" aria-label="Personnalisée" @input="choisir('setCell', 'background', ($event.target as HTMLInputElement).value)" /></label>
      </div>
      <div v-if="ouvert === 'border'" class="proto-f__inline-section" role="group" aria-label="Bordure">
        <div class="proto-f__borders"><span><label><input type="checkbox" :checked="etat.cell.borderTop" @change="emit('setCell','borderTop',($event.target as HTMLInputElement).checked)" />haut</label><label><input type="checkbox" :checked="etat.cell.borderRight" @change="emit('setCell','borderRight',($event.target as HTMLInputElement).checked)" />droite</label><label><input type="checkbox" :checked="etat.cell.borderBottom" @change="emit('setCell','borderBottom',($event.target as HTMLInputElement).checked)" />bas</label><label><input type="checkbox" :checked="etat.cell.borderLeft" @change="emit('setCell','borderLeft',($event.target as HTMLInputElement).checked)" />gauche</label></span></div>
        <div class="proto-f__swatches"><button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="emit('setCell', 'borderColor', c.value)" /></div>
        <button type="button" class="proto-e-act" @click="emit('setCell', 'borderColor', null)">Aucune</button>
        <label class="proto-e-act">Personnalisée… <input type="color" aria-label="Personnalisée" @input="emit('setCell', 'borderColor', ($event.target as HTMLInputElement).value)" /></label>
        <label>Largeur <input type="number" min="1" max="3" :value="etat.cell.borderWidth" @change="emit('setCell','borderWidth',Number(($event.target as HTMLInputElement).value))" /></label>
      </div>
    </div>
  </div>
</template>
