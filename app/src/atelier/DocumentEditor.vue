<script setup lang="ts">
/**
 * Tiptap editor for one Cahier Page (Modifier mode). Imports Tiptap - must be
 * lazy-loaded so Aperçu never pulls Tiptap into its path.
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { Territoire } from '@/payload/types'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor, JSONContent } from '@tiptap/core'
import { Fragment, Slice } from '@tiptap/pm/model'
import type { Mark, Node as PMNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import { closeHistory } from '@tiptap/pm/history'
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state'

import EditorToolbar from './EditorToolbar.vue'
import { extensionsCahier, dansTableau, META_FIGURE_AUTO_SUPPRESS } from './editorSchema'
import { remplacerAttributsDoc, sansConditionsRef, setFigureAttrs } from './figureAttrs'
import { insetClavierMobile, type ViewportVisuel } from './clavierMobile'
import { dupliquerFigureJson } from './figureDuplication'
import { composeFigure, recolourFigure } from '@/cahier/figure/grammar'
import { categoriesFigure, domaineCouleurFigure, typeCouleurFigure } from '@/cahier/figure/couleurFigure'
import {
  changerPartieBarres, changerPartieCourbe, commettreFigure,
  definirAffichage, definirCouleurCategorie, definirCouleurMarque, definirCouleurs,
  definirEspacement, definirLibelleCategorie, definirPresentationAxe,
  definirRepere, reinitialiserPresentationFigure, retirerEncodage, retirerFiltre,
  type ChangementBarres, type ChangementCourbe, type ChangementCouleurs, type ChangementPresentationAxe,
} from '@/cahier/figure/operations'
import { elementsTextePourMarque } from '@/cahier/figure/elementsTexte'
import type { CleDimensionPresentation } from '@/cahier/figure/miseEnPageStyle'
import { descripteurMarqueOptionnel } from '@/cahier/figure/operations/registreMarques'
import type { FigureRepere, FigureRepereAxis } from '@/cahier/figure/repere/types'
import type { FigureContext } from './FigureNodeView.vue'
import {
  ALIGNEMENT_FIGURE_DEFAUT, contenuTexteFigureInitialJson, figureSpecInvalidPath, HAUTEUR_FIGURE_DEFAUT, LARGEUR_FIGURE_DEFAUT,
  BRANCHE_NOM_LONGUEUR_MAX, choixPeutVivreIci, raisonRefusChoix,
  NOMS_MARQUES, NOMS_NOEUDS, NOMS_NOEUDS_TEXTE_FIGURE, nextFigureId, NOM_NOEUD_BRANCHE, NOM_NOEUD_CHOIX, NOM_NOEUD_GROUPES_NOM_FIGURE,
  NOM_NOEUD_NOM_GROUPE_FIGURE, ORDRE_NOEUDS_CONTENU_FIGURE, type CahierDocument, type CahierNode,
} from '@/cahier/document'
import {
  appliquerLibellesLegacy, entreesNomsGroupesConteneur,
  groupesNomModeleDepuisSpec, libellesGroupesLegacy, noeudGroupesNomPourSpec,
  planNomsGroupesDialogue, reconcilierNomsGroupes, sansLibellesGroupesAnneau,
  specDialogueAvecNomsGroupes, type GroupeNomModele, type NomGroupeDocument,
} from '@/cahier/figure/anneau/noms'
import { policeDeclareeDepuisValeur, valeurPoliceNormalisee } from '@/cahier/fonts'
import type { CahierFigureSpec, FigureDisplay, FigureEncoding, FigureSpacing, OptionsInsertionFigure } from '@/cahier/figure/types'
import {
  expressionsDuneSpec, importerConditionsReferences, LISTE_CONDITIONS_VIDE, renommerSpecFigure, resoudreSpecFigure,
  type ListeConditionsCahier, type RefConditionsCopiees,
} from '@/cahier/conditions/listeCahier'
import { lettresReferenceesExpression, renommerLettresExpression } from '@/cahier/figure/core/filtreNotions'
import { insererChoix, META_BRANCHE_ACCUEIL_VIDE, mettreSelectionSousCondition, typesAncetres } from './pmJson'
import { estBrancheSinon, nouveauChoixDoc } from '@/cahier/regles/projectionChoix'
import {
  CHOIX_REFUS_FIGURE_LABEL, CHOIX_REFUS_IMBRIQUE_LABEL, CHOIX_REFUS_LISTE_LABEL, CHOIX_REFUS_TABLEAU_LABEL,
} from '@/cahier/content'
import type { CahierPage } from '@/cahier/cahier'
import {
  ajouterElementsTexteFigure, offsetInsertionElementFigure,
  retirerElementsTexteFigure, type ElementTexteFigure,
} from './elementsTexteFigure'
import { RÔLE_PAR_NOEUD, textesParDefautDeFigure, type NomNoeudTexteFigure } from '@/cahier/figure/defaultTexts'
import { FIGURE_BARRES_LEGENDE_TITRE_VARIABLE_LABEL, FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL } from '@/cahier/content'
import { sanitizePastedHtml } from './pasteSanitize'
import '@/cahier/figure/marks/grilleGroupes.css'
import './cahierDoc.css'

export interface DocumentEditorExpose {
  insertFigure: (spec: CahierFigureSpec, options?: OptionsInsertionFigure, liste?: ListeConditionsCahier) => void
  appliquerConditionsEtRegle: (liste: ListeConditionsCahier, regle: string | null, regleModele?: string | null) => void
  editor: import('vue').ShallowRef<Editor | undefined>
  isPhone: import('vue').Ref<boolean>
  toolbarState: import('vue').ComputedRef<any>
  toolbarActions: any
}

const props = defineProps<{
  modelValue: CahierDocument
  editable: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [doc: CahierDocument]
  'insert-figure-request': []
  'edit-figure-request': [encoding?: string]
  'choisir-variable-repere-request': [axe: 'x' | 'y']
  'presentation-request': [dimension?: CleDimensionPresentation]
  'editor-ready': [editor: Editor]
}>()

const isPhone = ref(false)
let mq: MediaQueryList | null = null
function syncPhone() { isPhone.value = typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches }
onMounted(() => { mq = window.matchMedia('(max-width: 760px)'); syncPhone(); mq.addEventListener('change', syncPhone) })
onBeforeUnmount(() => { mq?.removeEventListener('change', syncPhone) })

/**
 * Boîte à outils mobile au-dessus du clavier virtuel (#1587) : on observe
 * `visualViewport` (resize/scroll) et la fenêtre (resize) seulement quand la
 * barre est affichée (éditable, téléphone, éditeur prêt), et on retire tout
 * au démontage ou quand la barre disparaît.
 */
const insetClavier = ref(0)
let vvEcoute: VisualViewport | null = null
let ecouteClavier = false

function majInsetClavier() {
  if (!props.editable || !isPhone.value) { insetClavier.value = 0; return }
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  const viewport: ViewportVisuel | null = vv ? { height: vv.height, offsetTop: vv.offsetTop } : null
  insetClavier.value = insetClavierMobile(typeof window !== 'undefined' ? window.innerHeight : 0, viewport)
}

function brancherClavier() {
  if (ecouteClavier || typeof window === 'undefined') return
  ecouteClavier = true
  vvEcoute = window.visualViewport ?? null
  vvEcoute?.addEventListener('resize', majInsetClavier)
  vvEcoute?.addEventListener('scroll', majInsetClavier)
  window.addEventListener('resize', majInsetClavier)
  majInsetClavier()
}

function debrancherClavier() {
  if (!ecouteClavier) return
  ecouteClavier = false
  vvEcoute?.removeEventListener('resize', majInsetClavier)
  vvEcoute?.removeEventListener('scroll', majInsetClavier)
  vvEcoute = null
  if (typeof window !== 'undefined') window.removeEventListener('resize', majInsetClavier)
  insetClavier.value = 0
}

watch(
  () => props.editable && isPhone.value && editor.value != null,
  (actif) => { if (actif) brancherClavier(); else debrancherClavier() },
  { immediate: true },
)
onBeforeUnmount(() => { debrancherClavier() })

const styleBarreMobile = computed(() => (
  insetClavier.value > 0 ? { '--cahier-mobile-bar-bottom': `${insetClavier.value}px` } : undefined
))

const ALLOWED_NODE_NAMES = new Set<string>(NOMS_NOEUDS)
const ALLOWED_MARK_NAMES = new Set<string>(NOMS_MARQUES)

function fragmentToArray(fragment: Fragment): PMNode[] { const a: PMNode[] = []; fragment.forEach((n) => a.push(n)); return a }

/** Parties d'une Figure qui n'ont de sens qu'en son sein : hors Figure, elles se déballent en texte. */
const PARTIES_FIGURE_HORS_FIGURE = new Set<string>([
  ...NOMS_NOEUDS_TEXTE_FIGURE, NOM_NOEUD_GROUPES_NOM_FIGURE, NOM_NOEUD_NOM_GROUPE_FIGURE, 'figureLegendEntry',
])

function filterFragment(fragment: Fragment, dansFigure = false, ancetres: readonly string[] = ['doc']): Fragment {
  const nodes: PMNode[] = []
  fragment.forEach((node) => {
    // Une Figure à spec invalide (reconstruite par le parser autour de textes
    // orphelins, ou HTML corrompu) ne doit jamais entrer dans le document :
    // elle se déballe en ses textes (#1646 revue 6).
    const specFigure = node.type.name === 'figure'
      ? (node.attrs as { spec?: unknown }).spec
      : undefined
    if ((specFigure !== undefined && figureSpecInvalidPath(specFigure) !== null)
      || (!dansFigure && PARTIES_FIGURE_HORS_FIGURE.has(node.type.name))) {
      if (node.content.size > 0) nodes.push(...fragmentToArray(filterFragment(node.content, false, ancetres)))
      return
    }
    // Un Choix hors de sa place ne doit jamais entrer : la destination se
    // juge par LE prédicat partagé (`choixPeutVivreIci` sur les ancêtres du
    // fragment, #1657 revue) — Branche, cellule de tableau, item de liste,
    // Figure… Le Choix y tombe entièrement ; une Branche orpheline se
    // déballe en son contenu, comme les parties de Figure hors Figure.
    if (node.type.name === NOM_NOEUD_BRANCHE && ancetres[ancetres.length - 1] !== NOM_NOEUD_CHOIX) {
      if (node.content.size > 0) nodes.push(...fragmentToArray(filterFragment(node.content, false, ancetres)))
      return
    }
    if (node.type.name === NOM_NOEUD_CHOIX && !choixPeutVivreIci(ancetres)) {
      return
    }
    if (!ALLOWED_NODE_NAMES.has(node.type.name)) {
      if (node.isText) { nodes.push(node); return }
      if (node.content.size > 0) nodes.push(...fragmentToArray(filterFragment(node.content, dansFigure, ancetres)))
      return
    }
    const marks = node.marks.filter((m: Mark) => ALLOWED_MARK_NAMES.has(m.type.name))
    const enfantsDansFigure = dansFigure || node.type.name === 'figure'
    let content = node.content.size > 0 ? filterFragment(node.content, enfantsDansFigure, [...ancetres, node.type.name]) : node.content
    if (node.type.name === NOM_NOEUD_GROUPES_NOM_FIGURE) {
      // Un groupeId dupliqué rend le document invalide (validateGroupNamesNode) :
      // à la traversée presse-papiers/dépôt, le premier nommé gagne.
      const vus = new Set<string>()
      const uniques = fragmentToArray(content).filter((child) => {
        const id = (child.attrs as { groupeId?: unknown }).groupeId
        if (typeof id !== 'string' || vus.has(id)) return false
        vus.add(id)
        return true
      })
      content = Fragment.fromArray(uniques)
    }
    let out = marks.length === node.marks.length ? node : node.mark(marks)
    if (out.content !== content) out = out.copy(content)
    nodes.push(out)
  })
  return Fragment.fromArray(nodes)
}

function filterSlice(slice: Slice): Slice {
  return new (slice.constructor as new (content: Fragment, openStart: number, openEnd: number) => Slice)(filterFragment(slice.content), slice.openStart, slice.openEnd)
}

/** The documents this editor emitted lately, to recognise their echo coming back as `modelValue`. */
const emisRecemment: string[] = []

/**
 * Une page dont le dernier bloc est une Figure garde une suite atteignable
 * (#1582) : un paragraphe vide après elle, pour y poser le curseur (toucher
 * sous la Figure, ou insertion). Sans lui la sélection tombe dans la Figure.
 */
function avecSuiteApresFigure(doc: CahierDocument): CahierDocument {
  const content = Array.isArray(doc?.content) ? doc.content : []
  const dernierType = content[content.length - 1]?.type
  if (dernierType !== 'figure' && dernierType !== NOM_NOEUD_CHOIX) return doc
  return { ...doc, content: [...content, { type: 'paragraph' }] }
}

/**
 * Tick synchrone de sélection (#1400 r3) : chaque transaction l'incrémente, et
 * chaque computed d'état de boîte le lit. Sans lui, ces computed ne dépendent
 * que du `reactiveState` de Tiptap/Vue, invalidé par un débounce en double
 * `requestAnimationFrame` — quand rAF ne tourne pas (fenêtre occluse ou en
 * arrière-plan, panneau intégré), la boîte ne suit jamais le curseur.
 */
const selTick = ref(0)

const figureCtx = inject<FigureContext | null>('cahierFigureContext', null)
const reglePageCourante = inject<Ref<CahierPage> | null>('reglePageCourante', null)
/** La Règle de Modèle du Cahier (#1655), portée en session comme la liste : un seul pas d’annulation la couvre. */
const regleModeleCourante = inject<Ref<string | null> | null>('regleModeleCourante', null)

/**
 * Le contenu de session (#1654 revue, #1655) : le nœud racine porte la liste
 * des Conditions et les Règles de la Page courante et du Modèle, là où
 * l'historique Tiptap les couvre — un Valider (figure + liste) est alors UN
 * pas d'annulation. Ces attributs ne sont jamais émis vers le parent
 * (voir `docEmis`).
 */
function contenuAvecConditions(doc: CahierDocument): CahierDocument {
  const liste = figureCtx?.conditionsDuCahier?.value
  const regle = reglePageCourante?.value?.regle
  const regleModele = regleModeleCourante?.value
  if (!liste && regle === undefined && regleModele === undefined) return doc
  const attrs = { ...((doc as { attrs?: Record<string, unknown> }).attrs ?? {}) }
  if (liste) attrs.conditions = liste
  if (regle !== undefined) attrs.regle = regle ?? null
  if (regleModele !== undefined) attrs.regleModele = regleModele ?? null
  return { ...doc, attrs } as CahierDocument
}

/** La clef d'état de session (liste effective + Règles) : sert de garde anti-écho de la synchronisation. */
function cleSession(conditions: ListeConditionsCahier | null | undefined, regle: string | null | undefined, regleModele?: string | null): string {
  return JSON.stringify({
    conditions: conditions ?? figureCtx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE,
    regle: regle ?? null,
    // Présente seulement quand l’hôte porte une Règle de Modèle : les montages
    // sans cette portée gardent leur clef à deux champs, inchangée. La valeur
    // est celle de l’éditeur (`regleModele ?? null`, jamais celle de l’hôte) :
    // un retrait — null explicite — doit changer la clef et se synchroniser,
    // sinon la Règle de l’hôte masquerait le retrait (revue #1677).
    ...(regleModeleCourante ? { regleModele: regleModele ?? null } : {}),
  })
}

/** La dernière liste/règle synchronisée vers le Cahier (garde anti-écho). */
let derniereSynchroConditions = cleSession(null, reglePageCourante?.value?.regle, regleModeleCourante?.value)

interface ProjectionEmise {
  /** Le document tel que le parent le stocke : sans attributs de session ni références de presse-papiers. */
  doc: CahierDocument
  conditions: ListeConditionsCahier | null
  regle: string | null
  regleModele: string | null
}

/** Un paragraphe sans texte ni attribut posé : le paragraphe d'accueil d'une Branche vide (r4). */
function estParagrapheVide(noeud: JSONContent): boolean {
  if (noeud.type !== 'paragraph') return false
  if (noeud.content && noeud.content.length > 0) return false
  if (!noeud.attrs) return true
  return Object.values(noeud.attrs).every((valeur) => valeur === null || valeur === undefined)
}

/**
 * Retire, dans le JSON émis, le paragraphe seul et vide qu'un clic d'onglet
 * a créé dans une Branche vide (#1657 revue r4) : ce paragraphe n'existe
 * que dans l'éditeur (hors historique, voir `ChoixNodeView.allerABranche`),
 * jamais dans le document stocké — la Branche redevient vide, forme licite
 * au validateur. Un paragraphe seul et vide écrit par l'auteur au même
 * endroit est indiscernable de celui-là et partage le même sort : une
 * Branche sans contenu ne rend rien dans les deux cas.
 */
function sansParagrapheSeulVide(noeud: JSONContent): JSONContent {
  if (!noeud.content) return noeud
  const content = noeud.content.map(sansParagrapheSeulVide)
  if (noeud.type === NOM_NOEUD_BRANCHE && content.length === 1) {
    const seul = content[0]
    // Sans clé `content` : la forme JSON d'une Branche vide dans l'éditeur,
    // celle du document de départ — la projection retombe alors exactement
    // sur le document stocké avant le clic (r4).
    if (seul && estParagrapheVide(seul)) {
      const { content: _contenuRetire, ...sansContenu } = noeud
      void _contenuRetire
      return sansContenu
    }
  }
  return content.every((enfant, i) => enfant === noeud.content?.[i]) ? noeud : { ...noeud, content }
}

/**
 * Le document émis au parent, sans effet de bord : le JSON de l'éditeur privé
 * des attributs de session du nœud racine (la source au repos reste le
 * Cahier) et des références de presse-papiers (jamais stockées). Sert à la
 * fois à l'émission et à la comparaison d'écho de `modelValue` — une seule
 * projection, jamais le JSON brut de l'éditeur.
 */
function projectionEmise(ed: Editor): ProjectionEmise {
  const json = ed.getJSON()
  const { conditions, regle, regleModele, ...autresAttrs } = json.attrs ?? {}
  const { attrs: _attrsSession, ...sansAttrs } = json
  void _attrsSession
  const racine: JSONContent = Object.keys(autresAttrs).length ? { ...sansAttrs, attrs: autresAttrs } : sansAttrs
  return {
    doc: sansParagrapheSeulVide(sansConditionsRef(racine)) as CahierDocument,
    conditions: conditions ?? null,
    regle: regle ?? null,
    regleModele: regleModele ?? null,
  }
}

/**
 * Le document émis au parent, avec synchronisation de la liste et de la Règle
 * vers le Cahier quand une transaction les a changées — Valider, panneau,
 * collage, annuler/rétablir parlent tous par cette seule sortie. Une Règle
 * changée seule se synchronise comme une liste changée.
 */
function docEmis(ed: Editor): CahierDocument {
  const { doc, conditions, regle, regleModele } = projectionEmise(ed)
  if (figureCtx || reglePageCourante || regleModeleCourante) {
    const cle = cleSession(conditions, regle, regleModele)
    if (cle !== derniereSynchroConditions) {
      derniereSynchroConditions = cle
      const listeSync = conditions ?? figureCtx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE
      // Sans portée Modèle injectée, l’appel garde ses deux arguments (#1654).
      if (regleModeleCourante) figureCtx?.synchroniserConditions?.(listeSync, regle, regleModele)
      else figureCtx?.synchroniserConditions?.(listeSync, regle)
    }
  }
  return doc
}

function listeDeSessionPourCollage(view: EditorView): ListeConditionsCahier {
  const attrs: { conditions?: ListeConditionsCahier | null } = view.state.doc.attrs
  return attrs.conditions ?? figureCtx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE
}

/** Reconstruit un fragment nœud par nœud (ProseMirror n'a pas de `Fragment.map`) ; un nœud peut en rendre plusieurs ou aucun. */
function mapperFragment(frag: Fragment, transformer: (node: PMNode) => PMNode | PMNode[]): Fragment {
  const out: PMNode[] = []
  frag.forEach((node) => {
    const rendu = transformer(node)
    if (Array.isArray(rendu)) out.push(...rendu)
    else out.push(rendu)
  })
  return Fragment.fromArray(out)
}

/** Les lettres que nomment les expressions d'une spec, sans doublon. */
function lettresDesExpressions(expressions: readonly string[]): string[] {
  return [...new Set(expressions.flatMap((expression) => lettresReferenceesExpression(expression)))]
}

/**
 * La copie (#1654 revue) : chaque Figure copiée porte ses Conditions
 * référencées dans `conditionsRef`, sérialisé par le `renderHTML` de
 * l'attribut — le chemin presse-papiers de ProseMirror (`transformCopied`
 * puis `serializeForClipboard`), pas un second sérialiseur. Une Figure sans
 * Condition référencée a `conditionsRef: null` : jamais une référence
 * périmée.
 */
function transformerCopie(slice: Slice, view: EditorView): Slice {
  const liste = listeDeSessionPourCollage(view)
  const cahierId = figureCtx?.cahierId?.value ?? ''
  const enrichir = (frag: Fragment): Fragment => mapperFragment(frag, (node) => {
    const content = enrichir(node.content)
    // Un Choix copié (#1657) porte de même ses Conditions référencées par les
    // expressions de ses Branches (hors « Sinon ») : au collage, elles se
    // réimportent sous les lettres de la cible, jamais liées au même nom.
    if (node.type.name === NOM_NOEUD_CHOIX) {
      const expressions: string[] = []
      node.forEach((branche, _offset, index) => {
        if (index < node.childCount - 1 && typeof branche.attrs.expression === 'string' && branche.attrs.expression.trim()) {
          expressions.push(branche.attrs.expression)
        }
      })
      const entrees: RefConditionsCopiees['entrees'] = {}
      for (const lettre of lettresDesExpressions(expressions)) {
        const entree = liste.entrees[lettre]
        if (entree) entrees[lettre] = entree
      }
      const conditionsRef: RefConditionsCopiees | null = Object.keys(entrees).length ? { cahierId, entrees } : null
      return node.type.create({ ...node.attrs, conditionsRef }, content, node.marks)
    }
    if (node.type.name !== 'figure') return content === node.content ? node : node.copy(content)
    const spec: CahierFigureSpec | undefined = node.attrs.spec
    const entrees: RefConditionsCopiees['entrees'] = {}
    for (const lettre of lettresDesExpressions(spec ? expressionsDuneSpec(spec) : [])) {
      const entree = liste.entrees[lettre]
      if (entree) entrees[lettre] = entree
    }
    const conditionsRef: RefConditionsCopiees | null = Object.keys(entrees).length ? { cahierId, entrees } : null
    return node.type.create({ ...node.attrs, conditionsRef }, content, node.marks)
  })
  return new Slice(enrichir(slice.content), slice.openStart, slice.openEnd)
}

/** L'état d'UNE passe de collage : la liste qui grossit, les Conditions déjà importées, et s'il y a quelque chose à appliquer. */
interface EtatCollage {
  liste: ListeConditionsCahier
  importees: Map<string, string>
  touche: boolean
  /** La destination refuse les Choix (Branche, cellule, item de liste — #1657) : ils tombent, le reste du collage passe. */
  destinationInterdite: boolean
}

/**
 * Reconstruit un fragment collé, une Figure à la fois, en UNE passe d'import
 * (#1654 revue 2) : deux Figures qui nomment la même Condition source
 * partagent UNE lettre cible. Une Figure filtrée sans charge de Conditions
 * valide — presse-papiers externe, charge refusée, lettre absente de la
 * charge — ne se lie JAMAIS à la lettre de même nom de la cible : elle tombe
 * en texte exactement comme une Figure corrompue (#1646, `filterFragment`).
 * Une Figure au filtre vide se colle telle quelle.
 */
function transformerFragmentCollage(frag: Fragment, etat: EtatCollage): Fragment {
  return mapperFragment(frag, (node) => {
    // Un Choix collé (#1657) : même passe d'import que les Figures. Destination
    // interdite = le Choix tombe (jamais de Choix en cellule ni en Branche) ;
    // charge de Conditions absente ou incomplète = le Choix se déballe en ses
    // Branches (jamais lié à une lettre de la cible au même nom) ; sinon les
    // expressions se réécrivent sous les lettres importées, une seule passe.
    if (node.type.name === NOM_NOEUD_CHOIX) {
      const content = transformerFragmentCollage(node.content, etat)
      if (etat.destinationInterdite) {
        etat.touche = true
        return []
      }
      const branches: PMNode[] = []
      content.forEach((branche) => branches.push(branche))
      const expressions = branches.slice(0, -1).flatMap((branche) => {
        const expression: unknown = branche.attrs.expression
        return typeof expression === 'string' && expression.trim() ? [expression] : []
      })
      const ref: RefConditionsCopiees | null = node.attrs.conditionsRef
      if (!expressions.length) {
        etat.touche = true
        return node.type.create({ ...node.attrs, conditionsRef: null }, content, node.marks)
      }
      etat.touche = true
      if (!ref || lettresDesExpressions(expressions).some((lettre) => !ref.entrees[lettre])) {
        return branches.flatMap((branche) => fragmentToArray(branche.content))
      }
      const res = importerConditionsReferences(etat.liste, ref, expressions, etat.importees)
      etat.liste = res.liste
      const renommees = branches.map((branche, index) => {
        if (index >= branches.length - 1) return branche
        const expression: unknown = branche.attrs.expression
        if (typeof expression !== 'string' || !expression.trim() || !res.correspondance.size) return branche
        return branche.type.create(
          { ...branche.attrs, expression: renommerLettresExpression(expression, res.correspondance) },
          branche.content,
          branche.marks,
        )
      })
      return node.type.create({ ...node.attrs, conditionsRef: null }, Fragment.fromArray(renommees), node.marks)
    }
    if (node.type.name !== 'figure') {
      const content = transformerFragmentCollage(node.content, etat)
      return content === node.content ? node : node.copy(content)
    }
    const content = transformerFragmentCollage(node.content, etat)
    const ref: RefConditionsCopiees | null = node.attrs.conditionsRef
    const specOrigine: CahierFigureSpec | undefined = node.attrs.spec
    const expressions = specOrigine ? expressionsDuneSpec(specOrigine) : []
    if (!specOrigine || !expressions.length) {
      if (!ref) return content === node.content ? node : node.copy(content)
      etat.touche = true
      return node.type.create({ ...node.attrs, conditionsRef: null }, content, node.marks)
    }
    etat.touche = true
    if (!ref || lettresDesExpressions(expressions).some((lettre) => !ref.entrees[lettre])) {
      return fragmentToArray(filterFragment(node.content, false))
    }
    const res = importerConditionsReferences(etat.liste, ref, expressions, etat.importees)
    etat.liste = res.liste
    const spec = renommerSpecFigure(specOrigine, res.correspondance)
    return node.type.create({ ...node.attrs, spec, conditionsRef: null }, content, node.marks)
  })
}

function collerSlice(view: EditorView, slice: Slice): boolean {
  const listeActuelle = listeDeSessionPourCollage(view)
  // La destination se juge par LE prédicat partagé (`choixPeutVivreIci` sur
  // les ancêtres des deux extrémités) — même loi que la boîte et le schéma.
  const destinationInterdite = !choixPeutVivreIci(typesAncetres(view.state.selection.$from))
    || !choixPeutVivreIci(typesAncetres(view.state.selection.$to))
  const etat: EtatCollage = { liste: listeActuelle, importees: new Map(), touche: false, destinationInterdite }
  const contenu = transformerFragmentCollage(slice.content, etat)
  if (!etat.touche) return false
  // Un slice vidé de son Choix interdit ne doit jamais effacer la sélection
  // visée : le collage est avalé, le document et la sélection restent intacts.
  if (contenu.size === 0) return true
  const sel = view.state.selection
  // Un bloc fermé en tête ou en queue (Choix, Figure, Tableau, Image) doit
  // s'insérer entier : les profondeurs ouvertes du slice parsé (jusqu'au
  // paragraphe de la première Branche, revue) fusionneraient son premier
  // contenu dans le paragraphe hôte et perdraient une Branche.
  const FERMES = new Set(['choix', 'figure', 'table', 'image'])
  const openStart = contenu.firstChild && FERMES.has(contenu.firstChild.type.name) ? 0 : slice.openStart
  const openEnd = contenu.lastChild && FERMES.has(contenu.lastChild.type.name) ? 0 : slice.openEnd
  let tr = view.state.tr.replaceRange(sel.from, sel.to, new Slice(contenu, openStart, openEnd))
  // L'import voyage dans la transaction du collage (#1654 revue) : un annuler retire figure ET import.
  if (etat.liste !== listeActuelle) tr = remplacerAttributsDoc(tr, { conditions: etat.liste })
  view.dispatch(tr)
  return true
}

const editor = useEditor({
  content: contenuAvecConditions(avecSuiteApresFigure(props.modelValue)) as JSONContent,
  extensions: extensionsCahier(),
  editable: props.editable,
  autofocus: props.editable ? 'end' : false,
  editorProps: {
    attributes: { class: 'cahier-doc', 'aria-label': 'Page du cahier' },
    transformPastedHTML(html: string) {
      return sanitizePastedHtml(html)
    },
    transformPasted(slice: Slice) {
      return filterSlice(slice)
    },
    transformCopied: transformerCopie,
    handlePaste: (view, _event, slice) => collerSlice(view, slice),
  },
  onBeforeCreate: ({ editor: ed }) => { (ed.storage as any).figureTextAuto.suppress = true },
  onCreate: ({ editor: ed }) => { (ed.storage as any).figureTextAuto.suppress = false; syncFigureDefaults(ed) },
  onTransaction: () => { selTick.value++ },
  onUpdate: ({ editor: ed, transaction }) => {
    // Le paragraphe d'accueil d'une Branche vide (r4) : transaction marquée,
    // projection identique au document stocké (paragraphe retiré à
    // l'émission) — aucune émission, donc ni « modifié » ni sauvegarde.
    // Les autres transactions émettent comme avant, session comprise.
    if (transaction.getMeta(META_BRANCHE_ACCUEIL_VIDE)) return
    const json = docEmis(ed)
    const chaine = JSON.stringify(json)
    emisRecemment.push(chaine)
    if (emisRecemment.length > 12) emisRecemment.shift()
    emit('update:modelValue', json)
  },
})

watch(() => props.editable, (v) => { editor.value?.setEditable(v) })
watch(() => props.modelValue, (v) => {
  const ed = editor.value
  if (!ed) return
  // La projection ÉMISE, jamais le JSON brut de l'éditeur (attributs de
  // session de la racine compris) : un document égal à ce que l'éditeur
  // émettrait est un écho, quelle que soit l'ancienneté de son émission.
  const current = JSON.stringify(projectionEmise(ed).doc)
  const next = JSON.stringify(v)
  // The parent hands back what the editor itself emitted, possibly after the
  // editor moved on (an automatic text synced in between). Replaying that echo
  // with `setContent` would rewind the document and drop the Figure selection.
  if (current !== next && current !== JSON.stringify(avecSuiteApresFigure(v)) && !emisRecemment.includes(next)) {
    ;(ed.storage as any).figureTextAuto.suppress = true
    try {
      ed.commands.setContent(contenuAvecConditions(avecSuiteApresFigure(v)) as JSONContent, { emitUpdate: false })
    } finally {
      ;(ed.storage as any).figureTextAuto.suppress = false
    }
  }
})

onBeforeUnmount(() => { editor.value?.destroy() })

function chain() { return editor.value?.chain().focus() }

const inTable = computed(() => { void selTick.value; return editor.value ? dansTableau(editor.value) : false })
const canUndo = computed(() => { void selTick.value; return editor.value?.can().undo() ?? false })
const canRedo = computed(() => { void selTick.value; return editor.value?.can().redo() ?? false })
const isBold = computed(() => { void selTick.value; return editor.value?.isActive('bold') ?? false })
const isItalic = computed(() => { void selTick.value; return editor.value?.isActive('italic') ?? false })
const isUnderline = computed(() => { void selTick.value; return editor.value?.isActive('underline') ?? false })
const isBullet = computed(() => { void selTick.value; return editor.value?.isActive('bulletList') ?? false })
const isOrdered = computed(() => { void selTick.value; return editor.value?.isActive('orderedList') ?? false })
/**
 * Scan unique de la sélection (#1400 r8) : police, taille, couleurs et
 * interligne en une seule traversée pilotée par le tick synchrone `selTick`
 * (r3, sans rAF). Dès qu'un attribut diverge entre les nœuds touchés, on cesse
 * de le résoudre (plus de `getComputedStyle` pour lui) ; la traversée s'arrête
 * dès que tout a divergé. Uniforme → la valeur commune ; mélangé → `null`
 * (police/couleurs/tailles), interligne mélangé signalé à part.
 *
 * Au curseur fermé (r2/r4) : marques stockées divergentes d'abord (choix
 * explicite dans la boîte), sinon texte adjacent de gauche puis de droite —
 * un clic sur la première lettre d'un mot stylé pose le curseur *avant* ce
 * mot, où `getAttributes` rendrait les marques précédentes. Sans marque de
 * police, la police *rendue* (style computé de l'élément au curseur) rattachée
 * aux polices déclarées ; hors registre → vide. Sur une étendue, chaque texte
 * se résout marque → rendu pour la police, aux marques seules pour le reste.
 */

/** L'élément DOM portant un nœud de texte (son parent s'il est textuel). */
function elementDeNoeudDom(dom: Node | null | undefined): Element | null {
  if (!dom) return null
  return dom.nodeType === 1 ? (dom as Element) : dom.parentElement
}

/**
 * La police déclarée réellement rendue sur un élément, ou `null`. Le style
 * computé d'abord ; à défaut (arbre détaché des tests, où le computé ne
 * cascade pas), le `font-family` inline en remontant les ancêtres.
 */
function policeCalculeePourElement(el: Element | null): string | null {
  if (!el) return null
  let stack = window.getComputedStyle(el).fontFamily ?? ''
  for (let n: Element | null = el; !stack && n; n = n.parentElement) {
    stack = (n as HTMLElement).style?.fontFamily ?? ''
  }
  return policeDeclareeDepuisValeur(stack)?.cssValue ?? null
}
interface ScanSelection {
  fontFamily: string | null
  fontSize: string | null
  textColor: string | null
  highlightColor: string | null
  lineHeight: string | null
  lineHeightMixed: boolean
}

const scanSelection = computed((): ScanSelection => {
  void selTick.value
  const ed = editor.value
  if (!ed) return { fontFamily: null, fontSize: null, textColor: null, highlightColor: null, lineHeight: null, lineHeightMixed: true }
  const attrMarque = (marks: readonly Mark[], type: string, attr: string): string | null => {
    const mark = marks.find((m) => m.type.name === type)
    return (mark?.attrs?.[attr] as string | null | undefined) ?? null
  }
  const normalisee = (type: string, attr: string, v: string | null): string | null =>
    type === 'textStyle' && attr === 'fontFamily' ? valeurPoliceNormalisee(v) : v
  const duNoeud = (node: PMNode | null | undefined, type: string, attr: string): string | null =>
    node?.isText ? normalisee(type, attr, attrMarque(node.marks, type, attr)) : null
  const interligneDe = (node: PMNode): string | null => {
    const v = node.attrs.lineHeight as string | null | undefined
    return v == null ? null : String(v)
  }
  const sel = ed.state.selection
  if (sel.empty) {
    const $from = sel.$from
    const auCurseur = (type: string, attr: string): string | null => {
      const stockee = normalisee(type, attr, (ed.getAttributes(type)?.[attr] as string | null | undefined) ?? null)
      const tete = normalisee(type, attr, attrMarque($from.marks(), type, attr))
      if (stockee !== tete) return stockee
      return duNoeud($from.nodeBefore, type, attr) ?? duNoeud($from.nodeAfter, type, attr) ?? stockee
    }
    const marquePolice = auCurseur('textStyle', 'fontFamily')
    let police: string | null
    if (marquePolice) police = policeDeclareeDepuisValeur(marquePolice)?.cssValue ?? null
    else {
      let el: Element | null = null
      try { el = elementDeNoeudDom(ed.view.domAtPos($from.pos).node) } catch { el = null }
      police = policeCalculeePourElement(el)
    }
    let interligne: string | null = null
    let interligneMelange = true
    for (let d = $from.depth; d > 0; d--) {
      const node = $from.node(d)
      if (node.type.name === 'paragraph') { interligne = interligneDe(node); interligneMelange = false; break }
    }
    return {
      fontFamily: police,
      fontSize: auCurseur('textStyle', 'fontSize'),
      textColor: auCurseur('textStyle', 'color'),
      highlightColor: auCurseur('highlight', 'color'),
      lineHeight: interligne,
      lineHeightMixed: interligneMelange,
    }
  }
  type Cle = 'fontFamily' | 'fontSize' | 'textColor' | 'highlightColor' | 'lineHeight'
  const diverge: Record<Cle, boolean> = { fontFamily: false, fontSize: false, textColor: false, highlightColor: false, lineHeight: false }
  const resolu: Record<Cle, string | null | undefined> = { fontFamily: undefined, fontSize: undefined, textColor: undefined, highlightColor: undefined, lineHeight: undefined }
  const toutDivergent = () => diverge.fontFamily && diverge.fontSize && diverge.textColor && diverge.highlightColor && diverge.lineHeight
  const note = (cle: Cle, valeur: string | null) => {
    if (diverge[cle]) return
    if (resolu[cle] === undefined) resolu[cle] = valeur
    else if (resolu[cle] !== valeur) diverge[cle] = true
  }
  const walk = (node: PMNode, pos: number): void => {
    if (toutDivergent()) return
    const fin = pos + node.nodeSize
    if (fin <= sel.from || pos >= sel.to) return
    if (node.type.name === 'paragraph' && !diverge.lineHeight) note('lineHeight', interligneDe(node))
    if (node.isText) {
      if (!diverge.textColor) note('textColor', attrMarque(node.marks, 'textStyle', 'color'))
      if (!diverge.highlightColor) note('highlightColor', attrMarque(node.marks, 'highlight', 'color'))
      if (!diverge.fontSize) note('fontSize', attrMarque(node.marks, 'textStyle', 'fontSize'))
      if (!diverge.fontFamily) {
        const marqueBrute = attrMarque(node.marks, 'textStyle', 'fontFamily')
        let valeur: string | null
        if (marqueBrute !== null) valeur = policeDeclareeDepuisValeur(marqueBrute)?.cssValue ?? null
        else {
          let el: Element | null = null
          try { el = elementDeNoeudDom(ed.view.nodeDOM(pos)) } catch { el = null }
          if (!el) { try { el = elementDeNoeudDom(ed.view.domAtPos(pos).node) } catch { el = null } }
          valeur = policeCalculeePourElement(el)
        }
        note('fontFamily', valeur)
      }
      return
    }
    node.forEach((child, offset) => { if (!toutDivergent()) walk(child, pos + 1 + offset) })
  }
  walk(ed.state.doc, 0)
  return {
    fontFamily: diverge.fontFamily ? null : (resolu.fontFamily ?? null),
    fontSize: diverge.fontSize ? null : (resolu.fontSize ?? null),
    textColor: diverge.textColor ? null : (resolu.textColor ?? null),
    highlightColor: diverge.highlightColor ? null : (resolu.highlightColor ?? null),
    lineHeight: diverge.lineHeight ? null : (resolu.lineHeight ?? null),
    lineHeightMixed: diverge.lineHeight || resolu.lineHeight === undefined,
  }
})
const fontFamily = computed(() => scanSelection.value.fontFamily)
const fontSize = computed(() => scanSelection.value.fontSize)
const textColor = computed(() => scanSelection.value.textColor)
const highlightColor = computed(() => scanSelection.value.highlightColor)
const lineHeight = computed(() => scanSelection.value.lineHeight)
const lineHeightMixed = computed(() => scanSelection.value.lineHeightMixed)
const textAlign = computed(() => {
  void selTick.value
  const ed = editor.value
  if (!ed) return 'left'
  const attrs = ['paragraph', 'heading', ...NOMS_NOEUDS_TEXTE_FIGURE]
    .map((t) => (ed.getAttributes(t) as any)?.textAlign)
    .find((v) => v)
  return String(attrs || 'left')
})
const cahierTerritoire = inject<Ref<Territoire | null> | null>('cahierTerritoire', null)
function territoireDuCahier() { return cahierTerritoire?.value ?? null }

const META_AUTO_SYNC = 'cahierFigureAutoSync'

/** Les noms de groupe portés par le conteneur d'une Figure (adaptateur PM → JSON partagé). */
function nomsGroupesDeFigurePm(node: PMNode): NomGroupeDocument[] {
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i)
    if (child.type.name === NOM_NOEUD_GROUPES_NOM_FIGURE) return entreesNomsGroupesConteneur(child.toJSON())
  }
  return []
}

/** La spec de dialogue d'une Figure : ses noms de groupe écrits y priment (jamais persistée). */
function specEffectiveDeFigure(node: PMNode, spec: CahierFigureSpec | null | undefined): CahierFigureSpec | null {
  if (!spec) return null
  return specDialogueAvecNomsGroupes(spec, nomsGroupesDeFigurePm(node))
}

/** The Figure carrying this id, anywhere in the document (a Tableau cell included). */
function figureParId(ed: Editor, id: string): { node: PMNode; pos: number } | null {
  let found: { node: PMNode; pos: number } | null = null
  ed.state.doc.descendants((node, pos) => {
    if (found) return false
    if (node.type.name === 'figure') {
      if ((node.attrs as { id?: string | null }).id === id) found = { node, pos }
      return false
    }
    return true
  })
  return found
}

function syncFigureDefaults(ed: Editor | undefined = editor.value) {
  if (!ed || !figureCtx) return
  const reference = figureCtx.reference.value
  const cohorts = figureCtx.cohorts.value
  const discovery = figureCtx.discovery.value
  const loading = figureCtx.loading.value
  // Don't compose/sync while context is not ready or while data is still loading.
  // Composing with empty cohorts wipes auto texts to empty/"loading" defaults on reload.
  if (!reference || !discovery || loading) return
  const { state } = ed
  const replacements: { from: number; to: number; text: string; frag?: Fragment }[] = []
  const updatesSpec: { pos: number; attrs: Record<string, unknown> }[] = []
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'figure') return
    const spec = (node.attrs as any).spec as CahierFigureSpec | undefined
    if (!spec) return
    const model = composeFigure({ spec: resoudreSpecFigure(spec, figureCtx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE), reference, cohorts, discovery, cahierTerritory: territoireDuCahier() })
    if (model) {
    const defaults = textesParDefautDeFigure(model, (model?.sources?.entries ?? []) as any, { loading, ecrit: {} })
    const legendeMarque = descripteurMarqueOptionnel(spec.mark)?.legendeDocument(spec, model)
    node.forEach((child, offset) => {
      const name = child.type.name as NomNoeudTexteFigure
      if (!((RÔLE_PAR_NOEUD as any)[name])) return
      const from = pos + 1 + offset + 1
      const to = from + child.content.size
      if (name === 'figureLegend' && legendeMarque) {
        // Entrées de légende (#1369) : réconciliation par clé, comme les textes
        // auto — une entrée éditée (`auto: false`, formatage compris) garde son
        // contenu tant que sa clé est là ; les autres suivent les données.
        const typeEntree = state.schema.nodes.figureLegendEntry
        if (!typeEntree) return
        const existantes = new Map<string, { node: PMNode; auto: boolean }>()
        child.forEach((petit) => {
          if (petit.type.name === 'figureLegendEntry') {
            existantes.set(String(petit.attrs.key ?? ''), { node: petit, auto: petit.attrs.auto !== false })
          }
        })
        // Une entrée par clé de modèle ; les nœuds hérités (clé = clé de couleur)
        // restent retrouvables par la catégorie — une entrée éditée survit à la
        // migration des clés (#1452).
        const entreesModele = legendeMarque.entrees
        const consommees = new Set<string>()
        const nouvelles = entreesModele.map((entree) => {
          // Chaque nœud existant ne sert qu'UNE fois (#1452 revue) : clé exacte
          // d'abord, sinon la clé héritée de la catégorie — un nœud édité
          // retrouvé sous une autre clé est recréé sous la clé courante, jamais
          // partagé entre deux entrées.
          let trouvee: { node: PMNode; auto: boolean } | undefined
          let cleTrouvee: string | null = null
          const exacte = existantes.get(entree.key)
          if (exacte && !consommees.has(entree.key)) {
            trouvee = exacte
            cleTrouvee = entree.key
          } else if (entree.categoryKey && existantes.has(entree.categoryKey) && !consommees.has(entree.categoryKey)) {
            trouvee = existantes.get(entree.categoryKey)
            cleTrouvee = entree.categoryKey
          }
          if (cleTrouvee) consommees.add(cleTrouvee)
          if (trouvee && !trouvee.auto) {
            return cleTrouvee === entree.key || !cleTrouvee
              ? trouvee.node
              : typeEntree.create({ key: entree.key, auto: false }, trouvee.node.content)
          }
          return typeEntree.create(
            { key: entree.key, auto: true },
            entree.label ? [state.schema.text(entree.label)] : [],
          )
        })
        // Titre de la légende de couleur (#1369 r17) : le texte propre du nœud,
        // avant les entrées. Auto = défaut selon la source de couleur courante ;
        // édité = conservé tel quel quand les entrées se re-synchronisent.
        let titreActuel = ''
        let vuEntree = false
        child.forEach((petit) => {
          if (petit.type.name === 'figureLegendEntry') vuEntree = true
          else if (!vuEntree && petit.type.name === 'text') titreActuel += petit.text ?? ''
        })
        const legendeAuto = (child.attrs as { auto?: boolean }).auto !== false
        const sourceCouleurToile = legendeMarque.sourceCouleur
        const titreDefaut = sourceCouleurToile === 'territoire'
          ? FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL
          : FIGURE_BARRES_LEGENDE_TITRE_VARIABLE_LABEL
        const titre = sourceCouleurToile ? (legendeAuto ? titreDefaut : titreActuel.trim()) : ''
        const marqueTitre = state.schema.marks.figureLegendTitle
        const fragmentTitre = nouvelles.length && titre
          ? [
              state.schema.text(titre, marqueTitre ? [marqueTitre.create()] : []),
              state.schema.nodes.hardBreak.create(),
            ]
          : []
        const fragment = Fragment.fromArray([...fragmentTitre, ...nouvelles])
        if (!child.content.eq(fragment)) replacements.push({ from, to, text: '', frag: fragment })
        return
      }
      if ((child.attrs as any).auto === false) {
        // (#1089 revue a + B3) Seul le SOUS-TITRE vidé sans écrit dans la spec
        // (spec.texts.subtitle) n'est pas un texte auteur : il redevient auto et
        // le défaut généré (verbalisation du filtre comprise) reprend sa place.
        // Un titre/légende/source vidé délibérément reste vide — jamais ressuscité.
        const role = (RÔLE_PAR_NOEUD as any)[name] as string | undefined
        if (role !== 'subtitle') return
        const ecritSpec = String((spec.texts as any)?.subtitle ?? '').trim()
        if (child.textContent.trim() || ecritSpec) return
        const wanted0 = String((defaults as any)[name] ?? '')
        const typeNoeud = state.schema.nodes[name]
        if (!typeNoeud) return
        const nouveau = typeNoeud.create(
          { ...(child.attrs as any), auto: true },
          wanted0 ? [state.schema.text(wanted0)] : [],
        )
        replacements.push({
          from: pos + 1 + offset, to: pos + 1 + offset + child.nodeSize, text: '', frag: Fragment.fromArray([nouveau]),
        })
        return
      }
      const wanted = String((defaults as any)[name] ?? '')
      const current = child.textContent
      if (current === wanted) return
      replacements.push({ from, to, text: wanted })
    })
    }
    // Noms de groupe Anneau (#1600) : la loi partagée `reconcilierNomsGroupes`
    // (noms.ts) met l'éditeur, l'aperçu et la conversion d'accord. Un nœud
    // écrit (`auto: false`) garde son contenu et son formatage ; les nœuds
    // automatiques suivent le modèle ; un groupe neuf gagne son nœud, un
    // orphelin tombe, dans l'ordre des groupes. Hors Anneau ou sans groupe,
    // le conteneur est retiré (aucun nom résiduel sur une autre marque).
    const typeConteneur = state.schema.nodes[NOM_NOEUD_GROUPES_NOM_FIGURE]
    const typeNom = state.schema.nodes[NOM_NOEUD_NOM_GROUPE_FIGURE]
    const legacy = libellesGroupesLegacy(spec)
    if (typeConteneur && typeNom) {
      let conteneurPm: { node: PMNode; offset: number } | null = null
      let offsetCourant = 0
      for (let i = 0; i < node.childCount; i++) {
        const child = node.child(i)
        if (child.type.name === NOM_NOEUD_GROUPES_NOM_FIGURE && !conteneurPm) conteneurPm = { node: child, offset: offsetCourant }
        offsetCourant += child.nodeSize
      }
      const conteneur = conteneurPm as { node: PMNode; offset: number } | null
      const groupesModele: GroupeNomModele[] = spec.mark === 'arc'
        ? (model?.anneau?.groupes?.map((groupe) => ({ id: groupe.id, name: groupe.name }))
          ?? groupesNomModeleDepuisSpec(spec)?.map((groupe) => ({ id: groupe.id, name: groupe.name }))
          ?? [])
        : []
      // Un conteneur absent reste absent (#1607) : sa présence est la vérité.
      // Seul un ancien `libelle` de spec le recrée pour migrer un nom écrit.
      if (conteneur || legacy.size > 0) {
        const entreesDoc = conteneur ? entreesNomsGroupesConteneur(conteneur.node.toJSON()) : []
        const resolus = reconcilierNomsGroupes(groupesModele, appliquerLibellesLegacy(entreesDoc, legacy))
        const enfants: PMNode[] = resolus.map((res) => {
          let source: PMNode | null = null
          const entree = res.entree
          if (entree && !entree.legacy && typeof entree.index === 'number' && conteneur) {
            if (entree.index >= 0 && entree.index < conteneur.node.childCount) source = conteneur.node.child(entree.index)
          }
          if (!res.auto) {
            if (source && source.type.name === NOM_NOEUD_NOM_GROUPE_FIGURE && (source.attrs as { auto?: boolean }).auto === false) return source
            return typeNom.create({ groupeId: res.groupeId, auto: false }, res.texte ? [state.schema.text(res.texte)] : [])
          }
          if (source && source.type.name === NOM_NOEUD_NOM_GROUPE_FIGURE
            && (source.attrs as { auto?: boolean }).auto !== false && source.textContent === res.texte) return source
          return typeNom.create({ groupeId: res.groupeId, auto: true }, res.texte ? [state.schema.text(res.texte)] : [])
        })
        const frag = Fragment.fromArray(enfants)
        if (resolus.length === 0) {
          if (conteneur) {
            const from = pos + 1 + conteneur.offset
            replacements.push({ from, to: from + conteneur.node.nodeSize, text: '' })
          }
        } else if (conteneur) {
          if (!conteneur.node.content.eq(frag)) {
            const from = pos + 1 + conteneur.offset + 1
            const to = from + conteneur.node.content.size
            replacements.push({ from, to, text: '', frag })
          }
        } else {
          const nouveau = typeConteneur.create(null, frag)
          const avant = pos + 1 + offsetInsertionElementFigure(node, NOM_NOEUD_GROUPES_NOM_FIGURE)
          replacements.push({ from: avant, to: avant, text: '', frag: Fragment.fromArray([nouveau]) })
        }
      }
    }
    if (legacy.size > 0) {
      const specPropre = sansLibellesGroupesAnneau(spec)
      if (specPropre !== spec) updatesSpec.push({ pos, attrs: { ...(node.attrs as Record<string, unknown>), spec: specPropre } })
    }
  })
  if (!replacements.length && !updatesSpec.length) return
  let tr = state.tr
  // Les positions sont celles du document d'origine : on applique du plus haut
  // au plus bas pour qu'une insertion/remplacement ne décale jamais une autre.
  const ordonnes = [...replacements].sort((a, b) => b.from - a.from)
  for (const r of ordonnes) {
    if (r.frag) tr = tr.replaceWith(r.from, r.to, r.frag)
    else if (r.text) tr = tr.insertText(r.text, r.from, r.to)
    else if (r.from !== r.to) tr = tr.delete(r.from, r.to)
  }
  for (const update of updatesSpec) {
    tr = tr.setNodeMarkup(tr.mapping.map(update.pos), undefined, update.attrs)
  }
  if (!tr.docChanged) return
  tr.setMeta(META_AUTO_SYNC, true)
  tr.setMeta('addToHistory', false)
  ed.view.dispatch(tr)
}

if (figureCtx) {
  watch(
    // The end of loading counts too: cohorts may land while `loading` is still true, and the
    // sync is a no-op then. A sync with nothing to change dispatches nothing.
    () => [figureCtx.reference.value, figureCtx.cohorts.value, figureCtx.discovery.value, figureCtx.loading.value, figureCtx.conditionsDuCahier?.value] as const,
    () => { if (!figureCtx.loading.value) syncFigureDefaults() },
  )
}
watch(editor, (ed) => { if (ed) syncFigureDefaults(ed) })

function findFigureSelection(ed: Editor | undefined): { node: PMNode; pos: number } | null {
  const sel = ed?.state.selection
  if (!sel) return null
  const nodeSelection = sel as typeof sel & { node?: PMNode }
  if (nodeSelection.node?.type.name === 'figure') return { node: nodeSelection.node, pos: sel.from }
  const $from = sel.$from
  if (!$from) return null
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === 'figure') return { node, pos: $from.before(d) }
  }
  return null
}
const isFigure = computed(() => {
  void selTick.value
  const ed = editor.value
  if (!ed) return false
  return Boolean(findFigureSelection(ed))
})
const figureAttrs = computed(() => {
  void selTick.value
  const ed = editor.value
  if (!ed) return null
  return (findFigureSelection(ed)?.node?.attrs ?? null) as Record<string, unknown> | null
})
const figureEditEncoding = ref<string | null>(null)
let figureEnEdition: string | null = null
watch(isFigure, (v) => { if (!v) { figureEditEncoding.value = null } })

/**
 * Le modèle composé de la Figure sélectionnée, calculé une fois par
 * (spec sans les couleurs, cohortes, référence, découverte) : une échelle
 * change sans relire les données, elle recolore le modèle déjà composé.
 */
let modeleCacheBase = ''
let modeleCacheCouleurs = ''
let modeleCacheCohortes: FigureContext['cohorts']['value'] | null = null
let modeleCacheReference: FigureContext['reference']['value'] | null = null
let modeleCacheDiscovery: FigureContext['discovery']['value'] | null = null
let modeleCache: import('@/cahier/figure/grammar').FigureModel | null = null
function selectedFigureModel(): import('@/cahier/figure/grammar').FigureModel | null {
  void selTick.value
  const ed = editor.value
  const found = ed ? findFigureSelection(ed) : null
  const spec = found ? specEffectiveDeFigure(found.node, found.node.attrs.spec as CahierFigureSpec | undefined) : null
  if (!spec || !figureCtx) return null
  const reference = figureCtx.reference.value
  const cohorts = figureCtx.cohorts.value
  const discovery = figureCtx.discovery.value
  if (!reference || !discovery) return null
  const specResolue = resoudreSpecFigure(spec, figureCtx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE)
  const base = JSON.stringify({ ...spec, colours: undefined, conditions: figureCtx?.conditionsDuCahier?.value ?? null })
  const couleurs = JSON.stringify(spec.colours ?? null)
  const memeDonnees = modeleCache !== null && base === modeleCacheBase &&
    cohorts === modeleCacheCohortes && reference === modeleCacheReference && discovery === modeleCacheDiscovery
  if (memeDonnees) {
    if (couleurs !== modeleCacheCouleurs) {
      modeleCacheCouleurs = couleurs
      modeleCache = recolourFigure(modeleCache!, specResolue)
        ?? composeFigure({ spec: resoudreSpecFigure(spec, figureCtx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE), reference, cohorts, discovery, cahierTerritory: territoireDuCahier() })
    }
    return modeleCache
  }
  modeleCacheBase = base
  modeleCacheCouleurs = couleurs
  modeleCacheCohortes = cohorts
  modeleCacheReference = reference
  modeleCacheDiscovery = discovery
  modeleCache = composeFigure({ spec: resoudreSpecFigure(spec, figureCtx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE), reference, cohorts, discovery, cahierTerritory: territoireDuCahier() })
  return modeleCache
}

const figureMarkColor = computed(() => {
  const spec = figureAttrs.value?.spec as CahierFigureSpec | undefined
  return spec?.colours?.mark ?? null
})
const figureCategories = computed(() => categoriesFigure(
  (figureAttrs.value?.spec ?? null) as CahierFigureSpec | null,
  selectedFigureModel(),
))
/** Numérique ou catégorielle, depuis les données de la Couleur, jamais d'une liste. */
const figureColourType = computed(() => typeCouleurFigure(
  (figureAttrs.value?.spec ?? null) as CahierFigureSpec | null,
  selectedFigureModel(),
))

/** L'étendue des valeurs de Couleur montrées, pour dessiner la barre identique à la légende. */
const figureColourDomain = computed<{ min: number; max: number } | null>(() => domaineCouleurFigure(
  (figureAttrs.value?.spec ?? null) as CahierFigureSpec | null,
  selectedFigureModel(),
))

/** L'étendue de l'axe des valeurs de la Figure de Barres sélectionnée. */
const figureBarsAxis = computed<{ minimum: number; maximum: number } | null>(() => {
  const barres = selectedFigureModel()?.bars
  return barres ? { minimum: barres.minimum, maximum: barres.maximum } : null
})

/** L'étendue de l'axe des valeurs de la Figure Courbe sélectionnée (#1471). */
const figureCourbeAxis = computed<{ minimum: number; maximum: number } | null>(() => {
  const courbe = selectedFigureModel()?.courbe
  return courbe ? { minimum: courbe.minimum, maximum: courbe.maximum } : null
})

/** L'étendue de l'axe Y du Nuage sélectionné : son repère naît en son milieu (#1369). */
const figureYAxis = computed<{ minimum: number; maximum: number } | null>(() => {
  const axeY = selectedFigureModel()?.axes?.y
  return axeY && typeof axeY.minimum === 'number' && typeof axeY.maximum === 'number'
    ? { minimum: axeY.minimum, maximum: axeY.maximum }
    : null
})

/** L'étendue de l'axe X du Nuage sélectionné : son repère peut basculer dessus (#1369 r15). */
const figureXAxis = computed<{ minimum: number; maximum: number } | null>(() => {
  const axeX = selectedFigureModel()?.axes?.x
  return axeX && typeof axeX.minimum === 'number' && typeof axeX.maximum === 'number'
    ? { minimum: axeX.minimum, maximum: axeX.maximum }
    : null
})

function insertTable(rows: number, cols: number) { if (editor.value?.isActive('table')) return; chain()?.insertTable({ rows, cols, withHeaderRow: false }).run() }
function insertFigure(spec: CahierFigureSpec, options?: OptionsInsertionFigure, liste?: ListeConditionsCahier) {
  const ed = editor.value
  if (!ed) return
  // Même commit que l'édition (#1089 revue) : insertion via l'écrivain (avant = null) ;
  // la liste voyage dans la même transaction (#1654 revue : un seul annuler).
  ecrireFigure(ed, 'insertion', spec, { nue: options?.nue === true }, false, liste ?? null)
}

/**
 * Applique liste + Règles en une transaction (#1654 revue, #1655) : le pas
 * d'annulation les couvre ensemble. Le troisième argument, quand il est
 * fourni, pose aussi la Règle de Modèle ; absent, elle n’est pas touchée.
 */
function appliquerConditionsEtRegle(liste: ListeConditionsCahier, regle: string | null, regleModele?: string | null): void {
  const ed = editor.value
  if (!ed) return
  const attrs: { conditions: ListeConditionsCahier; regle: string | null; regleModele?: string | null } = { conditions: liste, regle }
  if (regleModele !== undefined) attrs.regleModele = regleModele
  const tr = remplacerAttributsDoc(ed.state.tr, attrs)
  ed.view.dispatch(tr)
}
function insertImage() { chain()?.insertContent({ type: 'image', attrs: { src: null, alt: '', width: 'full' } }).run() }

function setFontSizePx(px: number) {
  const clamped = Math.max(10, Math.min(72, Math.round(px)))
  ;(editor.value?.chain().focus() as any).setFontSize(`${clamped}px`).run()
}
/** La spec lue par la boîte à outils et le dialogue : noms de groupe depuis les nœuds du document. */
const figureSpecEffective = computed<CahierFigureSpec | null>(() => {
  void selTick.value
  const ed = editor.value
  if (!ed) return null
  const found = findFigureSelection(ed)
  if (!found) return null
  return specEffectiveDeFigure(found.node, found.node.attrs.spec as CahierFigureSpec | undefined)
})
/** Le Choix et la Branche du curseur (#1657) : la boîte à outils lit cet état, jamais le DOM des onglets. */
const choixSelection = computed(() => {
  void selTick.value
  const ed = editor.value
  if (!ed) return null
  const sel = ed.state.selection
  const brancheDe = ($pos: typeof sel.$from) => {
    for (let d = $pos.depth; d > 0; d -= 1) {
      const node = $pos.node(d)
      if (node.type.name === NOM_NOEUD_CHOIX) {
        let indexBranche: number | null = null
        let nom = ''
        for (let profondeur = $pos.depth; profondeur > d; profondeur -= 1) {
          if ($pos.node(profondeur).type.name === NOM_NOEUD_BRANCHE) {
            indexBranche = $pos.index(profondeur - 1)
            const nomAttr: unknown = $pos.node(profondeur).attrs.nom
            nom = typeof nomAttr === 'string' ? nomAttr : ''
            break
          }
        }
        return { choixNode: node, indexBranche, nom }
      }
    }
    return null
  }
  const depuisCurseur = brancheDe(sel.$from) ?? brancheDe(sel.$to)
  if (depuisCurseur) {
    const total = depuisCurseur.choixNode.childCount
    return {
      choixNode: depuisCurseur.choixNode,
      indexBranche: depuisCurseur.indexBranche ?? 0,
      totalBranches: total,
      estSinon: (depuisCurseur.indexBranche ?? total - 1) === total - 1,
      nom: depuisCurseur.nom,
    }
  }
  if (sel instanceof NodeSelection && sel.node.type.name === NOM_NOEUD_CHOIX) {
    return { choixNode: sel.node, indexBranche: 0, totalBranches: sel.node.childCount, estSinon: false, nom: '' }
  }
  return null
})

const choixRefus = computed<string | null>(() => {
  void selTick.value
  const ed = editor.value
  if (!ed) return null
  if (inTable.value) return CHOIX_REFUS_TABLEAU_LABEL
  // Même prédicat de destination que l'insertion et le collage (#1657 revue),
  // et chaque refus porte sa vraie raison (tableau, liste, figure, imbriqué).
  const ancetres = typesAncetres(ed.state.selection.$from)
  if (!choixPeutVivreIci(ancetres)) {
    switch (raisonRefusChoix(ancetres)) {
      case 'tableau': return CHOIX_REFUS_TABLEAU_LABEL
      case 'liste': return CHOIX_REFUS_LISTE_LABEL
      case 'figure': return CHOIX_REFUS_FIGURE_LABEL
      default: return CHOIX_REFUS_IMBRIQUE_LABEL
    }
  }
  const { from, to, empty } = ed.state.selection
  if (!empty) {
    let trouve = false
    ed.state.doc.nodesBetween(from, to, (n) => { if (n.type.name === NOM_NOEUD_CHOIX) { trouve = true; return false } return true })
    if (trouve) return CHOIX_REFUS_IMBRIQUE_LABEL
  }
  return null
})

function brancheCourantePm(): { pos: number; node: PMNode; choixPos: number; choixNode: PMNode; index: number } | null {
  const ed = editor.value
  if (!ed) return null
  const $from = ed.state.selection.$from
  for (let d = $from.depth; d > 0; d -= 1) {
    const node = $from.node(d)
    if (node.type.name === NOM_NOEUD_BRANCHE && $from.node(d - 1).type.name === NOM_NOEUD_CHOIX) {
      return {
        pos: $from.before(d),
        node,
        choixPos: $from.before(d - 1),
        choixNode: $from.node(d - 1),
        index: $from.index(d - 1),
      }
    }
  }
  return null
}

const toolbarState = computed(() => ({
  editor: editor.value,
  inTable: inTable.value,
  canUndo: canUndo.value,
  canRedo: canRedo.value,
  isBold: isBold.value,
  isItalic: isItalic.value,
  isUnderline: isUnderline.value,
  isBullet: isBullet.value,
  isOrdered: isOrdered.value,
  textColor: textColor.value,
  highlightColor: highlightColor.value,
  fontSize: fontSize.value,
  fontFamily: fontFamily.value,
  lineHeight: lineHeight.value,
  lineHeightMixed: lineHeightMixed.value,
  textAlign: textAlign.value,
  isFigure: isFigure.value,
  figureAttrs: figureAttrs.value,
  figureMarkColor: figureMarkColor.value,
  figureCategories: figureCategories.value,
  figureColourType: figureColourType.value,
  figureColourDomain: figureColourDomain.value,
  figureBarsAxis: figureBarsAxis.value,
  figureCourbeAxis: figureCourbeAxis.value,
  figureYAxis: figureYAxis.value,
  figureXAxis: figureXAxis.value,
  figureReference: figureCtx?.reference.value ?? null,
  figureSpec: figureSpecEffective.value,
  figureNode: figureNodeJson.value,
  choix: choixSelection.value
    ? {
        indexBranche: choixSelection.value.indexBranche,
        totalBranches: choixSelection.value.totalBranches,
        estSinon: choixSelection.value.estSinon,
        nom: choixSelection.value.nom,
      }
    : null,
  choixRefus: choixRefus.value,
}))

/**
 * Unique point d'application de la Cohérence de figure dans l'éditeur.
 * Insertion = commit depuis null (les couleurs héritées d'une spec copiée sont
 * purgées, faute de cellule « avant » à comparer) ; édition = commit avant→après.
 */
function specCommise(avant: CahierFigureSpec | null, apres: CahierFigureSpec): CahierFigureSpec {
  return commettreFigure(avant, apres)
}

/**
 * Applique la spec et les noms de groupe du dialogue en un seul pas. La loi
 * partagée `planNomsGroupesDialogue` (noms.ts) couvre aussi les groupes neufs
 * absents du conteneur et les anciens documents sans conteneur : le nom tapé
 * dans « Nom du groupe » devient un nœud écrit, jamais un `libelle` perdu.
 */
function ecrireFigureEtNoms(
  ed: Editor,
  pos: number,
  attrs: Record<string, unknown>,
  specFinale: CahierFigureSpec,
  docAttrs?: { conditions: ListeConditionsCahier },
): void {
  const node = ed.state.doc.nodeAt(pos)
  // La spec stockée ne porte jamais de libellé de groupe Anneau : le nom vit
  // dans le nœud `figureGroupName` (#1600).
  const specStockee = sansLibellesGroupesAnneau(specFinale)
  if (!node) {
    setFigureAttrs(ed, pos, { ...attrs, spec: specStockee }, docAttrs)
    return
  }
  const plan = planNomsGroupesDialogue(specFinale, nomsGroupesDeFigurePm(node))
  if (!plan.some((entree) => entree.sorte !== 'conserver')) {
    setFigureAttrs(ed, pos, { ...attrs, spec: specStockee }, docAttrs)
    return
  }
  const typeConteneur = ed.state.schema.nodes[NOM_NOEUD_GROUPES_NOM_FIGURE]
  const typeNom = ed.state.schema.nodes[NOM_NOEUD_NOM_GROUPE_FIGURE]
  if (!typeConteneur || !typeNom) {
    setFigureAttrs(ed, pos, { ...attrs, spec: specStockee }, docAttrs)
    return
  }
  let offset = 0
  let conteneur: PMNode | null = null
  let offsetConteneur = 0
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i)
    if (child.type.name === NOM_NOEUD_GROUPES_NOM_FIGURE && !conteneur) {
      conteneur = child
      offsetConteneur = offset
    }
    offset += child.nodeSize
  }
  const conteneurPos = pos + 1 + offsetConteneur
  const existants = new Map<string, PMNode>()
  if (conteneur) {
    conteneur.forEach((child) => {
      if (child.type.name !== NOM_NOEUD_NOM_GROUPE_FIGURE) return
      const id = String(child.attrs.groupeId ?? '')
      if (id && !existants.has(id)) existants.set(id, child)
    })
  }
  const planEnfants: PMNode[] = []
  for (const entree of plan) {
    const existant = existants.get(entree.groupeId) ?? null
    if (entree.sorte === 'conserver') {
      if (existant) planEnfants.push(existant)
      continue
    }
    const auto = entree.sorte === 'auto'
    const contenu = entree.sorte === 'ecrire' && entree.texte ? [ed.schema.text(entree.texte)] : []
    const attributs = existant
      ? { ...(existant.attrs as Record<string, unknown>), groupeId: entree.groupeId, auto }
      : { groupeId: entree.groupeId, auto }
    planEnfants.push(typeNom.create(attributs, contenu))
  }
  const frag = Fragment.fromArray(planEnfants)
  let tr = ed.state.tr.setNodeMarkup(pos, undefined, { ...attrs, spec: specStockee })
  // La liste voyage dans cette même transaction (#1654 revue).
  if (docAttrs) tr = remplacerAttributsDoc(tr, docAttrs)
  if (conteneur) {
    if (!conteneur.content.eq(frag)) {
      const from = conteneurPos + 1
      tr = tr.replaceWith(from, from + conteneur.content.size, frag)
    }
  } else if (planEnfants.length) {
    const nouveauConteneur = typeConteneur.create(null, frag)
    tr = tr.insert(pos + 1 + offsetInsertionElementFigure(node, NOM_NOEUD_GROUPES_NOM_FIGURE), nouveauConteneur)
  }
  tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
  tr.setSelection(NodeSelection.create(tr.doc, pos))
  ed.view.dispatch(tr)
}

/**
 * L'unique écrivain de figure de l'éditeur (ADR-0058) : applique la
 * Cohérence de figure puis synchronise les textes/entrées par défaut.
 * Un seul commit = un seul pas d'annulation.
 */
function ecrireFigure(
  ed: Editor,
  cible: { pos: number; attrs: Record<string, unknown> } | 'insertion',
  apres: CahierFigureSpec,
  options: OptionsInsertionFigure = {},
  reconcilierNomsGroupes = false,
  liste: ListeConditionsCahier | null = null,
): void {
  if (cible === 'insertion') {
    const specCommiseFinale = specCommise(null, apres)
    const nomsGroupes = noeudGroupesNomPourSpec(specCommiseFinale)
    const specFinale = sansLibellesGroupesAnneau(specCommiseFinale)
    const id = nextFigureId()
    const nue = options.nue === true
    ;(ed.storage as any).figureTextAuto.suppress = true
    try {
      ed.chain().focus().insertContent({
        type: 'figure',
        attrs: { spec: specFinale, id },
        // « Nue » (#1607) : aucun nœud de texte dans le document ; sa présence
        // est la vérité, aucune synchro ne vient en créer un. Sinon, contenu
        // initial dérivé de l'ordre canonique.
        content: nue
          ? []
          : contenuTexteFigureInitialJson({
            avecNomsGroupes: nomsGroupes,
            elements: elementsTextePourMarque(specFinale.mark),
          }),
      }).command(({ tr }) => {
        // La liste des Conditions voyage dans cette transaction (#1654 revue).
        if (liste) remplacerAttributsDoc(tr, { conditions: liste })
        // Le curseur va dans le paragraphe juste APRÈS la Figure insérée
        // (#1582) : s'il n'y en a pas, il est créé dans la même transaction
        // (un seul annuler retire la Figure et son paragraphe).
        let posFigure = -1
        tr.doc.descendants((node, pos) => {
          if (posFigure >= 0) return false
          if (node.type.name === 'figure' && (node.attrs as { id?: string | null }).id === id) { posFigure = pos; return false }
          return true
        })
        if (posFigure < 0) return true
        const figure = tr.doc.nodeAt(posFigure)
        if (!figure) return true
        const apresFigure = posFigure + figure.nodeSize
        if (tr.doc.resolve(apresFigure).nodeAfter?.type.name !== 'paragraph') {
          tr.insert(apresFigure, ed.schema.nodes.paragraph.create())
        }
        tr.setSelection(TextSelection.create(tr.doc, apresFigure + 1))
        return true
      }).run()
    } finally {
      ;(ed.storage as any).figureTextAuto.suppress = false
    }
    syncFigureDefaults(ed)
    return
  }
  const avant = (cible.attrs.spec as CahierFigureSpec | undefined) ?? null
  const specFinale = specCommise(avant, apres)
  const docAttrs = liste ? { conditions: liste } : undefined
  if (reconcilierNomsGroupes) ecrireFigureEtNoms(ed, cible.pos, cible.attrs, specFinale, docAttrs)
  else setFigureAttrs(ed, cible.pos, { ...cible.attrs, spec: sansLibellesGroupesAnneau(specFinale) }, docAttrs)
  syncFigureDefaults(ed)
}

/** Le nœud JSON de la Figure sélectionnée : l'aperçu vivant du dialogue Présentation (#1608). */
const figureNodeJson = computed<CahierNode | null>(() => {
  void selTick.value
  const ed = editor.value
  if (!ed) return null
  const found = findFigureSelection(ed)
  if (!found) return null
  const json = sansConditionsRef(found.node.toJSON()) as CahierNode
  // Un nœud vide s'exporte sans `content` : l'aperçu le lirait comme un
  // ancien document sans contenu et synthétiserait les textes par défaut.
  if (!Array.isArray(json.content)) json.content = []
  return json
})

/**
 * Le contenu texte après « Réinitialiser la présentation » (#1608) : la
 * présence par défaut = celle de l'insertion pour la marque (six textes +
 * conteneur de noms de groupe pour Anneau), sans jamais réécrire un nœud déjà
 * présent (texte, formatage et `auto` écrits restent tels quels). Les nœuds
 * manquants viennent du même JSON initial que l'insertion (`auto: true`).
 */
function contenuTexteReinitialiseFigure(ed: Editor, figure: PMNode, spec: CahierFigureSpec): PMNode[] {
  const applicables = elementsTextePourMarque(spec.mark)
  const autorises = new Set<string>(applicables)
  const existants = new Map<string, PMNode>()
  figure.forEach((child) => {
    if (autorises.has(child.type.name)) existants.set(child.type.name, child)
  })
  const defauts = contenuTexteFigureInitialJson({
    avecNomsGroupes: noeudGroupesNomPourSpec(spec),
    elements: applicables,
  })
  const defautParType = new Map(defauts.map((json) => [json.type, json]))
  const noeuds: PMNode[] = []
  for (const type of ORDRE_NOEUDS_CONTENU_FIGURE) {
    if (!autorises.has(type)) continue
    const existant = existants.get(type)
    if (existant) {
      noeuds.push(existant)
      continue
    }
    const json = defautParType.get(type)
    const typeNoeud = ed.schema.nodes[type]
    if (json && typeNoeud) noeuds.push(ed.schema.nodeFromJSON(json))
  }
  return noeuds
}

/** Ajoute ou retire les nœuds de texte demandés sur la Figure sélectionnée (#1607). */
function modifierElementsTexteFigure(elements: readonly ElementTexteFigure[], presents: boolean): void {
  const ed = editor.value
  if (!ed || !elements.length) return
  const found = findFigureSelection(ed)
  if (!found) return
  if (presents) {
    const change = ajouterElementsTexteFigure(ed, found.pos, elements)
    if (change) syncFigureDefaults(ed)
  } else {
    retirerElementsTexteFigure(ed, found.pos, elements)
  }
}

/** Une opération d'élément accepte un nœud ou une liste (les titres d'axes vont par deux). */
function listeElements(element: ElementTexteFigure | readonly ElementTexteFigure[]): readonly ElementTexteFigure[] {
  return Array.isArray(element) ? element : [element as ElementTexteFigure]
}

const toolbarActions = {
  bold: () => chain()?.toggleBold().run(),
  italic: () => chain()?.toggleItalic().run(),
  underline: () => chain()?.toggleUnderline().run(),
  bullet: () => chain()?.toggleBulletList().run(),
  ordered: () => chain()?.toggleOrderedList().run(),
  undo: () => chain()?.undo().run(),
  redo: () => chain()?.redo().run(),
  table: (rows: number, cols: number) => insertTable(rows, cols),
  addRowBefore: () => chain()?.addRowBefore().run(),
  addRowAfter: () => chain()?.addRowAfter().run(),
  deleteRow: () => chain()?.deleteRow().run(),
  addColumnBefore: () => chain()?.addColumnBefore().run(),
  addColumnAfter: () => chain()?.addColumnAfter().run(),
  deleteColumn: () => chain()?.deleteColumn().run(),
  mergeCells: () => chain()?.mergeCells().run(),
  splitCell: () => chain()?.splitCell().run(),
  scinderColonnes: () => (chain() as any)?.scinderColonnes().run(),
  scinderLignes: () => (chain() as any)?.scinderLignes().run(),
  deleteTable: () => chain()?.deleteTable().run(),
  setCell: (name: string, value: unknown) => editor.value?.chain().focus().setCellAttribute(name, value).run(),
  insertFigure: () => emit('insert-figure-request'),
  insertImage: () => insertImage(),
  /** « Insérer un choix » (#1657) : garde d'imbrication unique dans `pmJson`. */
  insertChoix: () => {
    const ed = editor.value
    if (!ed) return
    insererChoix(ed, nouveauChoixDoc())
  },
  /** « Mettre sous condition » (#1657) : la sélection devient la première Branche. */
  mettreSousCondition: () => {
    const ed = editor.value
    if (!ed) return
    mettreSelectionSousCondition(ed, (contenu) => nouveauChoixDoc(contenu))
  },
  /** Ajoute une Branche incomplète juste avant « Sinon » (sa Règle se pose sur son onglet). */
  ajouterBranche: () => {
    const ed = editor.value
    const b = brancheCourantePm()
    if (!ed || !b) return
    const last = b.choixNode.lastChild
    const typeBranche = ed.state.schema.nodes[NOM_NOEUD_BRANCHE]
    const typeParagraphe = ed.state.schema.nodes.paragraph
    if (!last || !typeBranche || !typeParagraphe) return
    const insertPos = b.choixPos + b.choixNode.nodeSize - 1 - last.nodeSize
    const branche = typeBranche.create({ nom: null, expression: null }, typeParagraphe.create())
    ed.view.dispatch(ed.state.tr.insert(insertPos, branche))
  },
  /** Retire la Branche courante ; « Sinon » et le minimum de deux Branches sont refusés. */
  retirerBranche: () => {
    const ed = editor.value
    const b = brancheCourantePm()
    if (!ed || !b) return
    if (estBrancheSinon(b.index, b.choixNode.childCount) || b.choixNode.childCount <= 2) return
    ed.view.dispatch(ed.state.tr.delete(b.pos, b.pos + b.node.nodeSize))
  },
  /** Déplace la Branche courante d'un rang, sans jamais toucher « Sinon ». */
  deplacerBranche: (delta: -1 | 1) => {
    const ed = editor.value
    const b = brancheCourantePm()
    if (!ed || !b) return
    const total = b.choixNode.childCount
    if (estBrancheSinon(b.index, total)) return
    const cible = b.index + delta
    if (cible < 0 || cible >= total - 1) return
    const branches: PMNode[] = []
    b.choixNode.forEach((child) => branches.push(child))
    const [moved] = branches.splice(b.index, 1)
    if (!moved) return
    branches.splice(cible, 0, moved)
    const typeChoix = ed.state.schema.nodes[NOM_NOEUD_CHOIX]
    if (!typeChoix) return
    const nouveau = typeChoix.create(b.choixNode.attrs, branches)
    const tr = ed.state.tr.replaceWith(b.choixPos, b.choixPos + b.choixNode.nodeSize, nouveau)
    // Le curseur suit la Branche déplacée : sinon les opérations suivantes
    // (renommer, retirer) viseraient la Branche restée à sa place.
    let posCible = b.choixPos + 1
    for (let i = 0; i < cible; i += 1) {
      const brancheAvant = branches[i]
      if (brancheAvant) posCible += brancheAvant.nodeSize
    }
    tr.setSelection(Selection.near(tr.doc.resolve(posCible + 1), 1))
    ed.view.dispatch(tr)
  },
  /** Renomme la Branche courante (nom vide = attribut retiré). */
  renommerBranche: (nom: string) => {
    const ed = editor.value
    const b = brancheCourantePm()
    if (!ed || !b) return
    const nettoye = nom.trim().slice(0, BRANCHE_NOM_LONGUEUR_MAX)
    ed.view.dispatch(ed.state.tr.setNodeMarkup(b.pos, undefined, { ...b.node.attrs, nom: nettoye || null }))
  },
  setTextColor: (color: string | null) => (editor.value?.chain().focus() as any).setTextColor(color).run(),
  setHighlight: (color: string | null) => (editor.value?.chain().focus() as any).setHighlight(color).run(),
  setFontSize: (px: number) => setFontSizePx(px),
  setFontFamily: (family: string | null) => (editor.value?.chain().focus() as any).setFontFamily(family).run(),
  setLineHeight: (lh: string | null) => editor.value?.chain().focus().setLineHeight(lh).run(),
  setTextAlign: (align: string) => (editor.value?.chain().focus() as any).setTextAlign(align).run(),
  setFigureAttr: (name: string, value: unknown) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    setFigureAttrs(ed, found.pos, { ...found.node.attrs, [name]: value })
  },
  setFigureMarkColor: (color: string | null) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirCouleurMarque(spec, color))
  },
  setFigureCategoryColor: (key: string, color: string | null) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirCouleurCategorie(spec, key, color))
  },
  setFigureColours: (change: ChangementCouleurs) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirCouleurs(spec, change))
  },
  /** Retire une variable : la Cellule et, pour Couleur, l'échelle qui la décrit. */
  removeFigureEncoding: (encoding: FigureEncoding) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, retirerEncodage(spec, encoding))
  },
  /** Retire le filtre entier (#1089) : un seul pas d'annulation ; le sous-titre reste tel quel. */
  removeFigureFilter: () => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, retirerFiltre(spec))
  },
  editFigure: (encoding?: string) => {
    // The Figure under edition is remembered by id: the modal can outlive the
    // selection, and « Valider » must reach this very Figure wherever it sits.
    figureEnEdition = (findFigureSelection(editor.value)?.node.attrs as { id?: string | null } | undefined)?.id ?? null
    figureEditEncoding.value = encoding ?? null
    emit('edit-figure-request', encoding)
  },
  setFigureDisplay: (key: keyof FigureDisplay, value: boolean) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirAffichage(spec, key, value))
  },
  /** Espacement interne (#1613) : la densité unique de la spec, un pas d'annulation. */
  setFigureSpacing: (value: unknown) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirEspacement(spec, value as FigureSpacing))
  },
  /** Présentation d'un axe (#1611) : graduations, étiquettes, format, inclinées. */
  setFigureAxisPresentation: (axe: 'x' | 'y', change: ChangementPresentationAxe) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirPresentationAxe(spec, axe, change))
  },
  /** Renomme un libellé de catégorie (source partagée des axes, #1611). */
  setFigureCategoryLabel: (axe: 'x' | 'y', cle: string, libelle: string | null) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirLibelleCategorie(spec, axe, cle, libelle))
  },
  /**
   * L'unique API publique des éléments de texte d'une Figure (#1607),
   * utilisée par les bascules d'« Afficher » et la future Présentation :
   * ajoute/retire des nœuds (un seul ou une liste), une transaction annulable.
   */
  addFigureTextElement: (element: ElementTexteFigure | readonly ElementTexteFigure[]) => {
    modifierElementsTexteFigure(listeElements(element), true)
  },
  removeFigureTextElement: (element: ElementTexteFigure | readonly ElementTexteFigure[]) => {
    modifierElementsTexteFigure(listeElements(element), false)
  },
  setFigureTextElement: (element: ElementTexteFigure | readonly ElementTexteFigure[], present: boolean) => {
    modifierElementsTexteFigure(listeElements(element), present)
  },
  /** Les options de Barres de la boîte à outils (#1369) : la part, jamais les Cellules. */
  setFigureBars: (change: ChangementBarres) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    const apres = changerPartieBarres(spec, change)
    if (apres === spec) return
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, apres)
  },
  /** Les options de la part Courbe (#1471) : la part, jamais les Cellules. */
  setFigureCourbe: (change: ChangementCourbe) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    const apres = changerPartieCourbe(spec, change)
    if (apres === spec) return
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, apres)
  },
  /** Le repère d'un axe (#1369 r19) : le descripteur de marque choisit l'emplacement. */
  setFigureRepere: (axe: FigureRepereAxis, repere: Parameters<typeof definirRepere>[2]) => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, definirRepere(spec, axe, repere))
  },
  applyFigureSpec: (spec: CahierFigureSpec, liste?: ListeConditionsCahier) => {
    const ed = editor.value
    if (!ed) return
    const found = (figureEnEdition ? figureParId(ed, figureEnEdition) : null) ?? findFigureSelection(ed)
    figureEnEdition = null
    if (!found) return
    ecrireFigure(ed, { pos: found.pos, attrs: found.node.attrs }, spec, {}, true, liste ?? null)
    figureEditEncoding.value = null
  },
  removeFigure: () => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const tr = ed.state.tr.delete(found.pos, found.pos + found.node.nodeSize)
    ed.view.dispatch(tr)
  },
  /**
   * « Dupliquer la figure » (#1448) : copie profonde de la Figure sélectionnée
   * (spec, filtre, textes et drapeaux `auto` compris), id régénéré comme à
   * l'insertion, insérée juste après l'original ; la copie devient la
   * sélection. Une seule transaction — un annuler retire la copie — et le
   * marqueur de suppression auto comme pour les options de Figure, pour que
   * l'insertion ne fige pas les textes recopiés.
   */
  duplicateFigure: () => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const copie = ed.state.schema.nodeFromJSON(dupliquerFigureJson(found.node.toJSON()))
    const apres = found.pos + found.node.nodeSize
    const tr = ed.state.tr.insert(apres, copie)
    tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
    tr.setSelection(NodeSelection.create(tr.doc, apres))
    ed.view.dispatch(tr)
  },
  /** « Réinitialiser la présentation » (#1608) : textes auto présents, réglages par défaut, un seul pas d'annulation. */
  reinitialiserPresentation: () => {
    const ed = editor.value
    if (!ed) return
    const found = findFigureSelection(ed)
    if (!found) return
    const spec = found.node.attrs.spec as CahierFigureSpec | undefined
    if (!spec) return
    const specReinitialisee = reinitialiserPresentationFigure(spec)
    const noeuds = contenuTexteReinitialiseFigure(ed, found.node, specReinitialisee)
    let tr = ed.state.tr.setNodeMarkup(found.pos, undefined, {
      ...found.node.attrs,
      spec: specReinitialisee,
      width: LARGEUR_FIGURE_DEFAUT,
      align: ALIGNEMENT_FIGURE_DEFAUT,
      height: HAUTEUR_FIGURE_DEFAUT,
    })
    tr = tr.replaceWith(found.pos + 1, found.pos + 1 + found.node.content.size, Fragment.fromArray(noeuds))
    if (!tr.docChanged) return
    tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
    closeHistory(tr)
    tr.setSelection(NodeSelection.create(tr.doc, found.pos))
    ed.view.dispatch(tr)
    syncFigureDefaults(ed)
  },
}

defineExpose({ insertFigure, appliquerConditionsEtRegle, editor, isPhone, toolbarState, toolbarActions })
</script>

<template>
  <div class="cahier-editor">
    <div class="cahier-doc-root">
      <EditorContent v-if="editor" :editor="editor" />
    </div>
    <div v-if="editable && editor && isPhone" class="cahier-editor__mobile-bar" :style="styleBarreMobile">
      <EditorToolbar
        :editor="editor"
        :in-table="inTable"
        :can-undo="canUndo"
        :can-redo="canRedo"
        :is-bold="isBold"
        :is-italic="isItalic"
        :is-underline="isUnderline"
        :is-bullet="isBullet"
        :is-ordered="isOrdered"
        :text-color="textColor"
        :highlight-color="highlightColor"
        :font-size="fontSize"
        :font-family="fontFamily"
        :line-height="lineHeight"
        :line-height-mixed="lineHeightMixed"
        :text-align="textAlign"
        :is-figure="isFigure"
        :figure-attrs="figureAttrs"
        :figure-mark-color="figureMarkColor"
        :figure-categories="figureCategories"
        :conditions-du-cahier="figureCtx?.conditionsDuCahier?.value"
        :figure-colour-type="figureColourType"
        :figure-bars-axis="figureBarsAxis"
        :figure-courbe-axis="figureCourbeAxis"
        :figure-y-axis="figureYAxis"
        :figure-x-axis="figureXAxis"
        :figure-discovery="figureCtx?.discovery.value ?? []"
        :figure-reference="figureCtx?.reference.value ?? []"
        :choix="toolbarState.choix"
        :choix-refus="toolbarState.choixRefus"
        @bold="toolbarActions.bold()"
        @italic="toolbarActions.italic()"
        @underline="toolbarActions.underline()"
        @bullet="toolbarActions.bullet()"
        @ordered="toolbarActions.ordered()"
        @undo="toolbarActions.undo()"
        @redo="toolbarActions.redo()"
        @table="(r,c) => toolbarActions.table(r,c)"
        @add-row-before="toolbarActions.addRowBefore()"
        @add-row-after="toolbarActions.addRowAfter()"
        @delete-row="toolbarActions.deleteRow()"
        @add-column-before="toolbarActions.addColumnBefore()"
        @add-column-after="toolbarActions.addColumnAfter()"
        @delete-column="toolbarActions.deleteColumn()"
        @merge-cells="toolbarActions.mergeCells()"
        @split-cell="toolbarActions.splitCell()"
        @scinder-colonnes="toolbarActions.scinderColonnes()"
        @scinder-lignes="toolbarActions.scinderLignes()"
        @delete-table="toolbarActions.deleteTable()"
        @set-cell="(name: string, value: unknown) => toolbarActions.setCell(name, value)"
        @insert-figure="toolbarActions.insertFigure()"
        @insert-image="toolbarActions.insertImage()"
        @set-text-color="(v) => toolbarActions.setTextColor(v)"
        @set-highlight="(v) => toolbarActions.setHighlight(v)"
        @set-font-size="(v) => toolbarActions.setFontSize(v)"
        @set-font-family="(v) => toolbarActions.setFontFamily(v)"
        @set-line-height="(v) => toolbarActions.setLineHeight(v)"
        @set-text-align="(v) => toolbarActions.setTextAlign(v)"
        @remove-figure-encoding="(enc: FigureEncoding) => toolbarActions.removeFigureEncoding(enc)"
        @remove-figure-filter="() => toolbarActions.removeFigureFilter()"
        @edit-figure="(enc: any) => toolbarActions.editFigure(enc)"
        @remove-figure="() => toolbarActions.removeFigure()"
        @duplicate-figure="() => toolbarActions.duplicateFigure()"
        @open-presentation="(dimension?: CleDimensionPresentation) => emit('presentation-request', dimension)"
        @set-figure-mark-color="(v: string | null) => toolbarActions.setFigureMarkColor(v)"
        @set-figure-colours="(v: ChangementCouleurs) => toolbarActions.setFigureColours(v)"
        @set-figure-bars="(change: ChangementBarres) => toolbarActions.setFigureBars(change)"
        @set-figure-courbe="(change: ChangementCourbe) => toolbarActions.setFigureCourbe(change)"
        @set-figure-repere="(axe: FigureRepereAxis, repere: FigureRepere | null) => toolbarActions.setFigureRepere(axe, repere)"
        @choisir-variable-repere="(axe: FigureRepereAxis) => emit('choisir-variable-repere-request', axe)"
        @insert-choix="toolbarActions.insertChoix()"
        @mettre-sous-condition="toolbarActions.mettreSousCondition()"
        @add-branche="toolbarActions.ajouterBranche()"
        @remove-branche="toolbarActions.retirerBranche()"
        @move-branche="(delta: -1 | 1) => toolbarActions.deplacerBranche(delta)"
        @rename-branche="(nom: string) => toolbarActions.renommerBranche(nom)"
      />

    </div>
  </div>
</template>

<style scoped>
.cahier-doc-root { min-width: 0; }
.cahier-editor :deep(.ProseMirror) { outline: none; }
.cahier-editor :deep(.ProseMirror .selectedCell::after) { content: ''; position: absolute; inset: 0; background: color-mix(in srgb, var(--accent-primary) 14%, transparent); pointer-events: none; }
.cahier-editor :deep(.ProseMirror .column-resize-handle) { position: absolute; right: -2px; top: 0; bottom: -2px; width: 4px; background-color: var(--accent-primary, #b3261e); pointer-events: none; }
.cahier-editor :deep(.ProseMirror.resize-cursor) { cursor: col-resize; }
.cahier-editor :deep(.ProseMirror .ProseMirror-selectednode) { outline: 2px solid var(--accent-primary, #b3261e); outline-offset: 2px; }
@media (max-width: 760px) {
  .cahier-editor__mobile-bar { position: fixed; bottom: var(--cahier-mobile-bar-bottom, 0px); left: 0; right: 0; z-index: 120; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
  .cahier-editor__mobile-bar::-webkit-scrollbar { display: none; }
  .cahier-editor__mobile-bar :deep(.ed-toolbar) { flex-wrap: nowrap; min-width: max-content; }
  .cahier-editor__mobile-bar :deep(.ed-toolbar__main),
  .cahier-editor__mobile-bar :deep(.ed-toolbar__context) { flex-wrap: nowrap; }
  .cahier-editor { padding-bottom: 72px; }
}
</style>
