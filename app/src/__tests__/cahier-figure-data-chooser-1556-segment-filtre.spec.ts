import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import FiltreEditor from '@/cahier/figure/filtre/FiltreEditor.vue'
import OngletTerritoire from '@/cahier/figure/territoire/OngletTerritoire.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { idBarre, sousBarres, cleCibleSegment } from '@/cahier/figure/barres/types'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { ListeConditionsCahier } from '@/cahier/conditions/listeCahier'

const mounted: Array<ReturnType<typeof mount>> = []

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.unstubAllGlobals()
})

const cell: FigureCell = { resource: 'densite', coordinates: {} }
const discovery = [
  { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km2', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} as Record<string, string> } },
] as unknown as FigureDiscoveryResource[]
const territoire = { territoire: 'FR', type: 'pays', nom: 'France', departement: null, epci: null }

const LISTE_A: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'valeur', cellule: cell, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } } },
  allouees: 1,
}

function specNuage(): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell },
    display: { points: false },
    texts: {},
  }
}

function specCourbe(): CahierFigureSpec {
  return {
    prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: { points: false },
    texts: {},
    courbe: { series: [{ id: 's1', cell, territory: { kind: 'cahier' } }], nameSource: 'cellule', axe: 'detail' },
  }
}

function mountChooser(props: Record<string, unknown> = {}) {
  const w = mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      prereglages: FIGURE_PREREGLAGES,
      reference: [],
      territoire: territoire as never,
      ...props,
    },
    attachTo: document.body,
  })
  mounted.push(w)
  return w
}

async function cliquerPrereglage(wrapper: ReturnType<typeof mount>, markId: 'point' | 'bar' | 'line') {
  const p = FIGURE_PREREGLAGES.find((x) => x.mark === markId)!
  // Le Type est un tiroir (#1663 revue) : l'ouvrir avant de choisir.
  const enteteType = wrapper.find('[data-onglet="type"]')
  if (enteteType.exists() && enteteType.attributes('aria-expanded') !== 'true') await enteteType.trigger('click')
  const btn = wrapper.find(`[data-type-choix="${p.id}"]`)
  expect(btn.exists(), `préréglage ${p.label}`).toBe(true)
  await btn.trigger('click')
  await wrapper.vm.$nextTick()
  await wrapper.vm.$nextTick()
}

/**
 * Pose un filtre de SEGMENT invalide dans Barres : sélection du segment via
 * l'onglet Territoire(s), puis saisie d'une expression invalide dans le
 * FiltreEditor. Retourne le bouton Valider (bloqué tant que Barres est active).
 */
async function poserFiltreSegmentInvalide(wrapper: ReturnType<typeof mount>) {
  // Ajoute une barre : le clic sélectionne la ligne, « Ajouter » la commet (#1578).
  const res = wrapper.findAll('.choix-donnees__item').find((b) => b.text().includes('Densité'))!
  await res.trigger('click')
  await wrapper.vm.$nextTick()
  const ajouter = wrapper.find('[data-selection-multiple-barre] [data-selection-ajouter]')
  expect(ajouter.exists(), 'bouton Ajouter de la sélection').toBe(true)
  await ajouter.trigger('click')
  await wrapper.vm.$nextTick()
  // Sélectionne le segment par l'onglet Territoire(s) (même portée que la toile).
  await wrapper.find('[data-onglet="territoire"]').trigger('click')
  await wrapper.vm.$nextTick()
  const territoireTab = wrapper.findComponent(OngletTerritoire)
  expect(territoireTab.exists(), 'OngletTerritoire').toBe(true)
  const barsRendus = territoireTab.props('bars') as Parameters<typeof sousBarres>[0]
  const sous = sousBarres(barsRendus)
  const barId = idBarre(sous[0]!.barre, sous[0]!.indexPlat)
  const cle = cleCibleSegment(barId, 0)
  await territoireTab.vm.$emit('maj-portee-filtre', [cle])
  await wrapper.vm.$nextTick()
  // Saisit le filtre invalide dans la portée du segment.
  await wrapper.find('[data-onglet="filtre"]').trigger('click')
  await wrapper.vm.$nextTick()
  const editor = wrapper.findComponent(FiltreEditor)
  expect(editor.exists(), 'FiltreEditor').toBe(true)
  editor.vm.$emit('update:modelValue', '(A')
  editor.vm.$emit('update:conditions', LISTE_A)
  await wrapper.vm.$nextTick()
  await wrapper.vm.$nextTick()
  const validerBarres = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!
  // En Barres, le filtre de segment invalide est bien visible et bloque Valider.
  expect(validerBarres.attributes('disabled')).toBeDefined()
  return validerBarres
}

describe('DataChooser #1556 - la validité du filtre de segment appartient au panneau Barres', () => {
  it.each([
    ['Nuage de points', 'point', 'bar', specNuage],
    ['Courbes', 'line', 'bar', specCourbe],
  ] as const)("un filtre de segment invalide en Barres ne bloque pas Valider après bascule vers %s", async (_nom, marqueCible, _marqueBarres, fabriqueSpec) => {
    const w = mountChooser({ spec: fabriqueSpec() })

    // Barres : un segment de la figure, puis un filtre de segment invalide.
    await cliquerPrereglage(w, 'bar')
    await poserFiltreSegmentInvalide(w)

    // Bascule vers l'autre marque : son propre brouillon (Cellules / séries) est intact.
    await cliquerPrereglage(w, marqueCible)

    // Valider n'est plus bloqué par le filtre de segment resté dans Barres.
    const btnValider = w.findAll('button').find((b) => b.text().trim() === 'Valider')!
    expect(btnValider.attributes('disabled')).toBeUndefined()
    await btnValider.trigger('click')
    await w.vm.$nextTick()

    const saves = w.emitted('save')
    expect(saves, 'save émis').toBeTruthy()
    const saved = saves![0]![0] as CahierFigureSpec
    expect(saved.mark).toBe(marqueCible === 'point' ? 'point' : 'line')
    // Le filtre invalide n'a jamais atteint le brouillon.
    expect(saved.filtre).toBeUndefined()
    expect(JSON.stringify(saved)).not.toContain('(A')
  })
})
