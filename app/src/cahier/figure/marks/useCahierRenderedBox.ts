/**
 * Boîte rendue d'un SVG de Figure et son `preserveAspectRatio` (#1482).
 *
 * Une seule source pour le pointage (clic, glisser, pan) et l'ancrage de
 * l'infobulle : `lireBoite()` lit le rect live de l'élément au moment de
 * l'appel. La mesure observée (`boiteRendue`, ResizeObserver) sert de
 * dépendance réactive pour que les computed se recalculent au redimensionnement,
 * jamais de cache prioritaire sur le rect live.
 */
import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

import {
  DEFAULT_PRESERVE_ASPECT_RATIO,
  type CahierPointerBox,
} from './cahierScatterGeometry'

export interface CahierRenderedSize {
  readonly width: number
  readonly height: number
}

/** Dernière boîte lue dans le DOM, en pixels CSS. */
export interface CahierRenderedBox {
  /** Dernière taille observée par le ResizeObserver (dépendance réactive des computed). */
  readonly boiteRendue: Readonly<Ref<CahierRenderedSize | null>>
  /** LA boîte au moment de l'appel : rect live du SVG, ou null si l'élément n'est pas mesurable. */
  readonly lireBoite: () => CahierPointerBox | null
  /** `preserveAspectRatio` porté par le SVG, ou le défaut SVG `xMidYMid meet`. */
  readonly preserveAspectRatio: () => string
  /** Mesure immédiate de la boîte (montage, changement de taille observé). */
  readonly mesurerBoite: () => void
}

export function useCahierRenderedBox(element: Ref<SVGSVGElement | null>): CahierRenderedBox {
  const boiteRendue = ref<CahierRenderedSize | null>(null)
  let observateur: ResizeObserver | null = null

  function mesurerBoite(): void {
    const el = element.value
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!(rect.width > 0) || !(rect.height > 0)) return
    if (boiteRendue.value?.width !== rect.width || boiteRendue.value?.height !== rect.height) {
      boiteRendue.value = { width: rect.width, height: rect.height }
    }
  }

  function observer(): void {
    observateur?.disconnect()
    observateur = null
    const el = element.value
    if (!el) return
    mesurerBoite()
    if (typeof ResizeObserver !== 'undefined') {
      observateur = new ResizeObserver(() => mesurerBoite())
      observateur.observe(el)
    }
  }

  watch(element, observer, { flush: 'post' })
  onMounted(observer)
  onBeforeUnmount(() => {
    observateur?.disconnect()
    observateur = null
  })

  function lireBoite(): CahierPointerBox | null {
    // Souscrit à la mesure observée : un redimensionnement invalide les computed abonnés.
    void boiteRendue.value
    const el = element.value
    const rect = el?.getBoundingClientRect()
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  }

  function preserveAspectRatio(): string {
    return element.value?.getAttribute('preserveAspectRatio') || DEFAULT_PRESERVE_ASPECT_RATIO
  }

  return { boiteRendue, lireBoite, preserveAspectRatio, mesurerBoite }
}
