/** Réponse DOMRect d'un `getBoundingClientRect` mocké, en pixels CSS. */
export interface DomRectBox {
  readonly left?: number
  readonly top?: number
  readonly width: number
  readonly height: number
}

export function domRect(box: DomRectBox): DOMRect {
  const left = box.left ?? 0
  const top = box.top ?? 0
  return {
    left,
    top,
    width: box.width,
    height: box.height,
    right: left + box.width,
    bottom: top + box.height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}
