import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { metadonneesThemesFixtures } from '../payload/fixtures'
import type { Theme, ThemeMetadata } from '../payload/types'
import { GROUPES_PAR_STORY } from '../payload/types'
import { PayloadError, validerThemeMetadata } from '../payload/validate'

/**
 * Le contrat de métadonnées par thème (issue #309, parent #308) : le fichier
 * theme_<theme>.json doit
 * déclarer l'ordre des sous-groupes, leurs labels et cadrages, les familles
 * de figures, le texte riche TYPÉ (jamais de HTML brut), le lien vers
 * l'histoire résolue de chaque sous-groupe et la politique de source de
 * référence. La dérive échoue FORT (PayloadError kind 'validation'), jamais
 * silencieuse.
 *
 * Cas couverts (acceptance #309) : fixtures valides des SIX thèmes construits
 * (#408 : Programmes et subventions est le sixième, sans aucune lecture) ;
 * échouent — thème absent, sous-groupe invalide, figure invalide, texte riche
 * invalide, référence cross-thème, lien d'histoire inconnu.
 */

function copieBrute(theme: Theme): ThemeMetadata {
  return JSON.parse(JSON.stringify(metadonneesThemesFixtures[theme])) as ThemeMetadata
}

type SousGroupe = ThemeMetadata['subgroups'][number]
type Lecture = NonNullable<SousGroupe['reading']>

function lectureDe(groupe: SousGroupe): Lecture {
  const lecture = groupe.reading
  expect(lecture).toBeDefined()
  if (!lecture) throw new Error(`Le sous-groupe « ${groupe.key} » doit porter une lecture`)
  return lecture
}

function attendErreur(theme: Theme, muter: (meta: ThemeMetadata) => void): PayloadError {
  const meta = copieBrute(theme)
  muter(meta)
  let erreur: unknown
  try {
    validerThemeMetadata(meta, `theme_${theme}.json`)
  } catch (e) {
    erreur = e
  }
  expect(erreur).toBeInstanceOf(PayloadError)
  const payloadError = erreur as PayloadError
  expect(payloadError.kind).toBe('validation')
  return payloadError
}

describe('validerThemeMetadata — accepte la forme du contrat', () => {
  it('accepte les fixtures valides des six thèmes construits (#408 : Programmes et subventions compris)', () => {
    for (const theme of Object.keys(metadonneesThemesFixtures) as Theme[]) {
      const meta = validerThemeMetadata(metadonneesThemesFixtures[theme], `theme_${theme}.json`)

      expect(meta.theme).toBe(theme)
      expect(meta.subgroups.length).toBeGreaterThan(0)
      // la bijection : chaque indicateur du registre vit dans exactement un
      // sous-groupe ; chaque sous-groupe lie une story déclarée au registre —
      // une fois, jamais deux lectures pour le même slot
      const indicateurs = meta.subgroups.flatMap((g) => g.indicators)
      expect(new Set(indicateurs).size).toBe(meta.indicator_keys.length)
      const liees = meta.subgroups.flatMap((g) => g.reading ? [g.reading.story_key] : [])
      expect(new Set(liees).size).toBe(liees.length)
      for (const cle of liees) expect(meta.story_keys ?? []).toContain(cle)
      // chaque story du registre est liée OU candidate de saillance déclarée
      // du groupe d'un sous-groupe (le pool Mobilité partage SON slot —
      // ADR-0002) : jamais une story orpheline, jamais un slot fabriqué
      for (const cle of (meta.story_keys ?? []).filter((c) => !liees.includes(c))) {
        const groupe = GROUPES_PAR_STORY[meta.theme]?.[cle]
        expect(groupe, `« ${cle} » — candidate déclarée au registre`).toBeDefined()
        expect(meta.subgroups.map((g) => g.key)).toContain(groupe)
      }
    }
  })

  it('l\u2019ordre des sous-groupes est l\u2019ordre de la fiche (Économie : deux sous-groupes)', () => {
    const meta = validerThemeMetadata(metadonneesThemesFixtures.economie, 'theme_economie.json')
    expect(meta.subgroups.map((g) => g.key)).toEqual([
      'sante-et-taille',
      'structure-verte',
    ])
  })

  it('refuse une candidate de saillance retirée avec le snapshot Mobilité (#1048)', () => {
    // Le pool de saillance n’existe plus : aucun thème ne déclare de raison
    // de saillance autre que « defaut », et Mobilité n’a plus de lecture.
    const meta = copieBrute('mobilite')
    meta.story_keys = ['story-de-saillance-retiree']
    expect(() => validerThemeMetadata(meta, 'theme_mobilite.json')).toThrow(/inconnue du contrat/)

    // Sans registre déclaré, la projection navigateur retombe sur le
  })

  it('registre story_keys explicitement vide : aucune lecture non déclarée n’est autorisée (#868)', () => {
    // Démographie porte une lecture déclarée : un registre [] explicite ne
    // s’étend jamais au portefeuille du thème.
    const videAvecLecture = copieBrute('demographie')
    expect(videAvecLecture.subgroups.some((g) => g.reading !== undefined)).toBe(true)
    videAvecLecture.story_keys = []
    expect(() => validerThemeMetadata(videAvecLecture, 'theme_demographie.json')).toThrow(/histoire|story_keys|orphelin/)

    // contrôle : registre vide et AUCUNE lecture déclarée = valide (Programmes, #408)
    const videSansLecture = copieBrute('programmes')
    expect(videSansLecture.subgroups.every((g) => g.reading === undefined)).toBe(true)
    videSansLecture.story_keys = []
    expect(() => validerThemeMetadata(videSansLecture, 'theme_programmes.json')).not.toThrow()
  })

  it('accepte la méthodologie structurée portée par une source', () => {
    const meta = copieBrute('demographie')
    const source = meta.source_records?.serie_historique
    if (!source) throw new Error('La fixture doit porter la source série historique')
    meta.source_records = {
      serie_historique: {
        ...source,
        methodology: {
          title: 'Méthode canonique',
          summary: 'Une méthode portée par la source.',
          factors: [{ key: 'surface', label: 'Surface', value: 25, unit: 'm²/place' }],
          fallbackFactors: [{ key: 'surface', label: 'Surface par défaut', value: 20, unit: 'm²/place' }],
          notes: ['La note est portée par le payload.'],
        },
      },
    }

    const validee = validerThemeMetadata(meta, 'theme_demographie.json')
    expect(validee.source_records?.serie_historique.methodology?.factors[0]).toEqual({
      key: 'surface',
      label: 'Surface',
      value: 25,
      unit: 'm²/place',
    })
  })
})

describe('validerThemeMetadata — rejette la dérive, fort', () => {
  it('rejette une méthodologie dont un facteur est invalide', () => {
    const meta = copieBrute('demographie')
    const record = meta.source_records?.serie_historique
    if (!record) throw new Error('La fixture doit porter la source série historique')
    ;(record as unknown as Record<string, unknown>).methodology = {
      title: 'Méthode canonique',
      summary: 'Une méthode portée par la source.',
      factors: [{ key: 'surface', label: 'Surface', value: '25', unit: 'm²/place' }],
      notes: ['La note est portée par le payload.'],
    }

    let erreur: unknown
    try {
      validerThemeMetadata(meta, 'theme_demographie.json')
    } catch (e) {
      erreur = e
    }
    expect(erreur).toBeInstanceOf(PayloadError)
    expect((erreur as PayloadError).message).toMatch(/methodology|méthodologie/i)
  })

  it('rejette un thème absent', () => {
    const erreur = attendErreur('demographie', (meta) => {
      delete (meta as unknown as Record<string, unknown>).theme
    })
    expect(erreur.message).toMatch(/theme/i)
  })

  it('rejette un thème hors du canon (les six thèmes construits, #408)', () => {
    const erreur = attendErreur('demographie', (meta) => {
      ;(meta as unknown as Record<string, unknown>).theme = 'financements'
    })
    expect(erreur.message).toMatch(/thème inconnu/i)
  })

  it('accepte le sixième thème — Programmes et subventions, sans aucune lecture (#408)', () => {
    // Le verdict #400/#408 : Programmes et subventions EST un thème — le
    // sixième du contrat canonique. Il publie SON theme_programmes.json avec
    // un registre d'histoires VIDE : ses sous-groupes portent des indicateurs
    // catégoriels et numériques et AUCUNE lecture — jamais une lecture
    // inventée pour remplir le registre.
    const meta = validerThemeMetadata(metadonneesThemesFixtures.programmes, 'theme_programmes.json')
    expect(meta.theme).toBe('programmes')
    expect(meta.story_keys).toEqual([])
    expect(meta.subgroups.map((g) => g.key)).toEqual(['couverture', 'subventions'])
    for (const groupe of meta.subgroups) {
      expect(groupe.reading, `« ${groupe.key} » : aucun sous-groupe ne déclare de lecture`).toBeUndefined()
    }
  })

  it('validates canonical Programmes metadata from the app-owned bundle', () => {
    const published = JSON.parse(readFileSync('src/payload/theme-metadata/theme_programmes.json', 'utf8'))
    const metadata = validerThemeMetadata(published, 'theme_programmes.json')
    expect(metadata.theme).toBe('programmes')
    expect(published).not.toHaveProperty('indicator_pages')
  })

  it('accepte une liste story_keys vide mais refuse une story déclarée hors du registre du thème (#408)', () => {
    // Le registre VIDE est légitime ; une story déclarée reste tenue à
    // l'herméticité : Programmes n'en possède aucune — toute déclaration est
    // soit cross-thème, soit inconnue du contrat.
    let erreur = attendErreur('programmes', (meta) => {
      meta.story_keys = ['trajectoire-demographique']
    })
    expect(erreur.message).toMatch(/cross-th[èe]me/i)

    erreur = attendErreur('programmes', (meta) => {
      meta.story_keys = ['histoire-inconnue']
    })
    expect(erreur.message).toMatch(/inconnue du contrat/i)
  })

  it('rejette un sous-groupe invalide', () => {
    // clé de sous-groupe en double
    let erreur = attendErreur('economie', (meta) => {
      meta.subgroups[1].key = meta.subgroups[0].key
    })
    expect(erreur.message).toMatch(/double/i)

    // indicateur hors du registre indicator_keys
    erreur = attendErreur('demographie', (meta) => {
      meta.subgroups[0].indicators.push('fantome')
    })
    expect(erreur.message).toMatch(/indicator_keys/i)

    // liste d'indicateurs vide
    erreur = attendErreur('economie', (meta) => {
      meta.subgroups[1].indicators = []
    })
    expect(erreur.message).toMatch(/indicateur/i)
  })

  it('rejette une figure invalide', () => {
    // famille hors contrat
    let erreur = attendErreur('demographie', (meta) => {
      meta.subgroups[0].figure!.family = 'camembert' as NonNullable<ThemeMetadata['subgroups'][number]['figure']>['family']
    })
    expect(erreur.message).toMatch(/figure/i)

    // la figure rend un indicateur que le sous-groupe ne possède pas
    erreur = attendErreur('demographie', (meta) => {
      meta.subgroups[0].figure!.indicator = 'fantome'
    })
    expect(erreur.message).toMatch(/figure/i)
  })

  it('rejette un texte riche invalide', () => {
    // type de nœud inconnu (le HTML n'est pas un type)
    let erreur = attendErreur('demographie', (meta) => {
      const lecture = lectureDe(meta.subgroups[0])
      lecture.template[0].type = 'html' as Lecture['template'][number]['type']
    })
    expect(erreur.message).toMatch(/HTML/i)

    // HTML brut dans un nœud text
    erreur = attendErreur('demographie', (meta) => {
      const noeud = lectureDe(meta.subgroups[0]).template.find((n) => n.type === 'text')
      if (noeud && noeud.type === 'text') noeud.content = '<strong>gras</strong>'
    })
    expect(erreur.message).toMatch(/HTML/i)

    // lien sans href
    erreur = attendErreur('demographie', (meta) => {
      const lien = lectureDe(meta.subgroups[0]).template.find((n) => n.type === 'link')
      if (lien && lien.type === 'link') {
        delete (lien as unknown as Record<string, unknown>).href
      }
    })
    expect(erreur.message).toMatch(/lien/i)

    // paramètre non déclaré dans reading.params
    erreur = attendErreur('demographie', (meta) => {
      const param = lectureDe(meta.subgroups[0]).template.find((n) => n.type === 'param')
      if (param && param.type === 'param') param.key = 'fantome'
    })
    expect(erreur.message).toMatch(/param/i)
  })

  it('rejette une référence cross-thème (l\u2019herméticité, ADR-0020)', () => {
    // une story d'un autre thème dans story_keys (la Mobilité dans la Démographie)
    const erreur = attendErreur('demographie', (meta) => {
      meta.story_keys!.push('se-densifier-setaler-ou-sen-aller')
    })
    expect(erreur.message).toMatch(/cross-th[èe]me/i)
  })

  it('rejette un lien d\u2019histoire inconnu', () => {
    // la lecture d'un sous-groupe pointe une story non déclarée dans story_keys
    let erreur = attendErreur('demographie', (meta) => {
      lectureDe(meta.subgroups[0]).story_key = 'histoire-inconnue'
    })
    expect(erreur.message).toMatch(/inconnu/i)

    // une story déclarée sans sous-groupe qui la lit (orpheline)
    erreur = attendErreur('economie', (meta) => {
      meta.subgroups[0].reading = undefined
      meta.indicator_keys = meta.subgroups.flatMap((g) => g.indicators)
      meta.sources = Object.fromEntries(
        Object.entries(meta.sources).filter(([cle]) => meta.indicator_keys.includes(cle)),
      )
      // les libellés suivent le registre resserré (la bijection #318)
      meta.indicator_labels = Object.fromEntries(
        Object.entries(meta.indicator_labels).filter(([cle]) => meta.indicator_keys.includes(cle)),
      )
      const params = new Set(meta.subgroups.flatMap((g) => g.reading?.params ?? []))
      meta.param_labels = Object.fromEntries(
        Object.entries(meta.param_labels).filter(([cle]) => params.has(cle)),
      )
    })
    expect(erreur.message).toMatch(/orpheline/i)
  })

  it('rejette une carte des sources incomplète (la politique de source de référence)', () => {
    const erreur = attendErreur('demographie', (meta) => {
      delete meta.sources.densite
    })
    expect(erreur.message).toMatch(/source/i)
  })

  it('rejette indicator_labels hors de la bijection avec indicator_keys (#318)', () => {
    // un indicateur du registre sans libellé
    let erreur = attendErreur('demographie', (meta) => {
      delete meta.indicator_labels.densite
    })
    expect(erreur.message).toMatch(/indicator_labels/i)

    // un libellé pour une clé hors du registre (fantôme)
    erreur = attendErreur('demographie', (meta) => {
      meta.indicator_labels['fantome'] = 'Libellé fantôme'
    })
    expect(erreur.message).toMatch(/indicator_labels/i)

    // une carte absente
    erreur = attendErreur('demographie', (meta) => {
      delete (meta as unknown as Record<string, unknown>).indicator_labels
    })
    expect(erreur.message).toMatch(/indicator_labels/i)
  })

  it('rejette detail_labels avec une clé hors registre ou un libellé vide (#318)', () => {
    // une clé de détail hors du registre des indicateurs
    let erreur = attendErreur('demographie', (meta) => {
      meta.detail_labels['fantome'] = { x: 'y' }
    })
    expect(erreur.message).toMatch(/detail_labels/i)

    // un libellé de détail vide
    erreur = attendErreur('demographie', (meta) => {
      meta.detail_labels.structure_age['15-24'] = ''
    })
    expect(erreur.message).toMatch(/detail_labels/i)

    // une carte absente
    erreur = attendErreur('demographie', (meta) => {
      delete (meta as unknown as Record<string, unknown>).detail_labels
    })
    expect(erreur.message).toMatch(/detail_labels/i)
  })

  it('rejette param_labels hors de l\u2019union des reading.params (#318)', () => {
    // un paramètre de lecture sans libellé
    let erreur = attendErreur('demographie', (meta) => {
      delete meta.param_labels.periode
    })
    expect(erreur.message).toMatch(/param_labels/i)

    // un libellé pour un paramètre jamais déclaré (fantôme)
    erreur = attendErreur('demographie', (meta) => {
      meta.param_labels['fantome'] = 'Libellé fantôme'
    })
    expect(erreur.message).toMatch(/param_labels/i)

    // une carte absente
    erreur = attendErreur('demographie', (meta) => {
      delete (meta as unknown as Record<string, unknown>).param_labels
    })
    expect(erreur.message).toMatch(/param_labels/i)
  })

  it('accepte les cartes de libellés des six thèmes — chaque clé a son libellé, chaque libellé sa clé', () => {
    for (const theme of Object.keys(metadonneesThemesFixtures) as Theme[]) {
      const meta = validerThemeMetadata(metadonneesThemesFixtures[theme], `theme_${theme}.json`)
      // indicator_labels : la bijection exacte avec indicator_keys
      expect(Object.keys(meta.indicator_labels).sort()).toEqual([...meta.indicator_keys].sort())
      // detail_labels : clés ⊆ indicator_keys, libellés non vides
      for (const [cle, carte] of Object.entries(meta.detail_labels)) {
        expect(meta.indicator_keys).toContain(cle)
        expect(Object.keys(carte).length).toBeGreaterThan(0)
        for (const libelle of Object.values(carte)) expect(libelle.length).toBeGreaterThan(0)
      }
      // param_labels : la bijection exacte avec l'union des reading.params
      const params = [...new Set(meta.subgroups.flatMap((g) => g.reading?.params ?? []))]
      expect(Object.keys(meta.param_labels).sort()).toEqual([...params].sort())
    }
  })
})

describe('validerThemeMetadata — la 4e carte, les libellés des classifications (#362)', () => {
  it('exige classification_labels dès qu\u2019un reading.params référence `classification`', () => {
    // Démographie référence `classification` — sans la carte, la lecture
    // rendrait la clé brute (attire-meurt) dans le texte français : rejetée.
    const erreur = attendErreur('demographie', (meta) => {
      delete (meta as unknown as Record<string, unknown>).classification_labels
    })
    expect(erreur.message).toMatch(/classification_labels/i)
  })

  it('rejette un libellé de classification vide', () => {
    const erreur = attendErreur('demographie', (meta) => {
      meta.classification_labels!['attire-meurt'] = ''
    })
    expect(erreur.message).toMatch(/classification_labels/i)
  })

  it('rejette une carte de classifications vide', () => {
    const erreur = attendErreur('demographie', (meta) => {
      meta.classification_labels = {}
    })
    expect(erreur.message).toMatch(/classification_labels/i)
  })

  it('accepte les fixtures : chaque thème qui référence `classification` porte une carte non vide de libellés non vides', () => {
    for (const theme of Object.keys(metadonneesThemesFixtures) as Theme[]) {
      const meta = validerThemeMetadata(metadonneesThemesFixtures[theme], `theme_${theme}.json`)
      const referenceClassification = meta.subgroups.some((g) =>
        g.reading?.params.includes('classification') ?? false,
      )
      if (referenceClassification) {
        const carte = meta.classification_labels
        expect(carte, `« ${theme} » référence classification — la carte est requise`).toBeDefined()
        expect(Object.keys(carte!).length).toBeGreaterThan(0)
        for (const libelle of Object.values(carte!)) expect(libelle.length).toBeGreaterThan(0)
      }
    }
  })
})
