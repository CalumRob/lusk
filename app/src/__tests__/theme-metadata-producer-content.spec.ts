import { describe, expect, it } from 'vitest'

import { readThemeMetadata } from './helpers/producerThemeMetadata'

/**
 * #1374 : contenu producteur du canon Mobilité qui n'était couvert par aucun
 * test vitest. Porté depuis les tests R supprimés avec le miroir R de
 * `pipeline/R/theme_metadata.R` (test-theme-metadata.R § « méthodologie des
 * places de stationnement » et test-theme-metadata-mobilite-raccordement-credit.R),
 * avec les mêmes attentes, lues dans l'unique copie app-owned.
 */
const mobilite = readThemeMetadata('mobilite')

describe('métadonnées Mobilité app-owned — contenu producteur porté de R', () => {
  it('la source OSM porte la méthodologie des places de stationnement', () => {
    const methodology = mobilite.source_records.osm_reseaux.methodology
    expect(methodology).toBeTypeOf('object')
    expect(methodology.factors[0].key).toBe('surface')
    expect(methodology.factors[0].unit).toBe('m²/place')
  })

  it('le crédit publié de la matrice GTFS nationale est exact et sans formule vague', () => {
    const record = mobilite.source_records.raccordement_gtfs_national
    expect(record.licence).toBe('ODbL – © OpenStreetMap contributors (GTFS SNCF/Korrigo)')
    expect(record.licence).not.toContain('licences des sources ouvertes')
    // L'éditeur et l'URL publics restent ceux du producteur, jamais réécrits ici.
    expect(record.publisher).toBe('Lusk')
    expect(record.url).toBe('https://github.com/CalumRob/lusk')
  })

  it('le crédit éditorial ne déplace AUCUN fait de provenance du raccordement', () => {
    const record = mobilite.source_records.raccordement_gtfs_national
    const clock = record.vintages[0]
    expect(record.vintage).toBe('Mesure du 2026-10-21 ; flux acquis le 2026-10-10')
    expect(record.freshness).toBe('10 octobre 2026')
    expect(clock.version).toBe('national-gtfs-outbound-v1')
    expect(clock.dateReference).toBe('2026-10-10')
    expect(clock.datePublication).toBe('2026-10-10')

    // Le contrat numérique de la courbe est intact : 73 pas de 5 min, seuil 90.
    const page = mobilite.indicator_pages.raccordement_courbe
    expect(page.family).toBe('trajectory')
    const grille = record.methodology.publication_grid_minutes.map(Number)
    expect(grille).toHaveLength(73)
    expect(grille[0]).toBe(0)
    expect(grille[72]).toBe(360)
    const seuil = record.methodology.factors.filter(
      (facteur: { key: string }) => facteur.key === 'scalar_minute')
    expect(seuil).toHaveLength(1)
    expect(Number(seuil[0].value)).toBe(90)
    expect(page.trajectory.marker.detail).toBe('t0090')
    expect(page.comparison.details).toEqual(
      grille.map((minute: number) => `t${String(minute).padStart(4, '0')}`))
  })
})
