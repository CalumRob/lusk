import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { LIBELLES_DENSITE_V2 } from '@/contenu/territoireV2'

interface ClasseDensiteMetadata {
  code: string
  libelle_insee: string
  libelle_public: string
}

interface TerritoiresMetadata {
  density_classes: Record<string, ClasseDensiteMetadata>
}

/**
 * Les libellés de densité v2 sont possédés par `contenu/territoireV2.ts` et
 * repris du référentiel territorial (`public/data/territoires-metadata.json`) :
 * ce contrat de parité les empêche de diverger sans être visibles ici.
 */
describe('libellés de densité v2 - parité avec le référentiel territorial', () => {
  it('reprend exactement density_classes de public/data/territoires-metadata.json', () => {
    const metadata = JSON.parse(
      readFileSync(resolve(process.cwd(), '../public/data/territoires-metadata.json'), 'utf8'),
    ) as TerritoiresMetadata
    const attendus = Object.fromEntries(
      Object.entries(metadata.density_classes)
        .map(([code, classe]) => [code, { insee: classe.libelle_insee, public: classe.libelle_public }]),
    )
    expect(LIBELLES_DENSITE_V2).toEqual(attendus)
    expect(Object.keys(LIBELLES_DENSITE_V2).sort()).toEqual(['1', '2', '3', '4', '5', '6', '7'])
  })
})
