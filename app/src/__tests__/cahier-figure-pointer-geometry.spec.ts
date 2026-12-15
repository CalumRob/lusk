/**
 * Pointer → viewBox conversion shared by every Cahier figure mark (#1482).
 *
 * L'élément SVG peut être rendu dans une boîte dont l'aspect diffère de celui
 * du viewBox : `preserveAspectRatio` (par défaut xMidYMid meet) centre alors le
 * contenu et applique une échelle uniforme, avec des marges (letterboxing) ou
 * un rognage (slice). La conversion doit lire la boîte réelle, pas supposer
 * `box.width / viewBox.width` sur les deux axes.
 */
import { describe, expect, it } from 'vitest'
import {
  pointerToViewBox,
  scatterTooltipAnchor,
  viewBoxTransform,
} from '@/cahier/figure/marks/cahierScatterGeometry'

describe('viewBoxTransform (geometry partagée #1482)', () => {
  it('applique la même échelle sur les deux axes quand les aspects coïncident', () => {
    expect(viewBoxTransform({ width: 1280, height: 680 }, { width: 640, height: 340 })).toEqual({
      scaleX: 2, scaleY: 2, offsetX: 0, offsetY: 0,
    })
  })

  it('centre le contenu et ajoute une marge horizontale en meet quand la boîte est trop basse', () => {
    const t = viewBoxTransform({ width: 640, height: 200 }, { width: 640, height: 340 })
    expect(t.scaleX).toBeCloseTo(200 / 340, 12)
    expect(t.scaleY).toBeCloseTo(200 / 340, 12)
    expect(t.offsetX).toBeCloseTo((640 - 640 * (200 / 340)) / 2, 9)
    expect(t.offsetY).toBeCloseTo(0, 12)
  })

  it('centre le contenu verticalement en meet quand la boîte est trop haute', () => {
    const t = viewBoxTransform({ width: 640, height: 680 }, { width: 640, height: 340 })
    expect(t.scaleX).toBeCloseTo(1, 12)
    expect(t.offsetX).toBeCloseTo(0, 12)
    expect(t.offsetY).toBeCloseTo(170, 12)
  })

  it('respecte meet/slice et chaque alignement xMin/xMid/xMax, YMin/YMid/YMax', () => {
    const meet = viewBoxTransform({ width: 640, height: 680 }, { width: 640, height: 340 }, 'xMinYMax meet')
    expect(meet.scaleX).toBeCloseTo(1, 12)
    expect(meet.offsetX).toBeCloseTo(0, 12)
    expect(meet.offsetY).toBeCloseTo(340, 12)

    const meetXMax = viewBoxTransform({ width: 640, height: 340 }, { width: 640, height: 340 }, 'xMaxYMid meet')
    expect(meetXMax.offsetX).toBeCloseTo(0, 12)

    const letterboxXMax = viewBoxTransform({ width: 800, height: 200 }, { width: 640, height: 340 }, 'xMaxYMid meet')
    const freeX = 800 - 640 * (200 / 340)
    expect(letterboxXMax.offsetX).toBeCloseTo(freeX, 9)
    expect(letterboxXMax.offsetY).toBeCloseTo(0, 12)

    const letterboxXMin = viewBoxTransform({ width: 800, height: 200 }, { width: 640, height: 340 }, 'xMinYMid meet')
    expect(letterboxXMin.offsetX).toBeCloseTo(0, 12)

    const slice = viewBoxTransform({ width: 640, height: 680 }, { width: 640, height: 340 }, 'xMidYMid slice')
    expect(slice.scaleX).toBeCloseTo(2, 12)
    expect(slice.scaleY).toBeCloseTo(2, 12)
    expect(slice.offsetX).toBeCloseTo(-320, 12)
    expect(slice.offsetY).toBeCloseTo(0, 12)
  })

  it('étire chaque axe sans marge quand preserveAspectRatio vaut none', () => {
    expect(viewBoxTransform({ width: 640, height: 200 }, { width: 640, height: 340 }, 'none')).toEqual({
      scaleX: 1, scaleY: 200 / 340, offsetX: 0, offsetY: 0,
    })
  })

  it('retombe sur xMidYMid meet pour une valeur absente ou vide, et ne produit jamais NaN sur une boîte nulle', () => {
    const defaut = viewBoxTransform({ width: 640, height: 200 }, { width: 640, height: 340 })
    expect(viewBoxTransform({ width: 640, height: 200 }, { width: 640, height: 340 }, '')).toEqual(defaut)
    expect(viewBoxTransform({ width: 0, height: 200 }, { width: 640, height: 340 })).toEqual({
      scaleX: 0, scaleY: 0, offsetX: 0, offsetY: 0,
    })
  })
})

describe('pointerToViewBox (geometry partagée #1482)', () => {
  it('convertit un pointeur à l’échelle 2, quel que soit le décalage de la boîte dans la page', () => {
    const point = pointerToViewBox(
      { clientX: 740, clientY: 370 },
      { left: 100, top: 50, width: 1280, height: 680 },
      { width: 640, height: 340 },
    )
    expect(point!.x).toBeCloseTo(320, 9)
    expect(point!.y).toBeCloseTo(160, 9)
  })

  it('retire la marge de letterboxing en meet avant de diviser par l’échelle', () => {
    const echelle = 200 / 340
    const marge = (640 - 640 * echelle) / 2
    const attendu = { x: 120, y: 80 }
    const point = pointerToViewBox(
      { clientX: 10 + marge + attendu.x * echelle, clientY: 20 + attendu.y * echelle },
      { left: 10, top: 20, width: 640, height: 200 },
      { width: 640, height: 340 },
    )
    expect(point!.x).toBeCloseTo(attendu.x, 9)
    expect(point!.y).toBeCloseTo(attendu.y, 9)
  })

  it('tient compte du rognage négatif de slice et de l’alignement demandé', () => {
    const slice = pointerToViewBox(
      { clientX: 80, clientY: 200 },
      { left: 0, top: 0, width: 640, height: 680 },
      { width: 640, height: 340 },
      'xMidYMid slice',
    )
    expect(slice!.x).toBeCloseTo(200, 9)
    expect(slice!.y).toBeCloseTo(100, 9)

    const aligne = pointerToViewBox(
      { clientX: 100, clientY: 390 },
      { left: 0, top: 0, width: 640, height: 680 },
      { width: 640, height: 340 },
      'xMidYMax meet',
    )
    expect(aligne!.x).toBeCloseTo(100, 9)
    expect(aligne!.y).toBeCloseTo(50, 9)
  })

  it('respecte les échelles par axe de preserveAspectRatio=none', () => {
    const point = pointerToViewBox(
      { clientX: 100, clientY: 50 },
      { left: 0, top: 0, width: 640, height: 200 },
      { width: 640, height: 340 },
      'none',
    )
    expect(point!.x).toBeCloseTo(100, 9)
    expect(point!.y).toBeCloseTo(85, 9)
  })

  it('renvoie null sur une boîte ou un viewBox dégénéré', () => {
    expect(pointerToViewBox({ clientX: 1, clientY: 1 }, { left: 0, top: 0, width: 0, height: 100 }, { width: 640, height: 340 })).toBeNull()
    expect(pointerToViewBox({ clientX: 1, clientY: 1 }, { left: 0, top: 0, width: 100, height: 100 }, { width: 0, height: 340 })).toBeNull()
  })
})

describe('scatterTooltipAnchor (ancrage de l’infobulle, letterboxing #1482)', () => {
  it('place l’infobulle sur la position rendue du point, marge de letterboxing comprise', () => {
    const anchor = scatterTooltipAnchor(
      { x: 120, y: 80 },
      { width: 640, height: 340 },
      640,
      0,
      { width: 640, height: 200 },
    )
    const echelle = 200 / 340
    const margeX = (640 - 640 * echelle) / 2
    expect(parseFloat(anchor.x)).toBeCloseTo(((margeX + 120 * echelle) / 640) * 100, 3)
    const yPercent = /calc\(([-0-9.]+)%/.exec(anchor.y)
    expect(yPercent).not.toBeNull()
    expect(parseFloat(yPercent![1]!)).toBeCloseTo(((80 * echelle) / 200) * 100, 3)
    expect(anchor.above).toBe(false)
  })

  it('centre verticalement le point quand la boîte est plus haute que le viewBox', () => {
    const anchor = scatterTooltipAnchor(
      { x: 200, y: 50 },
      { width: 640, height: 340 },
      640,
      0,
      { width: 640, height: 680 },
    )
    expect(parseFloat(anchor.x)).toBeCloseTo((200 / 640) * 100, 3)
    // 170 px de marge haute + 50 unités à l'échelle 1 → 220 px sur 680.
    const yPercent = /calc\(([-0-9.]+)%/.exec(anchor.y)
    expect(yPercent).not.toBeNull()
    expect(parseFloat(yPercent![1]!)).toBeCloseTo((220 / 680) * 100, 3)
    expect(anchor.y).toContain('% + 10px')
  })
})
