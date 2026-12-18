import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { DiscoveryResource } from '@/atelier/types'

const territoire = { territoire: 'T1', type: 'commune', nom: 'Commune A', departement: 'D1', region: 'R1' } as any
const territoire2 = { territoire: 'T2', type: 'commune', nom: 'Commune B', departement: 'D2', region: 'R1' } as any
const reference = [territoire, territoire2] as any[]

const cellA: FigureCell = { resource: 'pop', coordinates: { annee: '2020' } }
const cellB: FigureCell = { resource: 'log', coordinates: { annee: '2020' } }
const cellNum: FigureCell = { resource: 'densite', coordinates: {} }

const discovery: DiscoveryResource[] = [
  { resource_id: 'pop', label: 'Population', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2020', label: '2020' }] }], default_point: { annee: '2020' } } } as any,
  { resource_id: 'log', label: 'Logements', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2020', label: '2020' }] }], default_point: { annee: '2020' } } } as any,
  { resource_id: 'densite', label: 'Densite', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [] } } as any,
]

function specBarres(): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
    texts: {},
    bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }] }, { segments: [{ cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
  } as any
}

function specCourbe(): CahierFigureSpec {
  return {
    prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
    texts: {},
    courbe: { series: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }, { cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }], axe: 'annee', nameSource: 'cellule' },
  } as any
}

function mountChooser(spec: CahierFigureSpec, mark: 'bar' | 'line') {
  const prereglage = mark === 'bar'
    ? { id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }
    : { id: 'courbe', label: 'Courbe', mark: 'line', encodings: [] }
  return mount(DataChooser, {
    props: { open: true, loading: false, error: null, spec, prereglages: [prereglage], level: 'commune', discovery, reference } as any,
    global: { stubs: { teleport: true } },
  })
}

async function clickButtonByText(wrapper: ReturnType<typeof mount>, text: string) {
  const btn = wrapper.findAll('button').find((b) => b.text().trim() === text)
  expect(btn, `bouton "${text}" parmi: ${JSON.stringify(wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean))}`).toBeTruthy()
  await btn!.trigger('click')
  return btn!
}

async function clickTab(wrapper: ReturnType<typeof mount>, name: string) {
  const btn = wrapper.findAll('button').find((b) => b.text().trim() === name || b.text().trim().startsWith(name))
  expect(btn, `onglet "${name}" parmi: ${JSON.stringify(wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean))}`).toBeTruthy()
  await btn!.trigger('click')
  return btn!
}

async function clickResource(wrapper: ReturnType<typeof mount>, label: string) {
  const btn = wrapper.findAll('.choix-donnees__item').find((b) => b.text().trim().includes(label))
  expect(btn, `ressource "${label}" parmi: ${JSON.stringify(wrapper.findAll('.choix-donnees__item').map((b) => b.text().trim()).filter(Boolean).slice(0, 40))}`).toBeTruthy()
  await btn!.trigger('click')
  return btn!
}

function cellulesBarres(spec: any): Array<{ resource: string; territory: string }> {
  const bars = spec?.bars?.bars ?? []
  return bars.flatMap((b: any) => {
    const segments = Array.isArray(b.segments) ? b.segments : (b.barres ?? []).flatMap((bb: any) => bb.segments ?? [])
    return segments.map((s: any) => ({ resource: s.cell.resource, territory: s.territory?.id ?? s.territory?.territoire }))
  })
}

function cellulesSeries(spec: any): Array<{ resource: string; territory: string }> {
  return (spec?.courbe?.series ?? []).map((s: any) => ({ resource: s.cell.resource, territory: s.territory?.id ?? s.territory?.territoire }))
}

describe('#1539 step C - onglet Couleur Barres/Courbe', () => {
  it.each([
    ['Barres', 'bar', () => specBarres()] as const,
    ['Courbe', 'line', () => specCourbe()] as const,
  ])('%s: Couleur tab -> choisir une Cellule -> Valider : encodings.colour = Cellule, barres/series inchangees', async (_name, mark, makeSpec) => {
    const base = makeSpec()
    const wrapper = mountChooser(base, mark)
    await clickTab(wrapper, 'Couleur')
    await clickResource(wrapper, 'Population')
    await clickButtonByText(wrapper, 'Valider')
    const saves = wrapper.emitted('save') ?? []
    expect(saves.length).toBeGreaterThan(0)
    const saved = saves[saves.length - 1]![0] as any
    expect(saved.encodings.colour).toEqual(cellA)
    if (mark === 'bar') {
      expect(cellulesBarres(saved)).toEqual(cellulesBarres(base))
    } else {
      expect(cellulesSeries(saved)).toEqual(cellulesSeries(base))
    }
    wrapper.unmount()
  })

  it.each([
    ['Barres', 'bar', () => specBarres()] as const,
    ['Courbe', 'line', () => specCourbe()] as const,
  ])('%s: par territoire puis par indicateur -> encodings.colour et libelle', async (_name, mark, makeSpec) => {
    const wrapper = mountChooser(makeSpec(), mark)
    await clickTab(wrapper, 'Couleur')

    await clickButtonByText(wrapper, 'Par territoire')
    expect(wrapper.text()).toContain('Par territoire')
    const tabCouleur = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur') && b.text().includes('Par territoire'))
    expect(tabCouleur, `onglet couleur avec libelle: ${JSON.stringify(wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean))}`).toBeTruthy()

    await clickButtonByText(wrapper, 'Par indicateur')
    const tabCouleur2 = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur') && b.text().includes('Par indicateur'))
    expect(tabCouleur2).toBeTruthy()

    await clickButtonByText(wrapper, 'Valider')
    const saved = (wrapper.emitted('save')?.at(-1)?.[0] as any)
    expect(saved.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    wrapper.unmount()
  })

  it.each([
    ['Barres', 'bar', () => specBarres()] as const,
    ['Courbe', 'line', () => specCourbe()] as const,
  ])('%s: Retirer la variable -> source par defaut', async (_name, mark, makeSpec) => {
    const base = makeSpec()
    base.encodings.colour = cellNum
    const wrapper = mountChooser(base, mark)
    await clickTab(wrapper, 'Couleur')
    const retirer = wrapper.findAll('button').find((b) => b.text().trim().includes('Retirer'))
    expect(retirer, `boutons: ${JSON.stringify(wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean))}`).toBeTruthy()
    await retirer!.trigger('click')
    await clickButtonByText(wrapper, 'Valider')
    const saved = (wrapper.emitted('save')?.at(-1)?.[0] as any)
    expect(saved.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    wrapper.unmount()
  })

  it('Courbe: Couleur avec coordonnée = axe (annee), sans défaut -> sélection simple, Valider bloqué tant qu’incomplet puis enregistre', async () => {
    const base = specCourbe()
    const discoveryAnnee: DiscoveryResource[] = [
      ...discovery,
      {
        resource_id: 'pop_annee',
        label: 'Population par année',
        kind: 'indicator',
        source_ids: ['src'],
        cellule: {
          coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2019', label: '2019' }, { value: '2020', label: '2020' }] }],
          default_point: null,
        },
      } as any,
    ]
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: base, prereglages: [{ id: 'courbe', label: 'Courbe', mark: 'line', encodings: [] }], level: 'commune', discovery: discoveryAnnee, reference } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    await clickResource(wrapper, 'Population par année')

    // La coordonnée "annee" est l'axe de la courbe, mais en mode Couleur elle doit être choisissable (pas "Axe des courbes").
    expect(wrapper.text()).not.toContain('Axe des courbes')
    const btn2019 = wrapper.findAll('button').find((b) => b.text().trim() === '2019')
    const btn2020 = wrapper.findAll('button').find((b) => b.text().trim() === '2020')
    expect(btn2019, `boutons: ${JSON.stringify(wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean).slice(0, 60))}`).toBeTruthy()
    expect(btn2020).toBeTruthy()

    // Incomplet : Valider désactivé + raison, jamais un enregistrement silencieux.
    const valider = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!
    expect(valider.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('coordonnée')
    await valider.trigger('click')
    expect(wrapper.emitted('save') ?? []).toHaveLength(0)

    // Sélection simple (pas multi-séries) : cliquer 2019 puis 2020 ne coche que 2020.
    await btn2019!.trigger('click')
    expect(btn2019!.attributes('aria-pressed')).toBe('true')
    await btn2020!.trigger('click')
    expect(btn2020!.attributes('aria-pressed')).toBe('true')
    expect(btn2019!.attributes('aria-pressed')).toBe('false')
    expect(valider.attributes('disabled')).toBeUndefined()

    await valider.trigger('click')
    const saved = (wrapper.emitted('save')?.at(-1)?.[0] as any)
    expect(saved.encodings.colour).toEqual({ resource: 'pop_annee', coordinates: { annee: '2020' } })
    wrapper.unmount()
  })

  it('Barres: sélection Couleur incomplète (sans défaut) bloque Valider avec raison', async () => {
    const base = specBarres()
    const discoveryAnnee: DiscoveryResource[] = [
      ...discovery,
      {
        resource_id: 'pop_annee',
        label: 'Population par année',
        kind: 'indicator',
        source_ids: ['src'],
        cellule: {
          coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2019', label: '2019' }, { value: '2020', label: '2020' }] }],
          default_point: null,
        },
      } as any,
    ]
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: base, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery: discoveryAnnee, reference } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    await clickResource(wrapper, 'Population par année')

    const valider = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!
    expect(valider.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('coordonnée')
    await valider.trigger('click')
    expect(wrapper.emitted('save') ?? []).toHaveLength(0)

    const btn2020 = wrapper.findAll('button').find((b) => b.text().trim() === '2020')!
    await btn2020.trigger('click')
    expect(valider.attributes('disabled')).toBeUndefined()
    await valider.trigger('click')
    const saved = (wrapper.emitted('save')?.at(-1)?.[0] as any)
    expect(saved.encodings.colour).toEqual({ resource: 'pop_annee', coordinates: { annee: '2020' } })
    wrapper.unmount()
  })

  it('Barres: quitter Couleur remet le détail à zéro (un choix Couleur ne devient pas une barre)', async () => {
    const base = {
      ...specBarres(),
      encodings: { colour: { kind: 'source', par: 'territoire' } },
      bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
    } as any
    const wrapper = mountChooser(base, 'bar')
    await clickTab(wrapper, 'Couleur')
    await clickResource(wrapper, 'Population') // coords complètes (default_point), non confirmé
    await clickTab(wrapper, 'Barres')

    const valider = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!
    expect(valider.attributes('disabled')).toBeDefined()
    await valider.trigger('click')
    expect(wrapper.emitted('save') ?? []).toHaveLength(0)
    wrapper.unmount()
  })

  it('Barres: source par defaut (cellule) -> aucun bouton Retirer (onglet + panneau)', async () => {
    const wrapper = mountChooser(specBarres(), 'bar') // couleur = source/cellule (defaut)
    await clickTab(wrapper, 'Couleur')
    const retirer = wrapper.findAll('button').filter((b) => b.text().trim().includes('Retirer'))
    expect(retirer.map((b) => b.text().trim())).toEqual([])
    wrapper.unmount()
  })

  it('Barres: "Par territoire" (non defaut) -> Retirer visible et revient au defaut', async () => {
    const base = specBarres()
    base.encodings.colour = { kind: 'source', par: 'territoire' } as any
    const wrapper = mountChooser(base, 'bar')
    await clickTab(wrapper, 'Couleur')
    const retirer = wrapper.findAll('button').find((b) => b.text().trim().includes('Retirer'))
    expect(retirer, `boutons: ${JSON.stringify(wrapper.findAll('button').map((b) => b.text().trim()).filter(Boolean))}`).toBeTruthy()
    await retirer!.trigger('click')
    await clickButtonByText(wrapper, 'Valider')
    const saved = (wrapper.emitted('save')?.at(-1)?.[0] as any)
    expect(saved.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    wrapper.unmount()
  })

  it('Barres: Cellule couleur -> Retirer visible et revient au defaut', async () => {
    const base = specBarres()
    base.encodings.colour = cellNum
    const wrapper = mountChooser(base, 'bar')
    await clickTab(wrapper, 'Couleur')
    const retirer = wrapper.findAll('button').find((b) => b.text().trim().includes('Retirer'))
    expect(retirer).toBeTruthy()
    await retirer!.trigger('click')
    await clickButtonByText(wrapper, 'Valider')
    const saved = (wrapper.emitted('save')?.at(-1)?.[0] as any)
    expect(saved.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    wrapper.unmount()
  })

  it('Courbe: source par defaut (cellule) -> aucun bouton Retirer', async () => {
    const wrapper = mountChooser(specCourbe(), 'line')
    await clickTab(wrapper, 'Couleur')
    const retirer = wrapper.findAll('button').filter((b) => b.text().trim().includes('Retirer'))
    expect(retirer.map((b) => b.text().trim())).toEqual([])
    wrapper.unmount()
  })

  it('References Couleur (barres, EPCI-only): commune-only desactivees avec raison, Departement disponible', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const ref = [refCommune, refEpci, refDept]
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'epci' },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
      texts: {},
      bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'epci', id: 'E1' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
    } as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, error: null, spec, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'epci', discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    const btn = (attr: string) => wrapper.find(`[data-reference-attribute="${attr}"]`)
    for (const attr of ['classe-densite', 'littoral', 'epci']) {
      expect(btn(attr).exists(), attr).toBe(true)
      expect(btn(attr).attributes('disabled'), attr).toBeDefined()
      expect(btn(attr).attributes('title') ?? '', attr).toMatch(/Sans objet pour ces territoires/)
      expect(btn(attr).text(), attr).toMatch(/Sans objet/)
    }
    expect(btn('departement').exists()).toBe(true)
    expect(btn('departement').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('References Couleur (barres, commune): toutes disponibles', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const ref = [refCommune, refEpci, refDept]
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: specBarres(), prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    for (const attr of ['classe-densite', 'littoral', 'epci', 'departement']) {
      const el = wrapper.find(`[data-reference-attribute="${attr}"]`)
      expect(el.exists(), attr).toBe(true)
      expect(el.attributes('disabled'), attr).toBeUndefined()
    }
    wrapper.unmount()
  })

  it('References Couleur (barres, mix region+commune): attributs commune disponibles', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const refRegion = { territoire: 'R1', type: 'region', nom: 'Region 1' } as any
    const ref = [refCommune, refEpci, refDept, refRegion]
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
      texts: {},
      bars: { bars: [
        { segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'region', id: 'R1' } }] },
        { segments: [{ cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'C1' } }] },
      ], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
    } as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, error: null, spec, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    for (const attr of ['classe-densite', 'littoral', 'epci', 'departement']) {
      const el = wrapper.find(`[data-reference-attribute="${attr}"]`)
      expect(el.exists(), attr).toBe(true)
      expect(el.attributes('disabled'), attr).toBeUndefined()
    }
    wrapper.unmount()
  })

  it('References Couleur (barres, page region + binding cahier): niveaux cibles resolus comme le modele -> commune-only et departement desactives', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const refRegion = { territoire: 'R1', type: 'region', nom: 'Region 1' } as any
    const ref = [refCommune, refEpci, refDept, refRegion]
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
      texts: {},
      bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'cahier' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
    } as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, error: null, spec, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', territoire: refRegion, discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    // cible resolue = region (territoire du cahier), pas rows.level commune
    for (const attr of ['classe-densite', 'littoral', 'epci', 'departement']) {
      const el = wrapper.find(`[data-reference-attribute="${attr}"]`)
      expect(el.exists(), attr).toBe(true)
      expect(el.attributes('disabled'), attr).toBeDefined()
    }
    wrapper.unmount()
  })

  it('References Couleur (barres, page commune + binding cahier): toutes disponibles', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const ref = [refCommune, refEpci, refDept]
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
      texts: {},
      bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'cahier' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
    } as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, error: null, spec, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', territoire: refCommune, discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    for (const attr of ['classe-densite', 'littoral', 'epci', 'departement']) {
      const el = wrapper.find(`[data-reference-attribute="${attr}"]`)
      expect(el.exists(), attr).toBe(true)
      expect(el.attributes('disabled'), attr).toBeUndefined()
    }
    wrapper.unmount()
  })

  it('References Couleur (courbe, page region + binding cahier): desactivees (cible region)', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const refRegion = { territoire: 'R1', type: 'region', nom: 'Region 1' } as any
    const ref = [refCommune, refEpci, refDept, refRegion]
    const spec: CahierFigureSpec = {
      prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
      texts: {},
      courbe: { series: [{ cell: cellA, territory: { kind: 'cahier' } }], axe: 'annee', nameSource: 'cellule' },
    } as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, error: null, spec, prereglages: [{ id: 'courbe', label: 'Courbe', mark: 'line', encodings: [] }], level: 'commune', territoire: refRegion, discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    for (const attr of ['classe-densite', 'littoral', 'epci', 'departement']) {
      expect(wrapper.find(`[data-reference-attribute="${attr}"]`).attributes('disabled'), attr).toBeDefined()
    }
    wrapper.unmount()
  })

  it('References Couleur (barres, generateur region->EPCI): niveau membre = EPCI (commune-only grise, departement dispo)', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const refRegion = { territoire: 'R1', type: 'region', nom: 'Region 1' } as any
    const ref = [refCommune, refEpci, refDept, refRegion]
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
      texts: {},
      bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'generator', source: { kind: 'fixed', type: 'region', id: 'R1' }, level: 'epci' } as any }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
    } as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, error: null, spec, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', territoire: refRegion, discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    for (const attr of ['classe-densite', 'littoral', 'epci']) {
      expect(wrapper.find(`[data-reference-attribute="${attr}"]`).attributes('disabled'), attr).toBeDefined()
    }
    expect(wrapper.find('[data-reference-attribute="departement"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('References Couleur: selectionnee mais devenue indisponible -> reste pressed+disabled', async () => {
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs', littoral_code: 'NC' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const refRegion = { territoire: 'R1', type: 'region', nom: 'Region 1' } as any
    const ref = [refCommune, refEpci, refDept, refRegion]
    // Couleur = littoral (reference), mais cible = region (cahier) -> littoral indisponible
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'reference', attribute: 'littoral' } as any },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
      texts: {},
      bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'cahier' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' },
    } as any
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, error: null, spec, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', territoire: refRegion, discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    const littoral = wrapper.find('[data-reference-attribute="littoral"]')
    expect(littoral.exists()).toBe(true)
    expect(littoral.attributes('disabled')).toBeDefined()
    expect(littoral.attributes('aria-pressed')).toBe('true')
    wrapper.unmount()
  })

  it('References Couleur (barres): attribut non porte par la reference -> masque (pas grise)', async () => {
    // pas de littoral_code dans la reference -> attribut cache (comportement historique)
    const refCommune = { territoire: 'C1', type: 'commune', nom: 'Commune 1', departement: 'D1', epci: 'E1', region: 'R1', classe_densite_code: '2', classe_densite_libelle_public: 'Bourgs' } as any
    const refEpci = { territoire: 'E1', type: 'epci', nom: 'EPCI 1', departement: 'D1', region: 'R1' } as any
    const refDept = { territoire: 'D1', type: 'departement', nom: 'Dept 1', region: 'R1' } as any
    const ref = [refCommune, refEpci, refDept]
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: specBarres(), prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery, reference: ref } as any,
      global: { stubs: { teleport: true } },
    })
    await clickTab(wrapper, 'Couleur')
    expect(wrapper.find('[data-reference-attribute="littoral"]').exists()).toBe(false)
    expect(wrapper.find('[data-reference-attribute="classe-densite"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
