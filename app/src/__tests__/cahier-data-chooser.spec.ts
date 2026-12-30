import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { THEMES_CANONIQUES } from '@/payload/types'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { commettreFigure } from '@/cahier/figure/operations'
import { ajouterBarre, assurerIdsBarres, barresVides, segmentDe } from '@/cahier/figure/barres/brouillon'

beforeEach(() => {
  // DataChooser uses window.matchMedia for phone layout.
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

const discovery = [
  {
    resource_id: 'densite',
    theme_id: 'demographie',
    label: 'Densit? de population',
    unit: 'hab/km?',
    allowed_levels: ['commune', 'epci'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'structure_age',
    theme_id: 'demographie',
    label: 'Structure par ?ge',
    unit: '%',
    allowed_levels: ['commune'],
    cellule: {
      coordinates: [
        { name: 'detail', label: 'Tranche', values: [{ value: '0-14', label: '0 ? 14 ans' }, { value: '65-79', label: '65 ? 79 ans' }] },
        { name: 'sex', values: [{ value: 'F', label: 'Femmes' }, { value: 'M', label: 'Hommes' }] },
      ],
      default_point: { detail: '65-79', sex: 'F' },
    },
  },
  {
    resource_id: 'aedar_territorial_aggregates',
    theme_id: '',
    label: 'AEDAR territorial aggregates',
    unit: '?quipements',
    allowed_levels: ['commune'],
    cellule: {
      coordinates: [
        { name: 'typequ', values: [{ value: 'BOULANGERIE', label: 'Boulangerie' }, { value: 'PHARMACIE', label: 'Pharmacie' }] },
        { name: 'statistic', values: [{ value: 'count', label: 'Nombre' }] },
      ],
      default_point: { typequ: 'BOULANGERIE', statistic: 'count' },
    },
  },
  {
    resource_id: 'sans_theme',
    theme_id: null,
    label: 'Indicateur hors th?me',
    unit: 'nb',
    allowed_levels: ['commune'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'epci_only',
    theme_id: 'economie',
    label: 'Indicateur EPCI',
    unit: '%',
    allowed_levels: ['epci'],
    cellule: { coordinates: [], default_point: {} },
  },
] as any

function mountChooser(props: Record<string, unknown> = {}) {
  return mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      spec: null,
      targetEncoding: 'x',
      prereglages: FIGURE_PREREGLAGES,
      ...props,
    },
  })
}

describe('DataChooser (#1327)', () => {
  it('Valider est desactive tant qu un encodage requis manque, avec la raison ; active une fois rempli', async () => {
    const w = mountChooser()
    const validate = w.findAll('button').find((b) => b.text() === 'Valider')!
    expect(validate.attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('Choisissez X')

    // pick a scalar indicator (no details) for X -> auto-moves to Y
    const densite = w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densit? de population'))!
    await densite.trigger('click')
    // now on Y, still missing
    expect(w.text()).toContain('Choisissez Y')
    expect(w.findAll('button').find((b) => b.text() === 'Valider')!.attributes('disabled')).toBeDefined()

    // pick densite for Y too
    const densiteY = w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densit? de population'))!
    await densiteY.trigger('click')
    expect(w.findAll('button').find((b) => b.text() === 'Valider')!.attributes('disabled')).toBeUndefined()
    expect(w.text()).not.toContain('Choisissez')
  })

  it('un indicateur sans details passe a l encodage requis suivant ; avec details reste et montre Suivant : Y', async () => {
    const w = mountChooser()
    // choose indicator with details (resource name mapped by app; detail value shown as matched detail)
    const items = w.findAll('.choix-donnees__item')
    const aedar = items.find((b) => b.text().includes('quipements') || b.text().toLowerCase().includes('boulangerie') || b.text().includes('Acc'))
    expect(aedar, 'aedar item').toBeTruthy()
    await aedar!.trigger('click')
    // stays on details (shows detail values) and shows Suivant: Y
    expect(w.text()).toContain('Boulangerie')
    expect(w.text()).toContain('Suivant : Y')
    // did not jump to Y encoding selection state (Y still empty)
    const encButtons = w.findAll('[data-onglet]')
    const xBtn = encButtons.find((b) => b.text().includes('X'))!
    expect(xBtn.classes()).toContain('choix-donnees__section-entete--actif')
  })

  it('le Valider du pied applique les details en attente', async () => {
    const w = mountChooser()
    // select X = densite (no details) -> moves to Y
    await w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densit? de population'))!.trigger('click')
    // on Y pick indicator with details
    const aedar = w.findAll('.choix-donnees__item').find((b) => b.text().toLowerCase().includes('quipements') || b.text().toLowerCase().includes('boulangerie'))
    expect(aedar, 'aedar item').toBeTruthy()
    await aedar!.trigger('click')
    // change a detail value (pick Pharmacie) but do not click Suivant
    const pharmacie = w.findAll('.choix-donnees__valeur').find((b) => b.text().includes('Pharmacie'))
    expect(pharmacie, 'Pharmacie value button').toBeTruthy()
    await pharmacie!.trigger('click')
    // footer Valider should apply pending details and emit
    const valider = w.findAll('button').find((b) => b.text() === 'Valider')!
    expect(valider.attributes('disabled')).toBeUndefined()
    await valider.trigger('click')
    const saves = w.emitted('save') as [CahierFigureSpec][]
    expect(saves).toBeTruthy()
    const spec = saves[0][0]
    expect(spec.encodings.y?.resource).toBe('aedar_territorial_aggregates')
    expect(spec.encodings.y?.coordinates.typequ).toBe('PHARMACIE')
  })

  it('Annuler n emet rien qui modifie le document', async () => {
    const w = mountChooser()
    await w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densit? de population'))!.trigger('click')
    await w.findAll('button').find((b) => b.text() === 'Annuler')!.trigger('click')
    expect(w.emitted('save')).toBeFalsy()
    expect(w.emitted('cancel')).toBeTruthy()
  })

  it('navigation : Themes en ordre canonique, alphabetique dedans, Autres en dernier, filtre niveau, liste visible avant saisie', () => {
    const w = mountChooser()
    const groups = w.findAll('.choix-donnees__theme').map((g) => g.text())
    // canonical themes that are present: demographie comes before others per THEMES_CANONIQUES
    const demIdx = groups.findIndex((g) => g.includes('mographie'))
    const autresIdx = groups.indexOf('Autres')
    expect(demIdx).toBeGreaterThanOrEqual(0)
    expect(autresIdx).toBeGreaterThan(demIdx)
    // 'Autres' is last
    expect(autresIdx).toBe(groups.length - 1)
    // canonical order respected (demographie is in THEMES_CANONIQUES)
    expect(THEMES_CANONIQUES.indexOf('demographie' as any)).toBeGreaterThanOrEqual(0)
    // alphabetical inside demographie: Densit? before Structure
    const labels = w.findAll('.choix-donnees__item-label').map((n) => n.text())
    expect(labels.indexOf('Densit? de population')).toBeLessThan(labels.indexOf('Structure par ?ge'))
    // level filter hides epci-only
    expect(w.text()).not.toContain('Indicateur EPCI')
    // list visible before typing (search empty)
    expect(w.find('.choix-donnees__liste').exists()).toBe(true)
    expect(labels.length).toBeGreaterThan(0)
  })

  it('la recherche trouve une valeur de detail (boulangerie) et la preselectionne', async () => {
    const w = mountChooser()
    const input = w.find('input[type="search"]')
    await input.setValue('boulangerie')
    const items = w.findAll('.choix-donnees__item')
    expect(items.some((b) => b.text().toLowerCase().includes('boulangerie') || b.text().toLowerCase().includes('quipements'))).toBe(true)
    // shows matched detail
    expect(w.text().toLowerCase()).toContain('boulangerie')
    // choose it
    await items.find((b) => b.text().toLowerCase().includes('boulangerie') || b.text().toLowerCase().includes('quipements'))!.trigger('click')
    // preselected detail value is Boulangerie
    const selected = w.findAll('.choix-donnees__valeur').find((b) => b.attributes('aria-pressed') === 'true')
    expect(selected?.text().toLowerCase()).toContain('boulangerie')
  })

  it('changer le niveau supprime les encodages non autorises au nouveau niveau', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: {
        x: { resource: 'epci_only', coordinates: {} },
        y: { resource: 'densite', coordinates: {} },
      },
      display: { },
      texts: {},
    }
    // mount at commune (epci_only is not allowed at commune, so it will be invalid) - use epci level to start valid
    const w = mountChooser({ spec: { ...spec, rows: { kind: 'level', level: 'epci' } }, level: 'epci' })
    // switch to commune (le niveau vit dans le tiroir Type, #1663 revue)
    await w.find('[data-onglet="type"]').trigger('click')
    const select = w.find('select')
    await select.setValue('commune')
    // epci_only not allowed at commune => dropped, densite is allowed => kept
    const saveBtn = w.findAll('button').find((b) => b.text() === 'Valider')!
    // x was dropped so should be invalid
    expect(saveBtn.attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('Choisissez X')
  })

  it('les encodages requis/optionnels viennent du Prereglage, pas d une liste litterale', async () => {
    const customPrereglage = { id: 'custom', label: 'Perso', description: 'desc', mark: 'point' as const, encodings: ['y'] as const }
    const w = mountChooser({ prereglages: [customPrereglage], targetEncoding: 'y' })
    // only Y required
    expect(w.text()).toContain('Choisissez Y')
    // fill Y
    await w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densit? de population'))!.trigger('click')
    // can validate with only Y filled (x not required)
    const validate = w.findAll('button').find((b) => b.text() === 'Valider')!
    expect(validate.attributes('disabled')).toBeUndefined()
  })

  it('« × Retirer » seulement sur les encodages optionnels du Prereglage (#1336)', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: {
        x: { resource: 'densite', coordinates: {} },
        y: { resource: 'densite', coordinates: {} },
        colour: { resource: 'densite', coordinates: {} },
      },
      display: { },
      texts: {},
    }
    const parEncodage = (w: ReturnType<typeof mountChooser>, nom: string) =>
      w.findAll('.choix-donnees__section').find((cell) => cell.find('.choix-donnees__section-nom').text().startsWith(nom))!

    const w = mountChooser({ spec, targetEncoding: 'x' })
    // nuage : X et Y requis (jamais retirables), Taille et Couleur optionnels.
    expect(parEncodage(w, 'X').find('.choix-donnees__section-retirer').exists()).toBe(false)
    expect(parEncodage(w, 'Y').find('.choix-donnees__section-retirer').exists()).toBe(false)
    expect(parEncodage(w, 'Taille').find('.choix-donnees__section-retirer').exists()).toBe(false) // pas de valeur
    expect(parEncodage(w, 'Couleur').find('.choix-donnees__section-retirer').exists()).toBe(true)

    // Le même document avec un Prereglage qui ne requiert que Y : X devient optionnel.
    const customPrereglage = { id: 'custom', label: 'Perso', description: 'desc', mark: 'point' as const, encodings: ['y'] as const }
    const w2 = mountChooser({ spec: { ...spec, prereglage: 'custom' }, prereglages: [customPrereglage], targetEncoding: 'x' })
    expect(parEncodage(w2, 'X').find('.choix-donnees__section-retirer').exists()).toBe(true)
    expect(parEncodage(w2, 'Y').find('.choix-donnees__section-retirer').exists()).toBe(false)
  })

  it('re-valider un Nuage avec repères via le dialogue les conserve après commit cohérence (#1536)', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: {
        x: { resource: 'densite', coordinates: {} },
        y: { resource: 'densite', coordinates: {} },
      },
      reperes: { y: { value: 10, axis: 'y', label: 'seuil' } },
      display: { },
      texts: {},
    }
    const w = mountChooser({ spec, targetEncoding: 'x' })
    await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const saved = (w.emitted('save') as [CahierFigureSpec][])?.[0]?.[0]
    expect(saved).toBeTruthy()
    // Le dialogue émet un spec sans reperes ; l'éditeur commet via commettreFigure,
    // qui doit restaurer les repères des axes inchangés (règle 2 #1536).
    const commis = commettreFigure(spec, saved!)
    expect(commis.reperes).toEqual(spec.reperes)
  })
  describe('« Suivant » pour tous les encodages (ordre déclaré du Prereglage)', () => {
    const specXrempli: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'densite', coordinates: {} } },
      display: { },
      texts: {},
    }
    const suivant = (w: ReturnType<typeof mountChooser>) => w.findAll('button').find((b) => b.text().startsWith('Suivant'))
    const encBouton = (w: ReturnType<typeof mountChooser>, nom: string) =>
      w.findAll('[data-onglet]').find((b) => b.find('.choix-donnees__section-nom').text().startsWith(nom))!
    async function choisirAedar(w: ReturnType<typeof mountChooser>) {
      const item = w.findAll('.choix-donnees__item').find((b) => b.text().toLowerCase().includes('quipements') || b.text().toLowerCase().includes('boulangerie'))
      expect(item, 'aedar item').toBeTruthy()
      await item!.trigger('click')
    }
    async function choisirPharmacie(w: ReturnType<typeof mountChooser>) {
      const pharmacie = w.findAll('.choix-donnees__valeur').find((b) => b.text().includes('Pharmacie'))
      expect(pharmacie, 'Pharmacie').toBeTruthy()
      await pharmacie!.trigger('click')
    }

    it('Y avec details offre « Suivant : Taille » et applique les details de Y', async () => {
      const w = mountChooser({ spec: specXrempli, targetEncoding: 'y' })
      await choisirAedar(w)
      await choisirPharmacie(w)
      expect(suivant(w)?.text()).toBe('Suivant : Taille')
      await suivant(w)!.trigger('click')
      // Les details de Y sont entrés dans le brouillon : Valider les porte.
      const valider = w.findAll('button').find((b) => b.text() === 'Valider')!
      expect(valider.attributes('disabled')).toBeUndefined()
      await valider.trigger('click')
      const saved = (w.emitted('save') as [CahierFigureSpec][])[0]![0]
      expect(saved.encodings.y?.resource).toBe('aedar_territorial_aggregates')
      expect(saved.encodings.y?.coordinates.typequ).toBe('PHARMACIE')
    })

    it('un clic dans la bande garde les choix en cours', async () => {
      const w = mountChooser({ spec: specXrempli, targetEncoding: 'y' })
      await choisirAedar(w)
      await choisirPharmacie(w)
      await encBouton(w, 'Couleur').trigger('click')
      await encBouton(w, 'Y').trigger('click')
      const pressed = w.findAll('.choix-donnees__valeur').find((b) => b.attributes('aria-pressed') === 'true')
      expect(pressed?.text()).toContain('Pharmacie')
    })

    it('le dernier encodage n offre pas « Suivant », seulement Valider', async () => {
      const spec: CahierFigureSpec = {
        ...specXrempli,
        encodings: {
          x: { resource: 'densite', coordinates: {} },
          y: { resource: 'densite', coordinates: {} },
          size: { resource: 'densite', coordinates: {} },
          colour: { resource: 'densite', coordinates: {} },
        },
      }
      const w = mountChooser({ spec, targetEncoding: 'colour' })
      expect(suivant(w)).toBeUndefined()
      expect(w.findAll('button').some((b) => b.text() === 'Valider')).toBe(true)
    })

    it('un indicateur sans details montre aussi « Suivant : Taille »', async () => {
      const w = mountChooser({ spec: specXrempli, targetEncoding: 'y' })
      await w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densit? de population'))!.trigger('click')
      expect(suivant(w)?.text()).toBe('Suivant : Taille')
    })

    it('la garde des encodages requis pour Valider ne change pas', async () => {
      const w = mountChooser({ targetEncoding: 'y' })
      await choisirAedar(w)
      await choisirPharmacie(w)
      const valider = w.findAll('button').find((b) => b.text() === 'Valider')!
      expect(valider.attributes('disabled')).toBeDefined() // X manque toujours
      expect(w.text()).toContain('Choisissez X')
    })

    it('Couleur : le bloc Références offre les attributs portés par la donnée, et le choix s’enregistre (#1369 r17)', async () => {
      const reference = [
        { territoire: '22001', type: 'commune', nom: 'A', departement: '22', epci: '200000001', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
        { territoire: '22002', type: 'commune', nom: 'B', departement: '22', epci: '200000001', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
        { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22', epci: null },
        { territoire: '22', type: 'departement', nom: 'Département 22', departement: null, epci: null },
      ] as any
      const specNuage: CahierFigureSpec = {
        prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
        encodings: { x: { resource: 'densite', coordinates: {} }, y: { resource: 'densite', coordinates: {} } },
        display: { }, texts: {},
      }
      const w = mountChooser({ spec: specNuage, targetEncoding: 'colour', reference })
      expect(w.findAll('[data-reference-attribute]').map((b) => b.attributes('data-reference-attribute')))
        .toEqual(['classe-densite', 'littoral', 'epci', 'departement'])
      expect(w.text()).toContain('Références')
      await w.find('[data-reference-attribute="classe-densite"]').trigger('click')
      expect(w.find('[data-reference-attribute="classe-densite"]').attributes('aria-pressed')).toBe('true')
      await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
      const saved = (w.emitted('save')![0][0] as CahierFigureSpec)
      expect(saved.encodings.colour).toEqual({ kind: 'reference', attribute: 'classe-densite' })

      // Sans donnée portée (aucun littoral), l'attribut n'est pas offert.
      const sansLittoral = reference.map((t: any) => ({ ...t, littoral_code: null }))
      const w2 = mountChooser({ spec: specNuage, targetEncoding: 'colour', reference: sansLittoral })
      expect(w2.findAll('[data-reference-attribute]').map((b) => b.attributes('data-reference-attribute')))
        .not.toContain('littoral')
    })

    it('mode variable : ni type, ni bande d’encodages, ni « Couleur » ; Valider rend la seule Cellule (#1369 r18)', async () => {
      const w = mountChooser({ mode: 'variable', spec: null, targetEncoding: null, initiale: null })
      expect(w.find('.choix-donnees__types').exists()).toBe(false)
      expect(w.find('.choix-donnees__strip').exists()).toBe(false)
      expect(w.find('.choix-donnees__references').exists()).toBe(false)
      expect(w.text()).not.toContain('Couleur')
      const valider = () => w.findAll('button').find((b) => b.text() === 'Valider')!
      expect(valider().attributes('disabled')).toBeDefined()
      // Choisir un indicateur sans détail : complet d'emblée.
      await w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densit? de population'))!.trigger('click')
      expect(valider().attributes('disabled')).toBeUndefined()
      await valider().trigger('click')
      // La Cellule choisie est rendue directement — jamais une Figure.
      expect(w.emitted('choisirVariable')![0][0]).toEqual({ resource: 'densite', coordinates: {} })
      expect(w.emitted('save')).toBeUndefined()

      // Annuler ne rend rien.
      const w2 = mountChooser({ mode: 'variable', spec: null, targetEncoding: null })
      await w2.findAll('button').find((b) => b.text() === 'Annuler')!.trigger('click')
      expect(w2.emitted('cancel')).toHaveLength(1)
      expect(w2.emitted('choisirVariable')).toBeUndefined()
      expect(w2.emitted('save')).toBeUndefined()
    })
  })
})


describe('Éditeur de figure en sections (#1663)', () => {
  it('les dimensions deviennent des sections repliables : en-têtes avec résumé, « Filtre » devient « Population »', async () => {
    const w = mountChooser()
    expect(w.find('.choix-donnees__strip').exists()).toBe(false)
    const x = w.find('[data-onglet="x"]')
    expect(x.exists()).toBe(true)
    expect(x.text()).toContain('X')
    expect(x.attributes('aria-expanded')).toBe('true')
    const population = w.find('[data-onglet="filtre"]')
    expect(population.text()).toContain('Population')
    expect(population.text()).not.toContain('Filtre')
    expect(population.attributes('aria-expanded')).toBe('false')
    expect(w.find('[data-filtre-expression]').exists()).toBe(false)

    await population.trigger('click')
    expect(w.find('[data-filtre-expression]').exists()).toBe(true)
    expect(w.find('[data-onglet="filtre"]').attributes('aria-expanded')).toBe('true')
  })

  it('plusieurs sections ouvertes à la fois : Population ouverte, Données ouverte, les deux corps restent affichés', async () => {
    const w = mountChooser()
    await w.find('[data-onglet="filtre"]').trigger('click')
    expect(w.find('[data-filtre-expression]').exists()).toBe(true)
    expect(w.find('[data-onglet="x"]').attributes('aria-expanded')).toBe('true')
    expect(w.find('[data-onglet="filtre"]').attributes('aria-expanded')).toBe('true')
    expect(w.find('[data-filtre-expression]').exists()).toBe(true)
    expect(w.findAll('.choix-donnees__item').some((b) => b.text().includes('Densit? de population'))).toBe(true)
    // Chaque en-tête est un basculeur de son propre état (#1663 revue round 2).
    await w.find('[data-onglet="x"]').trigger('click')
    expect(w.find('[data-onglet="x"]').attributes('aria-expanded')).toBe('false')
    expect(w.find('[data-filtre-expression]').exists()).toBe(true)
    // Une seule zone de défilement pour les sections (celle de FiltreEditor) : la
    // section Population n’en crée pas une seconde autour de l’éditeur.
    expect(w.find('.choix-donnees__sections-colonne .filtre-editeur').exists()).toBe(true)
    expect(w.find('.choix-donnees__sections-colonne .choix-donnees__section-corps .filtre-editeur').exists()).toBe(true)
  })

  it('une marque à toile dessine sa toile d’édition dans la colonne de gauche', async () => {
    const w = mountChooser()
    await w.find('[data-onglet="type"]').trigger('click')
    await w.find('[data-type-choix="barres"]').trigger('click')
    expect(w.find('.choix-donnees__toile-gauche [data-barres-canvas]').exists()).toBe(true)
    expect(w.find('[data-onglet="toile"]').text()).toContain('Données')
    expect(w.find('[data-onglet="territoire"]').exists()).toBe(true)
  })

  it('la toile reste visible quelle que soit la section ouverte, pour toutes les marques (#1663 revue round 4)', async () => {
    const w = mountChooser()
    expect(w.find('[data-nuage-canvas]').exists()).toBe(true)
    await w.find('[data-onglet="type"]').trigger('click')
    await w.find('[data-type-choix="barres"]').trigger('click')
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)
    await w.find('[data-onglet="filtre"]').trigger('click')
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)
    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)
    await w.find('[data-onglet="colour"]').trigger('click')
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)
  })

  it('le Type est le premier tiroir, pas une rangée d’en-tête (#1663 revue, demande propriétaire 2)', async () => {
    const w = mountChooser()
    expect(w.find('.choix-donnees__type').exists()).toBe(false)
    const type = w.find('[data-onglet="type"]')
    expect(type.exists()).toBe(true)
    expect(type.text()).toContain('Type')
    expect(type.text()).toContain('Nuage de points')
    expect(type.attributes('aria-expanded')).toBe('false')
    expect(w.find('[data-type-choix]').exists()).toBe(false)

    await type.trigger('click')
    const choix = w.findAll('[data-type-choix]')
    expect(choix.map((b) => b.text().trim())).toEqual(['Nuage de points', 'Barres', 'Courbes', 'Anneaux'])
    await w.find('[data-type-choix="barres"]').trigger('click')
    expect(w.find('[data-onglet="type"]').text()).toContain('Barres')
    expect(w.find('.choix-donnees__toile-gauche [data-barres-canvas]').exists()).toBe(true)

    // Le tiroir Type se replie au clic sur son propre en-tête, bien qu'il ne soit
    // jamais la dimension active (#1663 revue round 2).
    await w.find('[data-onglet="type"]').trigger('click')
    expect(w.find('[data-onglet="type"]').attributes('aria-expanded')).toBe('false')
    expect(w.find('[data-type-choix]').exists()).toBe(false)
  })

  it('Population puis Territoire(s) : exclusivité explicite, un seul FiltreEditor ; Données ouverte rend son catalogue (#1663 revue)', async () => {
    const cellule = { resource: 'densite', coordinates: {} }
    const specBarres: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: {}, display: {}, texts: {},
      bars: assurerIdsBarres(ajouterBarre(barresVides(), segmentDe(cellule))),
    }
    const w = mountChooser({ spec: specBarres })
    const compteFiltreEditeurs = () => w.findAll('.filtre-editeur').length

    await w.find('[data-onglet="filtre"]').trigger('click')
    expect(w.find('[data-onglet="filtre"]').attributes('aria-expanded')).toBe('true')
    expect(compteFiltreEditeurs()).toBe(1)

    await w.find('[data-onglet="territoire"]').trigger('click')
    expect(w.find('[data-onglet="filtre"]').attributes('aria-expanded')).toBe('false')
    expect(w.find('[data-onglet="territoire"]').attributes('aria-expanded')).toBe('true')

    // Sélection d'un segment dans Territoire(s) : son éditeur de filtre est le seul.
    const cible = w.find('[data-territoire-cible]')
    expect(cible.exists(), 'cible de segment').toBe(true)
    await cible.trigger('click')
    expect(compteFiltreEditeurs()).toBe(1)

    // Données est restée ouverte à côté de Territoire(s) : son catalogue rend
    // (chaque en-tête est un basculeur — on ne la « réactive » pas au clic, son
    // corps ouvert suffit), toujours un seul éditeur de filtre.
    expect(w.find('[data-onglet="toile"]').attributes('aria-expanded')).toBe('true')
    expect(w.findAll('.choix-donnees__item').some((b) => b.text().includes('Densit? de population'))).toBe(true)
    expect(compteFiltreEditeurs()).toBe(1)
  })
})

describe('Modale du choix de données élargie sur bureau, inchangée sur téléphone (#1489 ronde 2)', () => {
  it('le dialogue et la toile font min(1440px, …) sur bureau (#1663) ; le palier 760px garde le pleine largeur téléphone', () => {
    const atelier = readFileSync(resolve(process.cwd(), 'src/views/AtelierView.vue'), 'utf8').replace(/\r\n/g, '\n')
    // La coquille du dialogue Données vit désormais dans le squelette partagé (#1606).
    const chooser = readFileSync(resolve(process.cwd(), 'src/cahier/figure/dialogue/dialogueFigure.css'), 'utf8').replace(/\r\n/g, '\n')
    expect(atelier).toContain('.atelier-dialog-figure { max-width: min(1440px, 96vw); width: min(1440px, 96vw); }')
    expect(chooser).toContain('width: min(1440px, 100%)')
    // Téléphone inchangé : les règles du palier existant restent entières des deux côtés.
    expect(atelier).toContain('@media (max-width: 760px) {\n  .atelier-dialog-figure { max-width: 100vw; width: 100vw;')
    expect(chooser).toContain('@media (max-width: 760px) {')
    expect(chooser).toContain('.choix-donnees { width: 100%; min-height: 100%; }')
  })
})
