import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { THEME_METADATA_DIR } from './helpers/producerThemeMetadata'

// Les SIX thèmes construits (#408) : le canon épinglé de Programmes et
// subventions est soumis aux mêmes invariants canoniques que les cinq autres.
const themes = ['demographie', 'habitat', 'economie', 'mobilite', 'milieux', 'programmes'] as const

function lire(theme: string): unknown {
  return JSON.parse(readFileSync(join(THEME_METADATA_DIR, `theme_${theme}.json`), 'utf8'))
}

describe('métadonnées de thème — invariants canoniques', () => {
  it('ne porte AUCUN lien vers /methodologie — Méthodes est retirée par la bascule (#410)', () => {
    // Le verrou d'énumération de la bascule : les lectures possédées par le
    // payload pointent leur nouvelle maison (/sources) — une résurgence du lien
    // retiré échoue ici.
    for (const theme of themes) {
      const raw = readFileSync(join(THEME_METADATA_DIR, `theme_${theme}.json`), 'utf8')
      expect(raw, `canon ${theme}`).not.toContain('/methodologie')
    }
  })

  it('déclare la figure liste/lq de la lecture de spécialisation dans le canon (jamais plus de clobber)', () => {
    const metadata = lire('economie') as {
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
      const metadata = lire(theme) as {
        sources: Record<string, string>
        source_records?: Record<string, { dataset: string; publisher: string; url: string; licence: string; vintage: string; freshness: string; vintages?: unknown[] }>
      }
      expect(metadata.source_records, theme).toBeDefined()
      for (const [indicator, sourceId] of Object.entries(metadata.sources)) {
        const record = metadata.source_records![sourceId]
        expect(record, `${theme}.${indicator} → ${sourceId}`).toBeDefined()
        expect(record.dataset && record.publisher && record.url && record.licence && record.vintage && record.freshness).toBeTruthy()
        expect(record.vintages?.length, `${theme}.${sourceId} sans vintages canonisés`).toBeGreaterThan(0)
      }
    }
  })
})
