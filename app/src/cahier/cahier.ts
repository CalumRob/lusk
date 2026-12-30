/**
 * Le Cahier (ADR-0051, ADR-0052) — Pages, chacune un document.
 *
 * Module pur : aucun Vue, aucune I/O, aucune valeur dérivée. Le corps d'une
 * Page est le JSON du document de l'éditeur, sous le schéma Lusk fermé
 * (`document.ts`). L'enveloppe (version, id, titre, Pages) appartient à ce
 * module ; le contenu appartient au schéma du document.
 *
 * Une version inconnue est refusée par son nom ; un Cahier invalide nomme le
 * champ fautif, jamais un demi-Cahier. Les versions 1 et 2 (Pages → Rangées →
 * Blocs) sont converties une fois, à l'ouverture, par `conversion.ts`.
 */

import { isRecord } from '@/payload/semanticRows'
import { lireSelectionCanonique, type SelectionComparaison } from '@/fiche/comparisonContext'
import { randomUuid } from '@/uuid'

import { choixDeLaPageLabel, DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE, figureDeLaPageLabel, regleDeLaPageLabel, regleDuModeleLabel } from './content'
import { CAHIER_SCHEMA_VERSION, documentHasSources, documentFigures, documentInvalidPath, emptyDocument, type CahierDocument } from './document'
import { convertLegacyCahier, parseLegacyV1V2, upgradeV3FigureNodes } from './conversion'
import type { CahierFigureSpec, CahierFigureSpecResolu } from './figure/types'
import { cleCibleSegment, idBarre, sousBarres } from './figure/barres/types'
import { listeConditionsInvalidePath, regleSpecInvalidePath } from './regles/validation'
import {
  LISTE_CONDITIONS_VIDE, resoudreSpecFigure, utilisationsParLettre,
  type ListeConditionsCahier, type SourceUtilisationCondition, type UtilisationCondition,
} from './conditions/listeCahier'

export type { ListeConditionsCahier }
export { LISTE_CONDITIONS_VIDE }

export { CAHIER_SCHEMA_VERSION }
export type { CahierDocument }

export interface CahierPage {
  id: string
  title: string
  document: CahierDocument
  /**
   * La Règle de Page (#1631, ADR-0059 §6) : absente = la Page paraît partout ;
   * présente, la Page est absente — sommaire, pagination, Aperçu, chaque
   * Format — là où elle n'est pas Oui pour le territoire. Forme fermée
   * ADR-0052 (`regles/validation.ts`), même enveloppe que le Filtre.
   */
  regle?: string
}

export interface CahierTerritoire {
  type: 'commune' | 'epci' | 'departement' | 'region'
  id: string
  nom?: string
}

/**
 * La forme de référence d'une copie ouverte depuis le dépôt (#1279) :
 * l'identité de contenu du fichier publié, jamais son contenu copié.
 * Un Cahier en référence n'a pas de Pages ; la première édition le
 * matérialise (voir `publication.ts`).
 */
export interface ReferencePubliee {
  identite: string
}

export interface Cahier {
  schemaVersion: typeof CAHIER_SCHEMA_VERSION
  id: string
  title: string
  pages: CahierPage[]
  /** Le territoire auquel ce Cahier s'applique ; absent = ouvert. */
  territoire?: CahierTerritoire | null
  /** La sélection de comparaison (état URL), portée par l'en-tête. */
  comparaison?: SelectionComparaison
  /** La référence au fichier publié dont ce Cahier est la copie (#1279). */
  reference?: ReferencePubliee
  /**
   * La liste des Conditions du Cahier (#1654, ADR-0060 décision 1) : lettres
   * permanentes jamais réutilisées ; les filtres de figure et les Règles de
   * Page ne sont que des expressions sur ces lettres. Absente = liste vide.
   */
  conditions?: ListeConditionsCahier
  /**
   * La Règle de Modèle (#1655, ADR-0060 décision 4) : absente ou vide = le
   * Modèle est proposé partout ; présente, il n’est proposé pour un
   * territoire que là où elle est Oui — bandeau dans l’Atelier, message
   * dans le Cahier publié ouvert directement. Même forme fermée que la
   * Règle de Page (expression sur les lettres de `conditions`).
   */
  regle?: string
}

type CahierRejection = 'unknown-version' | 'invalid'

type CahierValidation =
  | { ok: true; cahier: Cahier }
  | { ok: false; rejection: CahierRejection; detail: string }

function newCahierId(prefix: 'cahier' | 'page' | 'rangee' | 'colonne' | 'bloc' | 'encadre'): string {
  return `${prefix}-${randomUuid()}`
}

export function emptyPage(
  id: string = newCahierId('page'),
  title: string = DEFAULT_PAGE_TITLE,
): CahierPage {
  return { id, title, document: emptyDocument() }
}

export function emptyCahier(
  id: string = newCahierId('cahier'),
  title: string = DEFAULT_CAHIER_TITLE,
  pageTitle: string = DEFAULT_PAGE_TITLE,
): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id,
    title,
    pages: [emptyPage(undefined, pageTitle)],
    territoire: null,
    comparaison: { etat: 'defaut' },
  }
}

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => {
  const permitted = new Set(allowed)
  return Object.keys(value).every((key) => permitted.has(key))
}
const invalid = (detail: string): CahierValidation => ({ ok: false, rejection: 'invalid', detail })
const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0

/**
 * Le chemin fautif d'une expression de Branche d'un document (#1657), ou
 * null : chaque Branche hors « Sinon » passe par `regleSpecInvalidePath` sur
 * la liste du Cahier — une seule loi d'expression de Règle, jamais une
 * seconde lecture. Le document a déjà passé `documentInvalidPath` : ici ne
 * vivent que les lettres, absentes ou relatives au territoire.
 */
function expressionsBranchesInvalidePath(
  doc: CahierDocument,
  pagePath: string,
  liste: ListeConditionsCahier,
): string | null {
  let rangChoix = -1
  const visite = (noeud: unknown): string | null => {
    if (!isRecord(noeud)) return null
    if (noeud.type === 'choix' && Array.isArray(noeud.content)) {
      rangChoix += 1
      const rang = rangChoix
      for (let i = 0; i < noeud.content.length - 1; i += 1) {
        const branche = noeud.content[i]
        if (!isRecord(branche)) continue
        const expression = isRecord(branche.attrs) ? branche.attrs.expression : undefined
        if (typeof expression !== 'string') continue
        const err = regleSpecInvalidePath(expression, `${pagePath}.document.choix[${rang}].content[${i}].attrs.expression`, liste)
        if (err) return err
      }
      return null
    }
    if (Array.isArray(noeud.content)) {
      for (const enfant of noeud.content) {
        const err = visite(enfant)
        if (err) return err
      }
    }
    return null
  }
  return visite(doc)
}

/**
 * Valide un Cahier venu de l'appareil, d'un fragment ou d'un fichier.
 *
 * - Les versions 1 et 2 sont converties vers la forme courante (v3) avant
 *   validation du document ; toute autre version est refusée en `unknown-version`.
 * - Toute autre erreur est `invalid` et `detail` porte le chemin du champ fautif.
 * - Les identifiants sont uniques par famille (Pages).
 */
export function parseCahier(valeur: unknown): CahierValidation {
  if (!isRecord(valeur)) return invalid('cahier')
  if (!('schemaVersion' in valeur)) return invalid('schemaVersion')
  if (valeur.schemaVersion === 1 || valeur.schemaVersion === 2) {
    const legacy = parseLegacyV1V2(valeur)
    if (!legacy.ok) return { ok: false, rejection: 'invalid', detail: legacy.detail }
    const converted = convertLegacyCahier(legacy.cahier)
    return parseCahier({ schemaVersion: CAHIER_SCHEMA_VERSION, ...converted })
  }
  if (valeur.schemaVersion !== CAHIER_SCHEMA_VERSION) {
    return { ok: false, rejection: 'unknown-version', detail: 'schemaVersion' }
  }
  if (!hasOnlyKeys(valeur, ['schemaVersion', 'id', 'title', 'pages', 'territoire', 'comparaison', 'reference', 'conditions', 'regle'])) return invalid('cahier')
  if (!isId(valeur.id)) return invalid('id')
  if (typeof valeur.title !== 'string') return invalid('title')
  if (!Array.isArray(valeur.pages)) return invalid('pages')
  // La référence au dépôt (#1279) : identité non vide, forme fermée. Sans
  // Pages, seul un Cahier en référence est lisible ; avec des Pages, la
  // référence n'a pas de sens (le contenu est déjà là).
  let reference: ReferencePubliee | undefined
  if ('reference' in valeur && valeur.reference !== undefined) {
    const r = valeur.reference
    if (!isRecord(r) || !hasOnlyKeys(r, ['identite'])) return invalid('reference')
    if (!isId(r.identite)) return invalid('reference.identite')
    reference = { identite: r.identite }
  }
  if (valeur.pages.length === 0 && !reference) return invalid('pages')
  if (valeur.pages.length > 0 && reference) return invalid('reference')

  // La liste des Conditions du Cahier (#1654) : forme fermée, compteur qui
  // ne réattribue jamais une lettre. Validée avant les Pages : les Règles
  // (slice expressions) se lisent ensuite sur cette liste.
  let conditions: ListeConditionsCahier | undefined
  if ('conditions' in valeur && valeur.conditions !== undefined) {
    const conditionsErr = listeConditionsInvalidePath(valeur.conditions, 'conditions')
    if (conditionsErr) return invalid(conditionsErr)
    conditions = valeur.conditions as ListeConditionsCahier
  }

  // La Règle de Modèle (#1655) : même forme fermée que celle d’une Page,
  // lue sur la même liste. Vide = aucune Règle, jamais écrite.
  let regleModele: string | undefined
  if ('regle' in valeur && valeur.regle !== undefined) {
    const regleErr = regleSpecInvalidePath(valeur.regle, 'regle', conditions ?? LISTE_CONDITIONS_VIDE)
    if (regleErr) return invalid(regleErr)
    if (typeof valeur.regle === 'string' && valeur.regle.trim()) regleModele = valeur.regle
  }

  const pageIds = new Set<string>()
  const pages: CahierPage[] = []
  for (const [pageIndex, rawPage] of valeur.pages.entries()) {
    const pagePath = `pages[${pageIndex}]`
    if (!isRecord(rawPage) || !hasOnlyKeys(rawPage, ['id', 'title', 'document', 'regle'])) return invalid(pagePath)
    if (!isId(rawPage.id)) return invalid(`${pagePath}.id`)
    if (pageIds.has(rawPage.id)) return invalid(`${pagePath}.id`)
    pageIds.add(rawPage.id)
    if (typeof rawPage.title !== 'string') return invalid(`${pagePath}.title`)
    const migratedDoc = upgradeV3FigureNodes(rawPage.document as CahierDocument)
    const docErr = documentInvalidPath(migratedDoc)
    if (docErr) return invalid(`${pagePath}.${docErr}`)
    // Les expressions des Branches (#1657) se lisent sur la même liste, avec
    // la même loi que la Règle de Page (`regleSpecInvalidePath`) : illisible,
    // lettre absente ou Condition relative = fichier refusé ; vide =
    // Branche incomplète, jamais Oui, licite et signalée en « Modifier ».
    const branchesErr = expressionsBranchesInvalidePath(migratedDoc, pagePath, conditions ?? LISTE_CONDITIONS_VIDE)
    if (branchesErr) return invalid(branchesErr)
    let regle: string | undefined
    if (rawPage.regle !== undefined) {
      const regleErr = regleSpecInvalidePath(rawPage.regle, `${pagePath}.regle`, conditions ?? LISTE_CONDITIONS_VIDE)
      if (regleErr) return invalid(regleErr)
      regle = rawPage.regle as string
    }
    pages.push({ id: rawPage.id, title: rawPage.title, document: migratedDoc as CahierDocument, ...(regle ? { regle } : {}) })
  }
  const cahier: Cahier = { schemaVersion: CAHIER_SCHEMA_VERSION, id: valeur.id, title: valeur.title, pages }
  if (reference) cahier.reference = reference
  if (conditions) cahier.conditions = conditions
  if (regleModele) cahier.regle = regleModele
  if ('territoire' in valeur && valeur.territoire !== undefined && valeur.territoire !== null) {
    const t = valeur.territoire
    if (!isRecord(t) || !hasOnlyKeys(t, ['type', 'id', 'nom'])) return invalid('territoire')
    if (typeof t.type !== 'string' || !['commune','epci','departement','region'].includes(t.type)) return invalid('territoire.type')
    if (!isId(t.id)) return invalid('territoire.id')
    if (t.nom !== undefined && typeof t.nom !== 'string') return invalid('territoire.nom')
    cahier.territoire = { type: t.type as CahierTerritoire['type'], id: t.id, ...(typeof t.nom === 'string' ? { nom: t.nom } : {}) }
  } else if ('territoire' in valeur && valeur.territoire === null) {
    cahier.territoire = null
  }
  if ('comparaison' in valeur && valeur.comparaison !== undefined) {
    // Une valeur invalide retombe sur le contexte par défaut, jamais un demi-état.
    cahier.comparaison = lireSelectionCanonique(valeur.comparaison) ?? { etat: 'defaut' }
  }
  return { ok: true, cahier }
}

export function pageHasContent(page: CahierPage): boolean {
  const doc = page.document
  const content = doc.content
  if (!Array.isArray(content) || content.length === 0) return false
  // A single empty paragraph counts as empty.
  if (content.length === 1) {
    const n = content[0] as Record<string, unknown>
    if (n.type === 'paragraph' && (!Array.isArray(n.content) || n.content.length === 0)) return false
  }
  return true
}

/**
 * Les Figures d'une Page, dans l'ordre de lecture, RÉSOLUES sur la liste
 * des Conditions du Cahier (#1654) : la forme du moteur, jamais la forme
 * stockée. Sans liste (défaut), les expressions ne nomment rien — les
 * figures sans filtre sont inchangées.
 */
export function pageFigures(
  page: CahierPage,
  liste: ListeConditionsCahier = LISTE_CONDITIONS_VIDE,
): CahierFigureSpecResolu[] {
  return (documentFigures(page.document) as CahierFigureSpec[])
    .map((spec) => resoudreSpecFigure(spec, liste))
}

/** Les Figures d'un Cahier, toutes Pages confondues, résolues sur sa liste. */
export function cahierFigures(cahier: Cahier): CahierFigureSpecResolu[] {
  const liste = cahier.conditions ?? LISTE_CONDITIONS_VIDE
  return cahier.pages.flatMap((page) => pageFigures(page, liste))
}

/**
 * Toutes les expressions du Cahier qui nomment des Conditions (#1654, #1655) :
 * filtres de figures et de leurs segments/parts, Règles de Page et Règle de
 * Modèle — chacune libellée pour l'auteur (« utilisée par… », refus).
 */
/** Les Figures d'un document avec leurs ids de nœud, dans l'ordre du document. */
function figuresAvecIds(document: CahierDocument): Array<{ id: string; spec: CahierFigureSpec }> {
  const out: Array<{ id: string; spec: CahierFigureSpec }> = []
  const visite = (noeud: unknown): void => {
    if (!noeud || typeof noeud !== 'object') return
    const rec = noeud as { type?: string; attrs?: { id?: unknown; spec?: unknown }; content?: unknown[] }
    if (rec.type === 'figure') {
      out.push({ id: String(rec.attrs?.id ?? ''), spec: rec.attrs?.spec as CahierFigureSpec })
    }
    if (Array.isArray(rec.content)) {
      for (const enfant of rec.content) visite(enfant)
    }
  }
  visite(document)
  return out
}

/** La clef de portée de la Règle de Modèle dans les usages de Conditions (#1655 revue) : une seule constante, Cahier et éditeur. */
export const CLEF_REGLE_MODELE = 'modele:regle'

export function expressionsDuCahier(cahier: Cahier): SourceUtilisationCondition[] {
  const out: SourceUtilisationCondition[] = []
  if (cahier.regle?.trim()) {
    out.push({ clef: CLEF_REGLE_MODELE, libelle: regleDuModeleLabel(cahier.title), expression: cahier.regle })
  }
  for (const page of cahier.pages) {
    const libelleFigure = figureDeLaPageLabel(page.title)
    if (page.regle?.trim()) {
      out.push({ clef: `${page.id}:regle`, libelle: regleDeLaPageLabel(page.title), expression: page.regle })
    }
    // Les expressions des Branches des Choix (#1657) : mêmes usages, mêmes
    // refus de suppression — la clef nomme la Branche dans sa Page.
    let rangChoix = -1
    const visiteChoix = (noeud: unknown): void => {
      if (!isRecord(noeud)) return
      if (noeud.type === 'choix' && Array.isArray(noeud.content)) {
        rangChoix += 1
        const rang = rangChoix
        const branches = noeud.content
        branches.forEach((branche, rangBranche) => {
          if (rangBranche >= branches.length - 1 || !isRecord(branche)) return
          const expression = isRecord(branche.attrs) ? branche.attrs.expression : undefined
          if (typeof expression === 'string' && expression.trim()) {
            out.push({
              clef: `${page.id}:choix:${rang}:${rangBranche}`,
              libelle: choixDeLaPageLabel(page.title),
              expression,
            })
          }
        })
        return
      }
      if (Array.isArray(noeud.content)) noeud.content.forEach(visiteChoix)
    }
    visiteChoix(page.document)
    for (const { id: figureId, spec } of figuresAvecIds(page.document)) {
      const clefFigure = `${page.id}:${figureId}`
      if (spec.filtre?.trim()) out.push({ clef: clefFigure, libelle: libelleFigure, expression: spec.filtre })
      if (spec.bars) {
        for (const sous of sousBarres(spec.bars)) {
          const barId = idBarre(sous.barre, sous.indexPlat)
          sous.barre.segments.forEach((segment, indexSegment) => {
            if (segment.filtre?.trim()) {
              out.push({
                clef: `${clefFigure}:seg:${cleCibleSegment(barId, indexSegment)}`,
                libelle: libelleFigure,
                expression: segment.filtre,
              })
            }
          })
        }
      }
      ;(spec.anneau?.groupes ?? []).forEach((groupe, indexGroupe) => {
        groupe.rings.forEach((ring, indexRing) => {
          ring.parts.forEach((part, indexPart) => {
            if (part.filtre?.trim()) {
              out.push({
                clef: `${clefFigure}:part:${indexGroupe}:${indexRing}:${indexPart}`,
                libelle: libelleFigure,
                expression: part.filtre,
              })
            }
          })
        })
      })
    }
  }
  return out
}

/** Les utilisations de chaque lettre dans le Cahier : lettre → usages (« utilisée par… »). */
export function utilisationsConditionsDuCahier(cahier: Cahier): Record<string, UtilisationCondition[]> {
  return utilisationsParLettre(expressionsDuCahier(cahier))
}

/**
 * Les Sources d'un Cahier n'existent que s'il montre au moins une Figure.
 * (Les Images en montreront aussi quand elles existeront.)
 */
export function cahierMontreSources(cahier: Cahier): boolean {
  return cahier.pages.some((page) => documentHasSources(page.document))
}
