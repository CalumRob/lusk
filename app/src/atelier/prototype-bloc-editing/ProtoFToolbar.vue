<script setup lang="ts">
/**
 * PROTOTYPE — jetable. Barre d'outils F conforme DESIGN.md : barre groupée,
 * icônes + tooltip + état pressé, cibles 44 px, popovers couleur (grille +
 * « Aucune » + « Couleur personnalisée »), style de texte compact, taille =
 * nombre éditable + −/+ (sélection mixte = vide). Présets = tokens Cahier.
 */
import { computed, ref } from 'vue'
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, AlignJustify, List, ListOrdered,
  Undo2, Redo2, Image as ImageIcon, Table as TableIcon, Highlighter, Baseline, PaintBucket, Square,
  Rows3, Columns3, Combine, Split, Trash2, Frame, Minus, Plus,
} from 'lucide-vue-next'
import type { Editor } from '@tiptap/core'

import { PALETTE_COULEURS, PALETTE_SURLIGNEUR } from './modeleF'

export interface EtatBarreF {
  bold: boolean; italic: boolean; underline: boolean; h2: boolean; h3: boolean; bulletList: boolean; orderedList: boolean
  align: string; color: string; fontSize: string; highlight: string; inTable: boolean; figureSelectionnee: boolean
  cell: { background: string; borderColor: string; borderTop: boolean; borderRight: boolean; borderBottom: boolean; borderLeft: boolean; borderWidth: number; padding: string; verticalAlign: string }
  undo: boolean; redo: boolean; dansTableauC: boolean
}

const props = defineProps<{ editor: Editor | null; etat: EtatBarreF }>()
const emit = defineEmits<{
  style: [s: string]; bold: []; italic: []; underline: []; bullet: []; ordered: []
  color: [c: string]; uncolor: []; size: [s: string]; unsize: []; align: [a: string]
  highlight: [c: string]; unhighlight: []; figure: []; table: [rows: number, cols: number, header: boolean]
  undo: []; redo: []
  addRowBefore: []; addRowAfter: []; deleteRow: []; addColumnBefore: []; addColumnAfter: []; deleteColumn: []
  mergeCells: []; splitCell: []; toggleHeaderRow: []; deleteTable: []; setCell: [name: string, value: unknown]
  cadreCell: []; retirerCell: []; figureLargeur: [l: string]; figureDelete: []
}>()

const ouvert = ref('')
function basculer(which: string): void { ouvert.value = ouvert.value === which ? '' : which }

/* ---- taille ---- */
const tailleAffichee = computed(() => {
  const v = props.etat.fontSize || ''
  const n = parseInt(v.replace(/[^0-9]/g, ''), 10)
  return Number.isFinite(n) ? String(n) : ''
})
function appliquerTaille(raw: string): void {
  const n = parseInt(raw.replace(/[^0-9]/g, ''), 10)
  if (!Number.isFinite(n) || n <= 0) { emit('unsize'); return }
  emit('size', `${n}${raw.includes('px') ? 'px' : 'pt'}`)
}
function stepSize(dir: number): void {
  const cur = parseInt((props.etat.fontSize || '').replace(/[^0-9]/g, ''), 10) || 12
  const unit = (props.etat.fontSize || '').includes('px') ? 'px' : 'pt'
  emit('size', `${Math.max(1, cur + dir)}${unit}`)
}

/* ---- table picker ---- */
const tr = ref(2); const tc = ref(2); const th = ref(false)
</script>

<template>
  <div class="proto-f__barre" role="toolbar" aria-label="Mise en forme">
    <div class="proto-f__groupe">
      <label class="proto-f__sr" for="f-style">Style</label>
      <select id="f-style" class="proto-f__select proto-f__select--compact" title="Style" aria-label="Style"
        :value="etat.h2 ? 'h2' : etat.h3 ? 'h3' : 'p'" @change="emit('style', ($event.target as HTMLSelectElement).value)">
        <option value="p">Paragraphe</option><option value="h2">Titre 2</option><option value="h3">Titre 3</option>
      </select>
    </div>
    <div class="proto-f__groupe proto-f__taille">
      <button type="button" class="proto-e-act" title="Réduire la taille" aria-label="Réduire la taille" @click="stepSize(-1)"><Minus :size="13" aria-hidden="true" /></button>
      <input class="proto-f__taille-input" type="text" inputmode="numeric" aria-label="Taille" title="Taille (pt ou px ; vide si sélection mixte)"
        :value="tailleAffichee" @change="appliquerTaille(($event.target as HTMLInputElement).value)" @keydown.enter.prevent="appliquerTaille(($event.target as HTMLInputElement).value)" />
      <button type="button" class="proto-e-act" title="Agrandir la taille" aria-label="Agrandir la taille" @click="stepSize(+1)"><Plus :size="13" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" :aria-pressed="etat.bold" title="Gras" aria-label="Gras" @click="emit('bold')"><Bold :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.italic" title="Italique" aria-label="Italique" @click="emit('italic')"><Italic :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :aria-pressed="etat.underline" title="Souligner" aria-label="Souligner" @click="emit('underline')"><Underline :size="15" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe">
      <div class="proto-f__picker">
        <button type="button" class="proto-e-act" title="Couleur du texte" aria-label="Couleur du texte" aria-haspopup="dialog" :aria-expanded="ouvert === 'color'" @click="basculer('color')">
          <span class="proto-f__ic-couleur"><Baseline :size="15" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.color || 'currentColor' }" /></span>
        </button>
        <div v-if="ouvert === 'color'" class="proto-menu proto-menu--flottant proto-f__popover" role="dialog" aria-label="Couleur du texte" @mousedown.stop>
          <div class="proto-f__swatches"><button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="emit('color', c.value); ouvert = ''" /></div>
          <button type="button" class="proto-e-act" @click="emit('uncolor'); ouvert = ''">Aucune</button>
          <label class="proto-e-act">Couleur personnalisée <input type="color" aria-label="Couleur personnalisée" @input="emit('color', ($event.target as HTMLInputElement).value)" /></label>
        </div>
      </div>
      <div class="proto-f__picker">
        <button type="button" class="proto-e-act" title="Surlignage" aria-label="Surlignage" aria-haspopup="dialog" :aria-expanded="ouvert === 'highlight'" @click="basculer('highlight')">
          <span class="proto-f__ic-couleur"><Highlighter :size="15" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.highlight || 'transparent' }" /></span>
        </button>
        <div v-if="ouvert === 'highlight'" class="proto-menu proto-menu--flottant proto-f__popover" role="dialog" aria-label="Surlignage" @mousedown.stop>
          <div class="proto-f__swatches"><button v-for="c in PALETTE_SURLIGNEUR" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="emit('highlight', c.value); ouvert = ''" /></div>
          <button type="button" class="proto-e-act" @click="emit('unhighlight'); ouvert = ''">Aucune</button>
        </div>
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
      <button type="button" class="proto-e-act" title="Insérer une figure" aria-label="Insérer une figure" @click="emit('figure')"><ImageIcon :size="15" aria-hidden="true" /></button>
      <div class="proto-f__picker">
        <button type="button" class="proto-e-act" :disabled="etat.dansTableauC" title="Insérer un tableau" aria-label="Insérer un tableau" aria-haspopup="dialog" :aria-expanded="ouvert === 'table'" @click="basculer('table')"><TableIcon :size="15" aria-hidden="true" /></button>
        <div v-if="ouvert === 'table'" class="proto-menu proto-menu--flottant proto-f__popover proto-f__table-picker" role="dialog" aria-label="Insérer un tableau" @mousedown.stop>
          <div class="proto-menu__titre">Lignes × colonnes</div>
          <div class="proto-f__picker-row"><input type="number" min="1" max="10" v-model.number="tr" aria-label="Lignes" /> × <input type="number" min="1" max="10" v-model.number="tc" aria-label="Colonnes" /></div>
          <label><input type="checkbox" v-model="th" /> ligne d'en-tête</label>
          <button type="button" class="proto-e-act" @click="emit('table', tr, tc, th); ouvert = ''">Insérer</button>
        </div>
      </div>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" :disabled="!etat.undo" title="Annuler (Ctrl+Z)" aria-label="Annuler" @click="emit('undo')"><Undo2 :size="15" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" :disabled="!etat.redo" title="Rétablir (Ctrl+Maj+Z)" aria-label="Rétablir" @click="emit('redo')"><Redo2 :size="15" aria-hidden="true" /></button>
    </div>
  </div>

  <div v-if="etat.figureSelectionnee" class="proto-f__contextuelle" role="toolbar" aria-label="Figure">
    <span class="proto-f__ctx-titre">Figure</span>
    <label>Largeur
      <select class="proto-f__select" aria-label="Largeur" @change="emit('figureLargeur', ($event.target as HTMLSelectElement).value)">
        <option value="pleine">pleine</option><option value="moitie">½</option><option value="tiers">⅓</option>
      </select>
    </label>
    <button type="button" class="proto-e-act proto-e-act--danger" title="Supprimer la figure" aria-label="Supprimer la figure" @click="emit('figureDelete')"><Trash2 :size="13" aria-hidden="true" /></button>
  </div>

  <div v-if="etat.inTable" class="proto-f__contextuelle proto-f__tableau" role="toolbar" aria-label="Tableau">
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
      <button type="button" class="proto-e-act" title="Scinder la cellule" aria-label="Scinder la cellule" @click="emit('splitCell')"><Split :size="13" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" title="Ligne d'en-tête" aria-label="Ligne d'en-tête" @click="emit('toggleHeaderRow')"><Baseline :size="13" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act proto-e-act--danger" title="Supprimer le tableau" aria-label="Supprimer le tableau" @click="emit('deleteTable')"><Trash2 :size="13" aria-hidden="true" /></button>
    </div>
    <div class="proto-f__groupe proto-f__cellstyle">
      <div class="proto-f__picker">
        <button type="button" class="proto-e-act" title="Remplissage" aria-label="Remplissage" aria-haspopup="dialog" @click="basculer('fill')"><PaintBucket :size="13" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.cell.background || 'transparent' }" /></button>
        <div v-if="ouvert === 'fill'" class="proto-menu proto-menu--flottant proto-f__popover" role="dialog" aria-label="Remplissage" @mousedown.stop>
          <div class="proto-f__swatches"><button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="emit('setCell', 'background', c.value); ouvert = ''" /></div>
          <button type="button" class="proto-e-act" @click="emit('setCell', 'background', null); ouvert = ''">Aucune</button>
          <label class="proto-e-act">Personnalisée <input type="color" aria-label="Couleur personnalisée" @input="emit('setCell', 'background', ($event.target as HTMLInputElement).value)" /></label>
        </div>
      </div>
      <div class="proto-f__picker">
        <button type="button" class="proto-e-act" title="Bordure" aria-label="Bordure" aria-haspopup="dialog" @click="basculer('border')"><Square :size="13" aria-hidden="true" /><span class="proto-f__bar-couleur" :style="{ background: etat.cell.borderColor || 'transparent' }" /></button>
        <div v-if="ouvert === 'border'" class="proto-menu proto-menu--flottant proto-f__popover" role="dialog" aria-label="Bordure" @mousedown.stop>
          <div class="proto-f__borders"><span><label><input type="checkbox" :checked="etat.cell.borderTop" @change="emit('setCell','borderTop',($event.target as HTMLInputElement).checked)" />haut</label><label><input type="checkbox" :checked="etat.cell.borderRight" @change="emit('setCell','borderRight',($event.target as HTMLInputElement).checked)" />droite</label><label><input type="checkbox" :checked="etat.cell.borderBottom" @change="emit('setCell','borderBottom',($event.target as HTMLInputElement).checked)" />bas</label><label><input type="checkbox" :checked="etat.cell.borderLeft" @change="emit('setCell','borderLeft',($event.target as HTMLInputElement).checked)" />gauche</label></span></div>
          <div class="proto-f__swatches"><button v-for="c in PALETTE_COULEURS" :key="c.value" type="button" class="proto-f__swatch" :title="c.label" :aria-label="c.label" :style="{ background: c.value }" @click="emit('setCell', 'borderColor', c.value)" /></div>
          <label>Largeur <input type="number" min="1" max="3" :value="etat.cell.borderWidth" @change="emit('setCell','borderWidth',Number(($event.target as HTMLInputElement).value))" /></label>
        </div>
      </div>
      <label class="proto-f__cellpad">Marge
        <select class="proto-f__select" @change="emit('setCell', 'padding', ($event.target as HTMLSelectElement).value)"><option value="none">Aucun</option><option value="small">Fin</option><option value="normal">Normal</option></select>
      </label>
      <label class="proto-f__cellpad">Vertical
        <select class="proto-f__select" @change="emit('setCell', 'verticalAlign', ($event.target as HTMLSelectElement).value)"><option value="top">Haut</option><option value="middle">Milieu</option><option value="bottom">Bas</option></select>
      </label>
    </div>
    <div class="proto-f__groupe">
      <button type="button" class="proto-e-act" title="Cadre : remplissage + bordure (tokens Cahier)" aria-label="Cadre" @click="emit('cadreCell')"><Frame :size="13" aria-hidden="true" /></button>
      <button type="button" class="proto-e-act" title="Retirer le style de cellule" aria-label="Retirer le style" @click="emit('retirerCell')">Retirer</button>
    </div>
  </div>
</template>
