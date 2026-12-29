/**
 * Rang (#1633) — panneau / planification / garde-fous structurels.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import PanneauConditionsPage from '../cahier/regles/PanneauConditionsPage.vue'
import { EDITEURS_CONDITION } from '../cahier/regles/editeurs/registre'
import { REGISTRE_CONDITIONS } from '../cahier/regles/registreConditions'
import { CONDITION_KINDS, type RegleSpecData } from '../cahier/regles/types'
import { resoudreFiltre } from '../cahier/figure/core/filtreNotions'
import { planifierLecturesCritiques } from '@/atelier/acquisition'

const population = { resource: 'population', coordinates: {} }
const revenu = { resource: 'revenu', coordinates: {} }

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'A', epci: '200000001', departement: '22' },
  { territoire: '22002', type: 'commune', nom: 'B', epci: '200000001', departement: '22' },
  { territoire: '22003', type: 'commune', nom: 'C', epci: '200000001', departement: '22' },
  { territoire: '29001', type: 'commune', nom: 'D', epci: '200000002', departement: '29' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
] as Territoire[]

const discovery = [
  { resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demo', indicator_id: 'population', sources: [], allowed_levels: ['commune' as const, 'epci' as const], cellule: { coordinates: [] } },
  { resource_id: 'revenu', label: 'Revenu', unit: 'EUR', theme_id: 'demo', indicator_id: 'revenu', sources: [], allowed_levels: ['commune' as const], cellule: { coordinates: [] } },
]

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<[string, number | null]>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`, cell, level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({ territory, type: level, nom: territory, value, status: value === null ? 'not_available' : 'measured', sources: [] })),
  } as AdmittedCohort
}

const regleRang: RegleSpecData = {
  conditions: {
    A: {
      condition: {
        kind: 'rang',
        cellule: population,
        niveauMesure: 'commune',
        groupe: {
          conditions: { A: { source: { kind: 'cellule', cellule: revenu, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } } },
          expression: 'A',
          auto: true,
        } as any,
        comparaison: { kind: 'top-pourcent', pourcentage: 50 },
      },
    },
  },
  expression: 'A',
  auto: true,
}

describe('rang — panneau (lecture + affichage)', () => {
  it('demande la cellule rangée ET les cellules du groupe, affiche « lecture en cours » puis « rang r sur n »', async () => {
    const demandes: Array<readonly { cell: { resource: string }; level: string }[]> = []
    let resoudre = () => {}
    const demanderLectures = vi.fn((reads: readonly { cell: { resource: string }; level: string }[]) => {
      demandes.push(reads)
      return new Promise<void>((r) => { resoudre = r })
    })

    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: regleRang,
        territoire: reference[0],
        reference,
        cohorts: [],
        discovery,
        demanderLectures,
      },
    })

    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await flushPromises()

    // Les deux lectures demandées : la cellule classée + la cellule du filtre de groupe.
    expect(demanderLectures).toHaveBeenCalled()
    const toutes = demandes.flat()
    expect(toutes).toEqual(expect.arrayContaining([
      expect.objectContaining({ cell: expect.objectContaining({ resource: 'population' }), level: 'commune' }),
      expect.objectContaining({ cell: expect.objectContaining({ resource: 'revenu' }), level: 'commune' }),
    ]))

    // Lecture en cours affichée — et le résumé du groupe dit l’attente, jamais un compte
    // calculé sur des Cellules encore absentes (« Retient 0 … » serait un Inconnu déguisé).
    expect(wrapper.text()).toContain('Lecture en cours')
    expect(wrapper.text()).not.toMatch(/Retient \d+/)

    // Résoudre la lecture puis fournir les cohortes.
    resoudre()
    await wrapper.setProps({
      cohorts: [
        cohorte(population, 'commune', [['22001', 100], ['22002', 50], ['22003', 10], ['29001', 5]]),
        cohorte(revenu, 'commune', [['22001', 10], ['22002', 10], ['22003', 10], ['29001', 10]]),
      ] ,
    })
    await flushPromises()

    // Le rang est affiché sur la carte, et le résumé du groupe compte les passants
    // de la résolution partagée avec l’évaluateur (revenu ≥ 1 partout : 4 sur 4).
    expect(wrapper.text()).toMatch(/rang\s+1\s+sur\s+4/i)
    expect(wrapper.text()).toContain('Retient 4 communes sur 4')
    // La ligne de la carte nomme le niveau mesuré une seule fois (verbalisation du Rang
    // + suffixe du panneau ne se doublent pas).
    const carteA = wrapper.findAll('li').find((li) => li.find('[data-filtre-condition-lettre="A"]').exists())!
    expect(carteA.text().split('mesurée sur le territoire')).toHaveLength(2)
  })
})

describe('rang — planification', () => {
  it("planifie les Cellules d'une Règle rang stockée (classée + groupe)", () => {
    const page = {
      id: 'p1', title: 'P', regle: regleRang,
      document: { type: 'doc', content: [] },
    } as any
    const plan = planifierLecturesCritiques([page], 'p1', [], 'commune', [])
    const cles = plan.missing.map((r: any) => `${r.cell.resource}|${r.level}`).sort()
    expect(cles).toContain('population|commune')
    expect(cles).toContain('revenu|commune')
  })
})

describe('rang — garde-fous éditeur', () => {
  it("le panneau n'a pas de littéral rang et le registre d'éditeurs couvre les kinds custom", () => {
    const panneau = readFileSync(join(process.cwd(), 'src/cahier/regles/PanneauConditionsPage.vue'), 'utf8')
    expect(panneau).not.toMatch(/\brang\b/)

    // Contrat de facette (style figure): les kinds qui demandent un éditeur
    // personnalisé sont dérivés du registre (descripteur modeDetail), pas listés ici.
    const kindsCustom = CONDITION_KINDS.filter((k) => REGISTRE_CONDITIONS[k].editeur.modeDetail === 'personnalise')
    for (const kind of kindsCustom) {
      expect(EDITEURS_CONDITION[kind], `facette éditeur manquante pour le kind « ${kind} »`).toBeTruthy()
    }
    // Pas de facette orpheline pour un kind inconnu.
    for (const kind of Object.keys(EDITEURS_CONDITION)) {
      expect((CONDITION_KINDS as readonly string[]).includes(kind), `facette éditeur pour kind inconnu « ${kind} »`).toBe(true)
    }
  })

  it('le sélecteur de niveau mesuré du rang a un label associé (for/id) via le champ partagé', () => {
    const editeur = readFileSync(join(process.cwd(), 'src/cahier/regles/editeurs/EditeurRang.vue'), 'utf8')
    expect(editeur).toMatch(/useId/)
    expect(editeur).toMatch(/ChampNiveauMesure/)
    expect(editeur).toMatch(/id-select="idNiveau"|:id-select="idNiveau"/)
    const champ = readFileSync(join(process.cwd(), 'src/cahier/conditions/ChampNiveauMesure.vue'), 'utf8')
    expect(champ).toMatch(/:for="idSelect"/)
    expect(champ).toMatch(/:id="idSelect"/)
  })
})

describe('rang — groupe inparsable', () => {
  it("affiche Inconnu quand l'expression du groupe est inparsable (jamais un groupe élargi)", async () => {
    const regleInparsable: RegleSpecData = {
      conditions: {
        A: {
          condition: {
            kind: 'rang',
            cellule: population,
            niveauMesure: 'commune',
            groupe: {
              conditions: { A: { source: { kind: 'reference', attribut: 'epci', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['200000001'] } } },
              expression: 'A ET',
              auto: false,
            } as any,
            comparaison: { kind: 'rang-max', rang: 1 },
          },
        },
      },
      expression: 'A',
      auto: true,
    }
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: regleInparsable,
        territoire: reference[0],
        reference,
        cohorts: [
          cohorte(population, 'commune', [['22001', 100], ['22002', 50], ['22003', 10], ['29001', 5]]),
        ],
        discovery,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await flushPromises()
    const carteA = wrapper.findAll('li').find((li) => li.find('[data-filtre-condition-lettre="A"]').exists())!
    expect(carteA.text()).toContain('Inconnu')
    expect(carteA.text()).not.toMatch(/rang\s+\d+\s+sur/i)

    // Le résumé du groupe montre l'erreur de parse du Filtre (pas un compte élargi).
    const conditionA = regleInparsable.conditions.A!.condition
    if (conditionA.kind !== 'rang') throw new Error('attendu rang')
    const { erreur } = resoudreFiltre(conditionA.groupe)
    expect(erreur).not.toBeNull()
    expect(wrapper.text()).toContain(erreur!.message)
    expect(wrapper.text()).not.toMatch(/Retient \d+/)

    // Même refus que l'expression de la Règle : l'erreur est dans la liste du panneau
    // et « Appliquer » est désactivé tant que l'expression du groupe est inparsable.
    expect(wrapper.text()).toContain('À corriger avant d’appliquer')
    const boutonAppliquer = wrapper.get('[data-conditions-page-appliquer]').element as HTMLButtonElement
    expect(boutonAppliquer.disabled).toBe(true)
  })
})

describe('rang — groupeOuvert se réinitialise au changement de condition', () => {
  it('ferme le dialogue de groupe quand on change de condition sélectionnée', async () => {
    const regleDeuxRangs: RegleSpecData = {
      conditions: {
        A: regleRang.conditions.A!,
        B: {
          condition: {
            kind: 'rang',
            cellule: { resource: 'revenu', coordinates: {} },
            niveauMesure: 'commune',
            groupe: { conditions: {}, expression: '', auto: true },
            comparaison: { kind: 'rang-max', rang: 1 },
          },
        },
      },
      expression: 'A ET B',
      auto: true,
    }

    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: regleDeuxRangs,
        territoire: reference[0],
        reference,
        cohorts: [
          cohorte(population, 'commune', [['22001', 100], ['22002', 50], ['22003', 10], ['29001', 5]]),
          cohorte(revenu, 'commune', [['22001', 10], ['22002', 10], ['22003', 10], ['29001', 10]]),
        ],
        discovery,
      },
    })

    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await flushPromises()

    // Ouvrir le groupe de A.
    const btn = wrapper.find('[data-rang-modifier-groupe]')
    expect(btn.exists()).toBe(true)
    await btn.trigger('click')
    await flushPromises()
    expect(wrapper.html()).toContain('Groupe du rang')

    // Changer de condition sélectionnée -> B.
    const lettres = wrapper.findAll('[data-filtre-condition-lettre]')
    const btnB = lettres.find((l) => l.attributes('data-filtre-condition-lettre') === 'B')
    expect(btnB).toBeTruthy()
    await btnB!.trigger('click')
    await flushPromises()

    // Revenir sur A : le groupe ne doit pas être rouvert automatiquement.
    const btnA = wrapper.findAll('[data-filtre-condition-lettre]').find((l) => l.attributes('data-filtre-condition-lettre') === 'A')
    await btnA!.trigger('click')
    await flushPromises()
    const dialoguesGroupe = wrapper.findAll('.regle-panneau__dialogue').filter((d) => d.text().includes('Groupe du rang'))
    expect(dialoguesGroupe.length).toBe(0)
  })
})

describe('rang — remplacement de variable (registre, sans liste de kinds)', () => {
  it('Valeur : remplace cellule/niveauMesure et réinitialise le seuil (frais, comme main)', async () => {
    const regleValeur: RegleSpecData = {
      conditions: {
        A: {
          condition: {
            kind: 'valeur',
            cellule: population,
            niveauMesure: 'commune',
            condition: { kind: 'au-moins', valeur: 1000 },
          },
        },
      },
      expression: 'A',
      auto: true,
    }
    const wrapper = mount(PanneauConditionsPage, {
      props: { regle: regleValeur, territoire: reference[0], reference, cohorts: [], discovery },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-filtre-choisir-variable="A"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-filtre-choix-cellule="revenu"]').trigger('click')
    await flushPromises()

    expect(wrapper.text().toLowerCase()).toContain('revenu')
    // Seuil réinitialisé : état libre ("Choisissez un seuil"), pas l'ancien seuil.
    expect(wrapper.text()).toContain('Choisissez un seuil')
  })

  it('Rang : remplace cellule/niveauMesure mais conserve groupe et comparaison', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: { regle: regleRang, territoire: reference[0], reference, cohorts: [], discovery },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-filtre-choisir-variable="A"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-filtre-choix-cellule="revenu"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    const emitted = wrapper.emitted('appliquer')
    expect(emitted).toBeTruthy()
    const regle = emitted![0]![0] as RegleSpecData
    const cond = regle.conditions.A.condition as { kind: string; cellule: { resource: string }; groupe: unknown; comparaison: unknown }
    expect(cond.kind).toBe('rang')
    expect(cond.cellule.resource).toBe('revenu')
    expect(cond.comparaison).toEqual({ kind: 'top-pourcent', pourcentage: 50 })
    expect(cond.groupe).toEqual((regleRang.conditions.A.condition as { groupe: unknown }).groupe)
  })
})
