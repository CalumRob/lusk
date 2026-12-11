/**
 * Le Bloc Figure rendu dans l'Atelier (#1272, #1306) : titre et sous-titre
 * éditables en place et alignables, titres d'axes et libellé de légende
 * éditables en place, ligne de Sources, commandes dans le coin du tracé.
 * Les territoires dépourvus de valeur ne sont jamais tracés à zéro et leur
 * compte n'est plus affiché ; « non tracés » reste une affaire de grammaire.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

const xCell = {
  resource: 'aedar_territorial_aggregate',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' },
}
const yCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'aedar_territorial_aggregate',
    label: 'Accès aux équipements',
    unit: '',
    cellule: {
      coordinates: [
        { name: 'typequ', values: [{ value: 'D265', label: 'Médecin généraliste' }] },
        { name: 'horizon', values: [{ value: '15', label: '15 min', unit: 'minutes' }] },
        { name: 'mode', values: [{ value: 'bike_lts2', label: 'Vélo LTS2' }] },
        { name: 'statistic', values: [{ value: 'share', label: 'Part' }] },
      ],
    },
  },
  {
    resource_id: 'structure_age',
    label: 'Structure par âge',
    unit: '%',
    cellule: {
      coordinates: [
        { name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: '%' }] },
        { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] },
      ],
    },
  },
]

const bpe = { sourceId: 'bpe', name: 'BPE — INSEE', version: '2026' }
const insee = { sourceId: 'insee-rp', name: 'INSEE — Recensement', version: '2023' }

function cohort(
  cell: typeof xCell | typeof yCell,
  rows: Array<[string, number | null, 'measured' | 'suppressed' | 'not_available']>,
  source: typeof bpe,
): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|commune`,
    cell,
    level: 'commune',
    availability: { status: 'available' },
    values: rows.map(([territory, value, status]) => ({
      territory,
      type: 'commune',
      nom: territory,
      value,
      status,
      sources: [source],
    })),
  }
}

const cohorts: AdmittedCohort[] = [
  cohort(xCell, [['22001', 12, 'measured'], ['22002', 21, 'measured'], ['29001', null, 'suppressed']], bpe),
  cohort(yCell, [['22001', 0.051, 'measured'], ['22002', 0.062, 'measured'], ['29001', 0.044, 'measured'], ['29002', null, 'not_available']], insee),
]

function spec(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: xCell, y: yCell },
    display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
    texts: {},
    ...overrides,
  }
}

function monte(
  figure: CahierFigureSpec = spec(),
  uid = 'figure-test',
  extra: Record<string, unknown> = {},
) {
  return mount(CahierFigure, {
    props: {
      figure,
      uid,
      reference: atelierReferenceFixture,
      cohorts,
      discovery,
      editable: true,
      ...extra,
    },
  })
}

const figureSource = () => readFileSync(
  resolve(process.cwd(), 'src', 'cahier', 'figure', 'CahierFigure.vue'),
  'utf8',
)

describe('Bloc Figure — parties communes', () => {
  it('montre le titre engendré, les axes avec unité, la légende et la ligne de Sources', () => {
    const wrapper = monte()
    expect(wrapper.get('.cahier-figure__titre-texte').text()).toContain('Structure par âge · 65 à 79 ans · Femmes selon')
    const yTitle = wrapper.get('.cahier-figure-axis-title--y')
    expect(yTitle.findAll('.cahier-figure-axis-title__line').map((line) => line.text()).join(' '))
      .toContain('65 à 79 ans · Femmes (%)')
    expect(wrapper.get('.cahier-figure-legend').text()).toBe('Communes')
    expect(wrapper.get('.cahier-figure__sources').text()).toContain('BPE — INSEE 2026')
    expect(wrapper.get('.cahier-figure__sources').text()).toContain('INSEE — Recensement 2023')
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    wrapper.unmount()
  })

  it('ne trace pas un territoire sans valeur et n’affiche plus le compte « non tracés »', () => {
    const wrapper = monte()
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    expect(wrapper.find('.cahier-figure__nontracees').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('non tracé')
    wrapper.unmount()
  })

  it('masque chaque partie commune quand le Cahier le dit', () => {
    const wrapper = monte(spec({ display: { title: false, subtitle: false, axisTitles: false, legend: false, sources: false } }))
    expect(wrapper.find('.cahier-figure__titre-texte').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure__sous-titre').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-axis-title').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-legend').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure__sources').exists()).toBe(false)
    wrapper.unmount()
  })

  it('édite le titre et le réinitialise en le vidant', async () => {
    const wrapper = monte()
    await wrapper.get('.cahier-figure__titres .atelier-editable__bouton').trigger('click')
    await wrapper.get('.cahier-figure__titres input').setValue('Mon titre')
    await wrapper.get('.cahier-figure__titres input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![0]![0]).toMatchObject({ texts: { title: 'Mon titre' } })

    await wrapper.get('.cahier-figure__titres .atelier-editable__bouton').trigger('click')
    await wrapper.get('.cahier-figure__titres input').setValue('')
    await wrapper.get('.cahier-figure__titres input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![1]![0]).toMatchObject({ texts: {} })
    wrapper.unmount()
  })

  it('ajoute et édite un sous-titre en place, masqué par défaut', async () => {
    const cache = monte()
    expect(cache.find('.cahier-figure__sous-titre').exists()).toBe(false)
    cache.unmount()

    const wrapper = monte(spec({
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
      texts: { subtitle: 'Une précision' },
    }))
    expect(wrapper.get('.cahier-figure__sous-titre').text()).toContain('Une précision')

    await wrapper.get('.cahier-figure__sous-titre .atelier-editable__bouton').trigger('click')
    await wrapper.get('.cahier-figure__sous-titre input').setValue('Une autre précision')
    await wrapper.get('.cahier-figure__sous-titre input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![0]![0]).toMatchObject({ texts: { subtitle: 'Une autre précision' } })
    wrapper.unmount()
  })

  it('propose d’écrire un sous-titre quand il est affiché mais vide', () => {
    const wrapper = monte(spec({
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
    }))
    expect(wrapper.get('.cahier-figure__sous-titre').text()).toContain('Ajouter un sous-titre')
    wrapper.unmount()
  })

  it('aligne le titre et le sous-titre à gauche ou au centre', () => {
    const aligned = monte(spec({
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
      texts: { subtitle: 'Une précision' },
      alignments: { title: 'centre', subtitle: 'gauche' },
    }))
    expect(aligned.get('.cahier-figure__titre-texte').classes()).toContain('is-centre')
    expect(aligned.get('.cahier-figure__sous-titre').classes()).toContain('is-gauche')
    aligned.unmount()
  })

  it('édite les titres d’axes en place et les réinitialise en les vidant', async () => {
    const wrapper = monte()
    const xTitre = () => wrapper.get('.cahier-figure__axe-titre-x')

    await xTitre().get('.atelier-editable__bouton').trigger('click')
    expect((xTitre().get('input').element as HTMLInputElement).value).toContain('Accès aux équipements')
    await xTitre().get('input').setValue('Part des adresses')
    await xTitre().get('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![0]![0]).toMatchObject({ texts: { x: 'Part des adresses' } })

    await xTitre().get('.atelier-editable__bouton').trigger('click')
    await xTitre().get('input').setValue('')
    await xTitre().get('input').trigger('keydown', { key: 'Enter' })
    const resetX = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(resetX.texts.x).toBeUndefined()

    const yTitre = () => wrapper.get('.cahier-figure-axis-title--y')
    await yTitre().get('.atelier-editable__bouton').trigger('click')
    await yTitre().get('input').setValue('Âge des femmes')
    await yTitre().get('input').trigger('keydown', { key: 'Enter' })
    const updateY = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(updateY.texts.y).toBe('Âge des femmes')

    await yTitre().get('.atelier-editable__bouton').trigger('click')
    await yTitre().get('input').setValue('')
    await yTitre().get('input').trigger('keydown', { key: 'Enter' })
    const resetY = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(resetY.texts.y).toBeUndefined()
    wrapper.unmount()
  })

  it('édite le libellé de la légende en place et le réinitialise', async () => {
    const wrapper = monte()
    const legende = () => wrapper.get('.cahier-figure-legend')

    await legende().get('.atelier-editable__bouton').trigger('click')
    expect((legende().get('input').element as HTMLInputElement).value).toBe('Communes')
    await legende().get('input').setValue('Communes littorales')
    await legende().get('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![0]![0]).toMatchObject({ texts: { legend: 'Communes littorales' } })

    await legende().get('.atelier-editable__bouton').trigger('click')
    await legende().get('input').setValue('')
    await legende().get('input').trigger('keydown', { key: 'Enter' })
    const reset = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(reset.texts.legend).toBeUndefined()
    wrapper.unmount()
  })

  it('offre « Rétablir » pendant l’édition d’un titre d’axe modifié', async () => {
    const wrapper = monte(spec({ texts: { x: 'Mon axe' } }))
    const xTitre = () => wrapper.get('.cahier-figure__axe-titre-x')

    await xTitre().get('.atelier-editable__bouton').trigger('click')
    const retablir = xTitre().get('.atelier-editable__retablir')
    expect(retablir.text()).toBe('Rétablir')
    await retablir.trigger('click')

    const update = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(update.texts.x).toBeUndefined()
    expect(xTitre().find('input').exists()).toBe(false)
    wrapper.unmount()
  })

  it('n’offre « Rétablir » que sur un texte modifié', async () => {
    const wrapper = monte()
    await wrapper.get('.cahier-figure__axe-titre-x .atelier-editable__bouton').trigger('click')
    expect(wrapper.find('.atelier-editable__retablir').exists()).toBe(false)
    wrapper.unmount()
  })

  it('rétablit aussi le libellé de la légende', async () => {
    const wrapper = monte(spec({ texts: { legend: 'Communes littorales' } }))
    const legende = () => wrapper.get('.cahier-figure-legend')

    await legende().get('.atelier-editable__bouton').trigger('click')
    await legende().get('.atelier-editable__retablir').trigger('click')
    const update = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(update.texts.legend).toBeUndefined()
    wrapper.unmount()
  })

  it('nomme l’éditeur de légende autrement que la légende elle-même', async () => {
    const wrapper = monte()
    expect(wrapper.get('.cahier-figure-legend').attributes('aria-label')).toBe('Légende')
    await wrapper.get('.cahier-figure-legend .atelier-editable__bouton').trigger('click')
    expect(wrapper.get('.cahier-figure-legend input').attributes('aria-label')).toBe('Libellé de la légende')
    wrapper.unmount()
  })

  it('laisse les titres d’axes se replier, jamais se tronquer', () => {
    const source = figureSource()
    expect(source).toMatch(/\.cahier-figure-axis-title\)\s*\{\s*white-space:\s*normal/su)
    expect(source).toMatch(/\.cahier-figure__axe-titre-x\s*\{[^}]*white-space:\s*normal/su)
    expect(source).toContain('overflow-wrap: anywhere')
    expect(source).not.toContain('text-overflow: ellipsis')
  })

  it('donne des identifiants DOM uniques à deux Figures de la même page', () => {
    const a = monte(spec(), 'figure-a')
    const b = monte(spec(), 'figure-b')

    expect(a.get('.cahier-scatter-scroll').attributes('id')).toBe('figure-a-nuage')
    expect(b.get('.cahier-scatter-scroll').attributes('id')).toBe('figure-b-nuage')
    a.unmount()
    b.unmount()
  })

  it('place le zoom dans le coin supérieur droit du tracé (les réglages vivent dans la boîte à outils)', () => {
    const wrapper = monte()
    const tools = wrapper.get('.cahier-scatter-plot .cahier-scatter-tools')
    expect(tools.attributes('aria-label')).toBe('Commandes de la figure')
    expect(tools.find('.cahier-figure__reglages-bouton').exists()).toBe(false)
    expect(tools.findAll('button[aria-label]').map((button) => button.attributes('aria-label'))).toEqual([
      'Dézoomer', 'Zoomer', 'Réinitialiser le zoom',
    ])
    wrapper.unmount()
  })

  it('nomme le groupe de commandes pour la Figure entière', () => {
    const wrapper = monte()
    const tools = wrapper.get('.cahier-scatter-tools')
    expect(tools.find('.cahier-figure__reglages-bouton').exists()).toBe(false)
    expect(tools.attributes('aria-label')).toBe('Commandes de la figure')
    wrapper.unmount()
  })

  it('laisse le champ du titre d’axe Y cliquable pendant l’édition', async () => {
    const wrapper = monte(spec({ texts: { y: 'Mon axe' } }))
    const yTitre = () => wrapper.get('.cahier-figure-axis-title--y')
    await yTitre().get('.atelier-editable__bouton').trigger('click')
    const champ = yTitre().get('input')
    await champ.trigger('click')
    expect(yTitre().find('input').exists()).toBe(true)

    const source = figureSource()
    expect(source).toMatch(/\.cahier-figure-axis-title--y \.atelier-editable__input\)\s*\{[^}]*pointer-events:\s*auto/su)
    wrapper.unmount()
  })

  it('efface les commandes tant que la Figure n’est pas survolée, et les garde au clavier et au toucher', () => {
    const source = figureSource()
    expect(source).toMatch(/\.cahier-figure :deep\(\.cahier-scatter-tools\)\s*\{[^}]*opacity:\s*0[^}]*ease-out/su)
    expect(source).toMatch(/\.cahier-figure:hover :deep\(\.cahier-scatter-tools\)[^{]*\{[^}]*opacity:\s*1/su)
    expect(source).toMatch(/\.cahier-figure:focus-within :deep\(\.cahier-scatter-tools\)[^{]*\{[^}]*opacity:\s*1/su)
    expect(source).toMatch(/@media \(hover: none\)[\s\S]*?\.cahier-scatter-tools[^}]*opacity:\s*1/su)
    expect(source).toMatch(/\.cahier-figure__alignement-bouton\s*\{[^}]*padding:\s*var\(--space-1\)\s+var\(--space-2\)/su)
  })

  it('montre l’erreur de lecture à la place du message de vide', () => {
    const wrapper = monte(spec(), 'figure-test', {
      cohorts: [],
      loading: false,
      erreur: 'Les valeurs publiées sont indisponibles : les figures ne peuvent pas être tracées.',
    })
    const etat = wrapper.get('.cahier-scatter-empty')
    expect(etat.text()).toBe('Les valeurs publiées sont indisponibles : les figures ne peuvent pas être tracées.')
    expect(etat.attributes('role')).toBe('alert')
    expect(wrapper.text()).not.toContain('Aucun territoire ne porte les deux valeurs')
    wrapper.unmount()
  })

  it('montre un chargement tant que les lectures ne sont pas retombées', () => {
    const chargement = monte(spec(), 'figure-test', { cohorts: [], loading: true })
    expect(chargement.get('.cahier-scatter-empty').text()).toBe('Chargement des valeurs…')
    expect(chargement.get('.cahier-figure__sources').text()).toContain('Chargement des sources')
    expect(chargement.text()).not.toContain('Aucun territoire ne porte les deux valeurs')
    expect(chargement.text()).not.toContain('Aucune source pour cette figure')
    chargement.unmount()

    const vide = monte(spec(), 'figure-test', { cohorts: [], loading: false })
    expect(vide.get('.cahier-scatter-empty').text()).toBe('Aucun territoire ne porte les deux valeurs.')
    expect(vide.get('.cahier-figure__sources').text()).toContain('Aucune source pour cette figure.')
    vide.unmount()
  })

  it('nomme la commande de retrait et émet le Bloc à retirer', async () => {
    const wrapper = monte()
    const retirer = wrapper.get('button[aria-label="Retirer la figure"]')
    await retirer.trigger('click')
    expect(wrapper.emitted('remove')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('infobulle du Nuage — rangées X/Y compactes et valeur de Couleur (#1391 retour)', () => {
  async function infobulle(figure: CahierFigureSpec, extra: Record<string, unknown> = {}) {
    const wrapper = monte(figure, 'figure-infobulle', extra)
    await wrapper.get('svg.cahier-scatter-svg').trigger('focus')
    return wrapper
  }
  const lignes = (wrapper: ReturnType<typeof monte>) =>
    wrapper.get('[role="tooltip"]').findAll('.cahier-figure-tooltip-row')
  const libelles = (wrapper: ReturnType<typeof monte>) =>
    lignes(wrapper).map((row) => row.get('.cahier-figure-tooltip-label').text())

  it('sans encodage Couleur : deux rangées X et Y seulement, libellés courts', async () => {
    const wrapper = await infobulle(spec())
    expect(libelles(wrapper)).toEqual(['X', 'Y'])
    expect(wrapper.get('[role="tooltip"]').text()).not.toContain('Valeur absente')
    wrapper.unmount()
  })

  it('Couleur numérique : troisième rangée, glyphe à la couleur du point, valeur formatée avec unité', async () => {
    const wrapper = await infobulle(spec({ encodings: { x: xCell, y: yCell, colour: yCell } }))
    const rows = lignes(wrapper)
    expect(libelles(wrapper)).toEqual(['X', 'Y', ''])
    const troisieme = rows[2]!
    // Valeur de couleur formatée comme les axes, avec son unité.
    expect(troisieme.find('dd').text()).toContain('%')
    // Le glyphe porte la couleur réelle du premier point tracé.
    const fillPoint = wrapper.findAll('.cahier-scatter-points circle')[0]!.attributes('fill')
    expect(fillPoint).toBeTruthy()
    const glyphe = troisieme.get('.cahier-figure-tooltip-marker')
    expect(glyphe.attributes('style')).toContain(fillPoint!)
    wrapper.unmount()
  })

  it('Couleur par référence : la troisième rangée dit la catégorie résolue du point', async () => {
    const referenceRef = [
      { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé' },
      { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville' },
      { territoire: '29001', type: 'commune', nom: 'Commune C', epci: null, departement: '29', classe_densite_code: '5', classe_densite_libelle_public: 'Bourgs ruraux' },
      { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22' },
    ] as any
    const wrapper = await infobulle(
      spec({ encodings: { x: xCell, y: yCell, colour: { kind: 'reference', attribute: 'classe-densite' } } }),
      { reference: referenceRef },
    )
    const rows = lignes(wrapper)
    expect(rows).toHaveLength(3)
    expect(rows[2]!.find('dd').text()).toBe('Rural dispersé')
    const fillPoint = wrapper.findAll('.cahier-scatter-points circle')[0]!.attributes('fill')
    expect(rows[2]!.get('.cahier-figure-tooltip-marker').attributes('style')).toContain(fillPoint!)
    wrapper.unmount()
  })

  it('valeur de Couleur absente pour le point : absence honnête, glyphe non rempli', async () => {
    const couleurCell = { resource: 'chomage', coordinates: {} }
    const cohortsCouleur: AdmittedCohort[] = [
      ...cohorts,
      {
        key: `${cellKey(couleurCell)}|commune`, cell: couleurCell, level: 'commune',
        availability: { status: 'available' },
        values: [{ territory: '22002', type: 'commune', nom: 'Commune B', value: 9, status: 'measured', sources: [insee] }],
      } as AdmittedCohort,
    ]
    const discoveryCouleur = [
      ...discovery,
      { resource_id: 'chomage', label: 'Chômage', unit: '%', sources: [], shapes: [], target_kinds: [], fields: [], intents: [], direction: 'none', allowed_levels: ['commune'], theme_id: '', indicator_id: 'chomage' },
    ] as any
    const wrapper = await infobulle(
      spec({ encodings: { x: xCell, y: yCell, colour: couleurCell } }),
      { cohorts: cohortsCouleur, discovery: discoveryCouleur },
    )
    const rows = lignes(wrapper)
    expect(rows).toHaveLength(3)
    expect(rows[2]!.find('dd').text()).toBe('Valeur absente.')
    expect(rows[2]!.get('.cahier-figure-tooltip-marker').classes())
      .toContain('cahier-figure-tooltip-marker--slash')
    wrapper.unmount()
  })
})
