/**
 * Replans réactifs du Choix (#1632 item 3, revue C3) : le plan de lecture est
 * une signature réactive (mode, document projeté, territoire, clés requises) —
 * passer d’Aperçu à Modifier, ou éditer les Conditions d’un Choix, replanifie
 * sans qu’aucune nouvelle clé de cohorte n’ait à « bumper » un compteur.
 * Une lecture en échec ne repart qu’à la section utilisateur suivante.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '@/cahier/cahier'
import { APERCU_LABEL, MODIFIER_LABEL } from '@/cahier/content'
import { encodeCahierFragment } from '@/cahier/fragment'
import { copieReferencePublie, identiteContenu } from '@/cahier/publication'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture, type FakeFetchV2, type RessourceV2Fixture } from './helpers/v2ApiFixture'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

beforeEach(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })
afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear() })

function ressource(id: string, valeur: number): RessourceV2Fixture {
  return {
    id, unit: '%', composable: true,
    parNiveau: { commune: [['22001', valeur], ['22002', valeur + 0.01], ['29001', valeur + 0.02], ['29002', null]] },
  }
}

function figure(resource: string) {
  return {
    type: 'figure',
    attrs: {
      spec: {
        prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
        encodings: { x: { resource, coordinates: {} }, y: { resource, coordinates: {} } },
        display: {}, texts: {},
      },
      width: 'full', align: 'left', height: 'normal', id: `fig-${resource}`,
    },
  }
}

const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

function cahierChoix(ressourceA: string, ressourceB: string): Cahier {
  const resultat = parseCahier({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-choix-replan',
    title: 'Choix replan',
    territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
    pages: [{
      id: 'p1', title: 'Page',
      document: {
        type: 'doc',
        content: [{
          type: 'choix',
          attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
          content: [
            { type: 'branche', attrs: { expression: 'A' }, content: [para('branche a'), figure(ressourceA)] },
            { type: 'branche', attrs: {}, content: [para('branche sinon'), figure(ressourceB)] },
          ],
        }],
      },
    }],
  })
  if (!resultat.ok) throw new Error(`fixture invalide : ${resultat.detail}`)
  return resultat.cahier
}

async function stabiliser(wrapper: { vm: { $nextTick: () => Promise<void> } }): Promise<void> {
  for (let i = 0; i < 10; i++) { await flushPromises(); await wrapper.vm.$nextTick() }
}

async function attendreQue(condition: () => boolean): Promise<void> {
  for (let tour = 0; tour < 60; tour += 1) {
    await flushPromises()
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('attendreQue : condition jamais réalisée')
}

async function monterPublie(publie: Cahier, fetchMock: FakeFetchV2) {
  const identite = await identiteContenu(publie)
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request) => {
    const texte = String(url)
    if (texte.includes(`/cahiers/${identite}.json`)) {
      return new Response(JSON.stringify(publie), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return fetchMock(texte)
  }) as FakeFetchV2)
  const reference = copieReferencePublie(publie, identite, { nouvelId: () => 'c-copie-replan' })
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(`/atelier${await encodeCahierFragment(reference)}`)
  await router.isReady()
  const wrapper = mount(AtelierView, { global: { plugins: [router] } })
  return wrapper
}

function nombreAppels(fetchMock: FakeFetchV2, fragment: string): number {
  return fetchMock.mock.calls.filter(([url]) => String(url).includes(`/api/v2/values/${fragment}`)).length
}

describe('Choix — replans sur signature de plan (#1632 item 3)', () => {
  it('Aperçu → Modifier lit la figure de la Branche non correspondante une seule fois, puis édition des Conditions relue sans boucle', async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [ressource('resa1632', 0.1), ressource('resb1632', 0.2)],
    })
    const fetchMock = vi.fn(base) as unknown as FakeFetchV2
    const wrapper = await monterPublie(cahierChoix('resa1632', 'resb1632'), fetchMock)
    await attendreQue(() => nombreAppels(fetchMock, 'resa1632') >= 1)
    await stabiliser(wrapper)

    // Aperçu (copie en référence) : seule la Branche correspondante (commune) est lue.
    expect(nombreAppels(fetchMock, 'resa1632')).toBe(1)
    expect(nombreAppels(fetchMock, 'resb1632')).toBe(0)
    expect(wrapper.find('[data-page="p1"] .cahier-scatter-points').findAll('circle').length).toBeGreaterThan(0)

    // Modifier : toutes les Branches sont montrées — la figure « Sinon » part, une fois.
    const modifier = wrapper.findAll('button').find((b) => b.text() === MODIFIER_LABEL)
    await modifier!.trigger('click')
    await attendreQue(() => nombreAppels(fetchMock, 'resb1632') >= 1)
    await stabiliser(wrapper)
    await stabiliser(wrapper)
    expect(nombreAppels(fetchMock, 'resa1632')).toBe(1)
    expect(nombreAppels(fetchMock, 'resb1632')).toBe(1)

    // Édition des Conditions du Choix (même transaction que l’application du
    // panneau) : A devient « région », la commune retombe sur « Sinon ».
    await attendreQue(() => wrapper.findComponent(DocumentEditor).exists())
    const vm = wrapper.findComponent(DocumentEditor).vm as any
    const ed = vm.editor?.value ?? vm.editor
    let choixPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'choix') { choixPos = p; return false } })
    const choixNode = ed.state.doc.nodeAt(choixPos)
    ed.view.dispatch(ed.state.tr.setNodeMarkup(choixPos, undefined, {
      ...choixNode.attrs,
      conditions: { A: { condition: { kind: 'niveau', niveaux: ['region'] } } },
    }))
    await stabiliser(wrapper)

    // Retour en Aperçu : « Sinon » (resb) est montrée, déjà lue — aucun nouveau read.
    const apercu = wrapper.findAll('button').find((b) => b.text() === APERCU_LABEL)
    await apercu!.trigger('click')
    await stabiliser(wrapper)
    await stabiliser(wrapper)
    expect(nombreAppels(fetchMock, 'resa1632')).toBe(1)
    expect(nombreAppels(fetchMock, 'resb1632')).toBe(1)
    expect(wrapper.find('[data-page="p1"]').text()).toContain('branche sinon')
    wrapper.unmount()
  })

  it('une lecture en échec part une fois et ne reboucle pas sur les ticks suivants', async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [ressource('resbad1632', 0.3)],
    })
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes('/api/v2/values/resbad1632')) {
        return new Response(JSON.stringify({ detail: { message: 'boom lecture' } }), { status: 500 })
      }
      return base(texte)
    }) as unknown as FakeFetchV2
    const resultat = parseCahier({
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'c-choix-echec',
      title: 'Échec',
      territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
      pages: [{ id: 'p1', title: 'Page', document: { type: 'doc', content: [para('avant'), figure('resbad1632')] } }],
    })
    if (!resultat.ok) throw new Error(`fixture invalide : ${resultat.detail}`)
    const wrapper = await monterPublie(resultat.cahier, fetchMock)
    await attendreQue(() => nombreAppels(fetchMock, 'resbad1632') >= 1)
    await stabiliser(wrapper)
    await stabiliser(wrapper)
    await stabiliser(wrapper)
    expect(nombreAppels(fetchMock, 'resbad1632')).toBe(1)
    wrapper.unmount()
  })

  it('une vraie cohorte de Condition Valeur qui arrive fait basculer la Branche retenue : sa Figure part exactement une fois (J3)', async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [
        ressource('pop1632', 30_000),
        ressource('resa1632', 0.1),
        ressource('resb1632', 0.2),
      ],
    })
    const enAttentePop: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes('/api/v2/values/pop1632')) {
        return new Promise<Response>((resoudre) => { enAttentePop.push({ url: texte, resoudre }) })
      }
      return base(texte)
    }) as unknown as FakeFetchV2
    const resultat = parseCahier({
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'c-choix-valeur',
      title: 'Choix Valeur',
      territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
      pages: [{
        id: 'p1', title: 'Page',
        document: {
          type: 'doc',
          content: [{
            type: 'choix',
            attrs: {
              conditions: {
                A: {
                  condition: {
                    kind: 'valeur', cellule: { resource: 'pop1632', coordinates: {} },
                    niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 },
                  },
                },
              },
            },
            content: [
              { type: 'branche', attrs: { expression: 'A' }, content: [para('branche a'), figure('resa1632')] },
              { type: 'branche', attrs: {}, content: [para('branche sinon'), figure('resb1632')] },
            ],
          }],
        },
      }],
    })
    if (!resultat.ok) throw new Error(`fixture invalide : ${resultat.detail}`)
    const wrapper = await monterPublie(resultat.cahier, fetchMock)
    // Premier plan : la Condition pop1632 est différée — la Branche A (resa) n’est pas encore lue.
    await attendreQue(() => nombreAppels(fetchMock, 'resb1632') >= 1)
    await stabiliser(wrapper)
    expect(nombreAppels(fetchMock, 'resa1632')).toBe(0)

    // La cohorte de Condition arrive (30 000 ≥ 20 000 : A devient Oui) : la
    // signature du plan change, la Figure de la Branche A part une fois.
    for (let tour = 0; tour < 3; tour += 1) {
      for (const attente of enAttentePop.splice(0)) attente.resoudre(await base(attente.url))
      await stabiliser(wrapper)
    }
    await attendreQue(() => nombreAppels(fetchMock, 'resa1632') >= 1)
    await stabiliser(wrapper)
    await stabiliser(wrapper)
    expect(nombreAppels(fetchMock, 'pop1632')).toBe(1)
    expect(nombreAppels(fetchMock, 'resa1632')).toBe(1)
    expect(wrapper.find('[data-page="p1"]').text()).toContain('branche a')
    expect(wrapper.find('[data-page="p1"]').text()).not.toContain('branche sinon')
    wrapper.unmount()
  })
})
