import { describe, expect, it } from 'vitest'

import {
  ajouterCondition, copierCondition, entreeFiltreDepuisTest, lettrePourIndice,
  LISTE_CONDITIONS_VIDE, modifierConditionDuCahier,
  prochaineLettre, resoudreFiltreDepuisListe, resoudreSpecFigure, retirerCondition,
  testDepuisEntreeFiltre, utilisationsParLettre,
  type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'
import { genreRefusFiltre, lettresReferenceesExpression, resoudreFiltre } from '@/cahier/figure/core/filtreNotions'
import type { CahierFigureSpec } from '@/cahier/figure/types'

const specNuage = (filtre: string): CahierFigureSpec => ({
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: {}, display: {}, texts: {}, filtre,
})
import type { ConditionValeur } from '@/cahier/regles/types'

const valeur: ConditionValeur = {
  kind: 'valeur',
  cellule: { resource: 'densite', coordinates: {} },
  niveauMesure: 'commune',
  condition: { kind: 'au-moins', valeur: 500 },
}

describe('liste des Conditions du Cahier (#1654)', () => {
  it('attribue les lettres dans l’ordre, A, B, C…', () => {
    const a = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    expect(a.lettre).toBe('A')
    const b = ajouterCondition(a.liste, valeur, 'Densité forte')
    expect(b.lettre).toBe('B')
    expect(b.liste.entrees.B?.nom).toBe('Densité forte')
    expect(prochaineLettre(b.liste)).toBe('C')
  })

  it('ne réutilise jamais une lettre supprimée', () => {
    const a = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    const b = ajouterCondition(a.liste, valeur)
    const sansA = retirerCondition(b.liste, 'A')
    expect(sansA.entrees.A).toBeUndefined()
    expect(ajouterCondition(sansA, valeur).lettre).toBe('C')
    expect(sansA.allouees).toBe(2)
  })

  it('passe à AA après Z', () => {
    expect(lettrePourIndice(0)).toBe('A')
    expect(lettrePourIndice(25)).toBe('Z')
    expect(lettrePourIndice(26)).toBe('AA')
    expect(lettrePourIndice(27)).toBe('AB')
    expect(lettrePourIndice(51)).toBe('AZ')
    expect(lettrePourIndice(52)).toBe('BA')
  })

  it('copier une Condition donne une nouvelle lettre au même test', () => {
    const a = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur, 'Densité')
    const copie = copierCondition(a.liste, 'A')
    expect(copie?.lettre).toBe('B')
    expect(copie?.liste.entrees.B?.condition).toEqual(valeur)
    expect(copie?.liste.entrees.A?.condition).toEqual(valeur)
  })

  it('modifier une Condition change son test et son nom, pas sa lettre', () => {
    const a = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    const liste = modifierConditionDuCahier(a.liste, 'A', {
      nom: 'Seuil relevé',
      condition: { ...valeur, condition: { kind: 'au-moins', valeur: 1000 } },
    })
    expect(Object.keys(liste.entrees)).toEqual(['A'])
    expect(liste.entrees.A?.nom).toBe('Seuil relevé')
    expect(liste.entrees.A?.condition).toEqual({ ...valeur, condition: { kind: 'au-moins', valeur: 1000 } })
  })

  it('convertit les tests en entrées de filtre et inversement', () => {
    expect(entreeFiltreDepuisTest(valeur)).toEqual({
      source: { kind: 'cellule', cellule: valeur.cellule, niveau: 'commune' },
      condition: { kind: 'au-moins', valeur: 500 },
    })
    expect(entreeFiltreDepuisTest({ kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'epci', valeurs: ['rural'] })).toEqual({
      source: { kind: 'reference', attribut: 'classe-densite', niveau: 'epci' },
      condition: { kind: 'dans', valeurs: ['rural'] },
    })
    expect(entreeFiltreDepuisTest({ kind: 'niveau', niveaux: ['commune'] })).toBeNull()
    expect(testDepuisEntreeFiltre({
      source: { kind: 'cellule', cellule: valeur.cellule, niveau: 'commune' },
      condition: { kind: 'au-moins', valeur: 500 },
    })).toEqual(valeur)
    expect(testDepuisEntreeFiltre({
      source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: ['rural'] },
    })).toEqual({ kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['rural'] })
  })

  it('résout une expression sur la liste ; vide = aucune restriction', () => {
    const { liste } = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    const vide = resoudreFiltreDepuisListe('', liste)
    expect(vide.erreur).toBeNull()
    expect(vide.filtre.conditions).toEqual({})
    const a = resoudreFiltreDepuisListe('A', liste)
    expect(a.erreur).toBeNull()
    expect(a.filtre.conditions.A?.condition).toEqual({ kind: 'au-moins', valeur: 500 })
  })

  it('refuse une lettre inconnue avec sa raison', () => {
    const { liste } = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    const res = resoudreFiltreDepuisListe('A ET Z', liste)
    expect(res.erreur?.message).toContain('Z')
    expect(res.erreur?.message).toContain('inconnue')
  })

  it('refuse une Condition de niveau dans un filtre de population', () => {
    const avecNiveau = ajouterCondition(LISTE_CONDITIONS_VIDE, { kind: 'niveau', niveaux: ['commune'] })
    const res = resoudreFiltreDepuisListe('A', avecNiveau.liste)
    expect(res.erreur?.message).toContain('niveau')
  })

  it('jamais d’élargissement silencieux : une lettre absente résolue reste une erreur du moteur', () => {
    const { liste } = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    const resolu = resoudreSpecFigure(specNuage('Z'), liste)
    const resolution = resoudreFiltre(resolu.filtre)
    expect(resolution.arbre).toBeNull()
    expect(resolution.erreur).toBeTruthy()
  })

  it('une Condition de niveau résolue reste une erreur du moteur, pas une absence de filtre', () => {
    const avecNiveau = ajouterCondition(LISTE_CONDITIONS_VIDE, { kind: 'niveau', niveaux: ['commune'] })
    const resolu = resoudreSpecFigure(specNuage('A'), avecNiveau.liste)
    const resolution = resoudreFiltre(resolu.filtre)
    expect(resolution.arbre).toBeNull()
    expect(resolution.erreur).toBeTruthy()
  })

  it.each([
    ['Z', 'valeur', 'lettre-absente'],
    ['A ET Z', 'valeur', 'lettre-absente'],
    ['A ET', 'valeur', 'illisible'],
    ['(A', 'valeur', 'illisible'],
    ['A', 'niveau', 'niveau'],
  ] as const)('« %s » (liste %s) : la cause du refus est posée par la résolution seule — %s', (expression, nature, genre) => {
    const { liste } = ajouterCondition(LISTE_CONDITIONS_VIDE, nature === 'niveau' ? { kind: 'niveau', niveaux: ['commune'] } : valeur)
    const resolu = resoudreSpecFigure(specNuage(expression), liste)
    expect(genreRefusFiltre(resolu.filtre)).toBe(genre)
  })

  it('un filtre qui se résout ne porte aucune cause de refus, et le moteur n’en devine jamais une', () => {
    const { liste } = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    expect(genreRefusFiltre(resoudreSpecFigure(specNuage('A'), liste).filtre)).toBeNull()
    expect(genreRefusFiltre(resoudreSpecFigure(specNuage(''), liste).filtre)).toBeNull()
    // Un filtre qui n'a pas traversé la résolution sur la liste ne reçoit pas de cause inventée.
    expect(genreRefusFiltre({ conditions: {}, expression: 'Z', auto: false })).toBeNull()
  })

  it('extrait les lettres référencées et les utilisations', () => {
    expect(lettresReferenceesExpression('A ET (AA OU NON B)')).toEqual(['A', 'AA', 'B'])
    const usages = utilisationsParLettre([
      { clef: 'p1:f1', libelle: 'Figure de la page « Une »', expression: 'A ET B' },
      { clef: 'p2:regle', libelle: 'Règle de la page « Deux »', expression: 'B' },
      { clef: 'p1:f1', libelle: 'Figure de la page « Une »', expression: 'A' },
    ])
    expect(usages.A).toEqual([{ clef: 'p1:f1', libelle: 'Figure de la page « Une »' }])
    expect(usages.B).toEqual([
      { clef: 'p1:f1', libelle: 'Figure de la page « Une »' },
      { clef: 'p2:regle', libelle: 'Règle de la page « Deux »' },
    ])
  })
})

describe('liste vide marqueur', () => {
  it('LISTE_CONDITIONS_VIDE est vide et sans lettre allouée', () => {
    const liste: ListeConditionsCahier = LISTE_CONDITIONS_VIDE
    expect(liste.entrees).toEqual({})
    expect(liste.allouees).toBe(0)
    expect(prochaineLettre(liste)).toBe('A')
  })
})
