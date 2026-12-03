import { describe, expect, it } from 'vitest'

import {
  CAHIER_SCHEMA_VERSION, cahierFigures, cahierMontreSources, emptyCahier, emptyPage, modifierBlocs, pageBlocCount,
  parseCahier, type Cahier,
} from '../cahier/cahier'
import type { CahierFigureSpec } from '../cahier/figure/types'
import { FIGURE_ALIGNMENTS } from '../cahier/figure/types'
import { DEFAULT_CAHIER_TITLE } from '../cahier/content'

/**
 * Le Cahier (ADR-0051, #1271/#1273) : Pages → Rangées → Blocs.
 *
 * Le module est pur (aucun Vue, aucune I/O). Ce test fixe son bord public :
 * une forme vide qui contient déjà une Page, un aller-retour JSON sans perte,
 * un refus nommé de tout Cahier invalide ou d'une version inconnue, la
 * migration des Cahiers enregistrés en version 1, et l'unique mise à jour
 * immuable d'un Bloc.
 */
const texte = (id: string, markdown: string) => ({ kind: 'text' as const, id, markdown })

/** Un Cahier de texte seulement : le Bloc lu porte un Markdown. */
function markdownBloc(bloc: { kind: string; markdown?: string } | undefined): string | undefined {
  return bloc?.kind === 'text' ? bloc.markdown : undefined
}

const figureNuage = (): CahierFigureSpec => ({
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {
    x: { resource: 'prix_m2', coordinates: { year: '2022' } },
    y: { resource: 'prix_m2', coordinates: { year: '2021' } },
  },
  display: { title: true, axisTitles: true, legend: true, sources: true },
  texts: {},
})

function cahierDeuxPages(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-1',
    title: 'Habitat',
    pages: [
      {
        id: 'page-1',
        title: 'Introduction',
        rangees: [{
          id: 'rangee-1',
          alignement: 'haut',
          colonnes: [{ poids: 1, blocs: [texte('bloc-1', '## Un titre\nUn **mot**.')] }],
        }],
      },
      {
        id: 'page-2',
        title: 'Données',
        rangees: [{
          id: 'rangee-2',
          alignement: 'haut',
          colonnes: [
            { poids: 1, blocs: [texte('bloc-2', 'Une colonne')] },
            { poids: 1, blocs: [texte('bloc-3', 'Une autre colonne')] },
          ],
        }],
      },
    ],
  }
}

describe('cahier — modèle pur', () => {
  it('ouvre un Cahier vide avec une Page vide et le titre par défaut', () => {
    const cahier = emptyCahier('cahier-vide')

    expect(cahier).toEqual({
      schemaVersion: 2,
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

  it('fait un aller-retour JSON sans perte, Rangées, Encadrés et colonnes compris', () => {
    const cahier = cahierDeuxPages()
    cahier.pages[1]!.rangees[0]!.encadre = 'encadre-1'
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))

    expect(relu).toEqual({ ok: true, cahier })
    expect((relu as { ok: true; cahier: Cahier }).cahier).toEqual(cahier)
  })

  it('fait un aller-retour d’une Figure : grammaire, Cellules, éléments affichés et textes', () => {
    const figure = {
      ...figureNuage(),
      texts: { title: 'Un titre', x: 'Abscisses' },
      display: { title: true, axisTitles: false, legend: true, sources: false },
    }
    const cahier: Cahier = {
      ...cahierDeuxPages(),
      pages: [{
        id: 'page-1', title: 'T',
        rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'f1', figure }] }] }],
      }],
    }

    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu).toEqual({ ok: true, cahier })
    expect(cahierFigures(cahier)).toEqual([figure])
  })

  it('fait un aller-retour des ajouts #1306 : sous-titre, légende et alignements', () => {
    const figure: CahierFigureSpec = {
      ...figureNuage(),
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
      texts: {
        title: 'Un titre', subtitle: 'Une précision', x: 'Abscisses', y: 'Ordonnées', legend: 'Communes littorales',
      },
      alignments: { title: 'centre', subtitle: 'gauche' },
    }
    const cahier: Cahier = {
      ...cahierDeuxPages(),
      pages: [{
        id: 'page-1', title: 'T',
        rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'f1', figure }] }] }],
      }],
    }

    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu).toEqual({ ok: true, cahier })
  })

  it('relit une Figure enregistrée avant #1306, sans sous-titre ni alignements', () => {
    const figure = figureNuage()
    expect(figure.display).not.toHaveProperty('subtitle')
    expect(figure).not.toHaveProperty('alignments')
    const cahier: Cahier = {
      ...cahierDeuxPages(),
      pages: [{
        id: 'page-1', title: 'T',
        rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'f1', figure }] }] }],
      }],
    }

    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(cahierFigures(relu.cahier)).toEqual([figure])
  })

  it('refuse une version inconnue par son nom', () => {
    const resultat = parseCahier({ ...cahierDeuxPages(), schemaVersion: 3 })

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
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [] }] }],
    }, 'pages[0].rangees[0].colonnes'],
    ['une Rangée à quatre colonnes', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: Array.from({ length: 4 }, (_, index) => ({ poids: 1, blocs: [texte(`b${index}`, 'x')] })),
        }],
      }],
    }, 'pages[0].rangees[0].colonnes'],
    ['une Rangée sans alignement', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', colonnes: [{ poids: 1, blocs: [texte('b', 'x')] }] }] }],
    }, 'pages[0].rangees[0].alignement'],
    ['un alignement inconnu', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{ id: 'r', alignement: 'bas', colonnes: [{ poids: 1, blocs: [texte('b', 'x')] }] }],
      }],
    }, 'pages[0].rangees[0].alignement'],
    ['des largeurs hors des ratios sensibles', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: [{ poids: 3, blocs: [texte('b1', 'x')] }, { poids: 1, blocs: [texte('b2', 'y')] }],
        }],
      }],
    }, 'pages[0].rangees[0].colonnes'],
    ['un poids de colonne qui n’est pas un entier', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 0.5, blocs: [texte('b', 'x')] }] }],
      }],
    }, 'pages[0].rangees[0].colonnes[0].poids'],
    ['deux Encadrés non contigus qui partagent une identité', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [
          { id: 'r1', alignement: 'haut', encadre: 'e', colonnes: [{ poids: 1, blocs: [texte('b1', 'x')] }] },
          { id: 'r2', alignement: 'haut', colonnes: [{ poids: 1, blocs: [texte('b2', 'x')] }] },
          { id: 'r3', alignement: 'haut', encadre: 'e', colonnes: [{ poids: 1, blocs: [texte('b3', 'x')] }] },
        ],
      }],
    }, 'pages[0].rangees[2].encadre'],
    ['un Encadré sans identité', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{ id: 'r', alignement: 'haut', encadre: '', colonnes: [{ poids: 1, blocs: [texte('b', 'x')] }] }],
      }],
    }, 'pages[0].rangees[0].encadre'],
    ['un Bloc de type inconnu', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: [{ poids: 1, blocs: [{ kind: 'video', id: 'b' }] }],
        }],
      }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].kind'],
    ['un Markdown qui n’est pas une chaîne', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b', markdown: 3 }] }],
        }],
      }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].markdown'],
    ['une Figure sans grammaire', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'b' }] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure'],
    ['une Figure dont la marque est inconnue', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), mark: 'sankey' } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.mark'],
    ['une Figure dont un encodage n’est pas une Cellule', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), encodings: { x: { resource: 'prix_m2', coordinates: { year: 2022 } } } } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.encodings.x'],
    ['une Figure qui cache un élément avec une clé inconnue', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), display: { ...figureNuage().display, chip: true } } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.display'],
    ['un sous-titre d’affichage qui n’est pas un booléen', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), display: { ...figureNuage().display, subtitle: 'oui' } } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.display'],
    ['un alignement de texte inconnu', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), alignments: { title: 'bas' } } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.alignments'],
    ['un alignement de texte avec une clé inconnue', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), alignments: { couleur: 'centre' } } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.alignments'],
    ['un sous-titre qui n’est pas une chaîne', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), texts: { subtitle: 3 } } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.texts'],
    ['un libellé de légende qui n’est pas une chaîne', {
      ...cahierDeuxPages(),
      pages: [{ id: 'p', title: 'T', rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
        { kind: 'figure', id: 'b', figure: { ...figureNuage(), texts: { legend: 3 } } },
      ] }] }] }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0].figure.texts'],
    ['une clé inconnue dans un Bloc', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: [{ poids: 1, blocs: [{ ...texte('b', 'x'), surprise: 1 }] }],
        }],
      }],
    }, 'pages[0].rangees[0].colonnes[0].blocs[0]'],
    ['deux Blocs du même id', {
      ...cahierDeuxPages(),
      pages: [{
        id: 'p', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: [{ poids: 1, blocs: [texte('b', 'x'), texte('b', 'y')] }],
        }],
      }],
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

  it('accepte les trois largeurs sensibles d’une Rangée à trois colonnes', () => {
    for (const poids of [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2]]) {
      const resultat = parseCahier({
        ...cahierDeuxPages(),
        pages: [{
          id: 'p', title: 'T',
          rangees: [{
            id: 'r', alignement: 'centre',
            colonnes: poids.map((part, index) => ({ poids: part, blocs: [texte(`b${index}`, 'x')] })),
          }],
        }],
      })
      expect(resultat.ok).toBe(true)
    }
  })

  it('accepte exactement les alignements de FIGURE_ALIGNMENTS', () => {
    for (const valeur of FIGURE_ALIGNMENTS) {
      const resultat = parseCahier({
        ...cahierDeuxPages(),
        pages: [{
          id: 'p', title: 'T',
          rangees: [{ id: 'r', alignement: 'haut', colonnes: [{ poids: 1, blocs: [
            { kind: 'figure', id: 'b', figure: { ...figureNuage(), alignments: { title: valeur, subtitle: valeur } } },
          ] }] }],
        }],
      })
      expect(resultat.ok, valeur).toBe(true)
    }
  })

  it('compte les Blocs d’une Page pour la confirmation de suppression', () => {
    const cahier = cahierDeuxPages()
    expect(pageBlocCount(cahier.pages[0]!)).toBe(1)
    expect(pageBlocCount(cahier.pages[1]!)).toBe(2)
    expect(pageBlocCount(emptyPage('vide', 'Vide'))).toBe(0)
  })

  it('ne montre aucune Source pour un Cahier de textes seulement', () => {
    expect(cahierMontreSources(cahierDeuxPages())).toBe(false)
    expect(cahierMontreSources(emptyCahier())).toBe(false)
  })

  it('montre les Sources dès qu’un Bloc figure ou image existe', () => {
    const avecFigure = {
      ...cahierDeuxPages(),
      pages: [{
        id: 'page-1', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'f1' }] }],
        }],
      }],
    } as unknown as Cahier
    const avecImage = {
      ...cahierDeuxPages(),
      pages: [{
        id: 'page-1', title: 'T',
        rangees: [{
          id: 'r', alignement: 'haut',
          colonnes: [{
            poids: 1,
            blocs: [{ kind: 'text', id: 'b', markdown: 'x' }, { kind: 'image', id: 'i1' }],
          }],
        }],
      }],
    } as unknown as Cahier

    expect(cahierMontreSources(avecFigure)).toBe(true)
    expect(cahierMontreSources(avecImage)).toBe(true)
  })

  it('refuse une valeur qui n’est pas un objet', () => {
    for (const value of [null, undefined, 'cahier', 42, []]) {
      const resultat = parseCahier(value)
      expect(resultat.ok).toBe(false)
      if (!resultat.ok) expect(resultat.rejection).toBe('invalid')
    }
  })
})

describe('cahier — migration des Cahiers enregistrés en version 1', () => {
  const v1 = () => ({
    schemaVersion: 1,
    id: 'c-ancien',
    title: 'Ancien',
    pages: [{
      id: 'p1',
      title: 'Page',
      rangees: [{
        id: 'r1',
        colonnes: [{ blocs: [texte('b1', 'Un texte conservé')] }],
      }],
    }],
  })

  it('relit une Page de Blocs de texte et lui donne la forme courante', () => {
    const resultat = parseCahier(v1())
    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect(resultat.cahier.schemaVersion).toBe(2)
    expect(resultat.cahier.pages[0]!.rangees[0]).toEqual({
      id: 'r1',
      alignement: 'haut',
      colonnes: [{ poids: 1, blocs: [texte('b1', 'Un texte conservé')] }],
    })
    // Le contenu du lecteur est intact, pas seulement la forme.
    const bloc = resultat.cahier.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]
    expect(bloc?.kind === 'text' ? bloc.markdown : undefined).toBe('Un texte conservé')
  })

  it('migre une Page de version 1 puis garde une Figure ajoutée à sa colonne', () => {
    const resultat = parseCahier(v1())
    if (!resultat.ok) throw new Error(resultat.rejection)
    const figure = figureNuage()
    const avecFigure = modifierBlocs(resultat.cahier, 'p1', {
      operation: 'ajouter',
      bloc: { kind: 'figure', id: 'f1', figure },
    })

    const relu = parseCahier(JSON.parse(JSON.stringify(avecFigure)))
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(relu.cahier.pages[0]!.rangees[0]!.colonnes[0]!.blocs).toHaveLength(2)
    expect(cahierFigures(relu.cahier)).toEqual([figure])
  })

  it('refuse une forme que la version 1 n’a jamais écrite (Blocs à même la Rangée)', () => {
    const resultat = parseCahier({
      schemaVersion: 1,
      id: 'c-forme-inconnue',
      title: 'Ancien',
      pages: [{
        id: 'p1',
        title: 'Page',
        rangees: [{ id: 'r1', blocs: [texte('b1', 'Sans colonne')] }],
      }],
    })

    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.detail).toContain('pages[0].rangees[0].colonnes')
  })

  it('migre chaque Cahier de l’appareil à la lecture, sans réécrire le contenu invalide', () => {
    const casse = {
      ...v1(),
      pages: [{ id: 'p1', title: 'Page', rangees: [{ id: 'r1', colonnes: [] }] }],
    }
    expect(parseCahier(casse).ok).toBe(false)
  })
})

describe('cahier — édition immuable des Blocs', () => {
  function cahierAvecExtras(): Cahier {
    return {
      ...cahierDeuxPages(),
      pages: [{
        id: 'page-1',
        title: 'T',
        entete: { note: 'à garder' },
        rangees: [{
          id: 'rangee-1',
          alignement: 'centre',
          encadre: 'e1',
          colonnes: [{ poids: 1, blocs: [texte('b1', 'Avant'), texte('b2', 'Autre')], largeur: 2 }],
        }],
      }],
    } as unknown as Cahier
  }

  it('ajoute un Bloc en créant la Rangée quand la Page est vide', () => {
    const vide = emptyCahier('c', 'C', 'Page')
    vide.pages = [emptyPage('page-1', 'Page')]

    const modifie = modifierBlocs(vide, 'page-1', { operation: 'ajouter', bloc: texte('b1', 'Texte') })

    const rangee = modifie.pages[0]!.rangees[0]!
    expect(rangee.colonnes[0]!.blocs).toEqual([texte('b1', 'Texte')])
    expect(rangee.id).toEqual(expect.any(String))
    expect(rangee.alignement).toBe('haut')
    expect(rangee.colonnes[0]!.poids).toBe(1)
  })

  it('remplace un Bloc sans perdre les champs de Page, Rangée, Encadré ou colonne', () => {
    const base = cahierAvecExtras()

    const modifie = modifierBlocs(base, 'page-1', { operation: 'remplacer', bloc: texte('b1', 'Après') })

    const page = modifie.pages[0] as unknown as Record<string, any>
    expect(page.entete).toEqual({ note: 'à garder' })
    expect(page.rangees[0].alignement).toBe('centre')
    expect(page.rangees[0].encadre).toBe('e1')
    expect(page.rangees[0].colonnes[0].poids).toBe(1)
    expect(page.rangees[0].colonnes[0].largeur).toBe(2)
    expect(page.rangees[0].colonnes[0].blocs).toEqual([texte('b1', 'Après'), texte('b2', 'Autre')])
    // La mise à jour est immuable : le Cahier reçu n'a pas bougé.
    expect(markdownBloc(base.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0])).toBe('Avant')
  })

  it('retire un Bloc puis élague les colonnes et Rangées devenues vides', () => {
    const base = cahierAvecExtras()

    const sansPremier = modifierBlocs(base, 'page-1', { operation: 'retirer', blocId: 'b1' })
    const page = sansPremier.pages[0] as unknown as Record<string, any>
    expect(page.rangees[0].colonnes[0].blocs).toEqual([texte('b2', 'Autre')])
    expect(page.rangees[0].colonnes[0].poids).toBe(1)

    const vide = modifierBlocs(sansPremier, 'page-1', { operation: 'retirer', blocId: 'b2' })
    expect(vide.pages[0]!.rangees).toEqual([])
  })
})
