<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante F — **document Tiptap simple** (façon traitement de texte). Aucun
 * chrome par bloc ; **une seule barre d'outils fixe** (+ une barre contextuelle
 * quand le curseur est dans un tableau ou qu'une figure est sélectionnée).
 * Styles de texte (couleur/taille/alignement/surligneur), **tables** (sans
 * bordure/remplissage par défaut, cellules stylables, « Cadre » préréglage,
 * pas de table imbriquée), figure. **Pas d'Encadré, pas de flottement, pas de
 * réordonnancement par bloc.** Historique ProseMirror. Modifier / Aperçu.
 * Barre conforme DESIGN.md : groupée, tokens, cibles 44 px, scroll horizontal
 * au téléphone.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import {
  Bold, Italic, List, ListOrdered, Heading2, Image as ImageIcon, Table as TableIcon,
  Undo2, Redo2, Rows3, Columns3, Combine, Split, Trash2, Frame,
} from 'lucide-vue-next'

import PrototypeStatePanel from './PrototypeStatePanel.vue'
import { brancherActionsModeE, modeParentE, peutAnnulerE, peutRetablirE } from './modeE'
import {
  extensionsF, pageDemoF, dansTableau,
  PALETTE_COULEURS, PALETTE_SURLIGNEUR, TAILLES_NOMMEES, PADDINGS_CELL, VALIGNS_CELL,
  type PaddingCell, type VAlignCell,
} from './modeleF'
import './variantF.css'

const apercu = computed(() => modeParentE.value === 'apercu')
const modifier = computed(() => !apercu.value)
const page = ref<JSONContent>(pageDemoF())

/* ---- état barre ---- */
const e = ref({
  bold: false, italic: false, h2: false, h3: false, bulletList: false, orderedList: false,
  align: 'left', color: '', fontSize: '', highlight: '',
  inTable: false, figureSelectionnee: false,
  // cellule courante
  cell: { background: '', borderTop: false, borderRight: false, borderBottom: false, borderLeft: false, borderColor: '', borderWidth: 1, padding: 'normal' as PaddingCell, verticalAlign: 'top' as VAlignCell },
  undo: false, redo: false,
})

const styleCourant = computed(() => e.value.h2 ? 'h2' : e.value.h3 ? 'h3' : 'p')
const dansTableauC = computed(() => e.value.inTable)

function rafraichir(ed: Editor): void {
  peutAnnulerE.value = ed.can().undo(); peutRetablirE.value = ed.can().redo()
  const cellAttrs = ed.getAttributes('tableCell') as Record<string, unknown>
  const align = (ed.getAttributes('paragraph').textAlign as string) || (ed.getAttributes('heading').textAlign as string) || 'left'
  e.value = {
    bold: ed.isActive('bold'), italic: ed.isActive('italic'),
    h2: ed.isActive('heading', { level: 2 }), h3: ed.isActive('heading', { level: 3 }),
    bulletList: ed.isActive('bulletList'), orderedList: ed.isActive('orderedList'),
    align, color: (ed.getAttributes('textStyle').color as string) || '', fontSize: (ed.getAttributes('textStyle').fontSize as string) || '',
    highlight: (ed.getAttributes('highlight').color as string) || '',
    inTable: dansTableau(ed), figureSelectionnee: ed.isActive('figure'),
    cell: {
      background: (cellAttrs.background as string) || '', borderTop: !!cellAttrs.borderTop, borderRight: !!cellAttrs.borderRight, borderBottom: !!cellAttrs.borderBottom, borderLeft: !!cellAttrs.borderLeft,
      borderColor: (cellAttrs.borderColor as string) || '', borderWidth: Number(cellAttrs.borderWidth) || 1, padding: (cellAttrs.padding as PaddingCell) || 'normal', verticalAlign: (cellAttrs.verticalAlign as VAlignCell) || 'top',
    },
    undo: peutAnnulerE.value, redo: peutRetablirE.value,
  }
}

const editor = useEditor({
  content: page.value, extensions: extensionsF() as never[], editable: true,
  editorProps: { attributes: { class: 'proto-f__prose', 'aria-label': 'Page du Cahier' } },
  onUpdate: ({ editor: ed }) => { page.value = ed.getJSON(); rafraichir(ed) },
  onSelectionUpdate: ({ editor: ed }) => rafraichir(ed),
  onFocus: ({ editor: ed }) => rafraichir(ed),
  onBlur: ({ editor: ed }) => rafraichir(ed),
})

watch(apercu, (val) => { editor.value?.setEditable(!val); void nextTick(() => editor.value && rafraichir(editor.value)) })
watch(editor, (ed) => { if (ed) rafraichir(ed) })

/* --------------------------------------------------------------- actions */
const ed = () => editor.value
function annuler(): void { ed()?.commands.undo() }
function retablir(): void { ed()?.commands.redo() }
function chaine() { return ed()?.chain().focus() }

function setStyle(style: string): void {
  if (style === 'h2') chaine()?.toggleHeading({ level: 2 }).run()
  else if (style === 'h3') chaine()?.toggleHeading({ level: 3 }).run()
  else chaine()?.setNode('paragraph').run()
}
function bold(): void { chaine()?.toggleBold().run() }
function italic(): void { chaine()?.toggleItalic().run() }
function bullet(): void { chaine()?.toggleBulletList().run() }
function ordered(): void { chaine()?.toggleOrderedList().run() }
function setColor(color: string): void { chaine()?.setColor(color).run() }
function unsetColor(): void { chaine()?.unsetColor().run() }
function setSize(size: string): void { chaine()?.setFontSize(size).run() }
function unsetSize(): void { chaine()?.unsetFontSize().run() }
function setAlign(a: string): void { chaine()?.setTextAlign(a).run() }
function setHighlight(color: string): void { chaine()?.setHighlight({ color }).run() }
function unsetHighlight(): void { chaine()?.unsetHighlight().run() }
function insererFigure(): void { chaine()?.insertContent({ type: 'figure' }).run() }
function supprimerFigure(): void { chaine()?.deleteSelection().run() }
function setFigureLargeur(l: string): void { chaine()?.updateAttributes('figure', { largeur: l }).run() }

/* tables */
function insererTable(rows: number, cols: number, withHeaderRow: boolean): void {
  if (ed()?.isActive('table')) return // pas de table imbriquée
  chaine()?.insertTable({ rows, cols, withHeaderRow }).run(); fermerInsertTable()
}
function addRowBefore(): void { chaine()?.addRowBefore().run() }
function addRowAfter(): void { chaine()?.addRowAfter().run() }
function deleteRow(): void { chaine()?.deleteRow().run() }
function addColumnBefore(): void { chaine()?.addColumnBefore().run() }
function addColumnAfter(): void { chaine()?.addColumnAfter().run() }
function deleteColumn(): void { chaine()?.deleteColumn().run() }
function mergeCells(): void { chaine()?.mergeCells().run() }
function splitCell(): void { chaine()?.splitCell().run() }

function deleteTable(): void { chaine()?.deleteTable().run() }
function toggleHeaderRow(): void { chaine()?.toggleHeaderRow().run() }
function setCell(name: string, value: unknown): void { chaine()?.setCellAttribute(name, value).run() }
function cadrePreset(): void {
  // « Cadre » : ancien rendu Encadré = cellule remplie + bordure (tokens), via attributs
  const c = ed(); if (!c) return
  const chain = c.chain().focus()
  chain.setCellAttribute('background', 'var(--cahier-encadre-fond)').setCellAttribute('borderColor', 'var(--cahier-encadre-bordure)').setCellAttribute('borderWidth', 1)
  chain.setCellAttribute('borderTop', true).setCellAttribute('borderRight', true).setCellAttribute('borderBottom', true).setCellAttribute('borderLeft', true).setCellAttribute('padding', 'normal').run()
}
function retirerCadreCell(): void {
  const c = ed(); if (!c) return
  const chain = c.chain().focus()
  chain.setCellAttribute('background', null).setCellAttribute('borderTop', false).setCellAttribute('borderRight', false).setCellAttribute('borderBottom', false).setCellAttribute('borderLeft', false).run()
}

/* insert table picker */
const insertTableOuvert = ref(false); const tr = ref(2); const tc = ref(2); const th = ref(false)
function ouvrirInsertTable(): void { insertTableOuvert.value = true }
function fermerInsertTable(): void { insertTableOuvert.value = false }

function reinitialiser(): void { editor.value?.commands.setContent(pageDemoF(), { emitUpdate: true }); page.value = editor.value?.getJSON() ?? pageDemoF() }

function surToucheGlobale(event: KeyboardEvent): void {
  if (modeParentE.value !== 'modifier') return
  const cible = event.target as HTMLElement | null; if (cible?.isContentEditable) return
  const tag = cible?.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  const commande = event.ctrlKey || event.metaKey
  if (commande && (event.key === 'z' || event.key === 'Z')) { event.preventDefault(); if (event.shiftKey) retablir(); else annuler() }
  else if (commande && (event.key === 'y' || event.key === 'Y')) { event.preventDefault(); retablir() }
}
onMounted(() => { brancherActionsModeE({ annuler, retablir }); window.addEventListener('keydown', surToucheGlobale, true) })
onBeforeUnmount(() => { brancherActionsModeE({ annuler: () => {}, retablir: () => {} }); window.removeEventListener('keydown', surToucheGlobale, true) })

function modelF(): string[] {
  const doc = editor.value?.getJSON() ?? page.value; const lignes: string[] = []
  const compter = (node: JSONContent, profondeur = 0): void => { lignes.push(`${'  '.repeat(profondeur)}${node.type}${node.type === 'heading' ? ` h${node.attrs?.level}` : ''}`); node.content?.forEach((c) => compter(c, profondeur + 1)) }
  compter(doc); return lignes
}
</script>

<template>
  <div class="proto proto-f" :class="{ 'proto-f--apercu': apercu, 'proto-f--modifier': modifier }">
    <!-- barre d'outils unique, groupée ; actions sur sélection/curseur -->
    <div v-if="modifier" class="proto-f__barre" role="toolbar" aria-label="Mise en forme">
      <!-- style de texte -->
      <div class="proto-f__groupe">
        <label class="proto-f__sr" for="f-style">Style</label>
        <select id="f-style" class="proto-f__select" title="Style de paragraphe" :value="styleCourant" @change="setStyle(($event.target as HTMLSelectElement).value)">
          <option value="p">Paragraphe</option><option value="h2">Titre 2</option><option value="h3">Titre 3</option>
        </select>
      </div>
      <!-- taille -->
      <div class="proto-f__groupe">
        <label class="proto-f__sr" for="f-taille">Taille</label>
        <select id="f-taille" class="proto-f__select" title="Taille" :value="e.fontSize" @change="($event.target as HTMLSelectElement).value ? setSize(($event.target as HTMLSelectElement).value) : unsetSize()">
          <option value="">Taille normale</option>
          <option v-for="t in TAILLES_NOMMEES" :key="t.id" :value="t.value">{{ t.label }}</option>
        </select>
        <input class="proto-f__taille-libre" type="text" title="Taille libre (pt ou px, ex. 14pt, 18px)" placeholder="ex. 14pt" aria-label="Taille libre" @change="setSize(($event.target as HTMLInputElement).value)" />
      </div>
      <!-- gras / italique -->
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" :aria-pressed="e.bold" title="Gras" @click="bold()"><Bold :size="15" aria-hidden="true" /></button>
        <button type="button" class="proto-e-act" :aria-pressed="e.italic" title="Italique" @click="italic()"><Italic :size="15" aria-hidden="true" /></button>
      </div>
      <!-- couleur -->
      <div class="proto-f__groupe">
        <label class="proto-f__sr" for="f-couleur">Couleur</label>
        <select id="f-couleur" class="proto-f__select" title="Couleur du texte" :value="e.color" @change="($event.target as HTMLSelectElement).value ? setColor(($event.target as HTMLSelectElement).value) : unsetColor()">
          <option value="">Couleur normale</option>
          <option v-for="c in PALETTE_COULEURS" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
        <input class="proto-f__couleur-libre" type="color" title="Autre couleur" aria-label="Autre couleur" @input="setColor(($event.target as HTMLInputElement).value)" />
        <!-- surligneur -->
        <select class="proto-f__select" title="Surligneur" :value="e.highlight" @change="($event.target as HTMLSelectElement).value ? setHighlight(($event.target as HTMLSelectElement).value) : unsetHighlight()">
          <option value="">Sans surlignage</option>
          <option v-for="c in PALETTE_SURLIGNEUR" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
      </div>
      <!-- alignement -->
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" :aria-pressed="e.align === 'left'" title="Aligner à gauche" @click="setAlign('left')">⯇</button>
        <button type="button" class="proto-e-act" :aria-pressed="e.align === 'center'" title="Centrer" @click="setAlign('center')">≡</button>
        <button type="button" class="proto-e-act" :aria-pressed="e.align === 'right'" title="Aligner à droite" @click="setAlign('right')">⯈</button>
        <button type="button" class="proto-e-act" :aria-pressed="e.align === 'justify'" title="Justifier" @click="setAlign('justify')">☰</button>
      </div>
      <!-- listes -->
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" :aria-pressed="e.bulletList" title="Liste à puces" @click="bullet()"><List :size="15" aria-hidden="true" /></button>
        <button type="button" class="proto-e-act" :aria-pressed="e.orderedList" title="Liste numérotée" @click="ordered()"><ListOrdered :size="15" aria-hidden="true" /></button>
      </div>
      <!-- insérer -->
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" title="Insérer une figure" @click="insererFigure()"><ImageIcon :size="15" aria-hidden="true" /> <span>Figure</span></button>
        <div class="proto-f__insert-table">
          <button type="button" class="proto-e-act" :disabled="dansTableauC" title="Insérer un tableau" @click="ouvrirInsertTable()"><TableIcon :size="15" aria-hidden="true" /> <span>Tableau</span></button>
          <div v-if="insertTableOuvert" class="proto-menu proto-menu--flottant proto-f__table-picker" @mousedown.stop>
            <div class="proto-menu__titre">Lignes × colonnes</div>
            <div class="proto-f__picker-row"><input type="number" min="1" max="10" v-model.number="tr" aria-label="Lignes" /> × <input type="number" min="1" max="10" v-model.number="tc" aria-label="Colonnes" /></div>
            <label><input type="checkbox" v-model="th" /> ligne d'en-tête</label>
            <button type="button" class="proto-e-act" @click="insererTable(tr, tc, th)">Insérer</button>
            <button type="button" class="proto-e-act" @click="fermerInsertTable()">Fermer</button>
          </div>
        </div>
      </div>
      <!-- historique -->
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" :disabled="!e.undo" title="Annuler (Ctrl+Z)" @click="annuler()"><Undo2 :size="15" aria-hidden="true" /></button>
        <button type="button" class="proto-e-act" :disabled="!e.redo" title="Rétablir (Ctrl+Maj+Z)" @click="retablir()"><Redo2 :size="15" aria-hidden="true" /></button>
      </div>
    </div>

    <!-- barre contextuelle : figure sélectionnée -->
    <div v-if="modifier && e.figureSelectionnee" class="proto-f__contextuelle" role="toolbar" aria-label="Figure">
      <span class="proto-f__ctx-titre">Figure</span>
      <label>Largeur
        <select class="proto-f__select" @change="setFigureLargeur(($event.target as HTMLSelectElement).value)">
          <option value="pleine">pleine</option><option value="moitie">½</option><option value="tiers">⅓</option>
        </select>
      </label>
      <button type="button" class="proto-e-act proto-e-act--danger" title="Supprimer la figure" @click="supprimerFigure()"><Trash2 :size="13" aria-hidden="true" /> <span>Supprimer</span></button>
    </div>

    <!-- barre contextuelle : dans un tableau -->
    <div v-if="modifier && e.inTable" class="proto-f__contextuelle proto-f__tableau" role="toolbar" aria-label="Tableau">
      <span class="proto-f__ctx-titre">Tableau</span>
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" title="Ajouter une ligne avant" @click="addRowBefore()"><Rows3 :size="13" aria-hidden="true" />↑</button>
        <button type="button" class="proto-e-act" title="Ajouter une ligne après" @click="addRowAfter()"><Rows3 :size="13" aria-hidden="true" />↓</button>
        <button type="button" class="proto-e-act" title="Supprimer la ligne" @click="deleteRow()"><Trash2 :size="13" aria-hidden="true" /><Rows3 :size="11" aria-hidden="true" /></button>
        <button type="button" class="proto-e-act" title="Ajouter une colonne avant" @click="addColumnBefore()"><Columns3 :size="13" aria-hidden="true" />←</button>
        <button type="button" class="proto-e-act" title="Ajouter une colonne après" @click="addColumnAfter()"><Columns3 :size="13" aria-hidden="true" />→</button>
        <button type="button" class="proto-e-act" title="Supprimer la colonne" @click="deleteColumn()"><Trash2 :size="13" aria-hidden="true" /><Columns3 :size="11" aria-hidden="true" /></button>
      </div>
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" title="Fusionner les cellules" @click="mergeCells()"><Combine :size="13" aria-hidden="true" /></button>
        <button type="button" class="proto-e-act" title="Scinder la cellule" @click="splitCell()"><Split :size="13" aria-hidden="true" /></button>
        <button type="button" class="proto-e-act" title="Ligne d'en-tête" :aria-pressed="false" @click="toggleHeaderRow()"><Heading2 :size="13" aria-hidden="true" /></button>
        <button type="button" class="proto-e-act proto-e-act--danger" title="Supprimer le tableau" @click="deleteTable()"><Trash2 :size="13" aria-hidden="true" /></button>
      </div>
      <!-- style de cellule -->
      <div class="proto-f__groupe proto-f__cellstyle">
        <label>Fond
          <input type="color" :value="e.cell.background || '#ffffff'" title="Remplissage" @input="setCell('background', ($event.target as HTMLInputElement).value)" />
          <select class="proto-f__select" title="Remplissage" :value="e.cell.background" @change="setCell('background', ($event.target as HTMLSelectElement).value || null)">
            <option value="">Aucun</option><option v-for="c in PALETTE_COULEURS" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
        </label>
        <label>Bordure
          <input type="color" :value="e.cell.borderColor || '#000000'" title="Couleur de bordure" @input="setCell('borderColor', ($event.target as HTMLInputElement).value)" />
          <select class="proto-f__select" title="Couleur de bordure" :value="e.cell.borderColor" @change="setCell('borderColor', ($event.target as HTMLSelectElement).value || null)">
            <option value="">Défaut</option><option v-for="c in PALETTE_COULEURS" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
          <input type="number" min="1" max="3" :value="e.cell.borderWidth" title="Largeur de bordure (1–3 px)" @change="setCell('borderWidth', Number(($event.target as HTMLInputElement).value))" />
        </label>
        <span class="proto-f__borders">
          <label><input type="checkbox" :checked="e.cell.borderTop" @change="setCell('borderTop', ($event.target as HTMLInputElement).checked)" /> haut</label>
          <label><input type="checkbox" :checked="e.cell.borderRight" @change="setCell('borderRight', ($event.target as HTMLInputElement).checked)" /> droite</label>
          <label><input type="checkbox" :checked="e.cell.borderBottom" @change="setCell('borderBottom', ($event.target as HTMLInputElement).checked)" /> bas</label>
          <label><input type="checkbox" :checked="e.cell.borderLeft" @change="setCell('borderLeft', ($event.target as HTMLInputElement).checked)" /> gauche</label>
        </span>
        <label>Marge
          <select class="proto-f__select" :value="e.cell.padding" @change="setCell('padding', ($event.target as HTMLSelectElement).value)">
            <option v-for="pd in PADDINGS_CELL" :key="pd.id" :value="pd.id">{{ pd.label }}</option>
          </select>
        </label>
        <label>Vertical
          <select class="proto-f__select" :value="e.cell.verticalAlign" @change="setCell('verticalAlign', ($event.target as HTMLSelectElement).value)">
            <option v-for="v in VALIGNS_CELL" :key="v.id" :value="v.id">{{ v.label }}</option>
          </select>
        </label>
      </div>
      <div class="proto-f__groupe">
        <button type="button" class="proto-e-act" title="Cadre : remplissage + bordure (tokens Cahier)" @click="cadrePreset()"><Frame :size="13" aria-hidden="true" /> <span>Cadre</span></button>
        <button type="button" class="proto-e-act" title="Retirer le style de cellule" @click="retirerCadreCell()">Retirer</button>
      </div>
    </div>

    <div class="proto-f__page">
      <EditorContent v-if="editor" :editor="editor" />
      <PrototypeStatePanel v-if="modifier" :model="modelF()" @reinitialiser="reinitialiser" />
    </div>
  </div>
</template>
