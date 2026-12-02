import { describe, expect, it } from 'vitest'

import {
  CAHIER_SCHEMA_VERSION, DEFAULT_CAHIER_TITLE, emptyCahier, emptyPage, parseCahier,
  type Cahier,
} from '../cahier/document'

/**
 * Le document Cahier (ADR-0051, #1271) : Pages → Rangées → Blocs.
 *
 * Le module est pur (aucun Vue, aucune I/O). Ce test fixe son bord public :
 * une forme vide qui contient déjà une Page, un aller-retour JSON sans perte,
 * et un refus nommé de tout document invalide ou d'une version inconnue.
 */
const texte = (id: string, markdown: string) => ({ kind: 'text' as const, id, markdown })

function cahierDeuxPages(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-1',
    title: 'Habitat',
    pages: [
      {
        id: 'page-1',
        title: 'Introduction',
        rangees: [
          { id: 'rangee-1', colonnes: [{ blocs: [texte('bloc-1', '## Un titre\nUn **mot**.')] }] },
        ],
      },
      {
        id: 'page-2',
        title: 'Données',
        rangees: [
          {
            id: 'rangee-2',
            colonnes: [
              { blocs: [texte('bloc-2', 'Une colonne')] },
              { blocs: [texte('bloc-3', 'Une autre colonne')] },
            ],
          },
        ],
      },
    ],
  }
}

describe('cahier — document pur', () => {
  it('ouvre un Cahier vide avec une Page vide et le titre par défaut', () => {
    const cahier = emptyCahier('cahier-vide')

    expect(cahier).toEqual({
      schemaVersion: 1,
      id: 'cahier-vide',
      title: DEFAULT_CAHIER_TITLE,
      pages: [{ id: expect.any(String), title: expect.any(String), rangees: [] }],
    })
  })

  it('crée une Page vide avec les identifiants fournis', () => {
    expect(emptyPage('page-x', 'Mon chapitre')).toEqual({
      id: 'page-x',
      title: 'Mon chapitre',
      rangees: [],
    })
  })

  it('fait un aller-retour JSON sans perte, Rangées et colonnes comprises', () => {
    const cahier = cahierDeuxPages()
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))

    expect(relu).toEqual({ ok: true, cahier })
    expect((relu as { ok: true; cahier: Cahier }).cahier).toEqual(cahier)
  })

  it('refuse une version inconnue par son nom', () => {
    const resultat = parseCahier({ ...cahierDeuxPages(), schemaVersion: 2 })

    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.rejection).toBe('unknown-version')
    expect(resultat.detail).toContain('schemaVersion')
  })

  it.each([
    ['un Cahier sans Page', { ...cahierDeuxPages(), pages: [] }, 'pages'],
    ['un texte qui remplace les Pages', { ...cahierDeuxPages(), pages: 'non' }, 'pages'],
    ['une Page sans titre', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', rangees: [] }],
    }, 'pages[0].title'],
    ['une Rangée sans colonne', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', colonnes: [] }] }],
    }, 'pages[0].rangees[0].colonnes'],
    ['une Rangée à quatre colonnes', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{ id: 'r', colonnes: Array.from({ length: 4 }, (_, index) => ({ blocs: [texte(`b${index}`, 'x')] })) }],
      }],
    }, 'pages[0].rangees[0].colonnes'],
    ['un Bloc de type inconnu', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', colonnes: [{ blocs: [{ kind: 'figure', id: 'b', markdown: '' }] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].kind'],
    ['un Markdown qui n’est pas une chaîne', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', colonnes: [{ blocs: [{ kind: 'text', id: 'b', markdown: 3 }] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].markdown'],
    ['une clé inconnue dans un Bloc', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', colonnes: [{ blocs: [{ ...texte('b', 'x'), surprise: 1 }] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0]'],
    ['deux Blocs du même id', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', colonnes: [{ blocs: [texte('b', 'x'), texte('b', 'y')] }] }] }],
    }, 'blocs[1].id'],
    ['deux Pages du même id', {
      ...cahierDeuxPages(),
      pages: [emptyPage('p', 'A'), emptyPage('p', 'B')],
    }, 'pages[1].id'],
  ])('refuse %s en nommant le champ fautif', (_cas, value, champ) => {
    const resultat = parseCahier(value)

    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.rejection).toBe('invalid')
    expect(resultat.detail).toContain(champ)
  })

  it('refuse une valeur qui n’est pas un objet', () => {
    for (const value of [null, undefined, 'cahier', 42, []]) {
      const resultat = parseCahier(value)
      expect(resultat.ok).toBe(false)
      if (!resultat.ok) expect(resultat.rejection).toBe('invalid')
    }
  })
})
