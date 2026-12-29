/**
 * Restauration du drag de Figure au dépôt (#1646, trace Firefox) : quand le
 * `view.dragging` de ProseMirror est perdu entre le dragstart et le drop
 * (dragend anticipé ou handler dragstart non abouti selon le navigateur),
 * son `handleDrop` retombe sur le parsing du HTML du presse-papiers — une
 * copie de Figure reconstruite sans spec valide, qui casse la page. Ce
 * plugin mémorise la slice de la Figure au dragstart et, si elle est absente
 * au drop, la repose dans `view.dragging` pour que ProseMirror déplace le
 * nœud d'origine ; si `posAtCoords` ne résout pas la position (retour
 * anticipé de `handleDrop` sans `preventDefault`, insertion HTML native),
 * il déplace lui-même au point de bloc valide le plus proche.
 *
 * Les drags nés dans un contrôle gardent leur drag natif (même garde que
 * `stopEventFigure`) : rien n'est mémorisé pour eux.
 */
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state'
import { dropPoint } from '@tiptap/pm/transform'
import type { Node as PMNode, Slice } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'

const figureDropKey = new PluginKey('figureDropRestaure')

interface DragFigureEnCours {
  id: string | null
  slice: Slice
}

function elementCible(event: Event): Element | null {
  const raw = event.target as Node | null
  return raw instanceof Element ? raw : raw?.parentElement ?? null
}

function figureParId(doc: PMNode, id: string | null): { node: PMNode; pos: number } | null {
  if (!id) return null
  let trouve: { node: PMNode; pos: number } | null = null
  doc.descendants((n, p) => {
    if (trouve) return false
    if (n.type.name === 'figure' && (n.attrs as { id?: string | null }).id === id) {
      trouve = { node: n, pos: p }
      return false
    }
    return true
  })
  return trouve
}

export function figureDropPlugin(): Plugin {
  let enCours: DragFigureEnCours | null = null
  return new Plugin({
    key: figureDropKey,
    props: {
      handleDOMEvents: {
        dragstart(view: EditorView, event: DragEvent) {
          enCours = null
          const target = elementCible(event)
          if (!target) return false
          const figEl = target.closest('[data-cahier-figure]')
          if (!figEl) return false
          if (!target.closest('.cahier-figure-texts') && target.closest('button, a, input, select, textarea')) return false
          let pos = -1
          view.state.doc.descendants((n, p) => {
            if (pos >= 0) return false
            if (n.type.name === 'figure' && view.nodeDOM(p) === figEl) {
              pos = p
              return false
            }
            return true
          })
          if (pos < 0) return false
          const node = view.state.doc.nodeAt(pos)
          if (!node || node.type.name !== 'figure') return false
          enCours = {
            id: (node.attrs as { id?: string | null }).id ?? null,
            slice: NodeSelection.create(view.state.doc, pos).content(),
          }
          return false
        },
        dragend() {
          enCours = null
          return false
        },
        drop(view: EditorView, event: DragEvent) {
          if (!enCours || view.dragging) return false
          const trouve = figureParId(view.state.doc, enCours.id)
          if (!trouve) {
            enCours = null
            return false
          }
          const slice = NodeSelection.create(view.state.doc, trouve.pos).content()
          view.dragging = { slice, move: true }
          enCours = null
          if (view.posAtCoords({ left: event.clientX, top: event.clientY })) return false
          // Position irrésoluble par les API caret du navigateur : ProseMirror
          // rendrait la main au navigateur (insertion HTML native). On déplace
          // donc ici, au point de bloc valide le plus proche de la cible DOM.
          event.preventDefault()
          view.dragging = null
          const doc = view.state.doc
          let pos: number | null = null
          const cible = elementCible(event)
          if (cible && view.dom.contains(cible)) {
            try {
              pos = view.posAtDOM(cible, 0)
            } catch {
              pos = null
            }
          }
          if (pos === null) {
            const rect = view.dom.getBoundingClientRect()
            pos = event.clientY < rect.top + rect.height / 2 ? 0 : doc.content.size
          }
          const figure = slice.content.firstChild
          if (!figure) return true
          const insertPos = dropPoint(doc, pos, slice) ?? pos
          const tr = view.state.tr.delete(trouve.pos, trouve.pos + trouve.node.nodeSize)
          const dest = tr.mapping.map(insertPos)
          tr.replaceRangeWith(dest, dest, figure)
          tr.setSelection(NodeSelection.create(tr.doc, dest))
          view.focus()
          view.dispatch(tr.setMeta('uiEvent', 'drop'))
          return true
        },
      },
    },
  })
}
