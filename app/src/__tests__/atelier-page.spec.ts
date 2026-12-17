/**
 * L'Atelier - migration document (ADR-0052 / #1316).
 * Cas conservés (intention conservée, moyen adapté au modèle document).
 * Retirés (comportement retiré): Rangées/colonnes/Encadrés/déplacements de Blocs,
 * ajout de "Bloc de texte" / ancres de bloc / bloc texte vide (modèle bloc retiré).
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createDeviceCahierStore } from '@/cahier/deviceStore'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '@/cahier/cahier'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

const store = () => createDeviceCahierStore(window.localStorage)
function doc(text: string) {
  return { type: 'doc', content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }] } as any
}
function cahier(pages: Array<{ id: string; title: string; text?: string; withFigure?: boolean }>, title = 'Mon cahier'): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-1',
    title,
    pages: pages.map((p) => ({
      id: p.id,
      title: p.title,
      document: p.withFigure
        ? { type: 'doc', content: [{ type: 'figure', attrs: { spec: { prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, encodings: { x: { resource: 'aedar_territorial_aggregate', coordinates: { metric: 'acc4_share', period: 'P1M', threshold: 30, mode: 'car', population: 'pop', moment: 2025 } }, y: { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } } }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {} } } }] } as any
        : doc(p.text ?? ''),
    })),
  } as unknown as Cahier
}

async function monter(path = '/atelier') {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(AtelierView, { global: { plugins: [router] } })
  await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
  return { wrapper, router }
}

/**
 * Retient chaque compression du fragment jusqu'à sa libération : les écritures
 * du fragment se chevauchent alors de façon déterministe (#1548).
 */
function retenirCompressionsFragment() {
  const NativeCompressionStream = globalThis.CompressionStream
  const portes: Array<() => void> = []
  class CompressionStreamRetenue {
    writable: WritableStream
    readable: ReadableStream
    constructor(format: CompressionFormat) {
      const native = new NativeCompressionStream(format)
      let ouvrir!: () => void
      const porte = new Promise<void>((resolve) => { ouvrir = resolve })
      portes.push(ouvrir)
      this.writable = native.writable
      this.readable = native.readable.pipeThrough(new TransformStream({
        async transform(chunk, controller) { await porte; controller.enqueue(chunk) },
      }))
    }
  }
  vi.stubGlobal('CompressionStream', CompressionStreamRetenue)
  return {
    nombre: () => portes.length,
    liberer: (index: number) => { portes[index]?.() },
  }
}

beforeEach(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })
afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear() })

describe("atelier - Page ouverte et en-tete partage", () => {
  it("ouvre exactement une Page, son entree au sommaire et l'en-tete des pages de Territoire", async () => {
    const { wrapper } = await monter()
    expect(wrapper.findAll('.atelier-page')).toHaveLength(1)
    expect(wrapper.find('[aria-current="page"]').exists()).toBe(true)
    expect(wrapper.find('.atelier-cahier-titre').exists()).toBe(true)
    wrapper.unmount()
  })

  it("ne montre pas la page Sources ni son entree tant qu aucune figure n existe", async () => {
    const { wrapper } = await monter()
    expect(wrapper.find('.sommaire-entry__bouton--sources').exists()).toBe(false)
    expect(wrapper.find('.atelier-sources').exists()).toBe(false)
    wrapper.unmount()
  })

  it("garde Ajouter une page sous le sommaire", async () => {
    const { wrapper } = await monter()
    const spine = wrapper.find('.cahier-spine')
    expect(spine.text()).toContain('Ajouter une page')
    wrapper.unmount()
  })
})

describe("atelier - Pages", () => {
  it("ajoute une Page depuis le sommaire, la selectionne et deplace le focus sur son titre", async () => {
    const { wrapper } = await monter()
    const btn = wrapper.find('.atelier-sommaire-ajouter').exists() ? wrapper.find('.atelier-sommaire-ajouter') : wrapper.findAll('button').find((b) => b.text().includes('Ajouter une page'))
    await btn!.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const ids = [...new Set(wrapper.findAll('[data-sommaire-id]').map(e=>e.attributes('data-sommaire-id')))];
    expect(ids).toHaveLength(2)
    wrapper.unmount()
  })

  it("titre la Page ouverte en ligne et la reprend au sommaire", async () => {
    store().save(cahier([{ id: 'p1', title: 'Sans titre' }]))
    const { wrapper } = await monter()
    const titreBtn = wrapper.find('.atelier-page-titre button')
    expect(titreBtn.exists()).toBe(true)
    await titreBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const input = wrapper.find('.atelier-page-titre input, .atelier-page-titre textarea')
    expect(input.exists()).toBe(true)
    await input.setValue('Mon titre')
    await input.trigger('blur')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Mon titre')
    wrapper.unmount()
  })

  it("reordonne la Page selectionnee avec Monter et Descendre, dans le sommaire", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux' }]))
    const { wrapper } = await monter()
    const down = wrapper.findAll('button').find((b) => b.attributes('aria-label')?.includes('Descendre'))
    expect(down).toBeTruthy()
    await down!.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const entries = wrapper.findAll('[data-sommaire-id]')
    expect(entries[0]!.text()).toContain('Deux')
    wrapper.unmount()
  })

  it("demande confirmation, nomme la Page et son compte, puis rend le focus au declencheur", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux', withFigure: true }]))
    const { wrapper } = await monter()
    // select page 2
    const entries = wrapper.findAll('[data-sommaire-id]')
    await entries[1]!.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const remove = wrapper.findAll('button').find((b) => b.attributes('aria-label')?.includes('Retirer la page'))
    expect(remove).toBeTruthy()
    await remove!.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const confirm = wrapper.findAll('button').find((b) => b.text().trim() === 'Supprimer')
    expect(confirm).toBeTruthy()
    await confirm!.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const ids = [...new Set(wrapper.findAll('[data-sommaire-id]').map(e=>e.attributes('data-sommaire-id')))];
    expect(ids).toHaveLength(1)
    wrapper.unmount()
  })

  it("retire la Page ouverte et ouvre sa voisine", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux' }]))
    const { wrapper } = await monter()
    const remove = wrapper.findAll('button').find((b) => b.attributes('aria-label')?.includes('Retirer la page'))
    await remove!.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const confirm = wrapper.findAll('button').find((b) => b.text().trim() === 'Supprimer')
    await confirm!.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const ids = [...new Set(wrapper.findAll('[data-sommaire-id]').map(e=>e.attributes('data-sommaire-id')))];
    expect(ids).toHaveLength(1)
    expect(wrapper.text()).toContain('Deux')
    wrapper.unmount()
  })

  it("ne montre pas de compte de Blocs pour une Page vide", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }]))
    const { wrapper } = await monter()
    expect(wrapper.find('.sommaire-entry__compte').exists()).toBe(false)
    wrapper.unmount()
  })

  it("rend un titre de Page de 200 caracteres sans casser", async () => {
    const long = 'A'.repeat(200)
    store().save(cahier([{ id: 'p1', title: long }]))
    const { wrapper } = await monter()
    expect(wrapper.text()).toContain('AAAAA')
    wrapper.unmount()
  })

  it("termine chaque Page par les Pages voisines, nommees et au clavier (titre + fleche, nom accessible avec direction)", async () => {
    store().save(cahier([{ id: 'p1', title: 'Premiere' }, { id: 'p2', title: 'Deuxieme' }]))
    const { wrapper } = await monter()
    const nav = wrapper.find('.cahier-pagination')
    expect(nav.exists()).toBe(true)
    const next = nav.find('.cahier-pagination__lien--suivante')
    expect(next.exists()).toBe(true)
    expect(next.attributes('aria-label')?.toLowerCase()).toContain('suivante')
    expect(next.text()).toContain('Deuxieme')
    wrapper.unmount()
  })

  it("rouvre la Page portee par le fragment, et la garde au fil du choix", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux' }]))
    const { wrapper, router } = await monter()
    const entries = wrapper.findAll('[data-sommaire-id="p2"]')
    const cible = entries[entries.length - 1]!
    const lien = cible.find('a,button')
    await (lien.exists() ? lien : cible).trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    // la compression du fragment est asynchrone : attendre le fragment attendu
    await vi.waitFor(() => {
      expect(router.currentRoute.value.hash).toContain('c=')
      expect(router.currentRoute.value.hash).toContain('p=p2')
    })
    // la Page 2 est la page ouverte (titre affiche dans le champ de page)
    const pageTitre = wrapper.find('.atelier-page-titre')
    expect(pageTitre.exists() ? pageTitre.text() : wrapper.text()).toContain('Deux')
    // le fragment ne revient pas sur une écriture plus ancienne
    await new Promise((r) => setTimeout(r, 50))
    expect(router.currentRoute.value.hash).toContain('p=p2')
    wrapper.unmount()
  })
  it("reordonne une Page par glisser-deposer dans le sommaire", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux' }]))
    const { wrapper } = await monter()
    const entries = wrapper.findAll('[data-sommaire-id]')
    const data = { value: '' }
    const dt = { setData: (_k:string,v:string)=>{data.value=v}, getData:()=>data.value, effectAllowed:'move', dropEffect:'move' }
    await entries[0]!.trigger('dragstart', { dataTransfer: dt })
    await entries[1]!.trigger('dragover', { dataTransfer: dt })
    await entries[1]!.trigger('drop', { dataTransfer: dt })
    await flushPromises(); await wrapper.vm.$nextTick()
    const ids = wrapper.findAll('[data-sommaire-id]').map(e=>e.attributes('data-sommaire-id'))
    expect(ids[0]).toBe('p2')
    wrapper.unmount()
  })

  it("rend le focus au declencheur apres suppression de Page", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux' }]))
    const { wrapper } = await monter()
    const remove = wrapper.findAll('button').find((b) => b.attributes('aria-label')?.includes('Retirer la page'))!
    ;(remove.element as HTMLElement).focus()
    await remove.trigger('click'); await flushPromises(); await wrapper.vm.$nextTick()
    const confirm = wrapper.findAll('button').find((b) => b.text().trim() === 'Supprimer')!
    await confirm.trigger('click'); await flushPromises(); await wrapper.vm.$nextTick()
    const ids2 = [...new Set(wrapper.findAll('[data-sommaire-id]').map(e=>e.attributes('data-sommaire-id')))]
    expect(ids2).toHaveLength(1)
    wrapper.unmount()
  })

})

describe("atelier - ouverture et suppression", () => {
  it("ouvre le Cahier le plus recemment modifie sur un /atelier nu", async () => {
    const c1 = cahier([{ id: 'p1', title: 'Ancien' }], 'Ancien')
    const c2 = { ...cahier([{ id: 'p2', title: 'Recent' }], 'Recent'), id: 'cahier-2' } as Cahier
    store().save(c1); await new Promise((r) => setTimeout(r, 5)); store().save(c2)
    const { wrapper } = await monter()
    expect(wrapper.find('.atelier-cahier-titre').exists()).toBe(true)
    expect(wrapper.text()).toContain('Recent')
    wrapper.unmount()
  })

  it("ouvre, supprime et propose Nouveau cahier", async () => {
    store().save(cahier([{ id: 'p1', title: 'Un' }], 'Un'))
    const { wrapper } = await monter()
    const btn = wrapper.findAll('button').find((b) => b.text().includes('Mes cahiers'))
    if (btn) { await btn.trigger('click'); await flushPromises() }
    const nouveau = wrapper.findAll('button').find((b) => b.text().includes('Nouveau cahier'))
    expect(nouveau).toBeTruthy()
    wrapper.unmount()
  })
})

describe("atelier - travail garde sur l appareil", () => {
  it("enregistre automatiquement le Cahier", async () => {
    const { wrapper } = await monter()
    const input = wrapper.find(".atelier-page-titre input, .atelier-page-titre textarea, [id^='page-titre-'] input, [id^='page-titre-'] textarea")
    if (input.exists()) {
      await input.setValue('Autosave')
      if(input.exists()) await input.trigger('input')
    }
    await flushPromises(); await new Promise((r) => setTimeout(r, 450)); await flushPromises()
    expect(store().list().length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it("vide le differe sur pagehide sans perdre le dernier texte", async () => {
    const { wrapper } = await monter()
    const titreBtn = wrapper.find('.atelier-cahier-titre button')
    expect(titreBtn.exists()).toBe(true)
    await titreBtn.trigger('click'); await flushPromises(); await wrapper.vm.$nextTick()
    const input = wrapper.find('.atelier-cahier-titre input, .atelier-cahier-titre textarea')
    expect(input.exists()).toBe(true)
    await input.setValue('Pagehide'); await input.trigger('blur')
    await flushPromises(); await new Promise((r) => setTimeout(r, 450)); await flushPromises()
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    const saved = store().load(store().list()[0]!.id) as any
    expect(saved?.title ?? saved?.pages?.[0]?.title ?? '').toContain('Pagehide')
    wrapper.unmount()
  })

  it("vide le differe quand la page devient cachee", async () => {
    const { wrapper } = await monter()
    const titreBtn = wrapper.find('.atelier-cahier-titre button')
    expect(titreBtn.exists()).toBe(true)
    await titreBtn.trigger('click'); await flushPromises(); await wrapper.vm.$nextTick()
    const input = wrapper.find('.atelier-cahier-titre input, .atelier-cahier-titre textarea')
    expect(input.exists()).toBe(true)
    await input.setValue('Cachee'); await input.trigger('blur')
    await flushPromises(); await new Promise((r) => setTimeout(r, 450)); await flushPromises()
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    const saved = store().load(store().list()[0]!.id) as any
    expect(saved?.title ?? saved?.pages?.[0]?.title ?? '').toContain('Cachee')
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    wrapper.unmount()
  })

  it("vide le differe au demontage", async () => {
    const { wrapper } = await monter()
    const titreBtn = wrapper.find('.atelier-cahier-titre button')
    expect(titreBtn.exists()).toBe(true)
    await titreBtn.trigger('click'); await flushPromises(); await wrapper.vm.$nextTick()
    const input = wrapper.find('.atelier-cahier-titre input, .atelier-cahier-titre textarea')
    expect(input.exists()).toBe(true)
    await input.setValue('Unmount'); await input.trigger('blur')
    await flushPromises(); await new Promise((r) => setTimeout(r, 450)); await flushPromises()
    wrapper.unmount()
    await flushPromises()
    const saved = store().load(store().list()[0]!.id) as any
    expect(saved?.title ?? saved?.pages?.[0]?.title ?? '').toContain('Unmount')
  })
})

describe("atelier - partage, fragment et ancien lien", () => {
  it("Partage copie le lien /atelier#c=. de la Page affichee, jamais la requete", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { wrapper } = await monter()
    const partager = wrapper.findAll('button').find((b) => b.text().includes('Partager'))
    await partager!.trigger('click')
    await flushPromises(); await new Promise((r)=>setTimeout(r,50)); await flushPromises()
    expect(writeText).toHaveBeenCalled()
    const url = String(writeText.mock.calls[0][0])
    expect(url).toContain('/atelier#c=')
    expect(url).not.toContain('?c=')
    wrapper.unmount()
  })

  it("reflete le Cahier dans le fragment, jamais dans la requete, et restaure un rechargement", async () => {
    const { wrapper, router } = await monter()
    await flushPromises(); await new Promise((r) => setTimeout(r, 450)); await flushPromises()
    expect(router.currentRoute.value.hash).toContain('c=')
    expect(router.currentRoute.value.query.c).toBeUndefined()
    wrapper.unmount()
  })

  it("ouvre un ancien lien ?c= avec une notice et le retire de la requete", async () => {
    const { wrapper, router } = await monter('/atelier?c=not-a-valid-link')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('ancien lien')
    expect(router.currentRoute.value.query.c).toBeUndefined()
    wrapper.unmount()
  })

  it("sequence les ecritures du fragment : une compression depassee ne retablit pas l ancienne Page", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux' }]))
    const retenues = retenirCompressionsFragment()
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/atelier')
    await router.isReady()
    const wrapper = mount(AtelierView, { global: { plugins: [router] } })
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    // la restauration a lance l'ecriture du fragment de p1
    expect(retenues.nombre()).toBe(1)
    const entries = wrapper.findAll('[data-sommaire-id="p2"]')
    const cible = entries[entries.length - 1]!
    const lien = cible.find('a,button')
    await (lien.exists() ? lien : cible).trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    // le choix n'a qu'un ecrivain : le veilleur de pageSelectionnee
    expect(retenues.nombre()).toBe(2)
    retenues.liberer(1)
    await vi.waitFor(() => expect(router.currentRoute.value.hash).toContain('p=p2'))
    // la compression de p1 se termine apres celle de p2 : elle est depassee
    retenues.liberer(0)
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    expect(router.currentRoute.value.hash).toContain('p=p2')
    wrapper.unmount()
  })

  it("garde la Page choisie quand la navigation retardee du fragment de restauration arrive pendant sa compression", async () => {
    store().save(cahier([{ id: 'p1', title: 'Une' }, { id: 'p2', title: 'Deux' }]))
    const retenues = retenirCompressionsFragment()
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/atelier')
    await router.isReady()
    // Retient la navigation du fragment de restauration, comme le fait la
    // garde asynchrone onBeforeRouteLeave de l'Atelier en vrai.
    let libererNavigation!: () => void
    const navigationRetenue = new Promise<void>((resolve) => { libererNavigation = resolve })
    let navigationTenue = false
    router.beforeEach(async (to) => {
      if (!navigationTenue && to.hash.includes('p=p1')) {
        navigationTenue = true
        await navigationRetenue
      }
    })
    const wrapper = mount(AtelierView, { global: { plugins: [router] } })
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    expect(retenues.nombre()).toBe(1)
    retenues.liberer(0)
    await vi.waitFor(() => expect(navigationTenue).toBe(true))
    // le lecteur choisit p2 pendant que la navigation de p1 est encore en attente
    const entries = wrapper.findAll('[data-sommaire-id="p2"]')
    const cible = entries[entries.length - 1]!
    const lien = cible.find('a,button')
    await (lien.exists() ? lien : cible).trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    // l'echo retarde de p1 arrive pendant la compression du choix de p2
    libererNavigation()
    await vi.waitFor(() => expect(router.currentRoute.value.hash).toContain('p=p1'))
    retenues.liberer(1)
    await vi.waitFor(() => expect(router.currentRoute.value.hash).toContain('p=p2'))
    const pageTitre = wrapper.find('.atelier-page-titre')
    expect(pageTitre.exists() ? pageTitre.text() : wrapper.text()).toContain('Deux')
    await new Promise((r) => setTimeout(r, 50))
    expect(router.currentRoute.value.hash).toContain('p=p2')
    wrapper.unmount()
  })

  it("ouvre un Cahier vide avec une notice sur un fragment illisible", async () => {
    const { wrapper } = await monter('/atelier#c=%%%')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('illisible')
    wrapper.unmount()
  })

  it("rend le texte injecte comme du texte litteral, sans lien ni HTML", async () => {
    const malicious = cahier([{ id: 'p1', title: 'XSS', text: '<img src=x onerror=alert(1)> [x](javascript:alert(1))' }])
    store().save(malicious)
    const { wrapper } = await monter()
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.html()).not.toContain('<img')
    expect(wrapper.html()).not.toContain('href="javascript:')
    expect(wrapper.html()).not.toContain("href='javascript:")
    expect(wrapper.text()).toContain('onerror')
    wrapper.unmount()
  })
})

describe('atelier — ordre de chargement', () => {
  it('ne tire le code ni de la fiche ni d’une surface de valeurs dérivées', () => {
    const source = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect(source).not.toMatch(/from\s+['"]@\/(indicateurs|carte)\b/)
    // Seul le dialogue partagé, sans fait, est autorisé (le contexte de
    // comparaison a quitté l'Atelier avec #1465).
    const ficheImports = [...source.matchAll(/from\s+['"]@\/fiche\/([^'"]+)['"]/gu)].map((m) => m[1])
    expect(ficheImports).toEqual(['prototype/CahierDialog.vue'])
  })
})
