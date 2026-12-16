import { mount } from '@vue/test-utils'

import { createMemoryHistory, createRouter } from 'vue-router'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import MapSidebar from '../components/carte/MapSidebar.vue'
import { CARTE_TEXTES } from '../carte/content/carteContent'
import type { CelluleCarte, EchelleCarte, RangCarte, RessourceCarte } from '../carte/donneesCarte'
import type { Descripteur, EntreeCatalogue } from '../donnees'
import { territoiresFixture } from '../payload/fixtures'
import { routes } from '../router'

/**
 * Le panneau de /carte sur la couche v2 (#1506) : les libellés lecteur
 * viennent de la table unique (jamais un identifiant), une coordonnée par axe
 * déclaré, le niveau parmi ceux que la ressource remplit, le territoire focal
 * avec son rang de la loi, la légende et la ligne de sources.
 */

const descripteur: Descripteur = {
  resource_id: 'aedar_part',
  unit: '%',
  composable: true,
  axes: [
    { name: 'typequ', keys: ['D108', 'A129'] },
    { name: 'horizon', keys: ['5', '10'] },
  ],
  valid_combinations: null,
  target_set: 'tous_territoires',
  sources: [{
    source_id: 'aedar_aggregate_commune', vintage_id: '2026-v1', observation_date: null,
    publication_date: '2026-09-30', license: 'odbl', attribution: null, url: null,
  }],
  source_sets: [[1]],
  reference_version: 'ref-v2',
}

const entree: EntreeCatalogue = {
  id: 'aedar_part', descripteur, contentHash: 'h', referenceVersion: 'ref-v2',
  targetSet: 'tous_territoires', rowCount: 4, elementCount: 9, publishedAt: '2026-09-30',
}

const ressourceAedar: RessourceCarte = {
  id: 'aedar_part',
  libelle: 'Part des équipements accessibles',
  unite: '%',
  composable: true,
  axes: [
    { nom: 'typequ', libelle: 'Équipement', cles: [
      { cle: 'D108', libelle: 'CENTRE DE SANTÉ' },
      { cle: 'A129', libelle: 'MAIRIE' },
    ] },
    { nom: 'horizon', libelle: 'Horizon', cles: [
      { cle: '5', libelle: '5 min' },
      { cle: '10', libelle: '10 min' },
    ] },
  ],
  validCombinations: null,
  sources: [],
  sourcesLigne: '2026-v1',
  descripteur,
  entree,
}

const ressourcePassoires: RessourceCarte = {
  ...ressourceAedar,
  id: 'part_passoires',
  libelle: 'Part de passoires thermiques',
  axes: [],
  sourcesLigne: '',
}

const echelle: EchelleCarte = {
  type: 'lineaire',
  seuils: [20, 40],
  couleurs: ['#a', '#b', '#c'],
  estDivergente: false,
  valeurUnique: null,
}

const celluleMesuree: CelluleCarte = {
  territoire: '22001', nom: 'Commune A1', position: 0, statut: 'measured', valeur: 30,
}
const celluleSupprimee: CelluleCarte = {
  territoire: '29001', nom: 'Commune B', position: 2, statut: 'suppressed', valeur: null,
}
const celluleMesureeNulle: CelluleCarte = {
  territoire: '22002', nom: 'Commune D', position: 1, statut: 'measured', valeur: null,
}

afterEach(() => { vi.unstubAllGlobals() })

function montage(overrides: Record<string, unknown> = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  return mount(MapSidebar, {
    props: {
      territoires: territoiresFixture,
      ressources: [ressourcePassoires, ressourceAedar],
      ressource: ressourceAedar,
      coordonnees: { typequ: 'D108', horizon: '10' },
      optionsParAxe: {
        typequ: ressourceAedar.axes[0]!.cles,
        horizon: ressourceAedar.axes[1]!.cles,
      },
      niveau: 'communes',
      niveauxOfferts: ['communes', 'epcis'],
      echelle,
      statuts: ['suppressed', 'not_available'],
      focal: null,
      sourcesLigne: '2026-v1',
      ...overrides,
    },
    global: { plugins: [router] },
  })
}

describe('MapSidebar — le panneau de la carte v2', () => {
  it('embarque la recherche de territoire sans navigation', () => {
    const wrapper = montage()
    expect(wrapper.findComponent({ name: 'GlobalSearchBar' }).exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'GlobalSearchBar' }).props('sansNavigation')).toBe(true)
    expect(wrapper.find('input[role="combobox"]').exists()).toBe(true)
  })

  it('propose toutes les ressources du catalogue par leur libellé, jamais par identifiant', () => {
    const wrapper = montage()
    const options = wrapper.findAll('.carte-sidebar-liste-option')
    expect(options.map((option) => option.text())).toEqual([
      'Part de passoires thermiques',
      'Part des équipements accessibles',
    ])
    expect(options.map((option) => option.attributes('data-ressource'))).toEqual(['part_passoires', 'aedar_part'])
    expect(wrapper.text()).not.toContain('part_passoires')
    expect(wrapper.text()).not.toContain('aedar_part')
  })

  it('émet la ressource choisie et referme la liste', async () => {
    const wrapper = montage()
    await wrapper.find('[data-ressource="part_passoires"]').trigger('click')
    expect(wrapper.emitted('select-ressource')).toEqual([['part_passoires']])
  })

  it('rend une liste par axe déclaré avec les libellés de la table seule', () => {
    const wrapper = montage()
    expect(wrapper.find('label[for="carte-axe-typequ"] .carte-sidebar-champ-libelle').text()).toBe('Équipement')
    expect(wrapper.find('label[for="carte-axe-horizon"] .carte-sidebar-champ-libelle').text()).toBe('Horizon')
    const optionsTypequ = wrapper.findAll('#carte-axe-typequ option')
    expect(optionsTypequ.map((option) => option.text())).toEqual(['CENTRE DE SANTÉ', 'MAIRIE'])
    expect(wrapper.find('#carte-axe-typequ').text()).not.toContain('D108')
    const optionsHorizon = wrapper.findAll('#carte-axe-horizon option')
    expect(optionsHorizon.map((option) => option.text())).toEqual(['5 min', '10 min'])
  })

  it('titre les sections Donnée et Précisions, sans aucune note de zonage', () => {
    const wrapper = montage()
    expect(wrapper.find('#carte-donnee-titre').text()).toBe('Donnée')
    expect(wrapper.find('#carte-precisions-titre').text()).toBe('Précisions')
    expect(wrapper.text()).not.toContain('Ressource')
    expect(wrapper.text()).not.toContain('Coordonnées')
    expect(wrapper.text()).not.toContain('zonage')
    expect(wrapper.text()).not.toContain('aires d’attraction')
  })

  it('n’affiche pas de section précisions pour une ressource sans axe', () => {
    const wrapper = montage({
      ressource: ressourcePassoires,
      coordonnees: {},
      optionsParAxe: {},
    })
    expect(wrapper.find('#carte-precisions-titre').exists()).toBe(false)
  })

  it('émet la clé choisie sur un axe', async () => {
    const wrapper = montage()
    await wrapper.find('#carte-axe-horizon').setValue('5')
    expect(wrapper.emitted('select-coordonnee')).toEqual([[{ axe: 'horizon', cle: '5' }]])
  })

  it('n’offre que les niveaux remplis par la ressource et portés par la carte', async () => {
    const wrapper = montage()
    const boutons = wrapper.findAll('[role="radio"]')
    expect(boutons.map((bouton) => bouton.text())).toEqual(['Communes', 'EPCI'])
    expect(boutons[0]!.attributes('aria-checked')).toBe('true')
    expect(boutons[1]!.attributes('aria-checked')).toBe('false')
    await boutons[1]!.trigger('click')
    expect(wrapper.emitted('select-niveau')).toEqual([['epcis']])
  })

  it('n’affiche que les niveaux offerts, sans liste inventée de niveaux absents', () => {
    const wrapper = montage()
    expect(wrapper.findAll('[role="radio"]').map((bouton) => bouton.text())).toEqual(['Communes', 'EPCI'])
    expect(wrapper.text()).not.toContain('Départements')
  })

  it('montre le territoire focal avec sa valeur et son rang de la loi', () => {
    const wrapper = montage({
      focal: { nom: 'Commune A1', cellule: celluleMesuree, rang: { position: 1, taille: 4, exAequo: 1 } },
    })
    expect(wrapper.find('.carte-sidebar-focal-nom').text()).toBe('Commune A1')
    expect(wrapper.find('.carte-sidebar-focal-valeur').text()).toBe('30 %')
    expect(wrapper.find('.carte-sidebar-focal-rang').text()).toBe('Rang : 1er/4')
  })

  it('montre le statut d’un territoire focal sans valeur, jamais un zéro ni un rang inventé', () => {
    const wrapper = montage({
      focal: { nom: 'Commune B', cellule: celluleSupprimee, rang: null },
    })
    expect(wrapper.find('.carte-sidebar-focal-valeur').text()).toBe(
      'Valeur masquée selon les règles de diffusion.',
    )
    expect(wrapper.find('.carte-sidebar-focal-rang').exists()).toBe(false)
  })

  it('montre un mesuré sans valeur honnête comme un manque lisible, jamais un blanc', () => {
    const wrapper = montage({
      focal: { nom: 'Commune D', cellule: celluleMesureeNulle, rang: null },
    })
    expect(wrapper.find('.carte-sidebar-focal-valeur').text()).toBe(CARTE_TEXTES.valeurNonFinie)
    expect(wrapper.find('.carte-sidebar-focal-rang').exists()).toBe(false)
  })

  it('garde une puce partagée ex æquo dans la forme unique du rang', () => {
    const rangTie: RangCarte = { position: 2, taille: 5, exAequo: 2 }
    const wrapper = montage({
      focal: { nom: 'Commune A1', cellule: celluleMesuree, rang: rangTie },
    })
    expect(wrapper.find('.carte-sidebar-focal-rang').text()).toBe('Rang : =2e/5')
  })

  it('invite à choisir un territoire quand aucun n’est focal', () => {
    const wrapper = montage({ focal: null })
    expect(wrapper.find('.carte-sidebar-section').exists()).toBe(true)
    expect(wrapper.text()).toContain(CARTE_TEXTES.focalVide)
  })

  it('transmet l’échelle et les statuts présents à la légende', () => {
    const wrapper = montage()
    const legende = wrapper.findComponent({ name: 'MapLegend' })
    expect(legende.props('titre')).toBe('Part des équipements accessibles')
    expect(legende.props('sousTitre')).toBe('CENTRE DE SANTÉ · 10 min')
    expect(legende.props('seuils')).toEqual([20, 40])
    expect(legende.props('statuts')).toEqual(['suppressed', 'not_available'])
  })

  it('affiche la ligne de sources formatée et l’omet quand elle est vide', () => {
    expect(montage().find('.carte-sidebar-source').text()).toBe('Source : 2026-v1')
    expect(montage({ sourcesLigne: '' }).find('.carte-sidebar-source').exists()).toBe(false)
  })

  it('rend l’attribution de chaque source comme un lien vers son URL publique, jamais son identifiant', () => {
    const wrapper = montage({
      ressource: {
        ...ressourceAedar,
        sources: [{
          sourceId: 'src_interne',
          name: 'INSEE, RP',
          attribution: 'INSEE, RP',
          vintageId: '2023',
          version: '2023',
          url: 'https://example.test/insee',
        }],
      },
    })
    const source = wrapper.find('.carte-sidebar-source')
    expect(source.text()).toContain('Source : INSEE, RP (2023)')
    expect(source.text()).not.toContain('src_interne')
    const lien = source.find('a')
    expect(lien.text()).toBe('INSEE, RP')
    expect(lien.attributes('href')).toBe('https://example.test/insee')
    expect(lien.attributes('target')).toBe('_blank')
    expect(lien.attributes('rel')).toBe('noopener noreferrer')
  })

  it('affiche une source sans URL ni attribution par le formateur partagé, sans lien inventé', () => {
    const wrapper = montage({
      ressource: {
        ...ressourceAedar,
        sources: [{ sourceId: 'src_interne', name: '', vintageId: '2023', version: '2023' }],
      },
    })
    const source = wrapper.find('.carte-sidebar-source')
    expect(source.text()).toBe('Source : 2023')
    expect(source.find('a').exists()).toBe(false)
  })

  it('se ferme et propose un bouton pour rouvrir', async () => {
    const wrapper = montage()
    await wrapper.find('.carte-sidebar-fermer').trigger('click')
    expect(wrapper.find('.carte-sidebar').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('.carte-sidebar-rouvrir').exists()).toBe(true)
    await wrapper.find('.carte-sidebar-rouvrir').trigger('click')
    expect(wrapper.find('.carte-sidebar').attributes('aria-hidden')).toBe('false')
  })

  it('sur mobile, ne grise pas la carte panneau fermé et montre une légende compacte sur la carte', async () => {
    vi.stubGlobal('matchMedia', (requete: string) => ({
      matches: true, media: requete, addEventListener() {}, removeEventListener() {},
    }))
    const wrapper = montage()
    expect(wrapper.find('.carte-sidebar').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('.carte-sidebar-fond').exists()).toBe(false)
    expect(wrapper.find('.carte-sidebar-rouvrir').exists()).toBe(true)
    const compacte = wrapper.find('.carte-sidebar-legende-compacte')
    expect(compacte.exists()).toBe(true)
    expect(compacte.find('.carte-legendes-barre').exists()).toBe(true)

    await wrapper.find('.carte-sidebar-rouvrir').trigger('click')
    expect(wrapper.find('.carte-sidebar-fond').exists()).toBe(true)
    expect(wrapper.find('.carte-sidebar-legende-compacte').exists()).toBe(false)
  })

  it('remonte le territoire recherché', async () => {
    const wrapper = montage()
    const epciX = territoiresFixture.find((territoire) => territoire.territoire === '200000001')
    wrapper.findComponent({ name: 'GlobalSearchBar' }).vm.$emit('select', epciX)
    await nextTick()
    expect(wrapper.emitted('recherche-territoire')).toEqual([[epciX]])
  })
})
