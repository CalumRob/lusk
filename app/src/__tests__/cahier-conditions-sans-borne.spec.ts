/**
 * Une Condition sans borne n'est jamais stockée (#1654, revue de PR round 5) :
 * le Filtre la garde « libre » en brouillon seulement ; le validateur fermé du
 * stockage la refuse, et `deviceStore` jette en silence un Cahier invalide au
 * rechargement. Le brouillon le dit donc (Valider désactivé, raison nommée) et
 * la couture d'écriture de la liste de session refuse ce qui passerait quand même.
 */
import { describe, expect, it } from 'vitest'
import { Schema } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'

import { remplacerAttributsDoc } from '@/atelier/figureAttrs'
import { borneManquanteLabel } from '@/cahier/content'
import {
  conditionsIncompletes, lettresIncompletes, lettresSansBorne, lettresSansTerritoire, premiereConditionIncomplete,
  raisonConditionsIncompletes,
  verifierListeStockable, type ConditionRegleEntree, type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'
import { listeConditionsInvalidePath } from '@/cahier/regles/validation'

const cellule = { resource: 'population', coordinates: {} }
type Test = ConditionRegleEntree['condition']
const posee: Test = { kind: 'valeur', cellule, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 100 } }
const libre: Test = { kind: 'valeur', cellule, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 0 }, libre: true }
const attribut: Test = { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] }

const liste: ListeConditionsCahier = {
  entrees: { A: { condition: posee }, B: { condition: libre }, C: { condition: attribut }, D: { condition: libre } },
  allouees: 4,
}

describe('les Conditions sans borne d\u2019une liste', () => {
  it('nomme les Valeurs libres, dans l\u2019ordre des lettres, qu\u2019une expression les cite ou non', () => {
    expect(lettresSansBorne(liste)).toEqual(['B', 'D'])
    expect(lettresSansBorne({ entrees: { A: { condition: posee } }, allouees: 1 })).toEqual([])
  })

  it('la raison nomme la lettre, au singulier ou au pluriel', () => {
    expect(borneManquanteLabel(['C'])).toBe('Posez une borne pour C, ou retirez-la.')
    expect(borneManquanteLabel(['C', 'D'])).toBe('Posez une borne pour C et D, ou retirez-les.')
    expect(borneManquanteLabel(['B', 'C', 'D'])).toBe('Posez une borne pour B, C et D, ou retirez-les.')
  })
})

describe('la couture d\u2019écriture de la liste de session', () => {
  const schema = new Schema({
    nodes: {
      doc: { content: 'paragraph+', attrs: { conditions: { default: null }, regle: { default: null } } },
      paragraph: { content: 'text*' },
      text: {},
    },
  })
  const tr = () => EditorState.create({ schema, doc: schema.node('doc', null, [schema.node('paragraph')]) }).tr

  it('refuse une liste portant une Condition sans borne, en nommant la lettre', () => {
    expect(() => remplacerAttributsDoc(tr(), { conditions: liste })).toThrow(/B et D|B, D/)
    expect(() => verifierListeStockable(liste)).toThrow(/sans borne/)
  })

  it('une Condition Rang incomplète refuse la liste, avec sa raison nommée (#1656)', () => {
    const rangFrais: Test = {
      kind: 'rang', cellule: { resource: '', coordinates: {} }, niveauMesure: 'commune', parmi: '',
      comparaison: { kind: 'top-pourcent', pourcentage: 10 },
    }
    const avecRang: ListeConditionsCahier = { entrees: { A: { condition: posee }, B: { condition: rangFrais } }, allouees: 2 }
    expect(conditionsIncompletes(avecRang).map((i) => [i.lettre, i.motif])).toEqual([['B', 'indicateur']])
    expect(lettresIncompletes(avecRang)).toEqual(['B'])
    expect(raisonConditionsIncompletes(avecRang)).toBe('Choisissez un indicateur pour le rang B, ou retirez-le.')
    expect(() => verifierListeStockable(avecRang)).toThrow(/Rang incomplète : B/)
    // Les Valeurs sans borne gardent leur phrase groupée, les Rang s'y ajoutent.
    const mixte: ListeConditionsCahier = { entrees: { B: { condition: libre }, C: { condition: rangFrais } }, allouees: 3 }
    expect(raisonConditionsIncompletes(mixte)).toBe(
      'Posez une borne pour B, ou retirez-la. Choisissez un indicateur pour le rang C, ou retirez-le.',
    )
    expect(lettresSansBorne(mixte)).toEqual(['B'])
  })

  it('un Rang cyclique est incomplet avec sa raison, et le validateur fermé refuse le fichier (#1656)', () => {
    const cyclique: Test = {
      kind: 'rang', cellule, niveauMesure: 'commune', parmi: 'B',
      comparaison: { kind: 'rang-max', rang: 1 },
    }
    const listeCyclique: ListeConditionsCahier = {
      entrees: { A: { condition: posee }, B: { condition: cyclique } },
      allouees: 2,
    }
    expect(conditionsIncompletes(listeCyclique)).toEqual([
      { lettre: 'B', motif: 'parmi-cycle', message: 'Le « Parmi » du rang B renvoie au rang B lui-même : choisissez un autre groupe.' },
    ])
    expect(listeConditionsInvalidePath(listeCyclique, 'conditions')).toContain('parmi')
    // Un « Parmi » illisible est incomplet aussi (motif parmi-illisible).
    const illisible: Test = { ...cyclique, parmi: 'A ET' }
    const listeIllisible: ListeConditionsCahier = { entrees: { A: { condition: posee }, B: { condition: illisible } }, allouees: 2 }
    expect(conditionsIncompletes(listeIllisible)[0]!.motif).toBe('parmi-illisible')
    expect(listeConditionsInvalidePath(listeIllisible, 'conditions')).not.toBeNull()
  })

  it('validateur fermé hostile : un « Parmi » non textuel refuse le fichier sans jamais lancer (revue 2)', () => {
    // A parmi B (cycle en formation), B avec un « parmi » tableau (hostile) :
    // la validation forme d'abord TOUTES les entrées, puis un seul passage de
    // cycle — jamais d'exception remontée au chargeur.
    const brute = {
      entrees: {
        A: {
          condition: {
            kind: 'rang', cellule, niveauMesure: 'commune', parmi: 'B',
            comparaison: { kind: 'rang-max', rang: 1 },
          },
        },
        B: {
          condition: {
            kind: 'rang', cellule, niveauMesure: 'commune', parmi: ['A'],
            comparaison: { kind: 'rang-max', rang: 1 },
          },
        },
      },
      allouees: 2,
    }
    let chemin: string | null = null
    expect(() => { chemin = listeConditionsInvalidePath(brute, 'conditions') }).not.toThrow()
    expect(chemin).not.toBeNull()
    // Même hostilité après une entrée saine complète.
    const brute2 = {
      entrees: {
        A: { condition: posee },
        B: { condition: { kind: 'rang', cellule: null, niveauMesure: 'commune', parmi: 42, comparaison: null } },
      },
      allouees: 2,
    }
    expect(() => listeConditionsInvalidePath(brute2, 'conditions')).not.toThrow()
    expect(listeConditionsInvalidePath(brute2, 'conditions')).not.toBeNull()
  })

  it('une Condition Territoire sans territoire choisi est incomplète (motif territoire-manquant), même loi (#1665/revue round 9)', () => {
    const sansTerritoire: Test = { kind: 'territoire', territoires: [] }
    const avecTerritoireVide: ListeConditionsCahier = {
      entrees: { A: { condition: posee }, B: { condition: sansTerritoire } }, allouees: 2,
    }
    expect(conditionsIncompletes(avecTerritoireVide)).toEqual([
      { lettre: 'B', motif: 'territoire-manquant', message: 'Choisissez au moins un territoire pour B, ou retirez-la.' },
    ])
    expect(lettresSansTerritoire(avecTerritoireVide)).toEqual(['B'])
    expect(raisonConditionsIncompletes(avecTerritoireVide)).toBe('Choisissez au moins un territoire pour B, ou retirez-la.')
    expect(() => verifierListeStockable(avecTerritoireVide)).toThrow(/sans territoire choisi : B/)
    // La première incomplète (par lettre) donne la raison des deux gardes (Appliquer/Valider).
    expect(premiereConditionIncomplete(avecTerritoireVide)).toEqual({
      lettres: ['B'], raison: 'Choisissez au moins un territoire pour B, ou retirez-la.',
    })
    const borneAvantTerritoire: ListeConditionsCahier = {
      entrees: { A: { condition: libre }, B: { condition: sansTerritoire } }, allouees: 2,
    }
    expect(premiereConditionIncomplete(borneAvantTerritoire)).toEqual({
      lettres: ['A'], raison: 'Posez une borne pour A, ou retirez-la.',
    })
    const territoireAvantBorne: ListeConditionsCahier = {
      entrees: { A: { condition: sansTerritoire }, B: { condition: libre } }, allouees: 2,
    }
    expect(premiereConditionIncomplete(territoireAvantBorne)?.lettres).toEqual(['A'])
    const rempli: Test = { kind: 'territoire', territoires: [{ type: 'commune', territoire: '22001' }] }
    expect(conditionsIncompletes({ entrees: { A: { condition: rempli } }, allouees: 1 })).toEqual([])
  })

  it('laisse passer une liste complète, et une écriture de Règle seule', () => {
    const complete: ListeConditionsCahier = { entrees: { A: { condition: posee }, C: { condition: attribut } }, allouees: 3 }
    expect(() => remplacerAttributsDoc(tr(), { conditions: complete, regle: 'A' })).not.toThrow()
    expect(() => remplacerAttributsDoc(tr(), { regle: 'A' })).not.toThrow()
  })
})
