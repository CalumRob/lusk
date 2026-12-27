import { createMemoryHistory, createRouter } from 'vue-router'

import { describe, expect, it } from 'vitest'

import { routes } from '../router'
import NotFoundView from '../views/NotFoundView.vue'

/**
 * The route table is the app's skeleton (#410 — la bascule atomique) : les
 * fiches, les listes, Sources, À propos et l'Atelier. `/methodologie` est
 * RETIRÉ (Méthodes vit désormais dans Sources et À propos — #406) ; `/carte`
 * reste routée mais SANS AUCUN LIEN face-utilisateur (ruling produit
 * 2026-08-26). Les Pages d'indicateur et leur catalogue sont RETIRÉS avec
 * l'API v1 (#1507) : leurs anciennes adresses répondent la page introuvable,
 * sans redirection, et le catch-all ferme la table.
 */

const CARTES_ATTENDUES = [
  '/',
  '/carte',
  '/communes',
  '/epcis',
  '/departements',
  '/territoire/:type/:id',
  '/sources',
  '/a-propos',
  // L'Atelier (#1080) — page d'exploration du lecteur, ouverte par la navigation.
  '/atelier',
  // Un Cahier publié du dépôt (#1279), référencé par son identité de contenu.
  '/cahiers/:identite',
  // Les adresses retirées (#1507) — la page introuvable, sans redirection.
  '/:pathMatch(.*)*',
]

describe('router — route table', () => {
  it('registers every site-map route, in order', () => {
    expect(routes.map((r) => r.path)).toEqual(CARTES_ATTENDUES)
  })

  it('retires /methodologie — no partial alias survives the cutover (#410)', () => {
    const chemins: string[] = routes.map((r) => r.path)
    const noms: string[] = routes.map((r) => String(r.name))
    expect(chemins).not.toContain('/methodologie')
    expect(noms).not.toContain('methodologie')
  })

  it('retires every indicator route — catalogue and indicator pages are gone (#1507)', () => {
    const chemins: string[] = routes.map((r) => r.path)
    const noms: string[] = routes.map((r) => String(r.name))
    expect(chemins.filter((chemin) => chemin.startsWith('/indicateurs'))).toEqual([])
    expect(noms.filter((nom) => nom.startsWith('indicateur'))).toEqual([])
  })

  it('closes the table with a named catch-all rendering the not-found page (#1507)', () => {
    const catchAll = routes[routes.length - 1]
    expect(catchAll.path).toBe('/:pathMatch(.*)*')
    expect(catchAll.name).toBe('introuvable')
    expect(catchAll.component).toBe(NotFoundView)
    expect(catchAll.meta?.title).toBe('Page introuvable')
  })

  it('keeps /carte routed — épargnée par ruling PO (2026-08-26), outil sans lien (#410)', () => {
    const carte = routes.find((r) => r.path === '/carte')
    expect(carte).toBeDefined()
    expect(carte?.name).toBe('carte')
  })

  it('lazy-loads the map and the Atelier', () => {
    const carte = routes.find((r) => r.path === '/carte')
    const atelier = routes.find((r) => r.path === '/atelier')
    expect(typeof carte?.component).toBe('function')
    expect(typeof atelier?.component).toBe('function')
  })

  it('gives each route a stable name', () => {
    const names = routes.map((r) => r.name)
    for (const name of names) expect(name).toBeTruthy()
    expect(new Set(names).size).toBe(names.length)
  })

  it('donne à l’Atelier un titre de page dédié (#1080)', () => {
    const atelier = routes.find((r) => r.path === '/atelier')
    expect(atelier).toBeDefined()
    expect(atelier?.name).toBe('atelier')
    expect(atelier?.meta?.title).toBe('Atelier')
  })

  it('passes route params as props on the territoire route', () => {
    const territoire = routes.find((r) => r.path === '/territoire/:type/:id')
    expect(territoire?.props).toBe(true)
  })
})

describe('router — navigation resolves to the French views', () => {
  it.each([
    ['/', 'accueil'],
    ['/carte', 'carte'],
    ['/communes', 'communes'],
    ['/epcis', 'epcis'],
    ['/departements', 'departements'],
    ['/territoire/commune/35000', 'territoire'],
    ['/sources', 'sources'],
    ['/a-propos', 'a-propos'],
    ['/atelier', 'atelier'],
  ])('resolves "%s" to its registered component', async (path, name) => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(path)
    await router.isReady()

    const matched = router.currentRoute.value.matched[0]
    expect(matched).toBeTruthy()
    expect(matched.components?.default).toBeTruthy()
    expect(router.currentRoute.value.fullPath).toBe(path)
    expect(router.currentRoute.value.name).toBe(name)
  })

  it.each([
    '/indicateurs',
    '/indicateurs/demographie/densite',
    '/indicateurs/mobilite/offre_cyclable',
    '/methodologie',
    '/une-route-inconnue',
  ])('renders the not-found page for the removed/unknown path "%s" without redirecting', async (path) => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(path)
    await router.isReady()

    expect(router.currentRoute.value.fullPath).toBe(path)
    expect(router.currentRoute.value.name).toBe('introuvable')
    expect(router.currentRoute.value.matched[0]?.components?.default).toBe(NotFoundView)
  })
})
