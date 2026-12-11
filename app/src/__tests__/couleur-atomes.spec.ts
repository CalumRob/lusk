/**
 * Atomes de couleur acceptés, chaînes d'arrêts et migration des préréglages
 * historiques (#1391, décision #1387, ADR-0055).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  ANCRAGES_THEMES_ATOMES,
  ATOMES,
  COULEUR_CENTRE_DEFAUT,
  ENSEMBLES_CATEGORIELS,
  FAMILLES_ATOMES,
  atomeForte,
  atomePale,
  melangerOklab,
} from '@/couleurs/atomes'
import {
  ECHELLE_COULEUR_DEFAUT,
  PRESET_CHAINE,
  couleursEchelle,
  echelleAvecArrets,
  echelleAvecKind,
  echelleEffective,
  paletteCategorielleParDefaut,
  teintesDeLaChaine,
  typeEchelle,
} from '@/cahier/figure/echellesCouleur'
import { documentInvalidPath } from '@/cahier/document'
import { paletteCategorielleFigure } from '@/cahier/figure/couleurFigure'
import { couleurAuRang, echelleNumerique } from '@/cahier/figure/grammar'

const PAPIER = '#f5f2eb'
const FONCE = '#0C1B19'

describe('atomes — un seul propriétaire, trois niveaux par famille de teinte', () => {
  it('décline pâle (28 % sur le papier, OKLab) / moyenne (l’ancre) / forte (62 % sur le fondé) pour chaque famille', () => {
    const familles = FAMILLES_ATOMES.map((f) => f.id)
    expect(familles).toEqual([
      'mobilite', 'demographie', 'habitat', 'economie', 'milieux', 'programmes',
      'marque', 'corail-voiture', 'transit', 'velo', 'marge', 'cycle-partage', 'neutres',
    ])
    for (const famille of FAMILLES_ATOMES) {
      if (famille.id === 'neutres') continue
      expect(famille.atomes.map((a) => a.niveau)).toEqual(['pale', 'moyenne', 'forte'])
      const [pale, moyenne, forte] = famille.atomes
      expect(pale!.value).toBe(atomePale(moyenne!.value))
      expect(forte!.value).toBe(atomeForte(moyenne!.value))
      expect(pale!.ariaLabel).toContain('pâle')
      expect(moyenne!.ariaLabel).toContain('moyenne')
      expect(forte!.ariaLabel).toContain('forte')
      // L'infobulle porte la valeur résolue de l'atome (#1391 retour).
      for (const atome of famille.atomes) expect(atome.ariaLabel).toContain(` — ${atome.value}`)
    }
    expect(atomePale('#C98F6E')).toBe(melangerOklab('#C98F6E', PAPIER, 0.28))
    expect(atomeForte('#C98F6E')).toBe(melangerOklab('#C98F6E', FONCE, 0.62))
    // Le pâle remplace le lavis historique (8 % sur blanc froid), pas une copie.
    expect(atomePale('#C98F6E')).not.toBe(melangerOklab('#C98F6E', '#F8FBFB', 0.08))
  })

  it('les ancres des thèmes et les neutres éditoriaux reflètent tokens.css (miroir sans dérive)', () => {
    const tokens = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8').toLowerCase()
    for (const [theme, ancre] of Object.entries(ANCRAGES_THEMES_ATOMES)) {
      expect(tokens, theme).toContain(ancre.toLowerCase())
    }
    expect(FAMILLES_ATOMES.find((f) => f.id === 'marque')!.atomes[1]!.value.toLowerCase()).toBe('#57726f')
    const neutres = FAMILLES_ATOMES.find((f) => f.id === 'neutres')!.atomes.map((a) => a.value.toLowerCase())
    for (const attendu of ['#e6e1d7', '#62706c', '#232a2a', '#cdccc7']) {
      expect(neutres).toContain(attendu)
    }
    expect(COULEUR_CENTRE_DEFAUT).toBe('#cdccc7')
    const grisChaud = FAMILLES_ATOMES.find((f) => f.id === 'neutres')!.atomes.find((a) => a.id === 'neutres-gris-chaud')!
    expect(grisChaud.ariaLabel).toBe('Gris chaud — #cdccc7')
    expect(ATOMES.some((a) => a.value.toLowerCase() === '#cdccc7')).toBe(true)
  })
})

describe('chaînes d’arrêts — migration des préréglages historiques', () => {
  const migration: Array<[string, string[]]> = [
    ['terracotta', [atomePale('#C98F6E'), atomeForte('#C98F6E')]],
    ['indigo', [atomePale('#8E85C4'), atomeForte('#8E85C4')]],
    ['vert-bleu', [atomePale('#6BA3B5'), atomeForte('#6BA3B5')]],
    ['ambre', [atomePale('#D9A441'), atomeForte('#D9A441')]],
    ['corail-indigo', [atomeForte('#A94562'), '#F2F5F4', atomeForte('#8E85C4')]],
    ['corail-terracotta', [atomeForte('#A94562'), '#F2F5F4', atomeForte('#C98F6E')]],
    ['corail-vert-bleu', [atomeForte('#A94562'), '#F2F5F4', atomeForte('#6BA3B5')]],
  ]

  it.each(migration)('%s se résout en sa chaîne équivalente (forts inchangés, pâle relevé)', (id, couleurs) => {
    const effective = echelleEffective({ preset: id, mode: 'classes', classes: 5 })
    expect(effective.preset).toBe(PRESET_CHAINE)
    expect(couleursEchelle(effective)).toEqual(couleurs)
    expect(teintesDeLaChaine(effective)).toEqual(couleurs)
  })

  it('personnalise historique : 2 teintes = séquentielle, 3 = divergente, valeurs conservées', () => {
    const seq = echelleEffective({ preset: 'personnalise', mode: 'classes', classes: 4, colors: ['#ffffff', '#000000'] })
    expect(typeEchelle(seq)).toBe('sequentielle')
    expect(couleursEchelle(seq)).toEqual(['#ffffff', '#000000'])
    const div = echelleEffective({ preset: 'personnalise', mode: 'continu', classes: 5, colors: ['#000000', '#808080', '#ffffff'] })
    expect(typeEchelle(div)).toBe('divergente')
    expect(couleursEchelle(div)).toEqual(['#000000', '#808080', '#ffffff'])
  })

  it('l’échec par défaut d’une figure neuve est la chaîne Marque pâle → forte', () => {
    expect(ECHELLE_COULEUR_DEFAUT).toMatchObject({ preset: PRESET_CHAINE, kind: 'sequentielle', mode: 'classes', classes: 5 })
    expect(couleursEchelle(ECHELLE_COULEUR_DEFAUT)).toEqual([atomePale('#57726F'), atomeForte('#57726F')])
  })

  it('basculer de kind : séquentielle → divergente insère le gris chaud au centre ; l’inverse le retire', () => {
    const seq = echelleEffective({ preset: PRESET_CHAINE, kind: 'sequentielle', mode: 'classes', classes: 5, colors: ['#ffffff', '#808080', '#000000'] })
    const div = echelleAvecKind('divergente', seq)
    expect(div).toMatchObject({ preset: PRESET_CHAINE, kind: 'divergente', center: { kind: 'milieu' } })
    expect(couleursEchelle(div)).toEqual(['#ffffff', '#cdccc7', '#000000'])
    const retour = echelleAvecKind('sequentielle', div)
    expect(retour.kind).toBe('sequentielle')
    expect(couleursEchelle(retour)).toEqual(['#ffffff', '#000000'])
    expect(retour.center).toBeUndefined()
  })

  it('echelleAvecArrets garde le kind explicite : 3 arrêts séquentiels ne deviennent pas divergents', () => {
    const base = echelleEffective({ preset: PRESET_CHAINE, kind: 'sequentielle', mode: 'classes', classes: 5, colors: ['#ffffff', '#000000'] })
    const trois = echelleAvecArrets(['#ffffff', '#808080', '#000000'], 'sequentielle', base)
    expect(typeEchelle(trois)).toBe('sequentielle')
    expect(couleurAuRang(couleursEchelle(trois), 0.5, 0.5, 'sequentielle')).toBe('#808080')
  })
})

describe('échantillonnage des chaînes — une seule source, Classes et Continu', () => {
  it('séquentielle à 3 arrêts : le milieu est exactement l’arrêt central, en classes comme en continu', () => {
    const scale = { preset: PRESET_CHAINE, kind: 'sequentielle' as const, mode: 'classes' as const, classes: 5 as const, colors: ['#ffffff', '#808080', '#000000'] }
    const barre = echelleNumerique(0, 10, scale)
    expect(barre.colors[2]).toBe('#808080')
    const continu = echelleNumerique(0, 10, { ...scale, mode: 'continu' as const })
    expect(continu.colors).toHaveLength(24)
    expect(continu.colors[0]).toBe('#ffffff')
    expect(continu.colors.at(-1)).toBe('#000000')
  })

  it('divergente à 3 arrêts : le centre est à sa fraction, jamais confondu avec un arrêt séquentiel', () => {
    const scale = { preset: PRESET_CHAINE, kind: 'divergente' as const, mode: 'continu' as const, classes: 5 as const, colors: ['#000000', '#808080', '#ffffff'], center: { kind: 'milieu' as const } }
    const barre = echelleNumerique(0, 10, scale)
    expect(barre.kind).toBe('divergente')
    expect(barre.colors[0]).toBe('#000000')
    expect(barre.colors.at(-1)).toBe('#ffffff')
  })
})

describe('ensembles catégoriels — les cinq jeux acceptés (#1387), défaut Pale10 alterné', () => {
  it('les cinq ensembles ont les hexadécimaux et l’ordre décidés', () => {
    expect(ENSEMBLES_CATEGORIELS.map((e) => e.id)).toEqual([
      'actuelle', 'pale8-alterne', 'pale10-alterne', 'pale-app8', 'pale-app12',
    ])
    expect(ENSEMBLES_CATEGORIELS[0]!.colors).toEqual([
      '#448FA6', '#D9A441', '#8E85C4', '#232A2A', '#C98F6E', '#2E6171',
      '#A94562', '#A99A5E', '#62706C', '#C46A8F', '#856c36', '#8c4c9e',
    ])
    expect(ENSEMBLES_CATEGORIELS[1]!.colors).toEqual([
      '#96c1c0', '#809db2', '#b4b4d4', '#a98fa6', '#d3acae', '#ae927d', '#bbb999', '#85a18a',
    ])
    expect(ENSEMBLES_CATEGORIELS[2]!.colors).toEqual([
      '#93bebd', '#7d9eaf', '#a7b4d2', '#9e92b0', '#c8aabe', '#b28d8f', '#cdad9b', '#a49779', '#afb99a', '#81a18e',
    ])
    expect(ENSEMBLES_CATEGORIELS[3]!.colors).toEqual([
      '#85b1be', '#e4c083', '#b0abd3', '#656967', '#dab199', '#73929a', '#c8828f', '#c3b88f',
    ])
    expect(ENSEMBLES_CATEGORIELS[4]!.colors).toEqual([
      '#96bbc5', '#e6c894', '#bbb6d7', '#7a7d7a', '#debba6', '#86a0a6', '#d0939d', '#cac19d', '#a1a8a3', '#dda7b7', '#b6a686', '#bb96c2',
    ])
  })

  it('la palette catégorielle par défaut est Pale10 alterné', () => {
    expect(paletteCategorielleParDefaut().id).toBe('pale10-alterne')
    expect(paletteCategorielleFigure()).toEqual(ENSEMBLES_CATEGORIELS[2]!.colors)
  })
})

describe('schéma fermé du document — chaînes valides, formes historiques lues, reste refusé', () => {
  const avecScale = (scale: unknown) => ({
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: {
        spec: {
          prereglage: 'nuage', mark: 'point',
          rows: { kind: 'level', level: 'commune' },
          encodings: { colour: { resource: 'r', coordinates: {} } },
          display: { title: true, axisTitles: true, legend: true, sources: true },
          texts: {}, colours: { scale },
        },
      },
    }],
  })

  it('accepte une chaîne séquentielle de 2 à 5 arrêts et une divergente de 3, avec kind explicite', () => {
    expect(documentInvalidPath(avecScale({ preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 5, colors: ['#fff', '#000'] }))).toBeNull()
    expect(documentInvalidPath(avecScale({ preset: 'chaine', kind: 'sequentielle', mode: 'continu', classes: 5, colors: ['#fff', '#888', '#000', '#111', '#222'] }))).toBeNull()
    expect(documentInvalidPath(avecScale({ preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 4, colors: ['#f00', '#cdccc7', '#00f'], center: { kind: 'zero' } }))).toBeNull()
  })

  it('refuse les chaînes hors forme : 6 arrêts, divergente à 4, kind absent ou incohérent, centre sur une séquentielle', () => {
    expect(documentInvalidPath(avecScale({ preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 5, colors: ['#fff', '#888', '#000', '#111', '#222', '#333'] }))).toContain('colours.scale.colors')
    expect(documentInvalidPath(avecScale({ preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 5, colors: ['#f00', '#888', '#0f0', '#00f'] }))).toContain('colours.scale.colors')
    expect(documentInvalidPath(avecScale({ preset: 'chaine', mode: 'classes', classes: 5, colors: ['#fff', '#000'] }))).toContain('colours.scale.kind')
    expect(documentInvalidPath(avecScale({ preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 5, colors: ['#fff', '#000'], center: { kind: 'zero' } }))).toContain('colours.scale.center')
    expect(documentInvalidPath(avecScale({ preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 5, colors: ['#fff'] }))).toContain('colours.scale.colors')
  })

  it('continue de lire les formes historiques et refuse leurs dérives', () => {
    expect(documentInvalidPath(avecScale({ preset: 'terracotta', mode: 'classes', classes: 5 }))).toBeNull()
    expect(documentInvalidPath(avecScale({ preset: 'corail-indigo', mode: 'continu', classes: 4, center: { kind: 'value', value: 50 } }))).toBeNull()
    expect(documentInvalidPath(avecScale({ preset: 'personnalise', mode: 'classes', classes: 6, colors: ['#fff', '#000'] }))).toBeNull()
    expect(documentInvalidPath(avecScale({ preset: 'terracotta', mode: 'classes', classes: 5, colors: ['#fff', '#000'] }))).toContain('colours.scale.colors')
    expect(documentInvalidPath(avecScale({ preset: 'terracotta', kind: 'divergente', mode: 'classes', classes: 5 }))).toContain('colours.scale.kind')
    expect(documentInvalidPath(avecScale({ preset: 'inconnu', mode: 'classes', classes: 5 }))).toContain('colours.scale.preset')
  })
})
