/**
 * App-owned export-surface contract. The offscreen native mount hides screen
 * chrome generically — no per-section selectors, no PDF-side presentation copy.
 * Figure titles/captions, axis/legend text, scalar labels and figure-attached
 * reading notes keep their own roles and are not listed here.
 *
 * `proseSelector` is the ONE prose list: the mount hides exactly those roles,
 * and the reflow pass removes exactly those roles. It deliberately excludes
 * `.cahier-prose` (an implementation detail of every CahierProse, including
 * figure titles) and `.cahier-map-legend__note` (a preserved figure note).
 */
export const CAHIER_EXPORT_SURFACE = {
  hostClass: 'cahier-native-pdf-host',
  /** Owner-declared attribute on section LAYOUT containers (prose + figures). */
  layoutHook: 'data-cahier-export-layout',
  layoutSpread: 'spread',
  /** The single owned prose list, shared by the mount and the reflow pass. */
  proseSelector: '.argument-copy, .page-subtitle, .cahier-evidence-source:not(.cahier-map-legend__note)',
  /** Evidence stamps are explanatory prose only in the document route; the
   *  figure route keeps the in-figure source of every section that owns one. */
  documentOnlyProse: '.cahier-evidence-source:not(.cahier-map-legend__note)',
  hidden: [
    '.cahier-section-footer',
    '[role=tooltip]',
    // The served rank belongs to the exported `Rang` column, not a screen chip.
    '.cahier-rank',
    // Screen-only plate indices sit inside the raster box; the image paints
    // over them, leaving selectable but invisible text in the export.
    '.map-panel-number, .blank-map-slot__number, .aedar-diversity-loss-map__number',
    // Screen-only interactive chrome: CTAs, retries and carousel/control affordances.
    // Legend toggles keep their own roles and remain visible.
    '.cahier-action-button',
    // Loading spinners / warning buttons / tooltips are screen state chrome.
    // A transient loading comparison must never paint a stray ring in the PDF.
    '.cahier-comparison-value__state',
    '[data-pdf-confirm]',
  ],
  neutralised: [
    '.concept-group',
    '.cahier-page',
    '.page-layout',
    '.page-main',
    '.page-heading',
  ],
} as const

/** Split a selector LIST on top-level commas only — never inside `:not(...)`/brackets. */
export function selectorList(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(' || char === '[') depth += 1
    else if (char === ')' || char === ']') depth -= 1
    else if (char === ',' && depth === 0) {
      parts.push(value.slice(start, index).trim())
      start = index + 1
    }
  }
  parts.push(value.slice(start).trim())
  return parts.filter(Boolean)
}

/**
 * Neutralise a viewport media rule for the export host only: append a
 * `:not(...)` guard to each selector's subject compound selector so the rule
 * keeps styling the live page but no longer applies inside the fixed desktop
 * sheet. Pseudo-elements stay at the end of their selector.
 */
export function exclureHoteDesSelecteurs(selectorText: string, hostClass: string): string {
  const exclusion = `:not(.${hostClass}, .${hostClass} *)`
  return selectorList(selectorText).map((selector) => {
    const trimmed = selector.trim()
    if (!trimmed) return trimmed
    const pseudo = trimmed.match(/((?:::[A-Za-z-]+(?:\([^)]*\))?)+)$/u)
    if (pseudo && pseudo.index && pseudo.index > 0) {
      const base = trimmed.slice(0, pseudo.index)
      return `${base}${exclusion}${pseudo[0]}`
    }
    return `${trimmed}${exclusion}`
  }).join(', ')
}

/**
 * Restreint un sélecteur à l'intérieur de l'hôte d'export (l'inverse de
 * l'exclusion) : une règle média bureau inactive sur un téléphone est rejouée
 * dans l'hôte seul, jamais sur la page vivante. Un sélecteur de racine vise
 * l'hôte lui-même pour que ses variables CSS s'appliquent à ses descendants.
 * `:where(...)` garde la spécificité d'origine de la règle.
 */
export function restreindreAuHote(selectorText: string, hostClass: string): string {
  const hote = `:where(.${hostClass})`
  return selectorList(selectorText).map((selector) => {
    const trimmed = selector.trim()
    if (!trimmed) return trimmed
    if (/^(:root|html|body)(?=$|[\s.:#[>+~])/u.test(trimmed)) {
      return trimmed.replace(/^(?::root|html|body)/u, hote)
    }
    return `${hote} ${trimmed}`
  }).join(', ')
}

/**
 * Réécrit les unités de viewport d'une valeur CSS à une taille de viewport de
 * référence : l'hôte d'export est une feuille fixe, mais `vw`/`vh` suivent le
 * viewport réel de l'appareil. Les règles concernées sont rejouées scopées sur
 * l'hôte à la place de leurs unités, jamais recopiées à la main.
 */
export function reecrireUnitesViewport(
  valeur: string,
  viewport: { readonly widthPx: number; readonly heightPx: number },
): string {
  const petit = Math.min(viewport.widthPx, viewport.heightPx)
  const grand = Math.max(viewport.widthPx, viewport.heightPx)
  return valeur.replace(
    /(?<![\w.-])(\d+(?:\.\d+)?|\.\d+)([sld]?v(?:w|h|min|max))\b/giu,
    (_correspondance, nombre: string, unite: string) => {
      const base = unite.toLowerCase().replace(/^[sld]/, '')
      const facteur = base === 'vw' ? viewport.widthPx / 100
        : base === 'vh' ? viewport.heightPx / 100
          : base === 'vmin' ? petit / 100
            : grand / 100
      const px = Number((Number(nombre) * facteur).toFixed(6))
      return `${px}px`
    },
  )
}

/**
 * Évalue une media query comme pour un viewport de `largeurPx` CSS pixels, les
 * autres caractéristiques (préférences, appareil) restant évaluées par
 * `matchVue` sur le viewport réel. L'hôte d'export reproduit toujours la
 * lecture bureau : une règle `max-width` est suspendue dans l'hôte, une règle
 * `min-width` y est rejouée même sur téléphone.
 */
export function mediaActifALaLargeur(
  media: string,
  largeurPx: number,
  matchVue: (query: string) => boolean,
): boolean {
  return selectorList(media).some((query) => {
    const conditions = [...query.matchAll(/\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)/giu)]
    if (conditions.length === 0) return matchVue(query)
    for (const [, sens, valeur] of conditions) {
      const seuil = Number(valeur)
      if (!Number.isFinite(seuil)) return false
      if (sens!.toLowerCase() === 'min' && largeurPx < seuil) return false
      if (sens!.toLowerCase() === 'max' && largeurPx > seuil) return false
    }
    const reste = query
      .replace(/\(\s*(min|max)-width\s*:\s*[\d.]+px\s*\)/giu, '')
      .replace(/\b(?:only\s+)?(?:screen|all)\b/giu, '')
      .replace(/\band\b/giu, ' ')
      .replace(/\(\s*\)/gu, ' ')
      .trim()
    return reste.length === 0 ? true : matchVue(reste)
  })
}

/** The mount's hide list, built from the one owned prose list — never a second
 *  copy. The evidence-stamp role is applied only in the document route; the
 *  figure route keeps in-figure sources as before. */
export function cahierExportHiddenSelectors(document = true): string[] {
  const prose = selectorList(CAHIER_EXPORT_SURFACE.proseSelector)
    .filter((part) => document || part !== CAHIER_EXPORT_SURFACE.documentOnlyProse)
    .join(', ')
  return [...CAHIER_EXPORT_SURFACE.hidden, prose]
}

/**
 * The one export-layout primitive. It visits ONLY containers whose owning
 * section declared `data-cahier-export-layout="spread"`, and it acts ONLY when
 * a visible prose child is actually removed. A container with no prose to drop
 * is left byte-for-byte untouched — no track rewrite, no centring, no size pin.
 * Where it does act, the figure children keep their exact pre-pass width,
 * height and mutual gap; only the block's position within the body changes.
 */
export function reflowVisibleFigureTracks(root: HTMLElement): void {
  const surface = CAHIER_EXPORT_SURFACE
  const selector = `[${surface.layoutHook}="${surface.layoutSpread}"]`
  // In the document route the section itself carries the attribute; in the
  // figure route it is a descendant. querySelectorAll excludes the root, so
  // include it explicitly or the section declaration is inert in one route.
  const layouts = [...root.querySelectorAll<HTMLElement>(selector)]
  if (root.matches(selector)) layouts.unshift(root)
  const isFigure = (element: Element) =>
    element.tagName === 'FIGURE' || element.matches('[data-cahier-native-figure]')
      || element.querySelector(':scope > figure, :scope > [data-cahier-native-figure]') !== null
  const hasProse = (element: Element) => element.querySelector(surface.proseSelector) !== null
  const isProseNode = (element: Element) => element.matches(surface.proseSelector)
  // A wrapper that only holds prose may be hidden as a unit. An ancestor that
  // also owns a figure (the overview aside owns the scalar figure) must NEVER
  // be hidden: only its prose descendants may be removed.
  const isProseChild = (element: Element) =>
    isProseNode(element) || (hasProse(element) && !element.querySelector('figure, [data-cahier-native-figure]'))
  const plans: {
    layout: HTMLElement
    prose: HTMLElement[]
    figures: { element: HTMLElement; width: number; height: number }[]
    gap: number
  }[] = []
  // Pass one: measure before ANY mutation.
  for (const layout of layouts) {
    const style = getComputedStyle(layout)
    if (style.display !== 'grid') continue
    const children = [...layout.children] as HTMLElement[]
    const directProse = children.filter((child) => !isFigure(child) && isProseChild(child)
      && getComputedStyle(child).display !== 'none')
    // Prose nested in the layout and already hidden by the mount is owned by
    // this container too: removing it (same shared selector) makes a real plan.
    // Only prose NESTED inside a still-visible child counts: a direct child
    // already hidden by the mount is not prose this pass removes, so it must
    // not form a plan on its own.
    const nestedProse = [...layout.querySelectorAll<HTMLElement>(surface.proseSelector)]
      .filter((element) => element.parentElement !== layout
        && getComputedStyle(element).display === 'none')
    const prose = [...new Set([...directProse, ...nestedProse])]
    if (!prose.length) continue
    // A child that OWNS a figure is still a figure for geometry purposes (the
    // overview aside owns the scalars; the diversity comparison row is an
    // owner-declared figure grid). It is simply never treated as prose above.
    const figures = children.filter((child) => !directProse.includes(child) && isFigure(child))
    if (!figures.length) continue
    plans.push({
      layout,
      prose,
      figures: figures.map((element) => {
        const rect = element.getBoundingClientRect()
        return { element, width: rect.width, height: rect.height }
      }),
      gap: Number.parseFloat(style.columnGap) || 0,
    })
  }
  // Pass two: remove the prose, collapse the authored tracks and pin the exact
  // native geometry of every figure so only the block's x position changes.
  for (const plan of plans) {
    for (const child of plan.prose) child.style.setProperty('display', 'none', 'important')
    plan.layout.style.setProperty('grid-template-columns', `repeat(${plan.figures.length}, minmax(0, 1fr))`, 'important')
    plan.layout.style.setProperty('column-gap', `${plan.gap}px`, 'important')
    plan.layout.style.setProperty('justify-content', 'center', 'important')
    plan.layout.style.setProperty('justify-items', 'center', 'important')
    for (const figure of plan.figures) {
      figure.element.style.setProperty('width', `${figure.width}px`, 'important')
      figure.element.style.setProperty('max-width', `${figure.width}px`, 'important')
      figure.element.style.setProperty('height', `${figure.height}px`, 'important')
      figure.element.style.setProperty('justify-self', 'center', 'important')
    }
  }
  // Bands: only inside a container that pass one ACTUALLY reflowed. No symmetry
  // heuristic and no prose-presence shortcut — the plan is the sole guard.
  // A band keeps its authored alignment and wrapping; its box is translated
  // horizontally only, clamped so it cannot overrun the body.
  for (const plan of plans) {
    void plan.layout.offsetWidth
    const body = plan.layout.getBoundingClientRect()
    // The body axis is the target: pinning a figure can shift its block a few
    // px off-centre, so the whole reflowed block is translated horizontally to
    // the body axis. Width, height and mutual gaps are never re-derived.
    const axis = body.left + body.width / 2
    const boxes = plan.figures.map((figure) => figure.element.getBoundingClientRect())
    const blockAxis = (Math.min(...boxes.map((box) => box.left)) + Math.max(...boxes.map((box) => box.right))) / 2
    const shift = axis - blockAxis
    if (Math.abs(shift) > 0.5) {
      for (const figure of plan.figures) {
        figure.element.style.setProperty('translate', `${shift}px`, 'important')
      }
    }
    const block = plan.layout.closest('figure') ?? plan.layout
    const pinned = new Set<Element>(plan.figures.map((figure) => figure.element))
    const bands = new Set<HTMLElement>()
    for (const parent of new Set<Element>([block, plan.layout])) {
      for (const child of [...parent.children]) {
        if (!(child instanceof HTMLElement) || pinned.has(child)) continue
        if (plan.prose.includes(child) || getComputedStyle(child).display === 'none') continue
        // A plate block carries raster ink; a band does not.
        if (child.querySelector('img')) continue
        if (!(child.innerText ?? child.textContent ?? '').trim()) continue
        bands.add(child)
      }
    }
    for (const band of bands) {
      const box = band.getBoundingClientRect()
      const minDx = body.left - box.left
      const maxDx = body.right - box.right
      if (minDx > maxDx) continue
      const dx = Math.max(minDx, Math.min(axis - (box.left + box.width / 2), maxDx))
      if (Math.abs(dx) <= 0.5) continue
      // `translate` composes with any authored `transform`; it never clobbers it.
      band.style.setProperty('translate', `${dx}px`, 'important')
    }
  }
}
