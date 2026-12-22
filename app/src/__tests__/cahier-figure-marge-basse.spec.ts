/**
 * #1613 round 3 — la marge basse des Figures : l'espace mort fixe sous les
 * étiquettes d'axe (18 px en toutes densités) disparaît ; la géométrie du
 * dessin s'arrête juste sous les étiquettes (garde de 3 unités), et l'écart
 * visible étiquettes → légende est produit par la loi de densité
 * (`--figure-gap` sur la légende, `--figure-gap-serre × 2` sur le titre
 * d'axe X). Une seule loi partagée (`margeBasse.ts`), lue par Barres
 * (colonnes et lignes), Courbe et Nuage ; l'Anneau n'a pas d'étiquettes
 * d'axe et ne change pas.
 */
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'

import {
  caracteresInclinesMax, extensionEtiquettesDroites, extensionEtiquettesInclinees,
  extensionEtiquettesInclineesLignes, extensionEtiquettesSpanAxe,
  extensionEtiquettesVerticales, extensionTraitsAxe, margeBasseFigure, reserveMargeBasse,
} from '@/cahier/figure/margeBasse'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import CahierLineChart from '@/cahier/figure/marks/CahierLineChart.vue'
import CahierScatterCloud from '@/cahier/figure/marks/CahierScatterCloud.vue'
import type { FigureBarsModel } from '@/cahier/figure/barres/types'
import type { FigureCourbeModel } from '@/cahier/figure/courbe/types'
import type { CahierScatterPoint } from '@/cahier/figure/marks/cahierScatterGeometry'

describe('marge basse — loi pure (#1613 round 3)', () => {
  it('sans étiquettes sous le tracé : les traits d’axe et une garde, rien de plus', () => {
    expect(extensionTraitsAxe()).toBe(7)
    expect(margeBasseFigure(extensionTraitsAxe())).toBe(10)
    expect(margeBasseFigure(0)).toBe(3)
  })

  it('étiquettes droites : la marge suit les lignes dessinées, sans le mort de 18 px', () => {
    expect(extensionEtiquettesDroites(0)).toBe(7)
    expect(margeBasseFigure(extensionEtiquettesDroites(1))).toBe(24)
    expect(margeBasseFigure(extensionEtiquettesDroites(2))).toBe(37)
    expect(margeBasseFigure(extensionEtiquettesDroites(3))).toBe(50)
  })

  it('étiquettes inclinées ou verticales : la marge épouse la projection réelle', () => {
    // « Accès vélo » (10 caractères × 7,4 × √½ ≈ 52,3) : 18 + projection + descente, + garde.
    expect(margeBasseFigure(extensionEtiquettesInclinees(52.3))).toBe(77)
    expect(margeBasseFigure(extensionEtiquettesVerticales(100))).toBe(124)
  })

  it('span HTML sous l’axe (graduations du Nuage / Barres lignes) : décalage + boîte de ligne, + garde', () => {
    expect(extensionEtiquettesSpanAxe()).toBe(24)
    expect(margeBasseFigure(extensionEtiquettesSpanAxe())).toBe(27)
  })

  it('la réserve plafonne la marge et se normalise sur la hauteur totale (Hauteur + densité)', () => {
    // Même réserve qu’avant, mais dérivée de la hauteur totale résolue.
    expect(reserveMargeBasse(340, 16)).toBe(260)
    expect(reserveMargeBasse(316, 16)).toBe(236)
    expect(reserveMargeBasse(480, 16)).toBe(400)
    expect(margeBasseFigure(extensionEtiquettesInclinees(500), reserveMargeBasse(316, 16))).toBe(236)
  })

  it('round 4 : les caractères inclinés qui tiennent dans la réserve, et l’extension en Lignes', () => {
    // Départ Colonnes/Courbe 21 (18 + descente 3), réserve 136 (216 − 16 − 64) :
    // floor((136 − 21 − 3) / (7,4 × √½)) = 21 caractères.
    expect(caracteresInclinesMax(136, 21, 7.4)).toBe(21)
    // Départ Lignes 7 (décalage 4 + descente 3) : floor((136 − 7 − 3) / 5,234) = 24.
    expect(caracteresInclinesMax(136, 7, 7.4)).toBe(24)
    // Lignes : le nom tourné part du centre du créneau (+4), pas de la baseline +18.
    expect(extensionEtiquettesInclineesLignes(52.3)).toBeCloseTo(59.3, 5)
    expect(margeBasseFigure(extensionEtiquettesInclineesLignes(52.3))).toBe(63)
  })
})

/* ---------------------------------------------------------- Barres */

function modeleBarres(override: Partial<FigureBarsModel> = {}): FigureBarsModel {
  const barre = (id: string, name: string) => ({
    id, key: id, name, territory: { id: '22001', type: 'commune', nom: 'Commune A' },
    total: 50, missing: false, sourceIndex: 0,
    segments: [{ key: `s-${id}`, cellLabel: name, value: 50, reason: null, unit: '%', fill: '#111111', fraction: 1 }],
  })
  const bars = [barre('b1', 'Accès vélo')]
  const fusionne: FigureBarsModel = {
    orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false,
    inclineLabels: false, barWidth: 'moyenne', repere: null, nameSource: 'cellule', sharedName: '',
    unit: '%', minimum: 0, maximum: 100, ticks: [0, 50, 100],
    bars,
    groupes: bars.map((b, i) => ({
      id: `groupe-${i}`, name: b.name, defaultName: b.name, customLabel: false, barres: [b], sourceIndex: i, missing: false,
    })),
    legend: [{ key: 's-b1', label: 'Accès vélo', color: '#111111', missing: false }],
    emptyText: null, toutesIndisponibles: false,
    ...override,
  }
  return fusionne
}

async function monterBarres(bars: FigureBarsModel, largeur = 800, heightPx?: number, yTitle?: string) {
  const proto = HTMLElement.prototype as unknown as { clientWidth?: number }
  const desc = Object.getOwnPropertyDescriptor(proto, 'clientWidth')
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => largeur })
  try {
    const w = mount(CahierBarChart, {
      props: {
        bars, height: 'normal',
        ...(heightPx === undefined ? {} : { heightPx }),
        ...(yTitle === undefined ? {} : { yTitle }),
      },
    })
    await nextTick()
    return w
  } finally {
    if (desc) Object.defineProperty(proto, 'clientWidth', desc)
    else delete proto.clientWidth
  }
}

function margeBasseEmise(w: Awaited<ReturnType<typeof monterBarres>>): number {
  const evenements = w.emitted('geometry') ?? []
  const dernier = evenements.at(-1)?.[0] as { bottomMargin: number }
  return dernier.bottomMargin
}

describe('Barres — marge basse émise par la géométrie (#1613 round 3)', () => {
  it('Colonnes, nom sur une ligne : 24 (était 39 = 36 plancher + mort)', async () => {
    const w = await monterBarres(modeleBarres())
    expect(margeBasseEmise(w)).toBe(24)
  })

  it('Colonnes, nom enroulé sur trois lignes (créneau étroit) : 50, une ligne ajoutée = un interligne', async () => {
    const bars = modeleBarres()
    bars.bars[0]!.name = 'Accès en voiture élargi'
    bars.groupes![0]!.name = 'Accès en voiture élargi'
    const w = await monterBarres(bars, 200)
    const tspans = w.findAll('.cahier-barres__nom tspan')
    expect(tspans.length).toBe(3)
    expect(margeBasseEmise(w)).toBe(50)
  })

  it('Colonnes, noms masqués : 10 (traits d’axe + garde, était 36)', async () => {
    const w = await monterBarres(modeleBarres({ namesVisible: false }))
    expect(margeBasseEmise(w)).toBe(10)
  })

  it('Colonnes, étiquettes inclinées courtes : la projection + 24, sans le plancher 96', async () => {
    const w = await monterBarres(modeleBarres({ inclineLabels: true }))
    // « Accès vélo » = 10 caractères → projection 52,3 → 18 + 52,3 + 3 + garde 3, ceil = 77.
    expect(margeBasseEmise(w)).toBe(77)
  })

  it('Lignes : les graduations valeur (span sous l’axe) finissent à 27 (était 36)', async () => {
    const w = await monterBarres(modeleBarres({ orientation: 'lignes' }))
    expect(margeBasseEmise(w)).toBe(27)
  })

  it('Lignes + inclinées explicites : la marge basse compte les noms tournés, tronqués à la réserve (round 4)', async () => {
    const bars = modeleBarres({ orientation: 'lignes', inclineLabels: true })
    bars.bars[0]!.name = 'Accès en voiture très dense'
    bars.groupes![0]!.name = 'Accès en voiture très dense'
    // Hauteur compacte + Compact (216) : réserve 136, départ Lignes 7 → 24 caractères max.
    const w = await monterBarres(bars, 800, 216)
    const texte = w.find('.cahier-barres__nom tspan').text()
    expect(texte.length).toBeLessThanOrEqual(24)
    // Projection des 24 tronqués ≈ 125,6 → 4 + 125,6 + 3 + garde 3, ceil = 136 = réserve.
    expect(margeBasseEmise(w)).toBe(136)
  })

  it('rotation implicite Colonnes (étroit, inclineLabels faux) : inclinée dès le premier rendu (round 5)', async () => {
    const bars = modeleBarres()
    const noms = ['Accès en voiture', 'Accès à vélo', 'Accès à pied', 'Transports en commun']
    bars.bars = noms.map((name, i) => ({
      id: `b${i}`, key: `b${i}`, name, territory: { id: '22001', type: 'commune', nom: 'Commune A' },
      total: 50, missing: false, sourceIndex: i,
      segments: [{ key: `s${i}`, cellLabel: name, value: 50, reason: null, unit: '%', fill: '#111111', fraction: 1 }],
    }))
    bars.groupes = noms.map((name, i) => ({
      id: `groupe-${i}`, name, defaultName: name, customLabel: false, barres: [bars.bars[i]!], sourceIndex: i, missing: false,
    }))
    // Créneau de décision (280 − 64 − 26) / 4 ≈ 47 < 52 ; incliné si le créneau
    // élargi garde ≥ une interligne → inclinées, dès la première géométrie émise.
    const w = await monterBarres(bars, 280)
    const etiquette = w.find('.cahier-barres__nom')
    expect(etiquette.attributes('transform')).toContain('rotate(-45')
    expect(Number.isFinite(Number(etiquette.attributes('x')))).toBe(true)
    const evenements = w.emitted('geometry') ?? []
    expect(evenements.length).toBeGreaterThan(0)
    // Plus long nom « Transports en commun » (20 car.) : projection ≈ 104,7 → 18 + 104,7 + 3 + 3, ceil = 129.
    expect((evenements[0]![0] as { bottomMargin: number }).bottomMargin).toBe(129)
    expect(evenements.every((e) => (e[0] as { bottomMargin: number }).bottomMargin === 129)).toBe(true)
  })

  it('le titre d’axe Y se replie sur la hauteur réelle du tracé, marge basse comprise (round 4)', async () => {
    const titreLong = 'Distribution des étiquettes DPE (A à G) : A (%) — une très longue légende de variable qui doit se replier sans jamais être coupée en haut ni en bas du graphique'
    const x1 = async (incline: boolean) => {
      const w = await monterBarres(modeleBarres({ inclineLabels: incline }), 800, undefined, titreLong)
      return Number(w.find('.cahier-figure-axis').attributes('x1'))
    }
    // Droites : bas 24 → repli sur 288. Inclinées : bas 77 → repli sur 235, plus de lignes,
    // rail plus épais. Avec l'ancien 36 fixe, les deux replis étaient identiques.
    expect(await x1(true)).toBeGreaterThan(await x1(false))
  })
})

/* ---------------------------------------------------------- Courbe */

function modeleCourbe(override: Partial<FigureCourbeModel> = {}): FigureCourbeModel {
  const valeurs = ['5', '10', '15', '20']
  const libelles = ['5 min', '10 min', '15 min', '20 min']
  return {
    axisValues: valeurs,
    axisLabels: libelles,
    series: [{
      id: 's1', key: 's1', name: 'Série A', defaultName: 'Série A', categoryKey: 's1', cellLabel: 'Série A',
      territory: { id: '22001', type: 'commune', nom: 'Commune A' }, color: '#111111',
      points: valeurs.map((axisValue, i) => ({
        key: String(i), axisValue, axisLabel: libelles[i]!, value: 10 * (i + 1), reason: null, unit: '%',
      })),
      segments: [[0, 1, 2, 3]], isoles: [], missing: false, sourceIndex: 0,
    }],
    ticks: [0, 20, 40],
    minimum: 0, maximum: 40, unit: '%', points: true, inclineLabels: false,
    toutesIndisponibles: false, emptyText: null, repere: null,
    ...override,
  } as FigureCourbeModel
}

async function monterCourbe(courbe: FigureCourbeModel, largeur = 800, heightPx?: number, yTitle?: string) {
  const proto = HTMLElement.prototype as unknown as { clientWidth?: number }
  const desc = Object.getOwnPropertyDescriptor(proto, 'clientWidth')
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => largeur })
  try {
    const w = mount(CahierLineChart, {
      props: {
        courbe, height: 'normal',
        ...(heightPx === undefined ? {} : { heightPx }),
        ...(yTitle === undefined ? {} : { yTitle }),
      },
    })
    await nextTick()
    return w
  } finally {
    if (desc) Object.defineProperty(proto, 'clientWidth', desc)
    else delete proto.clientWidth
  }
}

describe('Courbe — marge basse émise par la géométrie (#1613 round 3)', () => {
  it('étiquettes droites : 24 (était 36)', async () => {
    const w = await monterCourbe(modeleCourbe())
    const dernier = (w.emitted('geometry') ?? []).at(-1)?.[0] as { bottomMargin: number }
    expect(dernier.bottomMargin).toBe(24)
  })

  it('étiquettes inclinées : projection réelle sans plancher 96', async () => {
    const w = await monterCourbe(modeleCourbe({ inclineLabels: true }))
    const dernier = (w.emitted('geometry') ?? []).at(-1)?.[0] as { bottomMargin: number }
    // Plus long libellé « 10 min » = 6 caractères → projection ≈ 31,4 → 18 + 31,4 + 3 + 3, ceil = 56.
    expect(dernier.bottomMargin).toBe(56)
  })

  it('pire cas (216 = Hauteur compacte + Compact) : libellés longs inclinés tronqués à la réserve, jamais débordants (round 4)', async () => {
    const libelles = ['Catégorie très longue un', 'Catégorie très longue deux', 'Catégorie très longue trois', 'Catégorie très longue quatre']
    const w = await monterCourbe(modeleCourbe({ inclineLabels: true, axisLabels: libelles }), 800, 216)
    const textes = w.findAll('.cahier-courbe__valeur').map((e) => e.text())
    expect(textes.length).toBeGreaterThan(0)
    // Réserve 136, départ 21 : 21 caractères max, ellipse comprise — comme les Barres.
    expect(textes.every((t) => t.length <= 21)).toBe(true)
    const dernier = (w.emitted('geometry') ?? []).at(-1)?.[0] as { bottomMargin: number }
    // Projection des tronqués (21 × 7,4 × √½ ≈ 109,9) → 18 + 109,9 + 3 + 3, ceil = 134 ≤ réserve.
    expect(dernier.bottomMargin).toBe(134)
    expect(dernier.bottomMargin).toBeLessThanOrEqual(136)
  })

  it('en hauteur normale, les mêmes libellés tiennent entiers (réserve 260)', async () => {
    const libelles = ['Catégorie très longue un', 'Catégorie très longue deux', 'Catégorie très longue trois', 'Catégorie très longue quatre']
    const w = await monterCourbe(modeleCourbe({ inclineLabels: true, axisLabels: libelles }), 800)
    const textes = w.findAll('.cahier-courbe__valeur').map((e) => e.text())
    expect(textes).toEqual(libelles)
  })

  it('le titre d’axe Y se replie sur la hauteur réelle du tracé (round 4)', async () => {
    const titreLong = 'Distribution des étiquettes DPE (A à G) : A (%) — une très longue légende de variable qui doit se replier sans jamais être coupée en haut ni en bas du graphique'
    const libelles = ['Catégorie un', 'Catégorie deux', 'Catégorie trois', 'Catégorie quatre']
    const x1 = async (incline: boolean) => {
      const w = await monterCourbe(modeleCourbe({ inclineLabels: incline, axisLabels: libelles }), 800, undefined, titreLong)
      return Number(w.find('.cahier-figure-axis').attributes('x1'))
    }
    // Droites : bas 24 → repli sur 288. Inclinées (libellés longs) : bas ≈ 108 → repli sur 204,
    // davantage de lignes donc rail plus épais. Avec l'ancien 36 fixe, les deux replis étaient identiques.
    expect(await x1(true)).toBeGreaterThan(await x1(false))
  })

  it('rotation implicite (largeur étroite, inclineLabels faux) : tournée dès le premier rendu, jamais NaN (round 5)', async () => {
    const libelles = ['Catégorie très longue un', 'Catégorie très longue deux', 'Catégorie très longue trois', 'Catégorie très longue quatre']
    // Créneau de décision (260 − 64 − 26) / 4 ≈ 42 < 52 : rotation automatique,
    // sans que le rail du titre d'axe Y entre dans la décision. La largeur est
    // mesurée au montage (flush post) : la première géométrie émise doit déjà
    // être tournée — sur le code cyclique du round 4, l'entrée par le rail
    // (titreTourne → basNoms → tourner → créneau) lisait une valeur périmée.
    const w = await monterCourbe(modeleCourbe({ inclineLabels: false, axisLabels: libelles }), 260, 216)
    const textes = w.findAll('.cahier-courbe__valeur')
    expect(textes.length).toBeGreaterThan(0)
    // Tournée dès le premier rendu → tronqués à la réserve (21 car. à 216 px), positions finies.
    expect(textes.every((e) => e.text().length <= 21)).toBe(true)
    expect(textes.every((e) => Number.isFinite(Number(e.attributes('x'))))).toBe(true)
    const evenements = w.emitted('geometry') ?? []
    expect(evenements.length).toBeGreaterThan(0)
    // La première géométrie émise est déjà la géométrie tournée — aucun rattrapage au redimensionnement.
    expect((evenements[0]![0] as { bottomMargin: number }).bottomMargin).toBe(134)
    expect(evenements.every((e) => (e[0] as { bottomMargin: number }).bottomMargin === 134)).toBe(true)
  })
})

/* ---------------------------------------------------------- Nuage */

describe('Nuage — marge basse émise par la géométrie (#1613 round 3)', () => {
  const points: CahierScatterPoint[] = [
    { key: 'p1', x: 1, y: 2, isFocal: true, fill: '#000' },
    { key: 'p2', x: 3, y: 4, isFocal: false, fill: '#000' },
  ]

  function monterNuage(props: Record<string, unknown> = {}) {
    return mount(CahierScatterCloud, {
      props: {
        points,
        title: '',
        xTitle: '',
        yTitle: 'Axe Y',
        describe: () => ({ title: 't', rows: [] }),
        domainValues: [0, 10],
        regionId: 'nuage-marge-basse',
        plotLabel: 'Nuage',
        loadingText: 'Chargement…',
        errorText: '',
        controlsLabel: 'Commandes',
        ...props,
      },
    })
  }

  it('graduations X affichées : la géométrie s’arrête sous leurs spans (27, était 36)', async () => {
    const w = monterNuage()
    await nextTick()
    const dernier = (w.emitted('geometry') ?? []).at(-1)?.[0] as { bottomMargin: number }
    expect(dernier.bottomMargin).toBe(27)
  })

  it('graduations X masquées : traits seuls ou garde seule', async () => {
    const sansEtiquettes = monterNuage({ xLabelsVisible: false })
    await nextTick()
    expect(((sansEtiquettes.emitted('geometry') ?? []).at(-1)?.[0] as { bottomMargin: number }).bottomMargin).toBe(10)
    const sansRien = monterNuage({ xLabelsVisible: false, xTicksVisible: false })
    await nextTick()
    expect(((sansRien.emitted('geometry') ?? []).at(-1)?.[0] as { bottomMargin: number }).bottomMargin).toBe(3)
  })
})
