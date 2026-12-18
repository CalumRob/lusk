// Câblage RÉEL des routes API interceptées par la preuve mobile overflow :
//   - API_ROUTE_TABLE : patterns dans l'ORDRE D'ENREGISTREMENT page.route
//     (Playwright : le DERNIER handler enregistré qui matche gagne) — le
//     catch-all fail-closed 599 est donc EN PREMIER.
//   - makeApiHandlers(deps) : les vrais handlers (fixture v2, catch-all 599).
//   - installApiRoutes(page, handlers) : la vraie boucle d'installation.
//
// Depuis #1505 la page Territoire lit la couche v2 (`/api/v2/catalogue`,
// `/api/v2/targets/...`, `/api/v2/values/<ressource>`). Les routes v1
// (`/api/resources`, `/api/resources/read-batch`) ne sont plus servies : le
// catch-all fail-closed les refuse comme toute autre route inattendue.

export const API_ROUTE_TABLE = [
  // fail-closed en premier : aucune requête API hors fixtures n'atteint le proxy public
  { pattern: '**/api/**', kind: 'fail-closed-599' },
  // #1505 : la page Territoire lit la couche v2. Par défaut les réponses v2
  // viennent de la fixture locale hermétique ; l'API v2 locale n'est relayée
  // que derrière l'option explicite LUSK_OVERFLOW_LOCAL_API=1.
  { pattern: '**/api/v2/**', kind: 'v2' },
]

/**
 * Les vrais handlers, câblés sur la fixture v2. deps :
 *   v2Fixture(url) -> { status, body } réponse hermétique v2
 *   v2Passthrough  -> true pour relayer l'API v2 locale (LUSK_API_ORIGIN)
 *   readCalls      -> compteurs partagés (v2Requests)
 */
export function makeApiHandlers(deps) {
  return {
    'fail-closed-599': async (route) => {
      await route.fulfill({ status: 599, contentType: 'application/json',
        body: JSON.stringify({ error: 'unexpected API traffic in fixture-only proof' }) })
    },
    'v2': async (route) => {
      const url = new URL(route.request().url())
      deps.readCalls.v2Requests ??= []
      deps.readCalls.v2Requests.push(`${url.pathname}${url.search}`)
      if (deps.v2Passthrough) {
        await route.continue()
        return
      }
      if (!deps.v2Fixture) throw new Error('v2 fixture handler missing')
      let response
      try {
        response = await deps.v2Fixture(url)
      } catch (error) {
        console.error('[v2 fixture]', `${url.pathname}${url.search}`, error?.message ?? error)
        response = { status: 500, body: { detail: { code: 'fixture_error', message: String(error?.message ?? error) } } }
      }
      await route.fulfill({
        status: response?.status ?? 404,
        contentType: 'application/json',
        body: JSON.stringify(response?.body ?? { detail: { code: 'not_found', message: 'Route v2 absente de la fixture.' } }),
      })
    },
  }
}

/**
 * La vraie boucle d'installation : enregistre chaque pattern de la table DANS
 * L'ORDRE via page.route(pattern, handlers[kind]).
 */
export async function installApiRoutes(page, handlers, table = API_ROUTE_TABLE) {
  for (const entry of table) {
    await page.route(entry.pattern, handlers[entry.kind])
  }
}
