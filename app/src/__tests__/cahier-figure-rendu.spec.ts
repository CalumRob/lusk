import { describe, expect, it } from 'vitest'

import { renduNuage } from '@/cahier/figure/nuage/rendu'
import { renduBarres } from '@/cahier/figure/barres/rendu'
import { renduCourbe } from '@/cahier/figure/courbe/rendu'
import { renduAnneau } from '@/cahier/figure/anneau/rendu'
import CahierScatterCloud from '@/cahier/figure/marks/CahierScatterCloud.vue'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import CahierLineChart from '@/cahier/figure/marks/CahierLineChart.vue'
import CahierAnneauChart from '@/cahier/figure/anneau/CahierAnneauChart.vue'
import { styleVariablesGlyphesLegende } from '@/cahier/figure/renduMarque'
import { CAHIER_SCATTER_HEIGHTS } from '@/cahier/figure/marks/cahierScatterGeometry'
import type { FigureModel } from '@/cahier/figure/core/types'
import type { CahierFigureSpecResolu } from '@/cahier/figure/types'

const specNuage = {
  mark: 'point',
  encodings: { colour: { kind: 'threshold', value: { resource: 'r', coordinates: { a: 'x' } } } },
} as unknown as CahierFigureSpecResolu
const specNuageSansCouleur = { mark: 'point', encodings: {} } as unknown as CahierFigureSpecResolu
// #1539: source de couleur portée par encodings.colour.
const specBarres = { mark: 'bar', encodings: { colour: { kind: 'source', par: 'cellule' } } } as unknown as CahierFigureSpecResolu
const specCourbe = { mark: 'line', encodings: { colour: { kind: 'source', par: 'territoire' } } } as unknown as CahierFigureSpecResolu

const modeleNuage = {
  mark: 'point',
  title: 'Nuage',
  axes: { x: { minimum: 0, maximum: 10 }, y: { minimum: 1, maximum: 2 } },
  legend: { entries: [{ key: 'series', label: 's', marker: 'dot' }, { key: 'a', label: 'A', marker: 'square', color: '#111' }] },
  points: [{ key: 'p1', isFocal: true, territory: { nom: 'Rennes' } }],
  emptyText: '',
  reperes: { x: { value: 1, axis: 'x' } },
} as unknown as FigureModel

const modeleBarres = {
  mark: 'bar',
  title: 'Barres',
  bars: {
    colourSource: 'cellule',
    legend: [{ key: 'b1', label: 'B1', color: '#f00', categoryKey: 'c1', missing: false }],
  },
} as unknown as FigureModel

const modeleCourbe = {
  mark: 'line',
  title: 'Courbe',
  courbe: {
    colourSource: 'territoire',
    legend: [{ key: 's1', label: 'S1', color: '#0f0', categoryKey: 'c1', missing: false }],
  },
} as unknown as FigureModel

const modeleAnneau = {
  mark: 'arc',
  title: 'Anneau',
  anneau: {
    echelle: 'chacun-le-sien',
    tri: 'manuel',
    unit: null,
    colourSource: null,
    groupes: [],
    rings: [],
    legend: [],
    tourCommun: null,
    emptyText: null,
    toutesIndisponibles: false,
  },
} as unknown as FigureModel

const ctxEditeurNuage = {
  uid: 'u1',
  spec: specNuage,
  modele: modeleNuage,
  axisYText: 'Axe Y',
  height: 'normal',
  espacement: 'normal',
  plotLabel: 'plot',
  loading: false,
  erreur: null,
  editable: true,
  domainKey: 'dk',
  scatterPoints: [{ key: 'p1', x: 1, y: 2, isFocal: true, fill: '#000' }],
  describe: () => ({ title: 't', rows: [] }),
  onGeometry: () => undefined,
  onEditBarLabel: () => undefined,
  onEditGroupLabel: () => undefined,
} as any

const ctxLecteurNuage = {
  uid: 'u1',
  spec: specNuage,
  modele: modeleNuage,
  axisYText: 'Axe Y',
  height: 'normal',
  espacement: 'normal',
  plotLabel: 'plot',
  loading: true,
  erreur: 'oups',
  domainKey: 'dk',
  scatterPoints: [{ key: 'p1', x: 1, y: 2, isFocal: true, fill: '#000' }],
  describe: () => ({ title: 't', rows: [] }),
  onGeometry: () => undefined,
} as any

describe('facette de rendu — Nuage (point)', () => {
  it('expose la marque et le composant', () => {
    expect(renduNuage.mark).toBe('point')
    expect(renduNuage.composant).toBe(CahierScatterCloud)
    expect(renduNuage.slotTitreY).toBe(true)
  })

  it('peutRendre reflète la marque point', () => {
    expect(renduNuage.peutRendre(modeleNuage)).toBe(true)
    expect(renduNuage.peutRendre({ ...modeleNuage, mark: 'bar' } as unknown as FigureModel)).toBe(false)
  })

  it('propsEditeur fournit les props du nuage', () => {
    const props = renduNuage.propsEditeur(ctxEditeurNuage)
    expect(props.class).toBe('cahier-figure__nuage')
    expect(props.yTitle).toBe('Axe Y')
    expect(props.uid).toBe('u1')
    expect(props.regionId).toBe('u1-nuage')
    expect(props.plotLabel).toBe('plot')
    expect(props.focalText).toBe('Rennes')
    expect(props.reperes).toEqual({ x: { value: 1, axis: 'x' } })
  })

  it('propsLecteur fournit les props du nuage en lecture', () => {
    const props = renduNuage.propsLecteur(ctxLecteurNuage)
    expect(props.class).toBe('cahier-figure__nuage')
    expect(props.loading).toBe(true)
    expect(props.errorText).toBe('oups')
    expect(props.yTitle).toBe('Axe Y')
  })

  it('legendeDocumentaire retourne les entrées couleur (hors série) ou null', () => {
    expect(renduNuage.legendeDocumentaire(specNuageSansCouleur, modeleNuage)).toBeNull()
    const legende = renduNuage.legendeDocumentaire(specNuage, modeleNuage)
    expect(legende?.formeGlyphe).toBe('square')
    expect(legende?.sourceCouleur).toBeNull()
    expect(legende?.entrees.map((e) => e.key)).toEqual(['a'])
    expect(legende?.repli.map((e) => e.key)).toEqual(['a'])
  })
})

describe('facette de rendu — Barres (bar)', () => {
  it('expose la marque et le composant', () => {
    expect(renduBarres.mark).toBe('bar')
    expect(renduBarres.composant).toBe(CahierBarChart)
    expect(renduBarres.slotTitreY).toBe(false)
  })

  it('peutRendre reflète la présence des barres', () => {
    expect(renduBarres.peutRendre(modeleBarres)).toBe(true)
    expect(renduBarres.peutRendre(modeleNuage)).toBe(false)
  })

  it('propsEditeur fournit les props des barres', () => {
    const onEditBarLabel = () => undefined
    const onEditGroupLabel = () => undefined
    const props = renduBarres.propsEditeur({ ...ctxEditeurNuage, spec: specBarres, modele: modeleBarres, editable: true, onEditBarLabel, onEditGroupLabel })
    expect(props.class).toBe('cahier-figure__barres')
    expect(props.bars).toBe((modeleBarres as any).bars)
    expect(props.mode).toBe('modele')
    expect(props.editableLabels).toBe(true)
    expect(props.yTitle).toBe('Axe Y')
    expect(props.onEditBarLabel).toBe(onEditBarLabel)
    expect(props.onEditGroupLabel).toBe(onEditGroupLabel)
  })

  it('propsLecteur fournit les props des barres en lecture', () => {
    const props = renduBarres.propsLecteur({ ...ctxLecteurNuage, spec: specBarres, modele: modeleBarres })
    expect(props.class).toBe('cahier-figure__barres')
    expect(props.mode).toBe('lecteur')
    expect(props.bars).toBe((modeleBarres as any).bars)
  })

  it('legendeDocumentaire retourne les entrées et la source de couleur', () => {
    expect(renduBarres.legendeDocumentaire(specBarres, modeleNuage)).toBeNull()
    const legende = renduBarres.legendeDocumentaire(specBarres, modeleBarres)
    expect(legende?.formeGlyphe).toBe('square')
    expect(legende?.sourceCouleur).toBe('cellule')
    expect(legende?.entrees[0]).toMatchObject({ key: 'b1', color: '#f00' })
    expect(legende?.repli[0]).toMatchObject({ key: 'b1' })
  })
})

describe('facette de rendu — Courbe (line)', () => {
  it('expose la marque et le composant', () => {
    expect(renduCourbe.mark).toBe('line')
    expect(renduCourbe.composant).toBe(CahierLineChart)
    expect(renduCourbe.slotTitreY).toBe(false)
  })

  it('peutRendre reflète la présence de la courbe', () => {
    expect(renduCourbe.peutRendre(modeleCourbe)).toBe(true)
    expect(renduCourbe.peutRendre(modeleNuage)).toBe(false)
  })

  it('propsEditeur fournit les props de la courbe', () => {
    const props = renduCourbe.propsEditeur({ ...ctxEditeurNuage, spec: specCourbe, modele: modeleCourbe })
    expect(props.class).toBe('cahier-figure__courbe')
    expect(props.courbe).toBe((modeleCourbe as any).courbe)
    expect(props.mode).toBe('modele')
    expect(props.yTitle).toBe('Axe Y')
  })

  it('propsLecteur fournit les props de la courbe en lecture', () => {
    const props = renduCourbe.propsLecteur({ ...ctxLecteurNuage, spec: specCourbe, modele: modeleCourbe })
    expect(props.class).toBe('cahier-figure__courbe')
    expect(props.mode).toBe('lecteur')
    expect(props.courbe).toBe((modeleCourbe as any).courbe)
  })

  it('legendeDocumentaire retourne les entrées et la source de couleur', () => {
    expect(renduCourbe.legendeDocumentaire(specCourbe, modeleNuage)).toBeNull()
    const legende = renduCourbe.legendeDocumentaire(specCourbe, modeleCourbe)
    expect(legende?.formeGlyphe).toBe('line')
    expect(legende?.sourceCouleur).toBe('territoire')
    expect(legende?.entrees[0]).toMatchObject({ key: 's1', color: '#0f0' })
    expect(legende?.repli[0]).toMatchObject({ key: 's1' })
  })
})

describe('facette de rendu — Anneau (arc)', () => {
  it('expose la marque et le composant', () => {
    expect(renduAnneau.mark).toBe('arc')
    expect(renduAnneau.composant).toBe(CahierAnneauChart)
    expect(renduAnneau.slotTitreY).toBe(false)
  })

  it('peutRendre reflète la présence des anneaux', () => {
    expect(renduAnneau.peutRendre(modeleAnneau)).toBe(true)
    expect(renduAnneau.peutRendre(modeleNuage)).toBe(false)
  })

  it('propsEditeur fournit les props de l’anneau, dont la Hauteur de la Figure (#1595), sans édition de nom dessinée (#1600)', () => {
    const onEditGroupLabel = () => undefined
    for (const height of ['compact', 'normal', 'tall'] as const) {
      const props = renduAnneau.propsEditeur({ ...ctxEditeurNuage, modele: modeleAnneau, height, editable: true, onEditGroupLabel })
      expect(props.class).toBe('cahier-figure__anneau')
      expect(props.anneau).toBe((modeleAnneau as any).anneau)
      expect(props.height).toBe(height)
      expect(props.editableLabels).toBeUndefined()
      expect(props.onEditGroupLabel).toBeUndefined()
    }
  })

  it('propsLecteur fournit les props de l’anneau, dont la Hauteur de la Figure (#1595)', () => {
    for (const height of ['compact', 'normal', 'tall'] as const) {
      const props = renduAnneau.propsLecteur({ ...ctxLecteurNuage, modele: modeleAnneau, height })
      expect(props.class).toBe('cahier-figure__anneau')
      expect(props.anneau).toBe((modeleAnneau as any).anneau)
      expect(props.height).toBe(height)
      expect(props.editableLabels).toBeUndefined()
      expect(props.onEditGroupLabel).toBeUndefined()
    }
  })
})

describe('facette de rendu — respir du dessin de l’Espacement (#1613)', () => {
  it('chaque marque reçoit la même hauteur de dessin : Normal inchangé, Compact −24, Aéré +24', () => {
    for (const [espacement, ecart] of [['compact', -24], ['normal', 0], ['aere', 24]] as const) {
      const attendue = CAHIER_SCATTER_HEIGHTS.normal + ecart
      expect(renduNuage.propsLecteur({ ...ctxLecteurNuage, espacement }).plotHeight).toBe(attendue)
      expect(renduNuage.propsEditeur({ ...ctxEditeurNuage, espacement }).plotHeight).toBe(attendue)
      expect(renduBarres.propsLecteur({ ...ctxLecteurNuage, modele: modeleBarres, espacement }).heightPx).toBe(attendue)
      expect(renduBarres.propsEditeur({ ...ctxEditeurNuage, modele: modeleBarres, espacement }).heightPx).toBe(attendue)
      expect(renduCourbe.propsLecteur({ ...ctxLecteurNuage, modele: modeleCourbe, espacement }).heightPx).toBe(attendue)
      expect(renduCourbe.propsEditeur({ ...ctxEditeurNuage, modele: modeleCourbe, espacement }).heightPx).toBe(attendue)
      const anneau = renduAnneau.propsLecteur({ ...ctxLecteurNuage, modele: modeleAnneau, espacement })
      // L’Anneau lit sa densité (son diamètre suit la même loi) sans que la
      // Hauteur de Figure soit remplacée : elle reste la base du calcul.
      expect(anneau.espacement).toBe(espacement)
      expect(anneau.height).toBe('normal')
    }
  })

  it('sans densité portée par le contexte, le respir retombe sur Normal (zéro)', () => {
    const sans = { ...ctxLecteurNuage } as Record<string, unknown>
    delete sans.espacement
    expect(renduBarres.propsLecteur(sans as never).heightPx).toBe(CAHIER_SCATTER_HEIGHTS.normal)
    expect(renduNuage.propsLecteur(sans as never).plotHeight).toBe(CAHIER_SCATTER_HEIGHTS.normal)
  })
})

describe('légende documentaire — couleur numérique (Nuage)', () => {
  const specNuageCouleurNumerique = { mark: 'point', encodings: { colour: { resource: 'r', coordinates: { a: 'x' } } } } as unknown as CahierFigureSpecResolu
  const modeleNuageCouleurNumerique = {
    mark: 'point',
    title: 'Nuage',
    axes: {},
    legend: {
      entries: [
        { key: 'series', label: 's', marker: 'dot' },
        { key: 'band-0', label: '0-10', marker: 'square', color: '#aaa' },
        { key: 'band-1', label: '10-20', marker: 'square', color: '#bbb' },
      ],
    },
    points: [],
  } as unknown as FigureModel

  it('la facette de rendu ne traite pas une couleur numérique comme légende documentaire', () => {
    expect(renduNuage.legendeDocumentaire(specNuageCouleurNumerique, modeleNuageCouleurNumerique)).toBeNull()
  })

  it('les variables CSS de glyphe ne sont pas posées pour une couleur numérique, et restent inchangées pour les autres cas', () => {
    expect(styleVariablesGlyphesLegende(specNuageCouleurNumerique, modeleNuageCouleurNumerique)).toEqual({})

    expect(styleVariablesGlyphesLegende(specNuage, modeleNuage)).toEqual({ '--figure-legend-entry-0': '#111' })
    expect(styleVariablesGlyphesLegende(specBarres, modeleBarres)).toEqual({ '--figure-legend-entry-0': '#f00' })
    expect(styleVariablesGlyphesLegende(specCourbe, modeleCourbe)).toEqual({ '--figure-legend-entry-0': '#0f0' })
  })
})
