/**
 * Épingle le comportement de persistance des Figures (ADR-0058 décision 5) :
 * la lecture/normalisation puis la validation produisent le même résultat
 * qu'avant le refactor en facettes, et les erreurs gardent le même chemin.
 */
import { describe, expect, it } from 'vitest'

import { documentInvalidPath } from '@/cahier/document'
import { upgradeV3FigureNodes } from '@/cahier/conversion'
import { displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'

const CELL = { resource: 'reseau_routier', coordinates: { detail: 'route' } }
const CELL2 = { resource: 'autre', coordinates: { x: '1' } }

function doc(specValue: unknown) {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: { spec: specValue, id: 'f1' },
      content: [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureSubtitle', attrs: { auto: true } },
        { type: 'figureAxisX', attrs: { auto: true } },
        { type: 'figureAxisY', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
        { type: 'figureSource', attrs: { auto: true } },
      ],
    }],
  }
}

function normaliser(specValue: unknown): { spec: unknown; err: string | null } {
  const upgraded = upgradeV3FigureNodes(JSON.parse(JSON.stringify(doc(specValue))))
  const spec = ((upgraded.content as unknown) as Array<{ attrs: { spec: unknown } }>)[0]!.attrs.spec
  return { spec, err: documentInvalidPath(upgraded) }
}

describe('persistance Figure : aller-retour identique (pin du comportement pré-facette)', () => {
  it('Nuage avec repères + filtre : load → validate → save byte-identique, idempotent', () => {
    const nuage = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: { x: CELL, y: CELL2 },
      display: { ...displayedByDefault() },
      texts: {},
      reperes: { x: { value: 10, label: 'Repere X' }, y: { cellule: CELL } },
      filtre: {
        conditions: {
          A: {
            source: { kind: 'reference', attribut: 'departement', niveau: 'commune' },
            condition: { kind: 'au-moins', valeur: 1000 },
          },
        },
        expression: 'A',
        auto: true,
      },
    }
    const { spec, err } = normaliser(nuage)
    expect(err).toBeNull()
    const attendu = '{"prereglage":"nuage","mark":"point","rows":{"kind":"level","level":"commune"},"encodings":{"x":{"resource":"reseau_routier","coordinates":{"detail":"route"}},"y":{"resource":"autre","coordinates":{"x":"1"}}},"display":{"title":true,"subtitle":false,"axisTitles":true,"legend":true,"sources":true,"points":false},"texts":{},"reperes":{"x":{"value":10,"label":"Repere X"},"y":{"cellule":{"resource":"reseau_routier","coordinates":{"detail":"route"}}}},"filtre":{"conditions":{"A":{"source":{"kind":"reference","attribut":"departement","niveau":"commune"},"condition":{"kind":"au-moins","valeur":1000}}},"expression":"A","auto":true}}'
    expect(JSON.stringify(spec)).toBe(attendu)
    // idempotent
    const { spec: spec2, err: err2 } = normaliser(spec)
    expect(err2).toBeNull()
    expect(JSON.stringify(spec2)).toBe(attendu)
  })

  it('Barres avec groupes, segments empilés, filtre hérité par barre (legacy) et rattachements : migration puis byte-identique', () => {
    const barres = {
      prereglage: 'barres',
      mark: 'bar',
      rows: { kind: 'level', level: 'region' },
      encodings: {},
      display: { ...displayedByDefault() },
      texts: {},
      bars: {
        bars: [
          {
            id: 'g1',
            libelle: 'Groupe 1',
            barres: [
              {
                id: 'b1',
                filtre: {
                  conditions: {
                    A: { source: { kind: 'reference', attribut: 'departement', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['@territoire'] } },
                  },
                  expression: 'A',
                  auto: true,
                },
                demiTeinte: true,
                segments: [
                  { cell: CELL, territory: { kind: 'cahier' } },
                  { cell: CELL2, territory: { kind: 'fixed', type: 'region', id: '53' } },
                ],
              },
              {
                id: 'b2',
                segments: [{ cell: CELL, territory: { kind: 'generator', source: { kind: 'cahier' }, level: 'commune' }, placement: 'nouveaux-groupes' }],
              },
            ],
          },
          {
            // forme plate legacy (pas de clé barres) -> groupe singleton
            id: 'legacy-flat',
            segments: [{ cell: CELL2, territory: { kind: 'cahier' } }],
          },
        ],
        orientation: 'colonnes',
        sort: 'descendant',
        percentScale: false,
        nameSource: 'territoire',
        // Fixture legacy : colourSource (ancien champ) doit migrer vers encodings.colour.
        colourSource: 'cellule',
        inclineLabels: true,
        barWidth: 'large',
      },
    }
    const { spec, err } = normaliser(barres)
    expect(err).toBeNull()
    const attendu = '{"prereglage":"barres","mark":"bar","rows":{"kind":"level","level":"region"},"encodings":{"colour":{"kind":"source","par":"cellule"}},"display":{"title":true,"subtitle":false,"axisTitles":true,"legend":true,"sources":true,"points":false},"texts":{},"bars":{"bars":[{"id":"g1","libelle":"Groupe 1","barres":[{"id":"b1","segments":[{"cell":{"resource":"reseau_routier","coordinates":{"detail":"route"}},"territory":{"kind":"cahier"},"filtre":{"conditions":{"A":{"source":{"kind":"reference","attribut":"departement","niveau":"commune"},"condition":{"kind":"dans","valeurs":["@territoire"]}}},"expression":"A","auto":true},"alpha":45},{"cell":{"resource":"autre","coordinates":{"x":"1"}},"territory":{"kind":"fixed","type":"region","id":"53"},"filtre":{"conditions":{"A":{"source":{"kind":"reference","attribut":"departement","niveau":"commune"},"condition":{"kind":"dans","valeurs":["@territoire"]}}},"expression":"A","auto":true},"alpha":45}]},{"id":"b2","segments":[{"cell":{"resource":"reseau_routier","coordinates":{"detail":"route"}},"territory":{"kind":"generator","source":{"kind":"cahier"},"level":"commune"},"placement":"nouveaux-groupes"}]}]},{"barres":[{"id":"legacy-flat","segments":[{"cell":{"resource":"autre","coordinates":{"x":"1"}},"territory":{"kind":"cahier"}}]}],"id":"groupe-1"}],"orientation":"colonnes","sort":"descendant","percentScale":false,"nameSource":"territoire","inclineLabels":true,"barWidth":"large","sortSousBarres":"manuel"}}'
    expect(JSON.stringify(spec)).toBe(attendu)
    const { spec: spec2, err: err2 } = normaliser(spec)
    expect(err2).toBeNull()
    expect(JSON.stringify(spec2)).toBe(attendu)
  })

  it('Barres avec noms masqués (#1564) : défaut de figure et surcharges survivent à l’aller-retour', () => {
    const barres = {
      prereglage: 'barres',
      mark: 'bar',
      rows: { kind: 'level', level: 'region' },
      encodings: {},
      display: { ...displayedByDefault(), names: false },
      texts: {},
      bars: {
        bars: [{
          id: 'g1',
          libelle: 'Groupe 1',
          showName: false,
          barres: [{ id: 'b1', showName: true, segments: [{ cell: CELL, territory: { kind: 'cahier' } }] }],
        }],
        orientation: 'colonnes',
        sort: 'manuel',
        percentScale: false,
        nameSource: 'cellule',
      },
    }
    const { spec, err } = normaliser(barres)
    expect(err).toBeNull()
    expect(spec).toMatchObject({
      display: { names: false },
      bars: { bars: [{ showName: false, barres: [{ id: 'b1', showName: true }] }] },
    })
    const { spec: spec2, err: err2 } = normaliser(spec)
    expect(err2).toBeNull()
    expect(JSON.stringify(spec2)).toBe(JSON.stringify(spec))
  })

  it('rejette une surcharge de nom non booléenne (#1564)', () => {
    const barres = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', showName: 'oui', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: { kind: 'cahier' } }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    expect(normaliser(barres).err).toContain('figure.bars.bars')
    const valide = {
      ...barres,
      bars: {
        ...barres.bars,
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: { kind: 'cahier' } }] }] }],
      },
    }
    expect(normaliser({ ...valide, display: { ...displayedByDefault(), names: 'non' } }).err).toContain('figure.display')
  })

  it('Courbe avec plusieurs séries (dont une demiTeinte legacy) : migration puis byte-identique', () => {
    const courbe = {
      prereglage: 'courbe',
      mark: 'line',
      rows: { kind: 'level', level: 'commune' },
      encodings: {},
      display: { ...displayedByDefault() },
      texts: {},
      courbe: {
        series: [
          { id: 's1', cell: { resource: 'acces_equipements', coordinates: {} }, territory: { kind: 'cahier' } },
          { id: 's2', cell: { resource: 'acces_velo', coordinates: {} }, territory: { kind: 'fixed', type: 'region', id: '53' }, alpha: 45 },
          { id: 's3', cell: { resource: 'autre', coordinates: {} }, territory: { kind: 'cahier' }, demiTeinte: true },
        ],
        axe: 'horizon',
        nameSource: 'territoire',
        // Fixture legacy : colourSource (ancien champ) doit migrer vers encodings.colour.
        colourSource: 'cellule',
        labels: { s2: 'Nom ecrit' },
        inclineLabels: true,
        reperes: { y: { value: 42, label: 'Cible' } },
      },
    }
    const { spec, err } = normaliser(courbe)
    expect(err).toBeNull()
    const attendu = '{"prereglage":"courbe","mark":"line","rows":{"kind":"level","level":"commune"},"encodings":{"colour":{"kind":"source","par":"cellule"}},"display":{"title":true,"subtitle":false,"axisTitles":true,"legend":true,"sources":true,"points":false},"texts":{},"courbe":{"series":[{"id":"s1","cell":{"resource":"acces_equipements","coordinates":{}},"territory":{"kind":"cahier"}},{"id":"s2","cell":{"resource":"acces_velo","coordinates":{}},"territory":{"kind":"fixed","type":"region","id":"53"},"alpha":45},{"id":"s3","cell":{"resource":"autre","coordinates":{}},"territory":{"kind":"cahier"},"alpha":45}],"axe":"horizon","nameSource":"territoire","labels":{"s2":"Nom ecrit"},"inclineLabels":true,"reperes":{"y":{"value":42,"label":"Cible"}}}}'
    expect(JSON.stringify(spec)).toBe(attendu)
    const { spec: spec2, err: err2 } = normaliser(spec)
    expect(err2).toBeNull()
    expect(JSON.stringify(spec2)).toBe(attendu)
  })
})

describe('persistance Figure : chemins d\'erreur inchangés', () => {
  const baseNuage = (): CahierFigureSpec => ({
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: CELL, y: CELL2 }, display: displayedByDefault(), texts: {},
  })
  const baseBarres = (): CahierFigureSpec => ({
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
  })
  const baseCourbe = (): CahierFigureSpec => ({
    prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
    encodings: {}, display: displayedByDefault(), texts: {},
    courbe: { series: [], nameSource: 'cellule' },
  })

  it('rejette une part étrangère pour la marque avec le même chemin', () => {
    expect(documentInvalidPath(doc(baseNuage()))).toBeNull()
    expect(documentInvalidPath(doc({ ...baseNuage(), bars: baseBarres().bars }))).toBe('document.content[0].attrs.figure.bars')
    expect(documentInvalidPath(doc({ ...baseNuage(), courbe: baseCourbe().courbe }))).toBe('document.content[0].attrs.figure.courbe')
    expect(documentInvalidPath(doc({ ...baseBarres(), courbe: baseCourbe().courbe }))).toBe('document.content[0].attrs.figure.courbe')
  })

  it('rejette les repères au top-level sur Barres avec le même chemin', () => {
    expect(documentInvalidPath(doc({ ...baseBarres(), reperes: { y: { value: 1 } } }))).toBe('document.content[0].attrs.figure.reperes')
  })

  it('rejette une marque inconnue avec le même chemin', () => {
    expect(documentInvalidPath(doc({ ...baseNuage(), mark: 'triangle' }))).toBe('document.content[0].attrs.figure.mark')
  })

  it('garde le résultat exact pour les marques connues sans facette (area) : pas de part, repères top-level acceptés', () => {
    const area = { ...baseNuage(), mark: 'area', prereglage: 'area-like' }
    expect(documentInvalidPath(doc(area))).toBeNull()
    expect(documentInvalidPath(doc({ ...area, reperes: { y: { value: 1 } } }))).toBeNull()
    // une part barres/courbe reste refusée pour une marque sans facette, comme avant
    expect(documentInvalidPath(doc({ ...area, bars: baseBarres().bars }))).toBe('document.content[0].attrs.figure.bars')
    expect(documentInvalidPath(doc({ ...area, courbe: baseCourbe().courbe }))).toBe('document.content[0].attrs.figure.courbe')
  })
})
