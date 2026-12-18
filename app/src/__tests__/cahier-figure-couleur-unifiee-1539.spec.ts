import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { normaliserSpecFigure } from '@/cahier/figure/persistanceMarque'
import { composeFigure } from '@/cahier/figure/grammar'
import { planifierLecturesFigures } from '@/atelier/figureReadPlan'
import { commettreFigure, definirEncodage } from '@/cahier/figure/operations'
import { typeCouleurFigure } from '@/cahier/figure/couleurFigure'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { DiscoveryResource } from '@/atelier/types'
import { cellKey } from '@/atelier/state'
import { documentInvalidPath } from '@/cahier/document'
import { upgradeV3FigureNodes } from '@/cahier/conversion'

const territoire = { territoire: 'T1', type: 'commune', nom: 'Commune A', departement: 'D1', region: 'R1' } as any
const territoire2 = { territoire: 'T2', type: 'commune', nom: 'Commune B', departement: 'D2', region: 'R1' } as any
const dep1 = { territoire: 'D1', type: 'departement', nom: 'Dept 1' } as any
const dep2 = { territoire: 'D2', type: 'departement', nom: 'Dept 2' } as any
const reference = [territoire, territoire2, dep1, dep2] as any[]

const cellA: FigureCell = { resource: 'pop', coordinates: { annee: '2020' } }
const cellB: FigureCell = { resource: 'log', coordinates: { annee: '2020' } }
const cellNum: FigureCell = { resource: 'densite', coordinates: {} }

const discovery: DiscoveryResource[] = [
  { resource_id: 'pop', label: 'Population', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2020', label: '2020' }], default: '2020' }] } } as any,
  { resource_id: 'log', label: 'Logements', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2020', label: '2020' }], default: '2020' }] } } as any,
  { resource_id: 'densite', label: 'Densité', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [] } } as any,
]

function row(value: number | null, territoireId = 'T1'): any {
  return { territory: territoireId, target_id: territoireId, value, numeric_value: value, status: value === null ? 'missing' : 'ok', unit: 'u', observation_date: null, vintage: 2020, comparability: 'direct', sources: [{ sourceId: 'src', vintageId: 'v1' }] }
}
function cohort(cell: FigureCell, values: Array<{ value: number | null; territoireId: string }>) {
  return { key: `${cellKey(cell)}|commune`, cell, level: 'commune', availability: { status: 'available', reason: null }, values: values.map((v) => row(v.value, v.territoireId)) } as any
}

function specBarres(colour: any): CahierFigureSpec {
  return { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: { colour }, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }] }, { segments: [{ cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' } } as any
}
function specCourbe(colour: any): CahierFigureSpec {
  return { prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: { colour }, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, courbe: { series: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }, { cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }], axe: 'annee', nameSource: 'cellule' } } as any
}

describe('#1539 - Couleur unifiee', () => {
  it('migration lecture Barres: colourSource cellule/territoire -> encodings.colour, couleurs identiques, jamais re-ecrit', () => {
    const oldCellule = { mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' } }
    const oldTerritoire = { ...oldCellule, bars: { ...(oldCellule as any).bars, colourSource: 'territoire' } }
    const n1 = normaliserSpecFigure(oldCellule as any) as any
    const n2 = normaliserSpecFigure(oldTerritoire as any) as any
    expect(n1.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    expect(n2.encodings.colour).toEqual({ kind: 'source', par: 'territoire' })
    expect(n1.bars.colourSource).toBeUndefined()
    expect(n2.bars.colourSource).toBeUndefined()
    expect(normaliserSpecFigure(n1 as any)).toEqual(n1)

    const mOld = composeFigure({ spec: n1, reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    const mNew = composeFigure({ spec: specBarres({ kind: 'source', par: 'cellule' }), reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    expect(mOld.bars?.bars[0]?.segments[0]?.fill).toBe(mNew.bars?.bars[0]?.segments[0]?.fill)
  })

  it('migration lecture Courbe: colourSource cellule/territoire -> encodings.colour, couleurs identiques', () => {
    const oldCellule = { mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, courbe: { series: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }], axe: 'annee', nameSource: 'cellule', colourSource: 'cellule' } }
    const oldTerritoire = { ...oldCellule, courbe: { ...(oldCellule as any).courbe, colourSource: 'territoire' } }
    const n1 = normaliserSpecFigure(oldCellule as any) as any
    const n2 = normaliserSpecFigure(oldTerritoire as any) as any
    expect(n1.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    expect(n2.encodings.colour).toEqual({ kind: 'source', par: 'territoire' })
    expect(n1.courbe.colourSource).toBeUndefined()
    expect(n2.courbe.colourSource).toBeUndefined()
    const mOld = composeFigure({ spec: n1, reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    const mNew = composeFigure({ spec: specCourbe({ kind: 'source', par: 'cellule' }), reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    expect(mOld.courbe?.series[0]?.color).toBe(mNew.courbe?.series[0]?.color)
  })

  it('Barres: Cellule numerique Couleur => echelle + legende; manquant neutralise (jamais zero)', () => {
    const spec = normaliserSpecFigure(specBarres(cellNum) as any) as any
    const spec2 = { ...spec, bars: { ...(spec as any).bars, bars: [{ barres: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }] }] }, { barres: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }] }] }] } } as any
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }, { value: 20, territoireId: 'T2' }]), cohort(cellNum, [{ value: 1, territoireId: 'T1' }, { value: null, territoireId: 'T2' }])] as any
    const model = composeFigure({ spec: normaliserSpecFigure(spec2) as any, reference, cohorts, discovery: discovery as any })
    expect(model.colourLegend).toBeDefined()
    expect((model.colourLegend?.colors.length ?? 0)).toBeGreaterThan(0)
    const fills = model.bars!.bars.map((b) => b.segments[0]!.fill)
    expect(fills[0]).not.toBe(fills[1])
    // manquant neutralise (pas colore comme une valeur)
    expect(fills[1]).toBe('currentColor')
  })

  it('Barres: attribut de reference => categories', () => {
    const spec = specBarres({ kind: 'reference', attribute: 'departement' })
    const model = composeFigure({ spec, reference, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }])] as any, discovery: discovery as any })
    expect(model.bars?.legend.length).toBeGreaterThan(0)
    expect(model.colourLegend).toBeUndefined()
  })

  it('Barres: source territoire/indicateur donnent les memes resultats qu avant', () => {
    const specTerritoire = specBarres({ kind: 'source', par: 'territoire' })
    const specCellule = specBarres({ kind: 'source', par: 'cellule' })
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }])] as any
    const mt = composeFigure({ spec: specTerritoire, reference, cohorts, discovery: discovery as any })
    const mc = composeFigure({ spec: specCellule, reference, cohorts, discovery: discovery as any })
    expect(mt.bars!.bars[0]!.segments[0]!.fill).toBeTruthy()
    expect(mc.bars!.bars[0]!.segments[0]!.fill).toBeTruthy()
    // territoire colore par territoire: deux territoires => deux couleurs distinctes
    expect(mt.bars!.bars[0]!.segments[0]!.fill).not.toBe(mt.bars!.bars[1]!.segments[0]!.fill)
  })

  it('Courbe: Cellule numerique Couleur => echelle; manquant neutralise', () => {
    const spec = normaliserSpecFigure(specCourbe(cellNum) as any) as any
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }]), cohort(cellNum, [{ value: 5, territoireId: 'T1' }, { value: null, territoireId: 'T2' }])] as any
    const model = composeFigure({ spec, reference, cohorts, discovery: discovery as any })
    expect(model.colourLegend).toBeDefined()
    expect(model.courbe!.series[0]!.color).not.toBe(model.courbe!.series[1]!.color)
  })

  it('Courbe: attribut de reference => categories', () => {
    const spec = specCourbe({ kind: 'reference', attribute: 'departement' })
    const model = composeFigure({ spec, reference, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }])] as any, discovery: discovery as any })
    expect(model.courbe?.legend.length).toBeGreaterThan(0)
    expect(model.colourLegend).toBeUndefined()
  })

  it('territoire / indicateur : résultat identique à la source-couleur Courbe', () => {
    // Même cellule, territoires différents => indicateur donne 1 couleur, territoire en donne 2.
    const series = [
      { id: 's1', cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } },
      { id: 's2', cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T2' } },
    ]
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }, { value: 20, territoireId: 'T2' }])] as any
    const base = specCourbe({ kind: 'source', par: 'cellule' }) as any
    const parIndicateur = composeFigure({ spec: { ...base, courbe: { ...base.courbe, series } }, reference, cohorts, discovery, cahierTerritory: reference[0] })
    const baseT = specCourbe({ kind: 'source', par: 'territoire' }) as any
    const parTerritoire = composeFigure({ spec: { ...baseT, courbe: { ...baseT.courbe, series } }, reference, cohorts, discovery, cahierTerritory: reference[0] })
    expect(new Set(parIndicateur.courbe?.legend.map((e) => e.color)).size).toBe(1)
    expect(new Set(parTerritoire.courbe?.legend.map((e) => e.color)).size).toBe(2)
  })

  it('definirEncodage pose la couleur sur Barres et Courbe (mécanisme partagé)', () => {
    const b = definirEncodage(specBarres({ kind: 'source', par: 'cellule' }), 'colour', cellNum)
    expect(b.encodings.colour).toEqual(cellNum)
    expect(typeCouleurFigure(b, null)).toBe('numerique')
    const c = definirEncodage(specCourbe({ kind: 'source', par: 'cellule' }), 'colour', { kind: 'reference', attribute: 'departement' })
    expect(c.encodings.colour).toEqual({ kind: 'reference', attribute: 'departement' })
  })

  it("une couleur {kind:'source'} est refusée sur un Nuage (uniquement Barres/Courbe)", () => {
    const nuage = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cellNum, y: cellNum, colour: { kind: 'source', par: 'territoire' } },
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    } as unknown
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: nuage, id: 'f1' },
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
    expect(documentInvalidPath(doc)).toContain('figure.encodings.colour')
  })

  it("DataChooser expose l'onglet Couleur pour Barres (mecanisme partage) et le clic masque le canvas", async () => {
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: specBarres({ kind: 'source', par: 'cellule' }), prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }, { id: 'nuage', label: 'Nuage', mark: 'point', encodings: ['x','y'] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const buttons = wrapper.findAll('button')
    const colourTab = buttons.find((b) => b.text().toLowerCase().includes('couleur'))
    expect(colourTab, 'boutons: ' + JSON.stringify(buttons.map((b) => b.text().trim()).filter(Boolean))).toBeTruthy()
    await colourTab!.trigger('click')
    expect(wrapper.find('.choix-donnees__barres').exists()).toBe(false)
    wrapper.unmount()
  })

  it("DataChooser expose l'onglet Couleur pour Courbe", async () => {
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: specCourbe({ kind: 'source', par: 'cellule' }), prereglages: [{ id: 'courbe', label: 'Courbe', mark: 'line', encodings: [] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const colourTab = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(colourTab).toBeTruthy()
    await colourTab!.trigger('click')
    expect(wrapper.find('.choix-donnees__barres').exists()).toBe(false)
    wrapper.unmount()
  })

  it('les lectures planifiees incluent la variable de Couleur au niveau du segment (Barres)', () => {
    const spec = specBarres(cellNum)
    const plan = planifierLecturesFigures([spec], [], 'commune', discovery as any)
    expect(plan.missing.some((r: any) => r.cell.resource === 'densite' && r.level === 'commune')).toBe(true)
  })

  it("équivalence dialogue ≡ opération de la boîte à outils pour un changement de Couleur sur Barres (réel, attribut de référence)", async () => {
    // La boîte à outils ne change plus la variable de Couleur (le sélecteur source a été retiré, #1539) ;
    // elle ne change que l'échelle/catégories/couleur de repère via definirCouleurs/definirCouleurCategorie/definirCouleurMarque.
    // On compare donc le vrai dialogue (choix de variable) avec l'opération definirEncodage que ce chemin utilise,
    // les deux aboutissant par commettreFigure (Cohérence appliquée).
    // Mutation : si le dialogue écrit encodings.colour en ligne (spread) sans passer par definirEncodage, le résultat reste
    // identique fonctionnellement ; la mutation signifiante est « sauter commettreFigure (Cohérence) » -> l'échelle/catégories
    // obsolètes ne seraient pas retirées et l'assertion ci-dessous échoue.
    const echelle = { preset: 'test', kind: 'sequentielle' as const, mode: 'classes' as const, classes: 5 as const, colors: ['#f0f0f0', '#000000'] }
    const base = normaliserSpecFigure({
      ...specBarres({ kind: 'source', par: 'cellule' }),
      colours: { scale: echelle, categories: { D1: '#111111', D2: '#222222' }, mark: '#aa0000' },
    } as any) as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: base, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const ongletCouleur = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(ongletCouleur).toBeTruthy()
    await ongletCouleur!.trigger('click')
    const boutons = wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean)
    const refBtn = wrapper.findAll('button').find((b) => /département|departement/i.test(b.text()))
    expect(refBtn, 'bouton référence parmi : ' + JSON.stringify(boutons)).toBeTruthy()
    await refBtn!.trigger('click')
    const valider = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(valider, 'bouton Valider').toBeTruthy()
    await valider!.trigger('click')
    const enregistre = (wrapper.emitted('save') ?? []).at(-1)?.[0] as any
    const viaDialogue = commettreFigure(base, enregistre)
    const viaOperation = commettreFigure(base, definirEncodage(base, 'colour', { kind: 'reference', attribute: 'departement' }))
    expect(viaDialogue).toEqual(viaOperation)
    // Cohérence : la variable de Couleur a changé -> échelle et catégories retirées, couleur du repère conservée.
    expect(viaDialogue.colours?.scale).toBeUndefined()
    expect(viaDialogue.colours?.categories).toBeUndefined()
    expect(viaDialogue.colours?.mark).toBe('#aa0000')
    wrapper.unmount()
  })

  it("équivalence dialogue ≡ opération pour un changement de Couleur sur Barres (réel, choix par territoire puis par indicateur)", async () => {
    // Couvre le choix de source (par territoire / par indicateur). Les deux chemins passent par
    // definirEncodage + commettreFigure ; la Cohérence retire l'échelle/catégories quand la variable change.
    const echelle = { preset: 'test', kind: 'sequentielle' as const, mode: 'classes' as const, classes: 5 as const, colors: ['#f0f0f0', '#000000'] }
    const base = normaliserSpecFigure({
      ...specBarres(cellNum),
      colours: { scale: echelle, categories: { T1: '#111111' }, mark: '#00aa00' },
    } as any) as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: base, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const ongletCouleur = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(ongletCouleur).toBeTruthy()
    await ongletCouleur!.trigger('click')

    // Choix par territoire.
    const parTerritoire = wrapper.findAll('button').find((b) => b.text().trim() === 'Par territoire')
    expect(parTerritoire, 'bouton Par territoire parmi : ' + JSON.stringify(wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean))).toBeTruthy()
    await parTerritoire!.trigger('click')
    const valider = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(valider).toBeTruthy()
    await valider!.trigger('click')
    const enregistreTerritoire = (wrapper.emitted('save') ?? []).at(-1)?.[0] as any
    const viaDialogueTerritoire = commettreFigure(base, enregistreTerritoire)
    const viaOperationTerritoire = commettreFigure(base, definirEncodage(base, 'colour', { kind: 'source', par: 'territoire' }))
    expect(viaDialogueTerritoire).toEqual(viaOperationTerritoire)
    expect(viaDialogueTerritoire.colours?.scale).toBeUndefined()
    expect(viaDialogueTerritoire.colours?.categories).toBeUndefined()
    expect(viaDialogueTerritoire.colours?.mark).toBe('#00aa00')
    wrapper.unmount()

    // Choix par indicateur (source) depuis une spec dont la couleur était une Cellule.
    const wrapper2 = mount(DataChooser, {
      props: { open: true, loading: false, spec: base, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const ongletCouleur2 = wrapper2.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    await ongletCouleur2!.trigger('click')
    const parIndicateur = wrapper2.findAll('button').find((b) => b.text().trim() === 'Par indicateur')
    expect(parIndicateur).toBeTruthy()
    await parIndicateur!.trigger('click')
    const valider2 = wrapper2.findAll('button').find((b) => b.text().trim() === 'Valider')
    await valider2!.trigger('click')
    const enregistreIndicateur = (wrapper2.emitted('save') ?? []).at(-1)?.[0] as any
    const viaDialogueIndicateur = commettreFigure(base, enregistreIndicateur)
    const viaOperationIndicateur = commettreFigure(base, definirEncodage(base, 'colour', { kind: 'source', par: 'cellule' }))
    expect(viaDialogueIndicateur).toEqual(viaOperationIndicateur)
    expect(viaDialogueIndicateur.colours?.scale).toBeUndefined()
    expect(viaDialogueIndicateur.colours?.categories).toBeUndefined()
    expect(viaDialogueIndicateur.colours?.mark).toBe('#00aa00')
    wrapper2.unmount()
  })

  it('Barres avec couleur -> Nuage : aucune fuite de Couleur ni de couleurs de catégories, puis retour Barres conserve la couleur', async () => {
    // Mutation à signaler : dans onPrereglageChange, copier source.encodings.colour dans la cible
    // (`if (source.encodings.colour) cible.encodings = { ...cible.encodings, colour: source.encodings.colour }`)
    // -> la Couleur des Barres fuit dans le Nuage et, comme la source de Couleur ne change plus au commit,
    // la Cohérence conserve aussi les catégories : ce test échoue. (Restaurer après vérification.)
    const base = {
      ...specBarres(cellNum),
      colours: { categories: { T1: '#111111', T2: '#222222' }, mark: '#aa0000' },
    } as any
    const wrapper = mount(DataChooser, {
      props: {
        open: true,
        loading: false,
        spec: base,
        prereglages: [
          { id: 'barres', label: 'Barres', mark: 'bar', encodings: [] },
          { id: 'nuage', label: 'Nuage', mark: 'point', encodings: [] },
        ],
        level: 'commune',
        discovery,
        reference,
      } as any,
      global: { stubs: { teleport: true } },
    })

    // Passe sur Nuage.
    const nuageBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Nuage')
    expect(nuageBtn, 'bouton Nuage').toBeTruthy()
    await nuageBtn!.trigger('click')
    expect(wrapper.find('.choix-donnees__barres').exists()).toBe(false)

    // La liste d'indicateurs du Nuage n'a aucun élément grisé à cause d'une fuite de Couleur.
    const grises = wrapper.findAll('.choix-donnees__item--grise')
    expect(grises.length, 'aucun indicateur grisé par une fuite de Couleur').toBe(0)

    // L'étiquette de l'encodage Couleur montre l'état propre du Nuage (pas la Cellule Densité des Barres).
    const ongletCouleurNuage = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(ongletCouleurNuage, 'onglet Couleur du Nuage').toBeTruthy()
    expect(ongletCouleurNuage!.text()).not.toContain('Densité')

    // Le brouillon/enregistrement du Nuage ne porte ni la Couleur des Barres ni ses couleurs de catégories.
    const validerNuage = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(validerNuage, 'bouton Valider (Nuage)').toBeTruthy()
    await validerNuage!.trigger('click')
    const saveNuage = (wrapper.emitted('save') ?? []).at(-1)?.[0] as any
    const nuageCommise = commettreFigure(base, saveNuage)
    expect(nuageCommise.encodings.colour).toBeUndefined()
    expect(nuageCommise.colours?.categories).toBeUndefined()
    // La couleur de repère reste (Cohérence) — ce n'est pas une fuite de la Couleur de données.
    expect(nuageCommise.colours?.mark).toBe('#aa0000')

    // Revient sur Barres : la couleur est conservée.
    const barBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Barres')
    expect(barBtn, 'bouton Barres').toBeTruthy()
    await barBtn!.trigger('click')
    const ongletCouleurBarres = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(ongletCouleurBarres, 'onglet Couleur des Barres').toBeTruthy()
    await ongletCouleurBarres!.trigger('click')
    const validerBarres = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(validerBarres, 'bouton Valider (Barres)').toBeTruthy()
    await validerBarres!.trigger('click')
    const saveBarres = (wrapper.emitted('save') ?? []).at(-1)?.[0] as any
    const barresCommise = commettreFigure(base, saveBarres)
    expect(barresCommise.encodings.colour).toEqual(cellNum)
    expect(barresCommise.colours?.categories).toEqual({ T1: '#111111', T2: '#222222' })
    wrapper.unmount()
  })
})

describe('#1539 - Migration Couleur ancrée sur origin/main (document réel)', () => {
  const territoire1 = { territoire: 'COM_001', type: 'commune', nom: 'Alpha', departement: 'DEP_01', region: 'REG_01' } as any
  const territoire2 = { territoire: 'COM_002', type: 'commune', nom: 'Bêta', departement: 'DEP_02', region: 'REG_01' } as any
  const referenceMig = [territoire1, territoire2] as any[]
  const cellA: FigureCell = { resource: 'pop', coordinates: { annee: '2020' } }
  const cellB: FigureCell = { resource: 'log', coordinates: { annee: '2020' } }
  const discoveryMig = [
    { resource_id: 'pop', label: 'Population', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2020', label: '2020' }], default: '2020' }] } } as any,
    { resource_id: 'log', label: 'Logements', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2020', label: '2020' }], default: '2020' }] } } as any,
  ]
  function rowMig(value: number | null, territoireId: string): any {
    return { territory: territoireId, target_id: territoireId, value, numeric_value: value, status: value === null ? 'missing' : 'ok', unit: 'u', observation_date: null, vintage: 2020, comparability: 'direct', sources: [{ sourceId: 'src', vintageId: 'v1' }] }
  }
  function cohortMig(cell: FigureCell, values: Array<{ value: number | null; territoireId: string }>) {
    return { key: `${cellKey(cell)}|commune`, cell, level: 'commune', availability: { status: 'available', reason: null }, values: values.map((v) => rowMig(v.value, v.territoireId)) } as any
  }
  const cohortsMig = [
    cohortMig(cellA, [{ value: 10, territoireId: 'COM_001' }, { value: 30, territoireId: 'COM_002' }]),
    cohortMig(cellB, [{ value: 20, territoireId: 'COM_001' }, { value: 40, territoireId: 'COM_002' }]),
  ] as any
  const coloursMig = { categories: { [cellKey(cellA)]: '#111111', [cellKey(cellB)]: '#222222', COM_001: '#aa0000', COM_002: '#00bb00' } }

  function docMig(spec: unknown) {
    return {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec, id: 'f-couleur-1539' },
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

  function lireEtComposer(specLegacy: unknown) {
    // Chemin de lecture réel (cahier.ts ~121) : upgradeV3FigureNodes puis documentInvalidPath.
    const migre = upgradeV3FigureNodes(JSON.parse(JSON.stringify(docMig(specLegacy))) as any)
    expect(documentInvalidPath(migre as any)).toBeNull()
    const spec = ((migre as any).content[0].attrs.spec) as any
    const modele = composeFigure({ spec, reference: referenceMig, cohorts: cohortsMig, discovery: discoveryMig as any })
    return { migre, spec, modele }
  }

  function assertSerialiseSansColourSource(migre: unknown, par: 'territoire' | 'cellule') {
    const texte = JSON.stringify(migre)
    expect(texte).not.toContain('colourSource')
    const spec = ((migre as any).content[0].attrs.spec) as any
    expect(spec.encodings.colour).toEqual({ kind: 'source', par })
    // Idempotent : la re-lecture ne change rien (écriture stable).
    const relu = upgradeV3FigureNodes(JSON.parse(JSON.stringify(migre)) as any)
    expect(JSON.stringify(relu)).toBe(texte)
  }

  it('Barres × cellule : fixture legacy (colourSource) → mêmes couleurs que origin/main, puis écrit encodings.colour uniquement', () => {
    const legacy = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {},
      colours: coloursMig,
      bars: { bars: [
        { id: 'b1', segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'COM_001' } }] },
        { id: 'b2', segments: [{ cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'COM_002' } }] },
      ], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' },
    }
    const { migre, modele } = lireEtComposer(legacy)
    // Valeurs épinglées depuis origin/main (git archive origin/main app → composeFigure) le 2026-12-17.
    expect(modele.bars?.bars.map((b) => b.segments.map((s) => s.fill))).toEqual([['#111111'], ['#222222']])
    expect(modele.bars?.legend.map((e) => ({ key: e.key, color: e.color, label: e.label }))).toEqual([
      { key: '["pop",[["annee","2020"]]]', color: '#111111', label: 'Population · 2020' },
      { key: '["log",[["annee","2020"]]]', color: '#222222', label: 'Logements · 2020' },
    ])
    assertSerialiseSansColourSource(migre, 'cellule')
  })

  it('Barres × territoire : fixture legacy (colourSource) → mêmes couleurs que origin/main, puis écrit encodings.colour uniquement', () => {
    const legacy = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {},
      colours: coloursMig,
      bars: { bars: [
        { id: 'b1', segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'COM_001' } }] },
        { id: 'b2', segments: [{ cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'COM_002' } }] },
      ], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'territoire', colourSource: 'territoire' },
    }
    const { migre, modele } = lireEtComposer(legacy)
    // Valeurs épinglées depuis origin/main (git archive origin/main app → composeFigure) le 2026-12-17.
    expect(modele.bars?.bars.map((b) => b.segments.map((s) => s.fill))).toEqual([['#aa0000'], ['#00bb00']])
    expect(modele.bars?.legend.map((e) => ({ key: e.key, color: e.color, label: e.label }))).toEqual([
      { key: 'COM_001', color: '#aa0000', label: 'Alpha' },
      { key: 'COM_002', color: '#00bb00', label: 'Bêta' },
    ])
    assertSerialiseSansColourSource(migre, 'territoire')
  })

  it('Courbe × cellule : fixture legacy (colourSource) → mêmes couleurs que origin/main, puis écrit encodings.colour uniquement', () => {
    const legacy = {
      prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {},
      colours: coloursMig,
      courbe: { series: [
        { id: 's1', cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'COM_001' } },
        { id: 's2', cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'COM_002' } },
      ], axe: 'annee', nameSource: 'cellule', colourSource: 'cellule' },
    }
    const { migre, modele } = lireEtComposer(legacy)
    // Valeurs épinglées depuis origin/main (git archive origin/main app → composeFigure) le 2026-12-17.
    expect(modele.courbe?.series.map((s) => s.color)).toEqual(['#111111', '#222222'])
    expect(modele.courbe?.legend.map((e) => ({ key: e.key, color: e.color, label: e.label }))).toEqual([
      { key: 's1', color: '#111111', label: 'Population · 2020' },
      { key: 's2', color: '#222222', label: 'Logements · 2020' },
    ])
    assertSerialiseSansColourSource(migre, 'cellule')
  })

  it('Courbe × territoire : fixture legacy (colourSource) → mêmes couleurs que origin/main, puis écrit encodings.colour uniquement', () => {
    const legacy = {
      prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {},
      colours: coloursMig,
      courbe: { series: [
        { id: 's1', cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'COM_001' } },
        { id: 's2', cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'COM_002' } },
      ], axe: 'annee', nameSource: 'territoire', colourSource: 'territoire' },
    }
    const { migre, modele } = lireEtComposer(legacy)
    // Valeurs épinglées depuis origin/main (git archive origin/main app → composeFigure) le 2026-12-17.
    expect(modele.courbe?.series.map((s) => s.color)).toEqual(['#aa0000', '#00bb00'])
    expect(modele.courbe?.legend.map((e) => ({ key: e.key, color: e.color, label: e.label }))).toEqual([
      { key: 's1', color: '#aa0000', label: 'Alpha' },
      { key: 's2', color: '#00bb00', label: 'Bêta' },
    ])
    assertSerialiseSansColourSource(migre, 'territoire')
  })
})
