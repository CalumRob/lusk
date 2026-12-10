import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { THEMES_CANONIQUES } from '../payload/types'
import type { Theme, ThemeMetadata } from '../payload/types'
import { validerCatalogueNavigateur, validerThemeMetadata } from '../payload/validate'
import { THEME_METADATA_DIR } from './helpers/producerThemeMetadata'

/**
 * #868 — contrat du catalogue navigateur servi. Les fichiers public/data/theme_*.json
 * sont la PROJECTION SERVIE AU NAVIGATEUR (nginx en production, Vite en dev/build via
 * copy-payload-build) : ils ne portent plus les champs producer-only que ni le
 * navigateur ni les lecteurs du payload committé ne lisent (story_keys,
 * observed_collection_contracts, semantic_resources). Le canon producteur complet
 * vit dans le dépôt app, sous app/src/payload/theme-metadata/ (#1374).
 *
 * Ce spec verrouille les deux côtés : la projection servie se valide avec le
 * validateur navigateur (story_keys devenu optionnel) et exclut les champs retirés ;
 * le canon épinglé les porte toujours. Les clauses factuelles retenues (les deux
 * cadrages #827, libellés, source_records, indicator_pages, sources) restent servies.
 */

// Miroir de CHAMPS_HORS_NAVIGATEUR (l'ancien seam de publication, retiré avec
// la publication v1, #1354) : champs producer-only retirés de la projection
// servie — aucun lecteur navigateur, et les lecteurs pipeline du payload
// committé les lisent dans le canon extdata.
const CHAMPS_HORS_NAVIGATEUR = [
  'semantic_resources',
  'story_keys',
  'observed_collection_contracts',
  'indicator_directions',
  'comparison_scopes',
  'building_comparison',
  'service_share_scalar',
  'distribution_contracts',
  'owned_series_routes',
] as const

function lireJson(relatif: string): Record<string, any> {
  return JSON.parse(readFileSync(resolve(process.cwd(), '..', ...relatif.split('/')), 'utf8'))
}

function lireCanon(theme: string): Record<string, any> {
  return JSON.parse(readFileSync(resolve(THEME_METADATA_DIR, `theme_${theme}.json`), 'utf8'))
}

const PUBLIC = (theme: string) => `public/data/theme_${theme}.json`

describe('catalogue navigateur servi (#868) — projection réduite, canon complet conservé', () => {
  it.each(THEMES_CANONIQUES)('theme_%s.json servi : champs producer-only absents, figure de présentation non servie, contrat navigateur valide', (theme: Theme) => {
    const brut = lireJson(PUBLIC(theme))
    for (const champ of CHAMPS_HORS_NAVIGATEUR) {
      expect(champ in brut, `le champ producer-only « ${champ} » ne doit plus être servi`).toBe(false)
    }
    // #868 : la figure de présentation des sous-groupes est app-owned (ficheGrammar) —
    // elle n'est plus servie ; la lecture (reading) reste servie (carte).
    for (const groupe of brut.subgroups) {
      expect('figure' in groupe, `subgroups[].figure ne doit plus être servi (${groupe.key})`).toBe(false)
    }
    // la projection servie passe le validateur navigateur (contexte explicite)
    const metadata = validerCatalogueNavigateur(brut, PUBLIC(theme))
    expect(metadata.theme).toBe(theme)
    expect(metadata.subgroups.length).toBeGreaterThan(0)
    expect(Object.keys(metadata.indicator_labels).length).toBeGreaterThan(0)
    expect(metadata.source_records).toBeDefined()
    expect(metadata.indicator_pages).toBeDefined()
    // RED : le contexte producteur strict refuse la projection servie (story_keys absent)
    expect(() => validerThemeMetadata(brut, PUBLIC(theme))).toThrow(/story_keys/)
  })

  it.each(THEMES_CANONIQUES)('canon producteur theme_%s.json (app-owned) : champs complets toujours présents', (theme: Theme) => {
    const canon = lireCanon(theme)
    expect('story_keys' in canon).toBe(true)
    expect(Array.isArray(canon.story_keys)).toBe(true)
    expect('source_records' in canon).toBe(true)
    expect('subgroups' in canon).toBe(true)
    // Typed-reading retirement removed the former selected-reading declarations;
    // the producer canon must not silently recreate an empty or populated block.
    expect(canon.semantic_resources ?? []).toEqual([])
    if (theme === 'programmes') {
      expect('observed_collection_contracts' in canon).toBe(true)
    }
  })

  it('les deux clauses factuelles retenues (#827) restent servies bit à bit', () => {
    const mobilite = validerCatalogueNavigateur(lireJson(PUBLIC('mobilite')), PUBLIC('mobilite'))
    const programmes = validerCatalogueNavigateur(lireJson(PUBLIC('programmes')), PUBLIC('programmes'))
    void mobilite
    const cadrageTransport = mobilite.subgroups.find((g) => g.key === 'offre-transports-commun')?.framing
    const cadrageSubventions = programmes.subgroups.find((g) => g.key === 'subventions')?.framing
    expect(typeof cadrageTransport).toBe('string')
    expect(cadrageTransport!.length).toBeGreaterThan(0)
    expect(typeof cadrageSubventions).toBe('string')
    expect(cadrageSubventions!.length).toBeGreaterThan(0)
    // identiques au canon producteur (aucune copie de fait côté TypeScript)
    const canonMobilite = lireCanon('mobilite')
    const canonProgrammes = lireCanon('programmes')
    expect(cadrageTransport).toBe(canonMobilite.subgroups.find((g: any) => g.key === 'offre-transports-commun').framing)
    expect(cadrageSubventions).toBe(canonProgrammes.subgroups.find((g: any) => g.key === 'subventions').framing)
  })

  it('les registres et sources lus par la carte/fiche restent servis (indicator_keys, sources, labels)', () => {
    for (const theme of THEMES_CANONIQUES) {
      const metadata: ThemeMetadata = validerCatalogueNavigateur(lireJson(PUBLIC(theme)), PUBLIC(theme))
      expect(metadata.indicator_keys.length).toBeGreaterThan(0)
      expect(Object.keys(metadata.sources).sort()).toEqual([...metadata.indicator_keys].sort())
      expect(Object.keys(metadata.indicator_labels).sort()).toEqual([...metadata.indicator_keys].sort())
    }
  })
})
