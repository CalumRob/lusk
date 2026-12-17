import { expect, it } from 'vitest'

/**
 * Le garde par défaut fail-closed reste en place pour l'API v2 : sans fixture
 * opt-in, les routes de données répondent 404 (jamais un succès inventé).
 * Les routes v1 (`/api/resources`) ont disparu avec l'API v1 (#1507).
 */
it('keeps the v2 catalogue fail-closed unless a spec opts into an API fixture', async () => {
  const response = await fetch('/api/v2/catalogue')
  expect(response.ok).toBe(false)
  expect(response.status).toBe(404)
})

it('keeps an otherwise valid v2 values read fail-closed by default', async () => {
  const response = await fetch('/api/v2/values/mix_logements', { method: 'GET' })
  expect(response.ok).toBe(false)
  expect(response.status).toBe(404)
})
