/**
 * Les noms de groupe d'Anneau comme texte du document (#1600) : un conteneur
 * `figureGroupNames` dans la Figure, un nœud `figureGroupName` par groupe
 * (clé `groupeId` stable, drapeau `auto`). Le document est la source affichée
 * et éditée ; la spec n'en porte le libellé que pour le dialogue et le repli
 * automatique du modèle. Module pur : ni Vue, ni Tiptap, ni I/O.
 */
import { isRecord } from '@/payload/semanticRows'

import { NOM_NOEUD_GROUPES_NOM_FIGURE, NOM_NOEUD_NOM_GROUPE_FIGURE, type CahierNode } from '@/cahier/document'
import type { CahierFigureSpec } from '../types'
import { assurerIdsAnneau, idGroupeAnneau } from './brouillon'
import type { FigureAnneauGroupe, FigureAnneauSpec } from './types'

/** Un nom de groupe lu dans un nœud du document. */
export interface NomGroupeDocument {
  groupeId: string
  texte: string
  auto: boolean
}

interface NoeudTexte {
  type?: unknown
  text?: unknown
  attrs?: Record<string, unknown>
  content?: readonly unknown[]
}

/**
 * Les groupes d'une part Anneau avec leur identifiant stable, exactement comme
 * le modèle les nomme (`assurerIdsAnneau` puis l'id écrit ou la place).
 */
export function groupesAnneauIdentifies(anneau: FigureAnneauSpec): Array<{ id: string; groupe: FigureAnneauGroupe }> {
  const assure = assurerIdsAnneau(anneau)
  return assure.groupes.map((groupe, index) => ({ id: idGroupeAnneau(groupe, index), groupe }))
}

function texteDeNoeud(node: unknown): string {
  if (!isRecord(node)) return ''
  const brut = node as NoeudTexte
  if (typeof brut.text === 'string') return brut.text
  if (!Array.isArray(brut.content)) return ''
  return brut.content.map((enfant) => texteDeNoeud(enfant)).join('')
}

/** Les noms de groupe portés par le contenu d'une Figure (document JSON). */
export function nomsGroupesDepuisContenu(contenu: readonly unknown[] | undefined): NomGroupeDocument[] {
  if (!Array.isArray(contenu)) return []
  const conteneur = contenu.find((noeud) => isRecord(noeud) && noeud.type === NOM_NOEUD_GROUPES_NOM_FIGURE)
  if (!isRecord(conteneur) || !Array.isArray(conteneur.content)) return []
  const out: NomGroupeDocument[] = []
  for (const enfant of conteneur.content) {
    if (!isRecord(enfant) || enfant.type !== NOM_NOEUD_NOM_GROUPE_FIGURE) continue
    const attrs = isRecord(enfant.attrs) ? enfant.attrs : {}
    out.push({
      groupeId: String(attrs.groupeId ?? ''),
      texte: texteDeNoeud(enfant),
      auto: attrs.auto !== false,
    })
  }
  return out
}

/**
 * La spec dont les libellés de groupes reflètent les nœuds du document : un
 * nœud écrit (`auto: false`) surcharge le libellé de la spec ; un nœud
 * automatique laisse le modèle nommer le groupe. Le dialogue lit cette spec,
 * sans valeur divergente.
 */
export function specAvecNomsGroupesDocument(
  spec: CahierFigureSpec,
  noms: readonly NomGroupeDocument[],
): CahierFigureSpec {
  const anneau = spec.anneau
  if (!anneau || !Array.isArray(anneau.groupes)) return spec
  const parId = new Map<string, NomGroupeDocument>()
  for (const nom of noms) {
    if (nom.groupeId && !parId.has(nom.groupeId)) parId.set(nom.groupeId, nom)
  }
  const groupes = groupesAnneauIdentifies(anneau).map(({ id, groupe }) => {
    const nom = parId.get(id)
    if (!nom || nom.auto) return groupe
    const texte = nom.texte.trim()
    const suivant: FigureAnneauGroupe = { ...groupe }
    if (texte) suivant.libelle = texte
    else delete suivant.libelle
    return suivant
  })
  const change = groupes.length !== anneau.groupes.length
    || groupes.some((groupe, index) => groupe !== anneau.groupes[index])
  return change ? { ...spec, anneau: { ...anneau, groupes } } : spec
}

/**
 * Le conteneur `figureGroupNames` d'une spec Anneau : un enfant automatique par
 * groupe courant, dans l'ordre écrit. `null` pour toute autre marque.
 */
export function noeudGroupesNomPourSpec(spec: unknown): CahierNode | null {
  if (!isRecord(spec) || spec.mark !== 'arc') return null
  const anneau = spec.anneau
  const groupes = isRecord(anneau) && Array.isArray(anneau.groupes)
    ? groupesAnneauIdentifies(anneau as unknown as FigureAnneauSpec)
    : []
  return {
    type: NOM_NOEUD_GROUPES_NOM_FIGURE,
    content: groupes.map(({ id }): CahierNode => ({
      type: NOM_NOEUD_NOM_GROUPE_FIGURE,
      attrs: { groupeId: id, auto: true },
    })),
  }
}
