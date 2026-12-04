/**
 * PROTOTYPE — jetable. Menu « / » (@tiptap/suggestion, MIT) : Texte, Titre,
 * Figure, Tableau. Rendu DOM minimal, style `.proto-e-act`. Pas de table
 * imbriquée.
 */
import { Extension, type Editor, type Range } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'

export interface SlashItemF { id: 'texte' | 'titre' | 'figure' | 'tableau'; label: string; detail: string }

export const SLASH_ITEMS_F: SlashItemF[] = [
  { id: 'texte', label: 'Texte', detail: 'un paragraphe' },
  { id: 'titre', label: 'Titre', detail: 'titre de niveau 2' },
  { id: 'figure', label: 'Figure', detail: 'carte placeholder' },
  { id: 'tableau', label: 'Tableau', detail: '2 × 2' },
]

function appliquerSlash(editor: Editor, range: Range, item: SlashItemF): void {
  const chain = editor.chain().focus().deleteRange(range)
  if (editor.isActive('table') && (item.id === 'tableau')) return // pas de table imbriquée
  switch (item.id) {
    case 'texte': chain.clearNodes().run(); break
    case 'titre': chain.clearNodes().setNode('heading', { level: 2 }).run(); break
    case 'figure': chain.insertContent({ type: 'figure' }).run(); break
    case 'tableau': chain.insertTable({ rows: 2, cols: 2, withHeaderRow: false }).run(); break
  }
}

export const SlashF = Extension.create({
  name: 'slashF',
  addProseMirrorPlugins() {
    return [Suggestion({
      editor: this.editor,
      char: '/',
      startOfLine: false,
      allowSpaces: false,
      items: ({ query, editor }) => {
        const q = query.trim().toLowerCase()
        return SLASH_ITEMS_F
          .filter((item) => !q || item.label.toLowerCase().includes(q) || item.id.includes(q))
          .filter((item) => !(editor.isActive('table') && item.id === 'tableau'))
      },
      command: ({ editor, range, props }) => { appliquerSlash(editor, range, props as SlashItemF) },
      render: () => {
        let element: HTMLElement | null = null
        let unmount: (() => void) | null = null
        let items: SlashItemF[] = []
        let selected = 0
        let command: ((item: SlashItemF) => void) | null = null
        const renderList = () => {
          if (!element) return
          element.replaceChildren()
          const titre = document.createElement('div'); titre.className = 'proto-menu__titre'; titre.textContent = 'Insérer'; element.appendChild(titre)
          items.forEach((item, index) => {
            const bouton = document.createElement('button'); bouton.type = 'button'; bouton.className = 'proto-e-act proto-f__slash-item'
            bouton.setAttribute('aria-selected', String(index === selected)); bouton.dataset.slash = item.id
            const label = document.createElement('span'); label.textContent = item.label
            const detail = document.createElement('span'); detail.className = 'proto-f__slash-detail'; detail.textContent = item.detail
            bouton.append(label, detail); bouton.addEventListener('mousedown', (event) => { event.preventDefault(); command?.(item) }); element!.appendChild(bouton)
          })
        }
        return {
          onStart: (props) => {
            element = document.createElement('div'); element.className = 'proto-menu proto-menu--flottant proto-f__slash'; element.setAttribute('role', 'listbox'); element.setAttribute('aria-label', 'Insérer un bloc'); document.body.appendChild(element)
            items = props.items as SlashItemF[]; selected = 0; command = (item) => props.command(item); renderList(); unmount = props.mount?.(element, {}) ?? null
          },
          onUpdate: (props) => { items = props.items as SlashItemF[]; selected = 0; command = (item) => props.command(item); renderList() },
          onKeyDown: ({ event }) => {
            if (!items.length) return false
            if (event.key === 'ArrowDown') { selected = (selected + 1) % items.length; renderList(); return true }
            if (event.key === 'ArrowUp') { selected = (selected - 1 + items.length) % items.length; renderList(); return true }
            if (event.key === 'Enter' || event.key === 'Tab') { command?.(items[selected]!); return true }
            if (event.key === 'Escape') return true
            return false
          },
          onExit: () => { unmount?.(); element?.remove(); element = null; unmount = null; command = null },
        }
      },
    })]
  },
})
