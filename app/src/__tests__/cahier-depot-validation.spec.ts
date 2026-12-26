// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { estIdentiteContenu, identiteContenu, validerCahierPublie } from '../cahier/publication'

const repertoire = fileURLToPath(new URL('../contenu/cahiers/', import.meta.url))

/**
 * L'intégrité du dépôt réel dans la suite par défaut (#1279) : chaque
 * fichier publié doit passer la loi du Cahier (`validerCahierPublie`,
 * schéma ADR-0052) et porter l'identité que son contenu calcule. La même
 * loi refuse le build dans l'émetteur (`depot-publie-build`) ; ce test la
 * fait échouer dès `npm test`, par le nom du fichier fautif.
 */
describe('dépôt des Cahiers publiés — porte de validation', () => {
  it('chaque fichier .json du dépôt est nommé par une identité et la porte', async () => {
    if (!existsSync(repertoire)) return
    const noms = readdirSync(repertoire).filter((nom) => nom.endsWith('.json'))
    for (const nom of noms) {
      const identiteNom = nom.slice(0, -'.json'.length)
      expect(estIdentiteContenu(identiteNom), `${nom} : le nom doit être une identité de contenu`).toBe(true)
      const brut = JSON.parse(readFileSync(path.join(repertoire, nom), 'utf8')) as unknown
      const validation = validerCahierPublie(brut)
      if (!validation.ok) throw new Error(`${nom} rejeté (${validation.raison}) : ${validation.detail}`)
      expect(await identiteContenu(validation.cahier), `${nom} : le contenu ne porte pas l’identité de son nom`).toBe(identiteNom)
    }
  })
})
