/**
 * Mesure d'un titre d'axe dans la police des figures du Cahier : la même pour
 * le nuage et les barres, qui réservent leur rail avec le même gabarit.
 *
 * Mesuré au canvas quand il existe ; une estimation stable ailleurs (tests).
 */

let contexte: CanvasRenderingContext2D | null | undefined
let interlettrage = 0
let interlettrageMesure = false

export function measureAxisTitle(text: string): number {
  if (contexte === undefined) {
    const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
    contexte = canvas?.getContext('2d') ?? null
    if (contexte && typeof getComputedStyle === 'function') {
      const style = getComputedStyle(document.documentElement)
      const famille = style.getPropertyValue('--font-figure-label').trim() || 'sans-serif'
      contexte.font = `400 12px ${famille}`
      const trace = style.getPropertyValue('--type-figure-label-tracking').trim()
      const em = Number.parseFloat(trace)
      if (trace.endsWith('em') && Number.isFinite(em)) interlettrage = em * 12
      interlettrageMesure = 'letterSpacing' in contexte
      if (interlettrageMesure) {
        (contexte as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${interlettrage}px`
      }
    }
  }
  if (!contexte) return text.length * 7.2
  const mesure = contexte.measureText(text).width
  return mesure + (interlettrageMesure ? 0 : text.length * interlettrage)
}
