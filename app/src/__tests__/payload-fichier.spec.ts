import { describe, expect, it } from 'vitest'

import { runReportFraisFixture, vintagesFixture } from '../payload/fixtures'
import { chargerFichier, type ChargerOptions, type Fichier, type ReponseFetch } from '../payload/loader'
import { PayloadError } from '../payload/validate'

/**
 * The per-file seam of the loader (issue #297): one named file in, its typed
 * section out. Same fetchImpl injection, same per-file validators, same
 * « 404 = table absente » contract (ADR-0013). The territory reference is
 * served by the v2 data layer; it is not fetched here (#1507).
 */

function stubFetch(fichiers: Record<string, unknown>): (url: string) => Promise<ReponseFetch> {
  return async (url: string) => {
    const nom = url.split('/').pop() ?? url
    if (nom in fichiers) {
      return { ok: true, status: 200, json: async () => fichiers[nom] }
    }
    return { ok: false, status: 404, json: async () => { throw new Error('404') } }
  }
}

function optionsPour(fichiers: Record<string, unknown>): ChargerOptions {
  return { baseUrl: 'data/', fetchImpl: stubFetch(fichiers) }
}

const classes = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [String(index + 1), {
  code: String(index + 1),
  libelle_insee: `Libellé INSEE ${index + 1}`,
  libelle_public: `Libellé public ${index + 1}`,
}]))

const territoireMetadata = {
  schema_version: '1',
  territory_reference_label: 'Référentiel territorial',
  density_classes: classes,
  source_records: {
    classe_densite_communale: {
      dataset: 'Grille de densité 2025',
      publisher: 'INSEE',
      url: 'https://www.insee.fr/fr/statistiques/fichier/8571524/fichier_diffusion_2026.xlsx',
      licence: 'Licence Ouverte 2.0',
      sha256: '8ebf3011743db45ab94c4ffb74d1bcb06929f0076ecd5b8247011bca861ca978',
      vintage: 'Classification 2025',
      freshness: 'Publication INSEE du 15 mai 2026',
    },
  },
}

const fichiers = {
  'territoires-metadata.json': territoireMetadata,
  'run-report.json': runReportFraisFixture,
  'vintages.json': vintagesFixture,
}

describe('chargerFichier — the retained per-file seam', () => {
  it('fetches and validates retained named files, returning their typed sections', async () => {
    const options = optionsPour(fichiers)

    const metadata = await chargerFichier('territoires-metadata', options)
    expect(metadata?.density_classes).toHaveProperty('7')

    const runReport = await chargerFichier('run-report', options)
    expect(runReport).toEqual(runReportFraisFixture)

    const vintages = await chargerFichier('vintages', options)
    expect(vintages).toEqual(vintagesFixture)
  })

  it('has no per-file entry for the retired programmes.json (#893) — the name is not a file anymore', () => {
    // @ts-expect-error — 'programmes' n'est plus un Fichier depuis #893
    const nom: Fichier = 'programmes'
    expect(nom).toBe('programmes')
  })

  it('has no per-file entry for the retired apercu.json (#894) — the name is not a file anymore', () => {
    // @ts-expect-error — 'apercu' n'est plus un Fichier depuis #894
    const nom: Fichier = 'apercu'
    expect(nom).toBe('apercu')
  })

  it('treats a 404 on an optional file as absent — the « 404 = table absente » contract (ADR-0013)', async () => {
    const options = optionsPour({})

    await expect(chargerFichier('territoires-metadata', options)).resolves.toBeNull()
    await expect(chargerFichier('run-report', options)).resolves.toBeNull()
    await expect(chargerFichier('vintages', options)).resolves.toBeNull()
  })

  it('refuses an unknown file name instead of fetching it', async () => {
    const demandes: string[] = []
    const options: ChargerOptions = {
      baseUrl: 'data/',
      fetchImpl: async (url) => {
        demandes.push(url)
        return { ok: false, status: 404, json: async () => null }
      },
    }
    const charger = chargerFichier as (nom: string, options?: ChargerOptions) => Promise<unknown>
    await expect(charger('theme_demographie', options)).rejects.toBeInstanceOf(PayloadError)
    expect(demandes).toEqual([])
  })

  it('refuses to fetch the territory reference: it comes from the v2 data layer (#1507)', async () => {
    const demandes: string[] = []
    const options: ChargerOptions = {
      baseUrl: 'data/',
      fetchImpl: async (url) => {
        demandes.push(url)
        return { ok: false, status: 404, json: async () => null }
      },
    }
    const charger = chargerFichier as (nom: Fichier, options?: ChargerOptions) => Promise<unknown>
    await expect(charger('territoires', options)).rejects.toBeInstanceOf(PayloadError)
    expect(demandes).toEqual([])
  })

  it('treats a null body on an optional file as absent — l’absence honnête, jamais une erreur (relecture #297)', async () => {
    const options = optionsPour({ 'run-report.json': null, 'vintages.json': null })

    await expect(chargerFichier('run-report', options)).resolves.toBeNull()
    await expect(chargerFichier('vintages', options)).resolves.toBeNull()
  })

  it('raises a typed fetch error on network failure', async () => {
    const fetchImpl = async () => {
      throw new TypeError('Failed to fetch')
    }

    await expect(
      chargerFichier('run-report', { baseUrl: 'data/', fetchImpl }),
    ).rejects.toMatchObject({ kind: 'fetch' })
  })

  it('raises a typed fetch error on an HTTP error status', async () => {
    const fetchImpl = async () => ({ ok: false, status: 500, json: async () => ({}) })

    await expect(
      chargerFichier('run-report', { baseUrl: 'data/', fetchImpl }),
    ).rejects.toMatchObject({ kind: 'fetch', file: 'run-report.json' })
  })

  it('raises a typed fetch error when a file is not valid JSON', async () => {
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token')
      },
    })

    await expect(
      chargerFichier('vintages', { baseUrl: 'data/', fetchImpl }),
    ).rejects.toMatchObject({ kind: 'fetch', file: 'vintages.json' })
  })

  it('fetches the bare name under the default /data/ hosting with the .json suffix', async () => {
    const demandees: string[] = []
    const fetchImpl = async (url: string) => {
      demandees.push(url)
      return { ok: false, status: 404, json: async () => ({}) }
    }

    await chargerFichier('run-report', { fetchImpl }).catch(() => {})

    expect(demandees[0]).toBe('/data/run-report.json')
  })
})
