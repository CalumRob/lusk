import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FAMILLES_SEMANTIQUES } from '@/payload/types'

// Les SIX thèmes construits (#408) : le canon épinglé de Programmes et
// subventions est soumis à la même parité canon ↔ snapshot public que les
// cinq autres.
const themes = ['demographie', 'habitat', 'economie', 'mobilite', 'milieux', 'programmes'] as const
const canonicalDir = join(process.cwd(), '..', 'pipeline', 'inst', 'extdata', 'theme-metadata')
const publicDir = join(process.cwd(), '..', 'public', 'data')
const themeMetadataR = join(process.cwd(), '..', 'pipeline', 'R', 'theme_metadata.R')

function lire(dir: string, theme: string): unknown {
  return JSON.parse(readFileSync(join(dir, `theme_${theme}.json`), 'utf8'))
}
describe('métadonnées de thème — autorité canonique et snapshot public', () => {
  it('garde le snapshot public sémantiquement identique au fichier épinglé', () => {
    // Mobilité raccordement: the incumbent public bundle intentionally remains
    // paired with its historical metadata until publication. Candidate 73-axis
    // metadata is validated separately against the active API descriptor.
    // Producer-side semantic_resources are discovered from /api/resources;
    // they are not app presentation metadata and must not be copied into the
    // public static theme bundle. #868 : la projection navigateur (projection_
    // navigateur, retirée avec la publication v1, #1354) excluait aussi story_keys et
    // observed_collection_contracts, scalar_contracts, profile_contracts, et
    // map_layers du snapshot public — registres producer-only
    // que ni le navigateur ni les lecteurs du payload committé ne lisent.
    const horsNavigateur = ['semantic_resources', 'story_keys', 'observed_collection_contracts',
      'indicator_directions', 'comparison_scopes', 'building_comparison',
      'service_share_scalar', 'distribution_contracts', 'owned_series_routes', 'scalar_contracts',
      'profile_contracts', 'map_layers']
    for (const theme of themes.filter((item) => item !== 'mobilite')) {
      const canonical = lire(canonicalDir, theme) as Record<string, unknown>
      const snapshot = lire(publicDir, theme) as Record<string, unknown>
      const presentation = { ...canonical }
      for (const champ of horsNavigateur) delete presentation[champ]
      // le libellé du thème n'est pas rendu par l'app (NOMS_THEMES, #1292) ; le
      // snapshot public généré suit la prochaine publication — pas de parité sur `label`
      delete presentation.label
      // #868 : la figure de présentation des sous-groupes est app-owned — non servie
      if (Array.isArray(presentation.subgroups)) {
        presentation.subgroups = presentation.subgroups.map((g: Record<string, unknown>) => {
          const { figure: _figure, ...reste } = g
          return reste
        })
      }
      for (const champ of horsNavigateur) {
        expect(snapshot, `${theme} snapshot excludes ${champ}`).not.toHaveProperty(champ)
      }
      for (const groupe of (snapshot.subgroups ?? []) as Array<Record<string, unknown>>) {
        expect(groupe, `${theme} subgroup figure not served`).not.toHaveProperty('figure')
      }
      const snapshotSansLabel = { ...snapshot }
      delete snapshotSansLabel.label
      expect(snapshotSansLabel, theme).toEqual(presentation)
    }
  })

  it('ne porte AUCUN lien vers /methodologie — Méthodes est retirée par la bascule (#410)', () => {
    // Le verrou d'énumération de la bascule : les lectures possédées par le
    // payload pointent leur nouvelle maison (/sources) dans le CANON et le
    // SNAPSHOT — une résurgence du lien retiré échoue ici, des deux côtés.
    for (const theme of themes) {
      const canon = readFileSync(join(canonicalDir, `theme_${theme}.json`), 'utf8')
      expect(canon, `canon ${theme}`).not.toContain('/methodologie')
      const snapshot = readFileSync(join(publicDir, `theme_${theme}.json`), 'utf8')
      expect(snapshot, `snapshot ${theme}`).not.toContain('/methodologie')
    }
  })

  it('porte la MÊME liste fermée des six familles sémantiques que le pipeline (#437)', () => {
    // La parité app/pipeline du vocabulaire des familles de Repères : la
    // constante TS (FAMILLES_SEMANTIQUES, types.ts) doit être IDENTIQUE — même
    // ordre, mêmes six valeurs — à sa déclaration miroir R (FAMILLES_SEMANTIQUES,
    // pipeline/R/theme_metadata.R). Une dérive de l'un ou l'autre échoue ici.
    const source = readFileSync(themeMetadataR, 'utf8')
    const declaration = source.match(/FAMILLES_SEMANTIQUES\s*<-\s*c\(([^)]*)\)/)
    expect(declaration, 'la constante miroir R est déclarée').not.toBeNull()
    const cotes = declaration![1].match(/"([^"]+)"/g) ?? []
    const famillesR = cotes.map((cote) => cote.slice(1, -1))
    expect(famillesR).toEqual([...FAMILLES_SEMANTIQUES])
  })

  it('déclare la figure liste/lq de la lecture de spécialisation dans le canon (jamais plus de clobber)', () => {
    const metadata = lire(canonicalDir, 'economie') as {
      subgroups: Array<{ key: string; reading?: { story_key?: string; figure?: { family?: string; indicator?: string } } }>
    }
    const sante = metadata.subgroups.find((sg) => sg.key === 'sante-et-taille')
    expect(sante?.reading?.story_key, 'story_key').toBe('ce-que-la-commune-abrite')
    expect(sante?.reading?.figure, 'la figure liste/lq porte le top-5 — sa perte rend la lecture muette après le rang 1').toEqual({
      family: 'list',
      indicator: 'lq',
    })
  })

  it('déclare chaque source actuellement consommée et ses lignes de fraîcheur dans le canon', () => {
    for (const theme of themes) {
      const metadata = lire(canonicalDir, theme) as { sources: Record<string, string>; source_records?: Record<string, { dataset: string; publisher: string; url: string; licence: string; vintage: string; freshness: string; vintages?: unknown[] }> }
      expect(metadata.source_records, theme).toBeDefined()
      for (const [indicator, sourceId] of Object.entries(metadata.sources)) {
        const record = metadata.source_records![sourceId]
        expect(record, `${theme}.${indicator} → ${sourceId}`).toBeDefined()
        expect(record.dataset && record.publisher && record.url && record.licence && record.vintage && record.freshness).toBeTruthy()
        expect(record.vintages?.length, `${theme}.${sourceId} sans vintages canonisés`).toBeGreaterThan(0)
      }
    }
  })

  it('publie les sept pages conceptuelles composition/pyramide du périmètre #403', () => {
    const expected = {
      demographie: { structure_age: 'pyramid' },
      habitat: { mix_logements: 'composition', statut: 'composition', age_du_bati: 'composition', type: 'composition' },
      mobilite: { voitures_menage: 'composition', offre_cyclable: 'composition' },
    } as const
    for (const [theme, pages] of Object.entries(expected)) {
      const metadata = lire(canonicalDir, theme) as { indicator_pages: Record<string, { family: string; sources: string[]; comparison?: { details?: string[]; sex?: string }; composition?: { parts: string[] }; pyramid?: { dimensions: string[] } }> }
      for (const [indicator, family] of Object.entries(pages)) {
        const page = metadata.indicator_pages[indicator]
        expect(page, `${theme}.${indicator}`).toBeDefined()
        expect(page.family).toBe(family)
        expect(page.sources.length).toBeGreaterThan(0)
        expect(page.comparison?.details?.length ?? page.pyramid?.dimensions.length).toBeGreaterThan(0)
        if (family === 'composition') expect(page.composition?.parts.length).toBeGreaterThan(0)
        if (family === 'pyramid') expect(page.comparison?.sex).toMatch(/^[FM]$/)
      }
    }
  })

  it('garde l’offre cyclable dans le domaine des longueurs protégées/partagées', () => {
    const page = (lire(canonicalDir, 'mobilite') as any).indicator_pages.offre_cyclable
    expect(page.composition.parts).toEqual(['protege_longueur', 'partage_longueur'])
    expect(page.comparison.details).toEqual(['protege_longueur', 'protege_km_1000', 'partage_longueur', 'partage_km_1000', 'total_longueur'])
    expect(page.comparison.unit).toBe('km')
    expect(page.composition.parts.some((part: string) => part.includes('km_1000'))).toBe(false)
  })
})
