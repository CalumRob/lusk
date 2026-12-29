/**
 * Les noms de groupe d'Anneau comme texte du document (#1600) : un conteneur
 * `figureGroupNames` dans la Figure, un nœud `figureGroupName` par groupe
 * (clé `groupeId` stable, drapeau `auto`). Le document est la seule source
 * écrite du nom ; le modèle ne nomme automatiquement un groupe que par ses
 * anneaux / son territoire (aucun libellé persisté dans la spec).
 *
 * Ce module est le propriétaire unique de la réconciliation et des replis
 * (éditeur, aperçu, conversion) : il ne dépend ni de Vue, ni de Tiptap, ni
 * d'une I/O, et un seul jeu de règles met les trois chemins d'accord.
 */
import { isRecord } from '@/payload/semanticRows'

import { NOM_NOEUD_GROUPES_NOM_FIGURE, NOM_NOEUD_NOM_GROUPE_FIGURE, type CahierNode } from '@/cahier/document'
import type { CahierFigureSpec } from '../types'
import { assurerIdsAnneau, idGroupeAnneau } from './brouillon'
import type { FigureAnneauGroupe, FigureAnneauGroupeLike, FigureAnneauPart, FigureAnneauSpec, FigureAnneauSpecLike } from './types'

/** Un groupe du modèle composé : son id stable et son nom automatique. */
export interface GroupeNomModele {
  id: string
  name: string
}

/** Un nom de groupe lu dans le document ou issu d'un libellé legacy de spec. */
export interface NomGroupeDocument {
  groupeId: string
  texte: string
  auto: boolean
  /** Rang du nœud dans le conteneur (quand il vient du document). */
  index?: number
  /** Le nœud JSON source (quand il vient du document). */
  noeud?: Record<string, unknown>
  /** Vrai pour une entrée virtuelle issue d'un ancien `libelle` de spec. */
  legacy?: boolean
}

/** Un nom de groupe après réconciliation avec les groupes du modèle. */
export interface NomGroupeResolu {
  groupeId: string
  auto: boolean
  /** Le texte que porte un nœud automatique (nom du modèle) ou le texte écrit. */
  texte: string
  /** L'entrée du document appariée, ou null si le groupe n'en avait pas. */
  entree: NomGroupeDocument | null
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
export function groupesAnneauIdentifies<Part = FigureAnneauPart>(anneau: FigureAnneauSpecLike<Part>): Array<{ id: string; groupe: FigureAnneauGroupeLike<Part> }> {
  const assure = assurerIdsAnneau(anneau)
  return assure.groupes.map((groupe, index) => ({ id: idGroupeAnneau(groupe, index), groupe }))
}

/**
 * Les groupes modèles d'une spec Anneau (ids stables, noms vides tant que le
 * modèle composé n'est pas là) ; `null` pour toute autre marque.
 */
export function groupesNomModeleDepuisSpec(spec: unknown): GroupeNomModele[] | null {
  if (!isRecord(spec) || spec.mark !== 'arc') return null
  const anneau = spec.anneau
  if (!isRecord(anneau) || !Array.isArray(anneau.groupes)) return []
  try {
    return groupesAnneauIdentifies(anneau as unknown as FigureAnneauSpec).map(({ id }) => ({ id, name: '' }))
  } catch {
    return []
  }
}

function texteDeNoeud(node: unknown): string {
  if (!isRecord(node)) return ''
  const brut = node as NoeudTexte
  if (typeof brut.text === 'string') return brut.text
  if (!Array.isArray(brut.content)) return ''
  return brut.content.map((enfant) => texteDeNoeud(enfant)).join('')
}

/** Les noms de groupe portés par un conteneur `figureGroupNames` (JSON). */
export function entreesNomsGroupesConteneur(conteneur: unknown): NomGroupeDocument[] {
  if (!isRecord(conteneur) || conteneur.type !== NOM_NOEUD_GROUPES_NOM_FIGURE || !Array.isArray(conteneur.content)) return []
  const out: NomGroupeDocument[] = []
  conteneur.content.forEach((enfant, index) => {
    if (!isRecord(enfant) || enfant.type !== NOM_NOEUD_NOM_GROUPE_FIGURE) return
    const attrs = isRecord(enfant.attrs) ? enfant.attrs : {}
    out.push({
      groupeId: String(attrs.groupeId ?? ''),
      texte: texteDeNoeud(enfant),
      auto: attrs.auto !== false,
      index,
      noeud: enfant as Record<string, unknown>,
    })
  })
  return out
}

/** Les noms de groupe portés par le contenu d'une Figure (document JSON). */
export function entreesNomsGroupesContenu(contenu: readonly unknown[] | undefined): NomGroupeDocument[] {
  if (!Array.isArray(contenu)) return []
  const conteneur = contenu.find((noeud) => isRecord(noeud) && noeud.type === NOM_NOEUD_GROUPES_NOM_FIGURE)
  return entreesNomsGroupesConteneur(conteneur)
}

/** Les anciens `libelle` écrits dans une spec Anneau (migration, jamais persistés). */
export function libellesGroupesLegacy(spec: unknown): Map<string, string> {
  const out = new Map<string, string>()
  if (!isRecord(spec) || spec.mark !== 'arc' || !isRecord(spec.anneau) || !Array.isArray(spec.anneau.groupes)) return out
  try {
    for (const { id, groupe } of groupesAnneauIdentifies(spec.anneau as unknown as FigureAnneauSpec)) {
      const libelle = (groupe as unknown as { libelle?: unknown }).libelle
      if (typeof libelle === 'string' && libelle.trim()) out.set(id, libelle.trim())
    }
  } catch { /* forme legacy illisible : rien à migrer */ }
  return out
}

/** Retire les `libelle` de groupe Anneau d'une spec (la valeur appartient au document). */
export function sansLibellesGroupesAnneau<T>(spec: T): T {
  if (!isRecord(spec) || spec.mark !== 'arc' || !isRecord(spec.anneau) || !Array.isArray(spec.anneau.groupes)) return spec
  let change = false
  const groupes = spec.anneau.groupes.map((groupe) => {
    if (!isRecord(groupe) || !('libelle' in groupe)) return groupe
    change = true
    const { libelle: _libelle, ...reste } = groupe
    return reste
  })
  if (!change) return spec
  return { ...spec, anneau: { ...spec.anneau, groupes } } as T
}

/**
 * Fait entrer les anciens `libelle` de spec dans les entrées du document : un
 * nœud déjà écrit garde sa valeur ; sinon le libellé devient un nom écrit, ce
 * qui le préserve pendant la migration vers le document.
 */
export function appliquerLibellesLegacy(
  entrees: readonly NomGroupeDocument[],
  libelles: ReadonlyMap<string, string>,
): NomGroupeDocument[] {
  if (!libelles.size) return entrees.map((entree) => entree)
  const ecrites = new Set(entrees.filter((entree) => entree.auto === false && entree.groupeId).map((entree) => entree.groupeId))
  const out = entrees.filter((entree) => !libelles.has(entree.groupeId) || entree.auto === false).map((entree) => entree)
  for (const [groupeId, texte] of libelles) {
    if (ecrites.has(groupeId)) continue
    out.push({ groupeId, texte, auto: false, legacy: true })
  }
  return out
}

/**
 * La loi unique de réconciliation des noms de groupe : un résultat par groupe
 * du modèle, dans l'ordre des groupes. Un nœud écrit (`auto: false`) garde son
 * texte ; un nœud automatique (ou absent) porte le nom automatique du modèle ;
 * un groupe retiré du modèle n'apparaît plus (déterministe pour l'éditeur,
 * l'aperçu et la conversion).
 */
export function reconcilierNomsGroupes(
  groupesModele: readonly GroupeNomModele[],
  entrees: readonly NomGroupeDocument[],
): NomGroupeResolu[] {
  const parId = new Map<string, NomGroupeDocument>()
  for (const entree of entrees) {
    if (!entree.groupeId) continue
    const existante = parId.get(entree.groupeId)
    if (!existante) parId.set(entree.groupeId, entree)
    else if (existante.auto && entree.auto === false) parId.set(entree.groupeId, entree)
  }
  return groupesModele.map((groupe) => {
    const entree = parId.get(groupe.id) ?? null
    if (entree && entree.auto === false) {
      return { groupeId: groupe.id, auto: false, texte: entree.texte, entree }
    }
    return { groupeId: groupe.id, auto: true, texte: groupe.name ?? '', entree }
  })
}

/**
 * La spec de dialogue (jamais stockée) dont les `libelle` reflètent les noms
 * écrits du document pour le champ « Nom du groupe ». La spec d'une Figure ne
 * persiste jamais ce libellé : seul le nœud du document fait foi.
 */
export function specDialogueAvecNomsGroupes(
  spec: CahierFigureSpec,
  noms: readonly NomGroupeDocument[],
): CahierFigureSpec {
  const anneau = spec.anneau
  if (!anneau || !Array.isArray(anneau.groupes)) return spec
  const ecrits = new Map<string, NomGroupeDocument>()
  for (const nom of noms) {
    if (!nom.groupeId || nom.auto) continue
    if (!ecrits.has(nom.groupeId)) ecrits.set(nom.groupeId, nom)
  }
  const groupes = groupesAnneauIdentifies(anneau).map(({ id, groupe }) => {
    const nom = ecrits.get(id)
    if (!nom) return groupe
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

/** Ce que « Valider » demande pour le nom d'un groupe Anneau dans le document. */
export interface NomGroupeDialogue {
  groupeId: string
  /** `conserver` : le nœud existant reste tel quel ; `ecrire` : texte écrit ; `auto` : un nœud écrit vidé redevient automatique. */
  sorte: 'conserver' | 'ecrire' | 'auto'
  texte: string
}

/**
 * La loi du dialogue « Nom du groupe » : un résultat pour chaque groupe de la
 * spec finale qui a déjà un nœud dans le document ou un nom écrit à porter —
 * y compris un groupe neuf absent du conteneur et un ancien document sans
 * conteneur. Un libellé non vide devient un nœud écrit ; un nœud écrit vidé
 * redevient automatique ; un nœud écrit déjà vide ou auto reste tel quel.
 * Un groupe neuf sans nom écrit n'apparaît pas ici : la synchro du modèle
 * créera son nœud automatique, comme pour tout groupe sans nœud.
 */
export function planNomsGroupesDialogue(
  specFinale: unknown,
  entrees: readonly NomGroupeDocument[],
): NomGroupeDialogue[] {
  const groupes = groupesNomModeleDepuisSpec(specFinale)
  if (!groupes || groupes.length === 0) return []
  const libellesApres = new Map<string, string>()
  const anneau = (specFinale as { anneau: FigureAnneauSpec }).anneau
  for (const { id, groupe } of groupesAnneauIdentifies(anneau)) {
    const libelle = (groupe.libelle ?? '').trim()
    if (libelle) libellesApres.set(id, libelle)
  }
  const parId = new Map<string, NomGroupeDocument>()
  for (const entree of entrees) {
    if (!entree.groupeId || entree.legacy) continue
    if (!parId.has(entree.groupeId)) parId.set(entree.groupeId, entree)
  }
  const plan: NomGroupeDialogue[] = []
  for (const { id } of groupes) {
    const source = parId.get(id) ?? null
    const apresTexte = libellesApres.get(id) ?? ''
    if (apresTexte) {
      if (source && source.auto === false && source.texte.trim() === apresTexte) {
        plan.push({ groupeId: id, sorte: 'conserver', texte: apresTexte })
      } else {
        plan.push({ groupeId: id, sorte: 'ecrire', texte: apresTexte })
      }
      continue
    }
    if (!source) continue
    if (source.auto === false && source.texte.trim() !== '') {
      plan.push({ groupeId: id, sorte: 'auto', texte: '' })
    } else {
      plan.push({ groupeId: id, sorte: 'conserver', texte: source.texte })
    }
  }
  return plan
}

/**
 * Le conteneur JSON `figureGroupNames` d'une spec Anneau : réconcilie les
 * entrées existantes (et les anciens `libelle`) avec les groupes de la spec.
 * `null` hors Anneau ou sans groupe — le conteneur n'a alors rien à faire.
 */
export function construireConteneurNomsGroupesJson(
  spec: unknown,
  entreesExistantes: readonly NomGroupeDocument[] = [],
): CahierNode | null {
  const groupes = groupesNomModeleDepuisSpec(spec)
  if (!groupes || groupes.length === 0) return null
  const entrees = appliquerLibellesLegacy(entreesExistantes, libellesGroupesLegacy(spec))
  const resolus = reconcilierNomsGroupes(groupes, entrees)
  const content: CahierNode[] = resolus.map((res) => {
    const source = res.entree?.noeud && !res.entree.legacy ? res.entree.noeud : null
    if (res.auto) {
      if (source && source.type === NOM_NOEUD_NOM_GROUPE_FIGURE && isRecord(source.attrs) && source.attrs.auto !== false) {
        return source as CahierNode
      }
      return { type: NOM_NOEUD_NOM_GROUPE_FIGURE, attrs: { groupeId: res.groupeId, auto: true } }
    }
    if (source && source.type === NOM_NOEUD_NOM_GROUPE_FIGURE) return source as CahierNode
    return {
      type: NOM_NOEUD_NOM_GROUPE_FIGURE,
      attrs: { groupeId: res.groupeId, auto: false },
      ...(res.texte ? { content: [{ type: 'text', text: res.texte }] } : {}),
    }
  })
  return { type: NOM_NOEUD_GROUPES_NOM_FIGURE, content }
}

/** Le conteneur `figureGroupNames` initial d'une spec Anneau (sans existant). */
export function noeudGroupesNomPourSpec(spec: unknown): CahierNode | null {
  return construireConteneurNomsGroupesJson(spec, [])
}
