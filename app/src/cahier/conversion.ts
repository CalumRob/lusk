/**
 * Conversion from legacy Cahier schemas (v1/v2, Pages → Rangées → Blocs) to the
 * v3 document schema (one editor document per Page). This is the ONLY code that
 * knows the old model (ADR-0052 decision 4). It is deleted once no supported
 * link can carry v1/v2.
 */

import { isRecord } from '@/payload/semanticRows'

import { FIGURE_ALIGNMENTS, FIGURE_LEVELS, FIGURE_MARKS, type FigureLevel, type FigureMark } from './figure/types'
import { normaliserSpecFigure } from './figure/persistanceMarque'
import { SOURCES_LABEL } from './content'
import { emptyDocument, type CahierDocument, type CahierNode, type CahierMark , nextFigureId, NOM_NOEUD_GROUPES_NOM_FIGURE, ORDRE_NOEUDS_CONTENU_FIGURE } from './document'
import { attributReference } from './figure/referencesCouleur'
import {
  construireConteneurNomsGroupesJson, entreesNomsGroupesContenu, libellesGroupesLegacy, noeudGroupesNomPourSpec, sansLibellesGroupesAnneau,
} from './figure/anneau/noms'

/* ------------------------------------------------------------------ v1/v2 */

interface LegacyTextBloc { kind: 'text'; id: string; markdown: string }
interface LegacyFigureBloc { kind: 'figure'; id: string; figure: unknown }
type LegacyBloc = LegacyTextBloc | LegacyFigureBloc
interface LegacyColonne { poids: number; blocs: LegacyBloc[] }
interface LegacyRangee { id: string; alignement: 'haut' | 'centre'; colonnes: LegacyColonne[]; encadre?: string }
interface LegacyPage { id: string; title: string; rangees: LegacyRangee[] }
interface LegacyCahierV2 { schemaVersion: 2; id: string; title: string; pages: LegacyPage[] }

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => {
  const permitted = new Set(allowed)
  return Object.keys(value).every((key) => permitted.has(key))
}

const isFigureCell = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['resource', 'coordinates'])) return false
  if (typeof value.resource !== 'string' || value.resource.length === 0) return false
  if (!isRecord(value.coordinates)) return false
  return Object.values(value.coordinates).every((entry) => typeof entry === 'string')
}

function legacyFigureInvalidPath(value: unknown): string | null {
  // Reuse the same shape as v2 accepted.
  if (!isRecord(value)) return 'figure'
  if (!hasOnlyKeys(value, ['prereglage', 'mark', 'rows', 'encodings', 'display', 'texts', 'alignments'])) return 'figure'
  if (typeof value.prereglage !== 'string' || value.prereglage.length === 0) return 'figure.prereglage'
  if (typeof value.mark !== 'string' || !FIGURE_MARKS.includes(value.mark as FigureMark)) return 'figure.mark'
  const rows = value.rows
  if (!isRecord(rows)) return 'figure.rows'
  if (rows.kind !== 'level') return 'figure.rows'
  if (!hasOnlyKeys(rows, ['kind', 'level']) ||
      typeof rows.level !== 'string' || !FIGURE_LEVELS.includes(rows.level as FigureLevel)) return 'figure.rows'
  const encodings = value.encodings
  if (!isRecord(encodings) || !hasOnlyKeys(encodings, ['x', 'y', 'size', 'colour'])) return 'figure.encodings'
  for (const encoding of ['x', 'y', 'size'] as const) {
    const cell = encodings[encoding]
    if (cell !== undefined && !isFigureCell(cell)) return `figure.encodings.${encoding}`
  }
  // Parité avec le schéma courant : la Couleur admet un attribut de référence (#1369 r17).
  // Les choix de source ({kind:'source', par:...}) n'apparaissent jamais dans les payloads legacy : ils sont produits par la migration de colourSource après conversion.
  const colour = encodings.colour
  if (colour !== undefined && !isFigureCell(colour)
    && !(isRecord(colour) && hasOnlyKeys(colour, ['kind', 'attribute']) && colour.kind === 'reference'
      && typeof colour.attribute === 'string' && attributReference(colour.attribute))) {
    return 'figure.encodings.colour'
  }
  const display = value.display
  if (!isRecord(display) || !hasOnlyKeys(display, ['title', 'subtitle', 'axisTitles', 'legend', 'sources']) ||
      !['title', 'axisTitles', 'legend', 'sources'].every((key) => typeof display[key] === 'boolean') ||
      (display.subtitle !== undefined && typeof display.subtitle !== 'boolean')) return 'figure.display'
  const texts = value.texts
  if (!isRecord(texts) || !hasOnlyKeys(texts, ['title', 'subtitle', 'x', 'y', 'legend']) ||
      !['title', 'subtitle', 'x', 'y', 'legend'].every((key) => texts[key] === undefined || typeof texts[key] === 'string')) return 'figure.texts'
  const alignments = value.alignments
  if (alignments !== undefined) {
    const alignementsValides = FIGURE_ALIGNMENTS as readonly string[]
    if (!isRecord(alignments) || !hasOnlyKeys(alignments, ['title', 'subtitle']) ||
        !['title', 'subtitle'].every((key) => { const texte = alignments[key]; return texte === undefined || (typeof texte === 'string' && alignementsValides.includes(texte)) })) return 'figure.alignments'
  }
  return null
}

const RATIOS_COLONNES: Readonly<Record<number, readonly (readonly number[])[]>> = {
  1: [[1]], 2: [[1, 1], [2, 1], [1, 2]], 3: [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2]],
}
function ratioSensible(poids: readonly number[]): boolean {
  if (poids.some((part) => !Number.isInteger(part) || part < 1)) return false
  return (RATIOS_COLONNES[poids.length] ?? []).some((ratio) => ratio.every((part, index) => part === poids[index]))
}

const invalid = (detail: string) => ({ ok: false as const, detail })

/** Validate and normalize a v1/v2 payload into a LegacyCahierV2 shape. */
export function parseLegacyV1V2(valeur: unknown): { ok: true; cahier: LegacyCahierV2 } | { ok: false; detail: string } {
  if (!isRecord(valeur)) return invalid('cahier')
  if (valeur.schemaVersion !== 1 && valeur.schemaVersion !== 2) return invalid('schemaVersion')
  // Normalize v1 -> v2 shape
  let value: Record<string, unknown> = valeur
  if (valeur.schemaVersion === 1) {
    if (!Array.isArray(valeur.pages)) return invalid('pages')
    value = {
      ...valeur, schemaVersion: 2,
      pages: (valeur.pages as unknown[]).map((rawPage) => {
        if (!isRecord(rawPage) || !Array.isArray(rawPage.rangees)) return rawPage
        return {
          ...rawPage,
          rangees: (rawPage.rangees as unknown[]).map((rawRangee) => {
            if (!isRecord(rawRangee)) return rawRangee
            const colonnes = Array.isArray(rawRangee.colonnes)
              ? (rawRangee.colonnes as unknown[]).map((rawColonne) => {
                  if (!isRecord(rawColonne)) return rawColonne
                  return { poids: 1, blocs: Array.isArray(rawColonne.blocs) ? rawColonne.blocs : [] }
                })
              : rawRangee.colonnes
            return { id: rawRangee.id, alignement: 'haut', colonnes, ...(typeof rawRangee.encadre === 'string' ? { encadre: rawRangee.encadre } : {}) }
          }),
        }
      }),
    }
  }
  if (!hasOnlyKeys(value, ['schemaVersion', 'id', 'title', 'pages'])) return invalid('cahier')
  if (!isId(value.id)) return invalid('id')
  if (typeof value.title !== 'string') return invalid('title')
  if (!Array.isArray(value.pages) || value.pages.length === 0) return invalid('pages')

  const pageIds = new Set<string>()
  const rangeeIds = new Set<string>()
  const blocIds = new Set<string>()
  for (const [pageIndex, rawPage] of (value.pages as unknown[]).entries()) {
    const pagePath = `pages[${pageIndex}]`
    if (!isRecord(rawPage) || !hasOnlyKeys(rawPage, ['id', 'title', 'rangees'])) return invalid(pagePath)
    if (!isId(rawPage.id) || pageIds.has(rawPage.id)) return invalid(`${pagePath}.id`)
    pageIds.add(rawPage.id)
    if (typeof rawPage.title !== 'string') return invalid(`${pagePath}.title`)
    if (!Array.isArray(rawPage.rangees)) return invalid(`${pagePath}.rangees`)
    const encadresVus = new Set<string>()
    let encadrePrecedent: string | undefined
    for (const [rangeeIndex, rawRangee] of (rawPage.rangees as unknown[]).entries()) {
      const rangeePath = `${pagePath}.rangees[${rangeeIndex}]`
      if (!isRecord(rawRangee) || !hasOnlyKeys(rawRangee, ['id', 'alignement', 'colonnes', 'encadre'])) return invalid(rangeePath)
      if (!isId(rawRangee.id) || rangeeIds.has(rawRangee.id)) return invalid(`${rangeePath}.id`)
      rangeeIds.add(rawRangee.id)
      if (rawRangee.alignement !== 'haut' && rawRangee.alignement !== 'centre') return invalid(`${rangeePath}.alignement`)
      if (rawRangee.encadre !== undefined) {
        if (!isId(rawRangee.encadre)) return invalid(`${rangeePath}.encadre`)
        if (rawRangee.encadre !== encadrePrecedent) { if (encadresVus.has(rawRangee.encadre)) return invalid(`${rangeePath}.encadre`); encadresVus.add(rawRangee.encadre) }
        encadrePrecedent = rawRangee.encadre
      } else encadrePrecedent = undefined
      if (!Array.isArray(rawRangee.colonnes) || rawRangee.colonnes.length === 0 || rawRangee.colonnes.length > 3) return invalid(`${rangeePath}.colonnes`)
      const poidsColonnes: number[] = []
      for (const [colonneIndex, rawColonne] of (rawRangee.colonnes as unknown[]).entries()) {
        const colonnePath = `${rangeePath}.colonnes[${colonneIndex}]`
        if (!isRecord(rawColonne) || !hasOnlyKeys(rawColonne, ['poids', 'blocs'])) return invalid(colonnePath)
        if (!Number.isInteger(rawColonne.poids) || (rawColonne.poids as number) < 1) return invalid(`${colonnePath}.poids`)
        poidsColonnes.push(rawColonne.poids as number)
        if (!Array.isArray(rawColonne.blocs)) return invalid(`${colonnePath}.blocs`)
        for (const [blocIndex, rawBloc] of (rawColonne.blocs as unknown[]).entries()) {
          const blocPath = `${colonnePath}.blocs[${blocIndex}]`
          if (!isRecord(rawBloc)) return invalid(blocPath)
          if (rawBloc.kind === 'text') {
            if (!hasOnlyKeys(rawBloc, ['kind', 'id', 'markdown'])) return invalid(blocPath)
            if (typeof rawBloc.markdown !== 'string') return invalid(`${blocPath}.markdown`)
          } else if (rawBloc.kind === 'figure') {
            if (!hasOnlyKeys(rawBloc, ['kind', 'id', 'figure'])) return invalid(blocPath)
            const err = legacyFigureInvalidPath(rawBloc.figure); if (err) return invalid(`${blocPath}.${err}`)
          } else return invalid(`${blocPath}.kind`)
          if (!isId(rawBloc.id) || blocIds.has(rawBloc.id)) return invalid(`${blocPath}.id`)
          blocIds.add(rawBloc.id)
        }
      }
      if (!ratioSensible(poidsColonnes)) return invalid(`${rangeePath}.colonnes`)
    }
  }
  return { ok: true, cahier: value as unknown as LegacyCahierV2 }
}

/* ----------------------------------------------------- markdown -> nodes */

function inlineMarks(text: string): CahierNode[] {
  // Parse **bold** and *italic* (same subset as atelier/markdown.ts) into text nodes with marks.
  const out: CahierNode[] = []
  const push = (t: string, marks?: CahierMark[]) => { if (!t) return; const node: CahierNode = { type: 'text', text: t }; if (marks && marks.length) node.marks = marks; out.push(node) }
  const parse = (src: string, marks: CahierMark[]): void => {
    let j = 0; let buf = ''
    const flush = () => { if (buf) { push(buf, marks); buf = '' } }
    while (j < src.length) {
      if (src.startsWith('**', j)) {
        const k = src.indexOf('**', j + 2)
        if (k > j + 2) { flush(); parse(src.slice(j + 2, k), [...marks, { type: 'bold' }]); j = k + 2; continue }
      }
      if (src[j] === '*' && src[j + 1] !== '*' && src[j + 1] !== ' ' && src[j + 1] !== undefined) {
        // find closing single *
        let k = j + 1
        let found = -1
        while (k < src.length) { if (src[k] === '*' && src[k + 1] !== '*' && src[k - 1] !== '*' && src[k - 1] !== ' ') { found = k; break } k++ }
        if (found > j + 1) { flush(); parse(src.slice(j + 1, found), [...marks, { type: 'italic' }]); j = found + 1; continue }
      }
      buf += src[j]; j++
    }
    flush()
  }
  parse(text, [])
  return out.length ? out : []
}

function paragraphFromText(text: string): CahierNode {
  const content = inlineMarks(text)
  const node: CahierNode = { type: 'paragraph' }
  if (content.length) node.content = content
  return node
}

function markdownToBlocks(markdown: string): CahierNode[] {
  const src = (markdown ?? '').replace(/\r/g, '')
  if (!src.trim()) return [paragraphFromText('')]
  const lines = src.split('\n')
  const out: CahierNode[] = []
  let i = 0
  const TITRE = /^(#{2,3}) (.+)$/
  const PUCE = /^- (.*)$/
  const NUM = /^\d+\. (.*)$/
  while (i < lines.length) {
    const line = lines[i]!
    if (!line.trim()) { i++; continue }
    const titre = TITRE.exec(line)
    if (titre) {
      const level = titre[1]!.length === 2 ? 2 : 3
      const node: CahierNode = { type: 'heading', attrs: { level } }
      const content = inlineMarks(titre[2]!.trim())
      if (content.length) node.content = content
      out.push(node); i++; continue
    }
    const listKind = PUCE.test(line) ? 'bulletList' : NUM.test(line) ? 'orderedList' : null
    if (listKind) {
      const motif = listKind === 'bulletList' ? PUCE : NUM
      const items: CahierNode[] = []
      while (i < lines.length && motif.test(lines[i]!)) {
        const m = motif.exec(lines[i]!)!
        items.push({ type: 'listItem', content: [paragraphFromText(m[1]!.trim())] })
        i++
      }
      out.push({ type: listKind, content: items })
      continue
    }
    // paragraph: consume contiguous non-empty, non-special lines
    const parts: string[] = []
    while (i < lines.length && lines[i]!.trim() && !TITRE.test(lines[i]!) && !PUCE.test(lines[i]!) && !NUM.test(lines[i]!)) {
      parts.push(lines[i]!.trim()); i++
    }
    // join with hard breaks to preserve single line breaks within a block
    const joined = parts.join('\n')
    const node: CahierNode = { type: 'paragraph' }
    const content: CahierNode[] = []
    const segments = joined.split('\n')
    segments.forEach((seg, idx) => {
      content.push(...inlineMarks(seg))
      if (idx < segments.length - 1) content.push({ type: 'hardBreak' })
    })
    if (content.length) node.content = content
    out.push(node)
  }
  return out.length ? out : [paragraphFromText('')]
}

/* --------------------------------------------------------- v2 -> document */

function figureNode(spec: unknown): CahierNode {
  return { type: 'figure', attrs: { spec, id: nextFigureId() }, content: figureTextContentFromSpec(spec) }
}

function blocToNodes(bloc: LegacyBloc): CahierNode[] {
  if (bloc.kind === 'figure') return [figureNode(bloc.figure)]
  return markdownToBlocks(bloc.markdown ?? '')
}

function makeCell(content: CahierNode[], attrs: Record<string, unknown> = {}): CahierNode {
  return { type: 'tableCell', attrs, content: content.length ? content : [{ type: 'paragraph' }] }
}

function encadreCellAttrs(): Record<string, unknown> {
  return {
    background: 'var(--cahier-encadre-fond)',
    borderTop: true, borderRight: true, borderBottom: true, borderLeft: true,
    borderColor: 'var(--cahier-encadre-bordure)', borderWidth: 1,
    padding: 'normal', verticalAlign: 'top',
  }
}

function borderlessCellAttrs(): Record<string, unknown> {
  return { borderTop: false, borderRight: false, borderBottom: false, borderLeft: false, padding: 'normal', verticalAlign: 'top' }
}


function rangeeToNodes(rangee: LegacyRangee): CahierNode[] {
  const cols = rangee.colonnes
  const vAlign = rangee.alignement === 'centre' ? 'middle' : 'top'
  // Single column, single bloc figure and nothing else? emit figure directly.
  if (cols.length === 1) {
    const blocs = cols[0]!.blocs
    if (blocs.length === 1 && blocs[0]!.kind === 'figure' && !rangee.encadre) {
      return [figureNode(blocs[0]!.figure)]
    }
    const content = blocs.flatMap(blocToNodes)
    if (!rangee.encadre) return content.length ? content : [{ type: 'paragraph' }]
    return [{ type: 'table', content: [{ type: 'tableRow', content: [makeCell(content.length ? content : [{ type: 'paragraph' }], { ...encadreCellAttrs(), verticalAlign: vAlign })] }] }]
  }
  // Multiple columns: a borderless table (layout). If encadré, style cells as encadré.
  const isEncadre = !!rangee.encadre
  const total = cols.reduce((s, c) => s + (c.poids || 1), 0)
  const row: CahierNode = {
    type: 'tableRow',
    content: cols.map((col) => {
      const content = col.blocs.flatMap(blocToNodes)
      const attrs = { ...(isEncadre ? encadreCellAttrs() : borderlessCellAttrs()), verticalAlign: vAlign } as Record<string, unknown>
      // proportional width hint (out of 1000) so ratios survive
      attrs.colwidth = [Math.max(50, Math.round(((col.poids || 1) / total) * 1000))]
      return makeCell(content.length ? content : [{ type: 'paragraph' }], attrs)
    }),
  }
  return [{ type: 'table', content: [row] }]
}

function legacyPageToDocument(page: LegacyPage): CahierDocument {
  const content: CahierNode[] = []
  for (const rangee of page.rangees) {
    content.push(...rangeeToNodes(rangee))
  }
  if (content.length === 0) return emptyDocument()
  // Ensure doc has at least one block
  return { type: 'doc', content }
}

export function convertLegacyCahier(legacy: LegacyCahierV2): { id: string; title: string; pages: { id: string; title: string; document: CahierDocument }[] } {
  return {
    id: legacy.id,
    title: legacy.title,
    pages: legacy.pages.map((p) => ({ id: p.id, title: p.title, document: legacyPageToDocument(p) })),
  }
}

function textNode(text: string): CahierNode {
  return { type: 'text', text }
}

function figureTextBlock(type: string, text: string | undefined, textAlign?: string, auto = true): CahierNode {
  const attrs: Record<string, unknown> = { auto }
  if (textAlign) attrs.textAlign = textAlign
  const node: CahierNode = { type, attrs }
  const t = (text ?? '').trim()
  if (t) node.content = [textNode(t)]
  return node
}

function specText(spec: unknown, key: string): string | undefined {
  if (!isRecord(spec)) return undefined
  const texts = spec.texts
  if (!isRecord(texts)) return undefined
  const v = texts[key]
  return typeof v === 'string' && v.trim() ? v : undefined
}

function specHasText(spec: unknown, key: string): boolean {
  return specText(spec, key) !== undefined
}

function specAlign(spec: unknown, key: 'title' | 'subtitle'): string | undefined {
  if (!isRecord(spec)) return undefined
  const a = spec.alignments
  if (!isRecord(a)) return undefined
  const v = a[key]
  return typeof v === 'string' ? v : undefined
}

function prefixSourceLabel(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  const prefix = `${SOURCES_LABEL} : `
  return text.startsWith(prefix) || text.startsWith(`${SOURCES_LABEL} :`) ? text : `${prefix}${text}`
}

/**
 * Build the figure text child nodes from a legacy figure spec. An Anneau
 * figure also carries its group-names container (#1600), with one automatic
 * child per current group.
 */
export function figureTextContentFromSpec(spec: unknown): CahierNode[] {
  const alignTitle = specAlign(spec, 'title')
  const alignSubtitle = specAlign(spec, 'subtitle')
  const textes = [
    figureTextBlock('figureTitle', specText(spec, 'title'), alignTitle && alignTitle !== 'gauche' ? (alignTitle === 'centre' ? 'center' : alignTitle) : undefined, !specHasText(spec, 'title')),
    figureTextBlock('figureSubtitle', specText(spec, 'subtitle'), alignSubtitle && alignSubtitle !== 'gauche' ? (alignSubtitle === 'centre' ? 'center' : alignSubtitle) : undefined, !specHasText(spec, 'subtitle')),
    figureTextBlock('figureAxisX', specText(spec, 'x'), undefined, !specHasText(spec, 'x')),
    figureTextBlock('figureAxisY', specText(spec, 'y'), undefined, !specHasText(spec, 'y')),
    figureTextBlock('figureLegend', specText(spec, 'legend'), undefined, !specHasText(spec, 'legend')),
    figureTextBlock('figureSource', prefixSourceLabel(specText(spec, 'source')), undefined, !specHasText(spec, 'source')),
  ]
  const nomsGroupes = noeudGroupesNomPourSpec(spec)
  if (!nomsGroupes) return textes
  return [...textes.slice(0, 4), nomsGroupes, ...textes.slice(4)]
}

/**
 * Couture de montée de version des parts de Figure avant validation :
 * délègue aux facettes de persistance de marque (ADR-0058 décision 5).
 * Sans clé historique, la spec traverse inchangée.
 */
function upgradeFigureSpec(spec: unknown): unknown {
  if (!isRecord(spec)) return spec
  return normaliserSpecFigure(spec)
}

/** Position d'insertion d'un nœud dans un contenu de Figure, selon l'ordre canonique. */
function positionOrdreFigure(content: readonly CahierNode[], type: string): number {
  const ordre = ORDRE_NOEUDS_CONTENU_FIGURE as readonly string[]
  const rang = ordre.indexOf(type)
  for (let i = 0; i < content.length; i++) {
    const child = content[i]
    const rangChild = isRecord(child) && typeof child.type === 'string' ? ordre.indexOf(child.type) : -1
    if (rangChild > rang) return i
  }
  return content.length
}

/**
 * Replace le conteneur de noms de groupe d'un contenu de Figure (ou le retire
 * s'il n'a plus lieu). Un conteneur absent reste absent (#1607 : sa présence
 * est la vérité) ; seul un ancien `libelle` de spec le crée pour migrer le nom
 * écrit (#1600).
 */
function contenuAvecNomsGroupes(content: CahierNode[], spec: unknown): CahierNode[] {
  const aConteneur = content.some((child) => isRecord(child) && child.type === NOM_NOEUD_GROUPES_NOM_FIGURE)
  const aLibelleLegacy = libellesGroupesLegacy(spec).size > 0
  const sansConteneur = content.filter((child) => !(isRecord(child) && child.type === NOM_NOEUD_GROUPES_NOM_FIGURE))
  if (!aConteneur && !aLibelleLegacy) return sansConteneur
  const entrees = entreesNomsGroupesContenu(content)
  const conteneur = construireConteneurNomsGroupesJson(spec, entrees)
  if (!conteneur) return sansConteneur
  const position = positionOrdreFigure(sansConteneur, NOM_NOEUD_GROUPES_NOM_FIGURE)
  return [...sansConteneur.slice(0, position), conteneur, ...sansConteneur.slice(position)]
}

/** L'ancien `display` de texte : sa valeur fausse retire le nœud correspondant. */
const LEGACY_TEXTE_DISPLAY: Readonly<Record<string, readonly string[]>> = {
  title: ['figureTitle'],
  subtitle: ['figureSubtitle'],
  axisTitles: ['figureAxisX', 'figureAxisY'],
  legend: ['figureLegend'],
  sources: ['figureSource'],
}

function migrerAffichageTexte(spec: Record<string, unknown>): { spec: Record<string, unknown>; retires: Set<string> } {
  const display = spec.display
  if (!isRecord(display)) return { spec, retires: new Set() }
  const retires = new Set<string>()
  let legacy = false
  for (const [cle, types] of Object.entries(LEGACY_TEXTE_DISPLAY)) {
    if (!(cle in display)) continue
    legacy = true
    if (display[cle] === false) for (const type of types) retires.add(type)
  }
  if (!legacy) return { spec, retires }
  const displayNettoye: Record<string, unknown> = {}
  for (const cle of ['points', 'names'] as const) {
    if (display[cle] !== undefined) displayNettoye[cle] = display[cle]
  }
  return { spec: { ...spec, display: displayNettoye }, retires }
}

function upgradeFigureNode(node: CahierNode): CahierNode {
  if (node.type !== 'figure') return node
  const attrs = isRecord(node.attrs) ? { ...(node.attrs as Record<string, unknown>) } : {}
  if (typeof attrs.id !== 'string' || !attrs.id) attrs.id = nextFigureId()
  let specPourNoms: unknown = attrs.spec
  let retires = new Set<string>()
  if ('spec' in attrs) {
    const spec = attrs.spec
    let migre: unknown = upgradeFigureSpec(spec)
    if (isRecord(migre)) {
      const affichage = migrerAffichageTexte(migre)
      migre = affichage.spec
      retires = affichage.retires
    }
    specPourNoms = migre
    // Un ancien libelle écrit migre vers le nœud `figureGroupName` ; la spec
    // ne le garde jamais (#1600).
    attrs.spec = sansLibellesGroupesAnneau(migre)
  }
  // Content already present: an ordered subset (possibly empty — Figure nue)
  // is kept as-is; only the group-names container is reconciled through the
  // one shared owner.
  if (Array.isArray(node.content)) {
    const content = node.content as CahierNode[]
    if (content.length === 0) return { ...node, attrs, content }
    const sansRetires = retires.size
      ? content.filter((child) => !(isRecord(child) && typeof child.type === 'string' && retires.has(child.type)))
      : content
    const suivant = contenuAvecNomsGroupes(sansRetires, specPourNoms)
    const identique = suivant.length === sansRetires.length && suivant.every((child, index) => child === sansRetires[index])
      && sansRetires.length === content.length
    if (!identique) return { ...node, attrs, content: suivant }
    return { ...node, attrs }
  }
  const contenu = figureTextContentFromSpec(specPourNoms)
    .filter((child) => !(isRecord(child) && typeof child.type === 'string' && retires.has(child.type)))
  return { ...node, attrs, content: contenu }
}

/** Upgrade v3 documents: figures with texts in spec.texts but no content get content nodes (and an Anneau carries its group-names container, #1600). */
export function upgradeV3FigureNodes(doc: CahierDocument): CahierDocument {
  if (!doc || !Array.isArray(doc.content)) return doc
  const walk = (node: CahierNode): CahierNode => {
    const base = upgradeFigureNode(node)
    if (!Array.isArray(base.content)) return base
    let changed = base !== node
    const content = (base.content as CahierNode[]).map((child) => {
      const upgraded = walk(child)
      if (upgraded !== child) changed = true
      return upgraded
    })
    return changed ? { ...base, content } : base
  }
  return { ...doc, content: (doc.content as CahierNode[]).map(walk) }
}
