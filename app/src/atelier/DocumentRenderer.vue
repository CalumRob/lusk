<script setup lang="ts">
/**
 * Renders a Cahier document JSON without Tiptap (ADR-0052 decision 3).
 * Used by Apercu and must never import @tiptap/* or prosemirror-*.
 */
import { computed, defineComponent, h, ref, type PropType } from 'vue'
import {
  ALIGNEMENT_FIGURE_DEFAUT, contenuTexteFigureInitialJson, HAUTEUR_FIGURE_DEFAUT, INTERLIGNES,
  LARGEUR_FIGURE_DEFAUT, styleDeCellule, NOM_NOEUD_GROUPES_NOM_FIGURE, NOM_NOEUD_NOM_GROUPE_FIGURE,
  type CahierDocument, type CahierNode, type HauteurFigure,
} from '@/cahier/document'
import { migrerDisplayTexte } from '@/cahier/figure/elementsTexte'
import { ecartHauteurDessinFigure, resoudreEspacementFigure } from '@/cahier/figure/espacement'
import type { CahierFigureSpec, CahierFigureSpecResolu, ErreurFigure } from '@/cahier/figure/types'
import { resoudreSpecFigure, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import type { FigureModel, FigurePoint, FigureTerritory } from '@/cahier/figure/grammar'
import { composeFigure } from '@/cahier/figure/grammar'
import { figureReadLevel } from '@/cahier/figure/read'
import CahierColourScaleLegend from '@/cahier/figure/CahierColourScaleLegend.vue'
import {
  CAHIER_SCATTER_HEIGHTS, scatterAxisTitleGeometry,
  type CahierScatterPoint, type CahierScatterTooltipContent, type ScatterTitleBox,
} from '@/cahier/figure/marks/cahierScatterGeometry'
import { NOMS_TYPES } from '@/fiche/onglets'
import { FIGURE_BARRES_LEGENDE_TITRE_VARIABLE_LABEL, FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL, FIGURE_X_LABEL, FIGURE_Y_LABEL, figurePlotLabel } from '@/cahier/content'
import { descripteurRenduOptionnel } from '@/cahier/figure/renduMarque'
import {
  appliquerLibellesLegacy, entreesNomsGroupesContenu, libellesGroupesLegacy, reconcilierNomsGroupes,
  type GroupeNomModele, type NomGroupeResolu,
} from '@/cahier/figure/anneau/noms'
import { RÔLE_PAR_NOEUD, textesParDefautDeFigure, type NomNoeudTexteFigure } from '@/cahier/figure/defaultTexts'
import type { AdmittedCohort } from '@/atelier/types'

import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { projeterDocumentChoix } from '@/cahier/regles/projectionChoix'
import { contexteEvaluationRegles, type FaitsRegles } from '@/cahier/regles/visibilitePage'
import type { Territoire } from '@/payload/types'
import { isRecord } from '@/payload/semanticRows'
import '@/cahier/figure/marks/grilleGroupes.css'

/** Les faits réglés reçus en prop, reconnus par leur forme fermée (revue r4 : aucune assertion). */
function estFaitsRegles(valeur: unknown): valeur is FaitsRegles {
  return isRecord(valeur)
    && typeof valeur.referenceReglee === 'boolean'
    && typeof valeur.celluleReglee === 'function'
}
import './cahierDoc.css'

const props = defineProps<{
  document: CahierDocument
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  loading?: boolean
  /**
   * L'échec propre à chaque figure (#1653 revue round 3) : seule la figure
   * dont un fait a échoué reçoit un texte d'erreur (rendu par la marque avec
   * « Réessayer ») ; les autres figures ne reçoivent rien. Sans résolveur,
   * aucune figure ne montre d'échec de lecture à ce niveau.
   */
  erreurFigure?: (spec: CahierFigureSpecResolu) => ErreurFigure | null
  /**
   * La liste des Conditions du Cahier (#1654) : les expressions s'y résolvent.
   * Obligatoire, sans valeur par défaut : un hôte qui l'oublie résoudrait tout
   * filtre contre une liste vide et montrerait une fausse « condition
   * introuvable » (revue 3) ; le typage refuse ce montage.
   */
  conditionsDuCahier: ListeConditionsCahier
  /** Relance les lectures en échec (l'Évaluation, côté hôte). */
  surReessayer?: () => void
  territoire?: Territoire | null
  /**
   * Les faits réglés de l'Évaluation du Cahier (#1657) : tant qu'un fait d'une
   * expression de Branche n'est ni lu ni en échec, le Choix ne rend rien —
   * jamais une Branche devinée. Absent (tests purs) : les cohortes fournies
   * font foi, l'absence vaut fait absent.
   */
  faitsRegles?: FaitsRegles
  /**
   * Les liens ordinaires ne se rendent que dans un fichier publié du dépôt
   * (#1279) : le texte d'un lecteur ne rend jamais de lien.
   */
  liensPublies?: boolean
}>()

const content = computed(() => (Array.isArray(props.document?.content) ? props.document.content : []))
const titleBoxes = ref<Record<number, ScatterTitleBox>>({})

function styleObjectFromString(styleStr: string): Record<string, string> {
  const style: Record<string, string> = {}
  for (const part of styleStr.split(';')) {
    const [k, ...rest] = part.split(':')
    if (!k || rest.length === 0) continue
    const key = k.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
    const val = rest.join(':').trim()
    if (val) style[key] = val
  }
  return style
}

const CahierDocNodes = defineComponent({
  name: 'CahierDocNodes',
  props: {
    nodes: { type: Array as PropType<readonly CahierNode[]>, default: () => [] },
    reference: { type: Array as PropType<readonly any[]>, default: () => [] },
    cohorts: { type: Array as PropType<readonly any[]>, default: () => [] },
    discovery: { type: Array as PropType<readonly any[]>, default: () => [] },
    loading: { type: Boolean, default: false },
    erreurFigure: { type: Function as PropType<(spec: CahierFigureSpecResolu) => ErreurFigure | null>, default: undefined },
    conditions: { type: Object as PropType<ListeConditionsCahier>, required: true },
    surReessayer: { type: Function as PropType<() => void>, default: undefined },
    territoire: { type: Object as PropType<Territoire | null>, default: null },
    faitsRegles: { type: Object, default: undefined },
    liensPublies: { type: Boolean, default: false },
  },
  setup(props) {
    /**
     * La projection des Choix (#1657) : le lecteur ne voit que la Branche qui
     * s'applique au territoire (ou « Sinon » sans territoire) ; en attente
     * des faits, rien. Une seule projection, la même qu'au plan de lecture.
     */
    const noeudsProjetes = computed(() => {
      const doc: CahierDocument = { type: 'doc', content: [...(props.nodes ?? [])] }
      const ctx = contexteEvaluationRegles({
        reference: props.reference,
        cohorts: props.cohorts,
        discovery: props.discovery,
        territoire: props.territoire ?? null,
      })
      const faits = estFaitsRegles(props.faitsRegles) ? props.faitsRegles : undefined
      return projeterDocumentChoix(doc, props.territoire ?? null, ctx, props.conditions, faits).content ?? []
    })
    const figureSizeStyle = (attrs: any) => {
      const w = String(attrs?.width ?? LARGEUR_FIGURE_DEFAUT)
      const a = String(attrs?.align ?? ALIGNEMENT_FIGURE_DEFAUT)
      const h = String(attrs?.height ?? HAUTEUR_FIGURE_DEFAUT)
      const maxWidth = w === 'third' ? '33%' : w === 'half' ? '50%' : w === 'two-thirds' ? '66.666%' : '100%'
      const marginLeft = a === 'center' ? 'auto' : a === 'right' ? 'auto' : '0'
      const marginRight = a === 'center' ? 'auto' : a === 'right' ? '0' : 'auto'
      const minHeight = h === 'compact' ? '180px' : h === 'tall' ? '520px' : '320px'
      return { maxWidth, marginLeft, marginRight, minHeight, width: '100%' } as Record<string, string>
    }
    const renderMarks = (text: string, marks: any[]) => {
      let node: any = text
      for (const m of marks ?? []) {
        if (m.type === 'bold') node = h('strong', {}, [node])
        else if (m.type === 'italic') node = h('em', {}, [node])
        else if (m.type === 'underline') node = h('u', {}, [node])
        else if (m.type === 'textStyle') {
          const style: Record<string, string> = {}
          if (m.attrs?.color) style.color = String(m.attrs.color)
          if (m.attrs?.fontSize) style.fontSize = String(m.attrs.fontSize)
          if (m.attrs?.fontFamily) style.fontFamily = String(m.attrs.fontFamily)
          if (Object.keys(style).length > 0) node = h('span', { style }, [node])
        }
        else if (m.type === 'highlight') {
          const color = m.attrs?.color ? String(m.attrs.color) : null
          node = h('mark', { style: color ? { backgroundColor: color, color: 'inherit' } : undefined, 'data-color': color ?? undefined }, [node])
        }
        else if (m.type === 'figureLegendTitle') {
          node = h('span', { class: 'cahier-figure-legend-title', 'data-figure-legend-title': '' }, [node])
        }
        else if (m.type === 'link' && props.liensPublies) {
          const href = typeof m.attrs?.href === 'string' ? m.attrs.href : ''
          if (href) {
            const externe = /^(https?:|mailto:)/i.test(href)
            node = h('a', { href, ...(externe ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, [node])
          }
        }
      }
      return node
    }
    const inline = (nodes: any[] = []) => nodes.flatMap((n: any, i: number) => {
      if (!n) return []
      if (n.type === 'hardBreak') return [h('br', { key: i })]
      if (n.type === 'text') return [renderMarks(n.text ?? '', n.marks ?? [])]
      return []
    })
    const block = (n: any, i: number): any => {
      if (!n) return null
      const ta: Record<string, string> = n.attrs?.textAlign && n.attrs.textAlign !== 'left' ? { textAlign: String(n.attrs.textAlign) } : {}
      switch (n.type) {
        case 'paragraph': {
          const children = inline(n.content)
          // L'interligne posé (#1400) se rend comme dans Modifier ; absent, rien n'est ajouté.
          const style: Record<string, string> = { ...ta }
          const lh = n.attrs?.lineHeight
          if (lh && (INTERLIGNES as readonly string[]).includes(String(lh))) style.lineHeight = String(lh)
          return h('p', { key: i, style }, children.length > 0 ? children : [h('br')])
        }
        case 'heading': {
          const level = Number(n.attrs?.level) === 3 ? 'h3' : 'h2'
          const children = inline(n.content)
          return h(level, { key: i, style: ta }, children.length > 0 ? children : [h('br')])
        }
        case 'bulletList': return h('ul', { key: i }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'orderedList': return h('ol', { key: i, start: n.attrs?.start ?? undefined }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'listItem': return h('li', { key: i }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'figure': {
          const figureNode = n as CahierNode
          const figureAttrs = (figureNode.attrs ?? {}) as {
            spec?: CahierFigureSpec
            width?: string
            align?: string
            height?: HauteurFigure
          }
          const specStockee = figureAttrs.spec
          if (!specStockee) return null
          const spec = resoudreSpecFigure(specStockee, props.conditions)
          const sizeStyle = figureSizeStyle(figureAttrs)
          // Aucun groupe de comparaison ne restreint les lignes (#1465) : le
          // territoire du Cahier n'est focal que pour la mise en évidence,
          // quand la Figure lit à sa maille (#1274) et qu'il survit au filtre.
          const focusTerritoryId = props.territoire && props.territoire.type === figureReadLevel(spec)
            ? props.territoire.territoire
            : null
          const model: FigureModel = composeFigure({
            spec,
            reference: props.reference,
            cohorts: props.cohorts,
            discovery: props.discovery,
            focusTerritoryId,
            cahierTerritory: props.territoire ?? null,
          })
          const markColor = spec.colours?.mark ?? 'var(--cahier-theme-strong)'
          const points: CahierScatterPoint[] = model.points.map((pt: FigurePoint) => ({
            key: pt.key, x: pt.x, y: pt.y, isFocal: Boolean(pt.isFocal), fill: pt.fill ?? markColor,
            horsEtendue: pt.horsEtendue,
          }))
          const territoires = new Map<string, FigureTerritory>(model.points.map((pt) => [pt.key, pt.territory]))
          const fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
          const describe = (pt: CahierScatterPoint): CahierScatterTooltipContent => {
            const terr = territoires.get(pt.key)
            const val = (value: number, unite: string | null) => { const t = fmt.format(value); return unite ? t + ' ' + unite : t }
            return {
              title: terr?.nom ?? pt.key,
              subtitle: NOMS_TYPES[model.level] ?? '',
              rows: [
                { label: FIGURE_X_LABEL, value: val(pt.x, model.axes.x?.unit ?? null), tone: 'neutral' },
                { label: FIGURE_Y_LABEL, value: val(pt.y, model.axes.y?.unit ?? null), tone: 'neutral' },
              ],
            }
          }
          const uid = `r-${i}-${spec.prereglage ?? 'f'}`
          // Un contenu absent (legacy v3, migré à l'ouverture) garde le repli
          // des textes, tiré de l'ordre canonique et filtré par l'ancien
          // `display` de texte s'il est encore là ; un contenu vide est une
          // Figure nue (#1607) et ne synthétise aucun nœud.
          const contenuPresent = Array.isArray(figureNode.content)
          const rawChildren = (contenuPresent ? figureNode.content : []) as CahierNode[]
          const legacy = migrerDisplayTexte(spec.display)
          const children = contenuPresent
            ? rawChildren
            : contenuTexteFigureInitialJson().filter((child) => !legacy.retires.has(child.type))
          const hasLegend = children.some((child) => child.type === 'figureLegend')
          const chartFirst = !children.some((child) => child.type === 'figureTitle' || child.type === 'figureSubtitle')
          function authoredText(child: CahierNode): string {
            const walk = (nodes: CahierNode[] = []): string => nodes
              .map((node) => (node.type === 'text' ? String(node.text ?? '') : walk(node.content as CahierNode[])))
              .join('')
            return walk(child.content as CahierNode[])
          }
          const defauts = textesParDefautDeFigure(model, model.sources.entries, { loading: Boolean(props.loading), ecrit: {} })
          const yChild = children.find((child) => child.type === 'figureAxisY')
          const yText = yChild ? authoredText(yChild) : ''
          const yAuto = ((yChild?.attrs as { auto?: boolean } | undefined)?.auto !== false)
          // Sans nœud figureAxisY, aucun titre n'est réservé au rail (#1607).
          const axisYText = yChild ? (yText || (yAuto ? (defauts.figureAxisY ?? '') : '')) : ''
          const titleBox = titleBoxes.value[i] ?? scatterAxisTitleGeometry(
            CAHIER_SCATTER_HEIGHTS[figureAttrs.height ?? HAUTEUR_FIGURE_DEFAUT]
              + ecartHauteurDessinFigure(resoudreEspacementFigure(spec)),
          )
          const rendu = descripteurRenduOptionnel(spec.mark)
          // L'échec propre à CETTE figure, et lui seul (#1653 revue round 3) :
          // une figure saine ne reçoit jamais l'erreur globale de la page.
          const erreurFigureSpec = props.erreurFigure?.(spec) ?? null
          // Une erreur de définition du filtre n'offre jamais « Réessayer ».
          const reessayerFigure = erreurFigureSpec?.reessayable ? props.surReessayer : undefined
          const legendeDoc = rendu?.legendeDocumentaire(spec, model) ?? null
          // Noms de groupe Anneau (#1600) : même loi partagée que l'éditeur et
          // la conversion ; hors Anneau ou sans groupe, rien n'est rendu même si
          // un vieux document porte encore un conteneur.
          const groupesModeleNoms: GroupeNomModele[] = spec.mark === 'arc'
            ? (model.anneau?.groupes ?? []).map((groupe) => ({ id: groupe.id, name: groupe.name }))
            : []
          const nomsResolus = groupesModeleNoms.length
            ? reconcilierNomsGroupes(
              groupesModeleNoms,
              appliquerLibellesLegacy(entreesNomsGroupesContenu(rawChildren), libellesGroupesLegacy(spec)),
            )
            : []
          const pNomGroupe = (res: NomGroupeResolu) => {
            const entree = res.entree
            const source = entree?.noeud && !entree.legacy ? (entree.noeud as { content?: unknown }).content : undefined
            const contenuSource = Array.isArray(source)
              ? source as CahierNode[]
              : (entree?.legacy ? [{ type: 'text', text: res.texte }] : [])
            const inner = inline(contenuSource)
            let enfants: any[]
            if (inner.length) enfants = inner
            else if (res.auto) enfants = res.texte ? [res.texte] : [h('br')]
            else enfants = [h('br')]
            return h('p', {
              key: `gn-${res.groupeId}`,
              class: 'cahier-figure-group-name cahier-figure-tick-label',
              'data-figure-text': NOM_NOEUD_NOM_GROUPE_FIGURE,
              'data-figure-group-name': res.groupeId,
              'data-auto': String(res.auto),
            }, enfants)
          }
          const renderGroupNames = (): any => {
            if (!nomsResolus.length) return null
            return h('div', {
              key: 'gns',
              class: 'cahier-figure-group-names cahier-grille-groupes',
              'data-figure-text': NOM_NOEUD_GROUPES_NOM_FIGURE,
              'data-figure-group-names': '',
            }, nomsResolus.map((res) => pNomGroupe(res)))
          }
          const textChildren = children.map((c, j) => {
            if (!c) return null
            // Les noms de groupe vivent et voyagent avec leur conteneur (#1607) :
            // sans nœud `figureGroupNames`, aucun nom n'est rendu.
            if (c.type === NOM_NOEUD_GROUPES_NOM_FIGURE) return renderGroupNames()
            const figureTextAttrs = c.attrs as { textAlign?: string; auto?: boolean } | undefined
            const ta2 = figureTextAttrs?.textAlign ? { textAlign: String(figureTextAttrs.textAlign) } : {}
            const cls = 'cahier-figure-text cahier-figure-text--' + String(c.type).replace('figure', '').replace(/[A-Z]/g, (m: string) => '-' + m.toLowerCase()).replace(/^-/, '')
            const tag = c.type === 'figureSource' ? 'div' : 'p'
            const dataAttrs: Record<string, string> = { 'data-figure-text': c.type }
            if (c.type === 'figureLegend' && legendeDoc) {
              // Les entrées sont les nœuds du document (#1369) : glyphe carré
              // de la teinte de la clé, texte édité tel quel. Sans nœud encore
              // synchronisé, les entrées du modèle servent de repli. Pour un
              // Nuage en couleur référence (#1369 r17), mêmes nœuds, entrées du
              // modèle de grammaire.
              const entreesModele = legendeDoc.entrees
              const parCle = new Map(entreesModele.map((entree) => [entree.key, entree]))
              const docEntries = ((c.content ?? []) as CahierNode[]).filter((n) => n.type === 'figureLegendEntry')
              const spanEntree = (key: string, contenu: unknown, rang: number) => h(
                'span',
                { key: `le-${rang}`, class: 'cahier-figure-legend-entry', 'data-legend-key': key },
                [
                  h('span', {
                    class: `cahier-figure-legend-mark ${legendeDoc.formeGlyphe === 'line' ? 'cahier-figure-legend-mark--line' : 'cahier-figure-legend-mark--square'}`,
                    style: { backgroundColor: parCle.get(key)?.color ?? 'var(--cahier-figure-mark-color)' },
                  }),
                  h('span', { class: 'cahier-figure-legend-entry-text' }, contenu as never),
                ],
              )
              const rendus = docEntries.length
                ? docEntries.map((entry, rang) => spanEntree(
                  String((entry.attrs as { key?: string } | undefined)?.key ?? ''),
                  inline(entry.content as CahierNode[]),
                  rang,
                ))
                : legendeDoc.repli.map((entree, rang) => spanEntree(entree.key, entree.label, rang))
              // Titre de la légende de couleur (#1369 r17) : le texte propre du
              // nœud, avant les entrées ; repli = défaut selon la source courante.
              let titreDoc = ''
              let vuEntree = false
              for (const enfant of (c.content ?? []) as CahierNode[]) {
                if (enfant.type === 'figureLegendEntry') vuEntree = true
                else if (!vuEntree && enfant.type === 'text') titreDoc += String(enfant.text ?? '')
              }
              const sourceCouleurToile = legendeDoc.sourceCouleur
              const titreDefaut = sourceCouleurToile === 'territoire'
                ? FIGURE_BARRES_SOURCE_TERRITOIRE_LABEL
                : FIGURE_BARRES_LEGENDE_TITRE_VARIABLE_LABEL
              const titre = sourceCouleurToile ? (docEntries.length ? titreDoc.trim() : titreDefaut) : titreDoc.trim()
              // Le titre de légende est un bloc AU-DESSUS des entrées, partagé
              // par Barres et Courbe (même règle partagée que le rendu Modifier).
              const titreRendu = rendus.length && titre
                ? h('span', { class: 'cahier-figure-legend-title', 'data-figure-legend-title': '' }, titre)
                : null
              const rendusAvecTitre = titreRendu ? [titreRendu, h('br'), ...rendus] : rendus
              return h(tag, { key: 't' + j, class: cls, style: ta2, ...dataAttrs }, rendusAvecTitre.length ? rendusAvecTitre : [h('br')])
            }
            const inner = inline(c.content as CahierNode[])
            const isAuto = figureTextAttrs?.auto !== false
            // (#1089 revue a + B3) Vidé et figé auto:false sans écrit dans la spec :
            // le défaut généré ne reprend sa place que pour le SOUS-TITRE. Un
            // titre/légende/source vidé délibérément reste vide.
            const roleTexte = RÔLE_PAR_NOEUD[c.type as NomNoeudTexteFigure]
            const sansEcrit = !String(roleTexte ? (spec.texts as any)?.[roleTexte] ?? '' : '').trim()
            const fallback = (!inner.length && (isAuto || (roleTexte === 'subtitle' && sansEcrit))) ? (defauts[c.type as NomNoeudTexteFigure] ?? '') : ''
            return h(tag, { key: 't' + j, class: cls, style: ta2, ...dataAttrs }, inner.length ? inner : (fallback ? [fallback] : [h('br')]))
          })
          return h('figure', {
            key: i,
            class: 'cahier-figure-node cahier-figure',
            'data-cahier-figure': '',
            'data-mark': model.mark,
            'data-largeur': String(figureAttrs.width ?? LARGEUR_FIGURE_DEFAUT),
            'data-align': String(figureAttrs.align ?? ALIGNEMENT_FIGURE_DEFAUT),
            'data-hauteur': String(figureAttrs.height ?? HAUTEUR_FIGURE_DEFAUT),
            // Même loi qu'en Modifier (#1613) : la densité résolue de la spec.
            'data-espacement': resoudreEspacementFigure(spec),
            style: {
              ...sizeStyle,
              '--cahier-figure-mark-color': markColor,
              '--figure-plot-height': `${titleBox.plotHeight}px`,
              '--figure-axis-y-bottom': `${titleBox.bottomMargin}px`,
            },
            'data-chart-first': chartFirst ? '' : undefined,
            'data-colour-scale': hasLegend && model.colourLegend ? '' : undefined,
          }, [
            h('div', { class: 'cahier-figure-grid' }, [
              h('div', { class: 'cahier-figure-texts', style: { display: 'contents' } }, textChildren),
              h('div', { class: 'cahier-figure-chart-area' }, [
                (rendu && rendu.peutRendre(model))
                  ? h(
                      rendu.composant,
                      rendu.propsLecteur({
                        uid,
                        spec,
                        modele: model,
                        axisYText,
                        height: (figureAttrs.height as HauteurFigure | undefined) ?? HAUTEUR_FIGURE_DEFAUT,
                        espacement: resoudreEspacementFigure(spec),
                        plotLabel: figurePlotLabel(model.points.length, model.title),
                        loading: Boolean(props.loading),
                        erreur: erreurFigureSpec?.message ?? null,
                        surReessayer: reessayerFigure,
                        domainKey: JSON.stringify(spec.encodings ?? {}),
                        scatterPoints: points,
                        describe,
                        onGeometry: (box: ScatterTitleBox) => { titleBoxes.value[i] = box },
                      }),
                      rendu.slotTitreY ? { 'y-title': () => null } : undefined,
                    )
                  : h('p', { class: 'cahier-figure__non-rendue' }, "Ce type de figure n'est pas encore disponible."),
              ]),
              // L'échelle de couleur est la légende : elle vit avec le nœud de
              // légende (absente = pas de rangée, #1607).
              (hasLegend && model.colourLegend)
                ? h(CahierColourScaleLegend, { legend: model.colourLegend })
                : null,
            ]),
          ])
        }
        case 'image': {
          const src = typeof n.attrs?.src === 'string' ? n.attrs.src : null
          const alt = typeof n.attrs?.alt === 'string' ? n.attrs.alt : ''
          const width = typeof n.attrs?.width === 'string' ? n.attrs.width : LARGEUR_FIGURE_DEFAUT
          return h('figure', { key: i, class: `cahier-image cahier-image--${width}`, 'data-cahier-image': '', 'data-largeur': width }, [
            src
              ? h('img', { src, alt, class: 'cahier-image__img' })
              : h('div', { class: 'cahier-image__stub', 'aria-label': 'Image a choisir' }, [
                  h('span', { class: 'cahier-image__stub-icone', 'aria-hidden': 'true' }, '[]'),
                  h('span', { class: 'cahier-image__stub-texte' }, 'Image a choisir'),
                ]),
            alt ? h('figcaption', { class: 'cahier-image__caption' }, alt) : null,
          ])
        }
        case 'table': {
          const rows = (n.content || [])
          let hasHeader = false
          rows.forEach((r: any) => (r.content || []).forEach((c: any) => { if (c.type === 'tableHeader') hasHeader = true }))
          return h('div', { key: i, class: 'tableWrapper' }, [
            h('table', { class: 'cahier-table', role: hasHeader ? undefined : 'presentation' }, [
              h('tbody', {}, rows.map((row: any, ri: number) => h('tr', { key: ri }, (row.content || []).map((cell: any, ci: number) => {
                const tag = cell.type === 'tableHeader' ? 'th' : 'td'
                const a = (cell.attrs || {}) as Record<string, unknown>
                const style = styleObjectFromString(styleDeCellule(a))
                if (a.colwidth && Array.isArray(a.colwidth) && a.colwidth.length) style.width = `${(a.colwidth as number[]).reduce((s: number, v: number) => s + Number(v || 0), 0)}px`
                const attrs: Record<string, unknown> = { key: ci, style }
                if (Number(a.colspan) > 1) attrs.colspan = Number(a.colspan)
                if (Number(a.rowspan) > 1) attrs.rowspan = Number(a.rowspan)
                const children = (cell.content || []).map((c2: any, k: number) => block(c2, k))
                return h(tag, attrs, children)
              }))))
            ])
          ])
        }
        default: return null
      }
    }
    return () => h('div', { class: 'cahier-doc' }, noeudsProjetes.value.map((n, i) => block(n, i)))
  }
})
</script>

<template>
  <div class="cahier-doc-root">
    <CahierDocNodes
      :nodes="content"
      :reference="reference"
      :cohorts="cohorts"
      :discovery="discovery"
      :loading="loading"
      :erreur-figure="erreurFigure"
      :conditions="conditionsDuCahier"
      :sur-reessayer="surReessayer"
      :territoire="territoire ?? null"
      :faits-regles="faitsRegles"
      :liens-publies="liensPublies ?? false"
    />
  </div>
</template>

<style scoped>
.cahier-doc-root { min-width: 0; }
</style>
