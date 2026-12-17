import { createApp, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { jsPDF } from 'jspdf'
import { AEDAR_RAMP_MODES } from '@/fiche/content/aedarTimeRampFacts'
import { CAHIER_NATIVE_RENDER, supportsStagedNativeRender } from './cahierNativeRenderContext'
import type { CahierCaptureMapItem, CahierExportRequest } from './cahierExportCapture'
import { evaluerDisponibiliteExportPdf } from './cahierPdfExport'
import { chargerPolicePdf } from './cahierPdfFonts'
import { LARGEUR_CORPS_PT, LARGEUR_FIGURE_STANDARD_PT, PAGE_APPROUVEE, ptDepuisCssPx } from './cahierPdfGrammaire'
import { CAHIER_EXPORT_VIEWPORT, CAHIER_FIGURE_ROW } from './cahierFigureNativeGeometry'
import { CAHIER_EXPORT_ROUTES } from './cahierExportRoutes'
import {
  CAHIER_EXPORT_SURFACE,
  cahierExportHiddenSelectors,
  exclureHoteDesSelecteurs,
  mediaActifALaLargeur,
  reecrireUnitesViewport,
  reflowVisibleFigureTracks,
  restreindreAuHote,
  selectorList,
} from './cahierExportSurface'
import type { OptionsCompositionCahierPdf } from './cahierPdfComposer'

export class CahierNativePdfError extends Error {
  constructor(readonly reason: string, cause?: unknown) { super(reason, { cause }); this.name = 'CahierNativePdfError' }
}

type CodeComposition = 'incomplete-capture' | 'inconsistent-capture' | 'asset' | 'layout' | 'serialization'

/** Explicit, closed reason → code map. No prefix guessing. */
const ERREURS_NATIVES: Readonly<Record<string, { code: CodeComposition; message: string }>> = {
  'section-pending': { code: 'incomplete-capture', message: 'Les données de la section ne sont pas encore prêtes.' },
  'section-error': { code: 'incomplete-capture', message: 'Les données de la section n’ont pas pu être chargées.' },
  'section-unavailable': { code: 'incomplete-capture', message: 'La section n’a pas de contenu exportable.' },
  'source-pending': { code: 'incomplete-capture', message: 'Une source est encore en cours de chargement.' },
  'map-unknown': { code: 'asset', message: 'L’état des cartes n’est pas encore connu.' },
  'map-pending': { code: 'asset', message: 'Une carte est encore en cours de chargement.' },
  'map-partial': { code: 'asset', message: 'Une carte est incomplète.' },
  'legend-unknown': { code: 'asset', message: 'La légende d’une carte n’est pas encore connue.' },
  'legend-pending': { code: 'asset', message: 'La légende d’une carte est en cours de chargement.' },
  'legend-unavailable': { code: 'asset', message: 'La légende d’une carte n’est pas disponible.' },
  'comparison-unobserved': { code: 'incomplete-capture', message: 'L’état de la comparaison n’est pas encore connu.' },
  'comparison-loading': { code: 'incomplete-capture', message: 'La comparaison est encore en cours de chargement.' },
  'comparison-error': { code: 'incomplete-capture', message: 'La comparaison n’a pas pu être chargée.' },
  'comparison-unavailable': { code: 'incomplete-capture', message: 'La comparaison n’est pas disponible.' },
  'reference-unobserved': { code: 'incomplete-capture', message: 'L’état de la référence n’est pas encore connu.' },
  'equipment-loading': { code: 'incomplete-capture', message: 'L’équipement sélectionné est encore en cours de chargement.' },
  'equipment-error': { code: 'incomplete-capture', message: 'L’équipement sélectionné n’a pas pu être chargé.' },
  'map-unavailable': { code: 'asset', message: 'Une carte déclarée n’est pas disponible pour le PDF.' },
  'asset-unfrozen': { code: 'asset', message: 'Les octets d’une carte figée sont absents de la capture.' },
  asset: { code: 'asset', message: 'Une carte requise n’a pas pu être lue.' },
  'unsupported-native-modes': { code: 'incomplete-capture', message: 'La sélection de modes figée ne permet pas de générer le PDF.' },
  'unsupported-native-input': { code: 'inconsistent-capture', message: 'La capture native est incomplète ou incohérente.' },
  'unbreakable-native-content': { code: 'layout', message: 'Un contenu natif ne peut pas être coupé dans une page A4.' },
  'unbreakable-native-figure': { code: 'layout', message: 'Une figure native dépasse seule une page A4.' },
  'native-width': { code: 'layout', message: 'Le corps natif dépasse la largeur utile fixe.' },
  'missing-rendered-section': { code: 'serialization', message: 'La section native n’a pas pu être rendue.' },
}

export function codeErreurNativePdf(reason: string): CodeComposition {
  return ERREURS_NATIVES[reason]?.code ?? 'inconsistent-capture'
}

export function messageErreurNativePdf(reason: string): string {
  return ERREURS_NATIVES[reason]?.message ?? 'La génération du PDF natif a échoué.'
}

interface NativePdfOptions {
  readonly signal: AbortSignal
  /** Supplies settled bytes for the exact owner observation; the mount never fetches them. */
  readonly readAsset?: (item: CahierCaptureMapItem, signal: AbortSignal) => Promise<Blob>
}

/** Default reader: only the bytes frozen in the capture. No owner re-contact. */
export async function readAssetParDefaut(item: CahierCaptureMapItem, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted()
  if (!item.bytes) throw new CahierNativePdfError('asset-unfrozen')
  const head = new Uint8Array(item.bytes, 0, Math.min(4, item.bytes.byteLength))
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
  return new Blob([item.bytes], { type: isPng ? 'image/png' : 'image/webp' })
}

export interface CorpsNatifMesure {
  readonly heightPt: number
  readonly widthPt: number
  /** Whether this body itself carries served comparative proof. */
  readonly carriesComparison: boolean
  paint(doc: jsPDF, x: number, y: number): Promise<void>
}

/**
 * Find native break opportunities in the mounted section without changing its
 * layout: each element is kept whole, and children sharing a layout row are
 * grouped so paired figures stay atomic. Only a single unbreakable element
 * taller than the useful area is refused.
 */
function nativeBreakBlocks(root: HTMLElement, scale: number, maxHeight: number): HTMLElement[][] {
  const atomic = (element: HTMLElement) => element.matches('figure, [data-cahier-native-figure]')
  const visible = (element: HTMLElement) => {
    const style = getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) !== 0
      && rect.width > 0 && rect.height > 0
  }
  const height = (elements: readonly HTMLElement[]) => {
    const boxes = elements.map((element) => element.getBoundingClientRect())
    return Math.max(...boxes.map((r) => r.bottom)) - Math.min(...boxes.map((r) => r.top))
  }
  const walk = (element: HTMLElement): HTMLElement[][] => {
    if (height([element]) * scale <= maxHeight) return [[element]]
    if (atomic(element)) throw new CahierNativePdfError('unbreakable-native-figure')
    const children = [...element.children].filter((child): child is HTMLElement => child instanceof HTMLElement && visible(child))
    if (!children.length) throw new CahierNativePdfError('unbreakable-native-content')
    const rows: HTMLElement[][] = []
    for (const child of children) {
      const top = child.getBoundingClientRect().top
      const row = rows.find((candidate) => Math.abs(candidate[0]!.getBoundingClientRect().top - top) < 2)
      if (row) row.push(child)
      else rows.push([child])
    }
    return rows.flatMap((row) => height(row) * scale <= maxHeight ? [row] : row.flatMap(walk))
  }
  return walk(root)
}

/** The one offscreen host scope, built from the one `hostClass` contract value. */
export function exportSurfaceScope(document: boolean): string {
  const host = `.${CAHIER_EXPORT_SURFACE.hostClass}`
  return document ? `${host}[data-native-document]` : `${host}:not([data-native-document])`
}

/**
 * The full mount stylesheet. EVERY selector — including each segment of a
 * comma-joined contract entry — is prefixed with the host scope, so no
 * `display:none`/neutralisation rule can leak onto the live page while the
 * inert host is appended. Exported so a spec can audit the generated text.
 */
export function buildExportSurfaceStylesheet(
  scope: string, widthPt: number, scale: number, document: boolean,
): string {
  const neutral = CAHIER_EXPORT_SURFACE.neutralised.flatMap(selectorList)
    .map((selector) => `${scope} ${selector} { padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;position:static!important }`)
    .join('\n')
  const hidden = cahierExportHiddenSelectors(document).flatMap(selectorList)
    .map((selector) => `${scope} ${selector} { display:none!important }`)
    .join('\n')
  return `${scope} .concept-group { max-width:${widthPt / scale}px; margin-inline:auto;${document ? 'background:transparent!important' : ''} }
${scope} .cahier-figure-frame { max-width:${LARGEUR_FIGURE_STANDARD_PT / scale}px; margin-inline:auto }
${neutral}
${hidden}`
}

/**
 * Neutralise les règles média de largeur dans l'hôte d'export seul (#1505).
 *
 * L'hôte est une feuille fixe de largeur bureau, mais les media queries CSS
 * suivent le viewport de l'appareil. Chaque règle média de largeur est évaluée
 * à la largeur de l'hôte :
 * - une règle mobile active sur le viewport mais pas à la largeur de l'hôte
 *   (`max-width`) est suspendue dans l'hôte par exclusion de sélecteur — et
 *   ses variables `:root` sont neutralisées par la valeur bureau ;
 * - une règle bureau inactive sur le viewport mais active à la largeur de
 *   l'hôte (`min-width`) est rejouée dans un style scopé sur l'hôte, dérivé
 *   de la règle de la feuille de styles (jamais recopiée à la main).
 * La page vivante garde sa mise en page mobile et retrouve son état au retrait.
 */
function suspendreReglesMediaDansHote(host: HTMLElement): () => void {
  const hostClass = CAHIER_EXPORT_SURFACE.hostClass
  const largeurHote = CAHIER_FIGURE_ROW.desktopViewportPx
  const viewportHote = CAHIER_EXPORT_VIEWPORT
  const reecrireViewport = window.innerWidth !== viewportHote.widthPx
    || window.innerHeight !== viewportHote.heightPx
  const uniteViewport = /(?:\d+(?:\.\d+)?|\.\d+)[sld]?v(?:w|h|min|max)\b/iu
  type ParentRegles = CSSStyleSheet | CSSGroupingRule
  type ActionRegle = { anchor: number; css: string[] }
  const actions = new Map<ParentRegles, ActionRegle[]>()
  const suspendues: { rule: CSSStyleRule; selectorText: string }[] = []
  const proprietesHote: Array<{ name: string; value: string; priority: string }> = []
  const baseVariables = new Map<string, string>()
  const matchVue = (query: string): boolean => window.matchMedia(query).matches
  const estSelecteurRacine = (selectorText: string): boolean =>
    selectorList(selectorText).some((selector) =>
      /^(?::root|html|body)(?=$|[\s.:#[>+~])/u.test(selector.trim()))
  const ajouterAction = (parent: ParentRegles, anchor: number, css: string[]): void => {
    if (!css.length) return
    const liste = actions.get(parent) ?? []
    liste.push({ anchor, css })
    actions.set(parent, liste)
  }
  const regleScopee = (inner: CSSStyleRule, declarations: string): string =>
    `${selectorList(inner.selectorText).map((selector) => restreindreAuHote(selector, hostClass)).join(', ')} { ${declarations} }`

  const collecterVariablesBase = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      if (typeof CSSMediaRule !== 'undefined' && rule instanceof CSSMediaRule) continue
      if (typeof CSSStyleRule !== 'undefined' && rule instanceof CSSStyleRule) {
        if (!selectorList(rule.selectorText).some((selector) => selector.trim() === ':root')) continue
        for (let index = 0; index < rule.style.length; index += 1) {
          const name = rule.style[index]
          if (name?.startsWith('--') && !baseVariables.has(name)) {
            baseVariables.set(name, rule.style.getPropertyValue(name))
          }
        }
      } else if ('cssRules' in rule) {
        collecterVariablesBase((rule as CSSGroupingRule).cssRules)
      }
    }
  }

  const neutraliserVariablesRoot = (rule: CSSStyleRule): void => {
    for (let index = 0; index < rule.style.length; index += 1) {
      const name = rule.style[index]
      if (!name?.startsWith('--')) continue
      const base = baseVariables.get(name)
      if (base === undefined || proprietesHote.some((propriete) => propriete.name === name)) continue
      proprietesHote.push({
        name,
        value: host.style.getPropertyValue(name),
        priority: host.style.getPropertyPriority(name),
      })
      host.style.setProperty(name, base)
    }
  }

  const suspendre = (rules: CSSRuleList): void => {
    for (const inner of Array.from(rules)) {
      if (typeof CSSStyleRule !== 'undefined' && inner instanceof CSSStyleRule) {
        const original = inner.selectorText
        if (estSelecteurRacine(original)) {
          neutraliserVariablesRoot(inner)
          continue
        }
        try {
          inner.selectorText = exclureHoteDesSelecteurs(original, hostClass)
          suspendues.push({ rule: inner, selectorText: original })
        } catch { /* a selector CSSOM refuses keeps its original rule */ }
      } else if ('cssRules' in inner) {
        suspendre((inner as CSSGroupingRule).cssRules)
      }
    }
  }

  /** Règles bureau rejouées dans l'hôte, unités de viewport résolues à l'hôte. */
  const collecterActives = (rules: CSSRuleList, sortie: string[]): void => {
    for (const inner of Array.from(rules)) {
      if (typeof CSSStyleRule !== 'undefined' && inner instanceof CSSStyleRule) {
        sortie.push(regleScopee(inner, reecrireUnitesViewport(inner.style.cssText, viewportHote)))
      } else if ('cssRules' in inner) {
        collecterActives((inner as CSSGroupingRule).cssRules, sortie)
      }
    }
  }

  const visiter = (rules: CSSRuleList, parent: ParentRegles, autoriserReecriture: boolean): void => {
    const snapshot = Array.from(rules)
    for (let index = 0; index < snapshot.length; index += 1) {
      const rule = snapshot[index]!
      if (typeof CSSMediaRule !== 'undefined' && rule instanceof CSSMediaRule) {
        const media = rule.media.mediaText
        if (/(?:min|max)-width\s*:/iu.test(media)) {
          const actifHote = mediaActifALaLargeur(media, largeurHote, matchVue)
          const actifVue = window.matchMedia(media).matches
          if (actifHote && !actifVue) {
            const css: string[] = []
            collecterActives(rule.cssRules, css)
            ajouterAction(parent, index, css)
          } else if (!actifHote && actifVue) {
            suspendre(rule.cssRules)
          } else if (actifHote && autoriserReecriture) {
            visiter(rule.cssRules, rule, true)
          }
        } else if (window.matchMedia(media).matches && autoriserReecriture) {
          visiter(rule.cssRules, rule, true)
        }
      } else if (typeof CSSStyleRule !== 'undefined' && rule instanceof CSSStyleRule) {
        if (autoriserReecriture && reecrireViewport) {
          const declarations = rule.style.cssText
          if (uniteViewport.test(declarations)) {
            const reecrites = reecrireUnitesViewport(declarations, viewportHote)
            if (reecrites !== declarations) ajouterAction(parent, index, [regleScopee(rule, reecrites)])
          }
        }
      } else if ('cssRules' in rule) {
        visiter((rule as CSSGroupingRule).cssRules, rule as CSSGroupingRule, autoriserReecriture)
      }
    }
  }

  const feuilles: { sheet: CSSStyleSheet; rules: CSSRuleList }[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null
    try { rules = sheet.cssRules } catch { continue }
    if (rules) feuilles.push({ sheet, rules })
  }
  for (const { rules } of feuilles) collecterVariablesBase(rules)
  for (const { sheet, rules } of feuilles) visiter(rules, sheet, true)

  // Insère chaque copie juste après sa règle d'origine (dans le même parent)
  // pour conserver l'ordre de la cascade — jamais dans une feuille ajoutée en fin
  // qui ferait gagner une règle bureau sur une règle de composant plus tardive.
  const inserees: { parent: ParentRegles; start: number; count: number }[] = []
  for (const [parent, groupes] of actions) {
    groupes.sort((a, b) => a.anchor - b.anchor)
    let decalage = 0
    for (const groupe of groupes) {
      const start = groupe.anchor + 1 + decalage
      let count = 0
      for (const css of groupe.css) {
        try {
          (parent as { insertRule(rule: string, index?: number): number }).insertRule(css, start + count)
          count += 1
        } catch { /* une règle que CSSOM refuse reste ignorée */ }
      }
      decalage += count
      if (count) inserees.push({ parent, start, count })
    }
  }

  return () => {
    for (const { rule, selectorText } of suspendues) {
      try { rule.selectorText = selectorText } catch { /* restored stylesheet is best effort */ }
    }
    for (const { name, value, priority } of proprietesHote) {
      try {
        if (value) host.style.setProperty(name, value, priority)
        else host.style.removeProperty(name)
      } catch { /* host restoration is best effort */ }
    }
    const parParent = new Map<ParentRegles, { start: number; count: number }[]>()
    for (const entree of inserees) {
      const liste = parParent.get(entree.parent) ?? []
      liste.push(entree)
      parParent.set(entree.parent, liste)
    }
    for (const [parent, records] of parParent) {
      records.sort((a, b) => b.start - a.start)
      for (const record of records) {
        for (let index = 0; index < record.count; index += 1) {
          try {
            (parent as { deleteRule(index: number): void }).deleteRule(record.start)
          } catch { /* restored stylesheet is best effort */ }
        }
      }
    }
  }
}

async function avecCorpsNatif<T>(request: CahierExportRequest, options: NativePdfOptions,
  layout: { readonly widthPt: number; readonly document: boolean; readonly maxHeightPt?: number },
  use: (bodies: readonly CorpsNatifMesure[]) => Promise<T>,
): Promise<T> {
  const { capture } = request, { signal } = options
  signal.throwIfAborted()
  const activation = evaluerDisponibiliteExportPdf(capture)
  if (!activation.ready) throw new CahierNativePdfError(activation.reason)
  const snapshot = capture.nativeRender
  const unit = snapshot?.content.units[0], section = unit?.sections[0]
  if (!snapshot || snapshot.content.units.length !== 1 || unit?.sections.length !== 1
    || section?.key !== capture.identity.sectionKey || !supportsStagedNativeRender(section?.evidence?.kind)) throw new CahierNativePdfError('unsupported-native-input')
  // Every section gets its real frozen ramp-mode selection: the profile and
  // waffle figures select modes through the same shared section context.
  const isAccess = section.evidence?.kind === 'aedar-access'
  // `request.modeIds` is the single frozen source shared with the B tables.
  const modes = AEDAR_RAMP_MODES.filter((id) => request.modeIds.includes(id))
  if (isAccess && (!modes.length || modes.length !== request.modeIds.length)) {
    throw new CahierNativePdfError('unsupported-native-modes')
  }
  const [{ default: Shell }, { paintCahierNativeDom }] = await Promise.all([
    import('./VarianteCahierLibre.vue'), import('./cahierNativeDomPaint'),
  ])
  const scale = ptDepuisCssPx(1)
  const width = layout.widthPt
  const host = document.createElement('div')
  host.className = CAHIER_EXPORT_SURFACE.hostClass
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${CAHIER_FIGURE_ROW.desktopViewportPx}px;pointer-events:none`
  const sheet = document.createElement('style')
  const scope = exportSurfaceScope(layout.document)
  if (layout.document) host.dataset.nativeDocument = ''
  // The mount hides exactly the roles in the one owned prose list, and the
  // reflow pass removes exactly that same list — never two diverging selectors.
  sheet.textContent = buildExportSurfaceStylesheet(scope, width, scale, layout.document)
  const target = document.createElement('div')
  host.append(sheet, target)
  // The mounted sections resolve exploration links by named routes. They are
  // inert here (no navigation), but must exist so a render cannot throw.
  const inert = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: CAHIER_EXPORT_ROUTES.indicateurs, name: 'indicateurs', component: inert },
    { path: CAHIER_EXPORT_ROUTES.indicateur, name: 'indicateur', component: inert },
    { path: CAHIER_EXPORT_ROUTES.territoire, name: 'territoire', component: inert },
    { path: '/:pathMatch(.*)*', component: inert },
  ] })
  const comparison = { status: capture.comparison.status, error: capture.comparison.error ?? undefined }
  const declared = capture.capabilities.maps.items.filter((map) => map.declared)
  const app = createApp({ render: () => h(Shell, {
    content: snapshot.content,
    pagination: { currentPage: 1, totalPages: 1, entries: [] },
    layoutVariant: snapshot.layoutVariant,
    presentation: snapshot.presentation,
    aedarAccessEnabled: true,
    // A section that actually has declared maps must not be blanked because the
    // screen chapter happens to be inactive: the export is the requested view.
    aedarChapterActive: declared.length > 0,
    aedarStatus: 'ready',
    comparisonStatus: comparison.status === 'unavailable' ? 'idle' : comparison.status,
    comparisonError: comparison.error,
    nativeComparisonStatus: comparison.status,
    nativeComparisonError: comparison.error,
  }) })
  const urls: string[] = []
  let assetObserver: MutationObserver | null = null
  let restaurerMedias: (() => void) | null = null
  try {
    const maps = capture.capabilities.maps
    const readAsset = options.readAsset ?? readAssetParDefaut
    const assets: Record<string, string> = {}
    for (const item of declared) {
      if (!item.loaded || item.unavailable) throw new CahierNativePdfError('map-unavailable')
      if (!item.inlineUrl) throw new CahierNativePdfError('asset-unfrozen')
      try {
        const bitmap = await readAsset(item, signal)
        if (!/^image\/(webp|png|jpeg)$/.test(bitmap.type) || !bitmap.size) throw Error('Raster vide ou non pris en charge')
        const src = URL.createObjectURL(bitmap)
        urls.push(src)
        assets[item.id] = src
      }
      catch (cause) { signal.throwIfAborted(); throw new CahierNativePdfError('asset', cause) }
    }
    app.provide(CAHIER_NATIVE_RENDER, {
      modes,
      typequ: capture.nativeSelection?.typequ ?? null,
      horizonMinutes: capture.nativeSelection?.horizonMinutes ?? null,
      comparisonVisible: capture.aedar?.comparisonVisible ?? false,
      comparisonEligible: capture.comparison.eligible,
      sectionIndex: snapshot.sectionIndex,
      carMap: declared[0] ? { src: assets[declared[0].id]!, legend: maps.legendDetail } : null,
      assets,
      comparisonNone: capture.comparison.none ?? false,
      barToggles: Object.fromEntries(capture.comparison.display.layers.flatMap((layer) => layer.toggle === null ? [] : [[layer.slot, layer.toggle]])),
    })
    await router.push('/')
    app.use(router)
    signal.throwIfAborted()
    document.body.append(host)
    restaurerMedias = suspendreReglesMediaDansHote(host)
    // Wire every declared map to its settled object URL, generically: sections
    // may reference their owner URL directly instead of the shared carMap prop.
    assetObserver = new MutationObserver(() => {
      for (const img of target.querySelectorAll<HTMLImageElement>('img[src]')) {
        if (img.dataset.cahierNativeAsset) continue
        const current = img.getAttribute('src') ?? ''
        if (!/^https?:/.test(current)) continue
        const tokens = (map: { id: string }) => map.id.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter((part) => part.length > 2)
        const item = declared.find((map) => map.inlineUrl && current.includes(map.inlineUrl))
          ?? declared.find((map) => tokens(map).some((token) => current.toLowerCase().includes(token)))
          ?? (declared.length === 1 ? declared[0] : undefined)
        const settled = item && assets[item.id]
        if (settled) {
          img.dataset.cahierNativeAsset = 'true'
          img.src = settled
        }
      }
    })
    assetObserver.observe(target, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] })
    app.mount(target)
    await nextTick()
    const root = target.querySelector<HTMLElement>(layout.document ? '.concept-group > [data-figure]' : '.concept-group')
    if (!root) throw new CahierNativePdfError('missing-rendered-section')
    try {
      const images = [...root.querySelectorAll<HTMLImageElement>('img[src]')]
      // A declared map may legitimately be mounted more than once (plate +
      // inspection); match by owner rather than by raw element count.
      if (images.some((img) => {
        const matched = declared.some((item) =>
          img.src === assets[item.id] || (item.inlineUrl !== null && img.src.includes(item.inlineUrl)))
        return !matched
      })) {
        throw Error('Un raster monté ne correspond à aucune carte déclarée dans la capture')
      }
      await Promise.all(images.map((img) => new Promise<void>((resolve, reject) => {
        const done = () => {
          img.removeEventListener('load', done)
          img.removeEventListener('error', done)
          signal.removeEventListener('abort', done)
          if (signal.aborted) reject(signal.reason)
          else if (img.naturalWidth > 0) resolve()
          else reject(Error('Raster natif non décodable'))
        }
        img.addEventListener('load', done)
        img.addEventListener('error', done)
        signal.addEventListener('abort', done, { once: true })
        if (img.complete || signal.aborted) done()
      })))
    }
    catch (cause) { signal.throwIfAborted(); throw new CahierNativePdfError('asset', cause) }
    if (document.fonts) await document.fonts.ready
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    // The one layout mechanism: attribute-scoped reflow of owner-declared
    // prose-plus-figure containers, before any geometry is measured.
    reflowVisibleFigureTracks(root)
    void root.offsetWidth
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const rect = root.getBoundingClientRect()
    signal.throwIfAborted()
    if (rect.width * scale > width + .1 || rect.height <= 0 || rect.width <= 0) throw new CahierNativePdfError('native-width')
    // Stay below the composer's *actual* per-page budget (identity, sources,
    // padding and footer reserve are already deducted there), not the raw
    // content box: splitting at 72 % produced blocks the composer then refused.
    const maxHeight = layout.maxHeightPt ?? (PAGE_APPROUVEE.hauteurPt - PAGE_APPROUVEE.hautContenuPt - PAGE_APPROUVEE.basContenuPt) * 0.85
    const bodies = nativeBreakBlocks(root, scale, maxHeight).map((elements) => {
      const boxes = elements.map((element) => element.getBoundingClientRect())
      const left = Math.min(...boxes.map((r) => r.x))
      const top = Math.min(...boxes.map((r) => r.y))
      const right = Math.max(...boxes.map((r) => r.right))
      const bottom = Math.max(...boxes.map((r) => r.bottom))
      const carriesComparison = elements.some((element) => element.querySelector(
        '[data-pdf-footer-reference], .cahier-comparison-value, .cahier-figure-legend-mark--dash',
      ))
      return {
        heightPt: (bottom - top) * scale,
        widthPt: (right - left) * scale,
        carriesComparison,
        paint: (doc: jsPDF, x: number, y: number) => paintCahierNativeDom(doc, elements,
          { x, y, scale: scale / doc.internal.scaleFactor }, signal),
      }
    })
    return await use(bodies)
  } finally {
    restaurerMedias?.()
    assetObserver?.disconnect()
    if (target.isConnected) app.unmount()
    host.remove()
    for (const url of urls) URL.revokeObjectURL(url)
  }
}

/** Body-only witness; the production composer does not route here. */
export async function rendreCorpsNatifPdf(request: CahierExportRequest, options: NativePdfOptions): Promise<Blob> {
  const [{ jsPDF }, { enregistrerPolices }] = await Promise.all([import('jspdf'), import('./cahierPdfComposer'), import('svg2pdf.js')])
  const { insetGauchePt: side, hautContenuPt: top } = PAGE_APPROUVEE
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true })
  const width = doc.internal.pageSize.getWidth() - side * 2
  return avecCorpsNatif(request, options, { widthPt: width, document: false }, async (bodies) => {
    await enregistrerPolices(doc, chargerPolicePdf, options.signal)
    for (const [index, body] of bodies.entries()) {
      if (index) doc.addPage('a4', 'portrait')
      await body.paint(doc, side + (width - body.widthPt) / 2, top)
    }
    return doc.output('blob')
  })
}

/** The one document entry: one measured native body + the existing table/document grammar. */
export async function composerCahierPdfNatif(request: CahierExportRequest, options: OptionsCompositionCahierPdf) {
  const { composerDocumentAvecCorpsNatif } = await import('./cahierPdfComposer')
  return avecCorpsNatif(request, options, { widthPt: LARGEUR_CORPS_PT, document: true },
    (bodies) => composerDocumentAvecCorpsNatif(request, options, bodies))
}
