/**
 * Règle de Modèle et étiquette « S’applique si » (#1655, ADR-0060 décisions
 * 2–4) : `Cahier.regle` au format fermé, évaluée par l’Évaluation du Cahier
 * comme les Règles de Page ; le panneau partagé de Règle sert les deux
 * portées (Page près du titre, Modèle dans l’en-tête) ; les Conditions
 * relatives au territoire n’y sont pas proposées.
 */
import { mount } from '@vue/test-utils'
import { effectScope } from 'vue'
import { describe, expect, it } from 'vitest'

import {
  CAHIER_SCHEMA_VERSION, expressionsDuCahier, parseCahier, utilisationsConditionsDuCahier,
  type Cahier, type CahierPage,
} from '../cahier/cahier'
import {
  REGLE_MODELE_BANDEAU_ATELIER_TEXT, REGLE_MODELE_PUBLIE_TEXT, REGLE_MODELE_RETIRER_LABEL,
  REGLE_NOUVELLE_CONDITION_LABEL, REGLE_PANNEAU_AIDE_MODELE_TEXT, REGLE_CONDITION_RELATIVE_EXCLUE_TEXT,
  regleAppliqueSiLabel,
} from '../cahier/content'
import type { ListeConditionsCahier } from '../cahier/conditions/listeCahier'
import PanneauConditionsPage from '../cahier/regles/PanneauConditionsPage.vue'
import { cleIndexCohorte } from '../cahier/figure/core/cohortes'
import { contexteEvaluationRegles } from '../cahier/regles/visibilitePage'
import { useRegleModele } from '../cahier/regles/useRegleModele'
import { copieReferencePublie, materialiserCopie } from '../cahier/publication'
import { atelierDiscoveryFixture, atelierReferenceFixture } from './helpers/atelierFixtures'

const territoireCommune = atelierReferenceFixture.find((t) => t.territoire === '22001')!
const territoireRegion = atelierReferenceFixture.find((t) => t.type === 'region')!

const LISTE_NIVEAU_REGION: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'niveau', niveaux: ['region'] } } },
  allouees: 1,
}

const pageP1 = (): CahierPage => ({
  id: 'p1',
  title: 'Page une',
  document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bonjour' }] }] } as CahierPage['document'],
})

function cahierBrut(extra: Record<string, unknown> = {}): unknown {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-modele',
    title: 'Modèle test',
    pages: [pageP1()],
    territoire: null,
    ...extra,
  }
}

describe('règle de Modèle — format fermé (parseCahier)', () => {
  it('accepte une Règle de Modèle saine sur la liste du Cahier et la conserve', () => {
    const resultat = parseCahier(cahierBrut({ regle: 'A', conditions: LISTE_NIVEAU_REGION }))
    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect(resultat.cahier.regle).toBe('A')
    expect(resultat.cahier.conditions).toEqual(LISTE_NIVEAU_REGION)
  })

  it('expression vide ou absente : aucune Règle de Modèle', () => {
    for (const extra of [{}, { regle: '' }, { regle: '   ' }]) {
      const resultat = parseCahier(cahierBrut({ conditions: LISTE_NIVEAU_REGION, ...extra }))
      expect(resultat.ok).toBe(true)
      if (!resultat.ok) return
      expect(resultat.cahier.regle).toBeUndefined()
    }
  })

  it('refuse une lettre inconnue, nommée par le chemin regle', () => {
    const resultat = parseCahier(cahierBrut({ regle: 'B', conditions: LISTE_NIVEAU_REGION }))
    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.detail).toContain('regle')
    expect(resultat.detail).toContain('B')
  })

  it('refuse une expression illisible et une valeur non textuelle', () => {
    const illisible = parseCahier(cahierBrut({ regle: 'A ET', conditions: LISTE_NIVEAU_REGION }))
    expect(illisible.ok).toBe(false)
    const numerique = parseCahier(cahierBrut({ regle: 42, conditions: LISTE_NIVEAU_REGION }))
    expect(numerique.ok).toBe(false)
    if (!numerique.ok) expect(numerique.detail).toBe('regle')
  })
})

describe('règle de Modèle — copie publiée et usages', () => {
  const publie = (): Cahier => ({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-publie',
    title: 'Modèle publié',
    territoire: null,
    regle: 'A',
    conditions: LISTE_NIVEAU_REGION,
    pages: [pageP1()],
  })

  it('materialiserCopie garde les Conditions et la Règle du fichier publié', () => {
    const reference = copieReferencePublie(publie(), 'a'.repeat(64), { nouvelId: () => 'c-copie' })
    expect(reference.regle).toBeUndefined()
    expect(reference.conditions).toBeUndefined()
    const materiel = materialiserCopie(reference, publie(), { nouvelId: () => 'c-materiel' })
    expect(materiel.regle).toBe('A')
    expect(materiel.conditions).toEqual(LISTE_NIVEAU_REGION)
    expect(parseCahier(materiel).ok).toBe(true)
  })

  it('les usages de la liste nomment la Règle du Modèle (refus de suppression)', () => {
    const usages = utilisationsConditionsDuCahier(publie())
    expect(usages.A).toEqual([{ clef: 'modele:regle', libelle: 'Règle du modèle « Modèle publié »' }])
    expect(expressionsDuCahier(publie()).some((source) => source.clef === 'modele:regle')).toBe(true)
  })
})

describe('règle de Modèle — évaluation (useRegleModele)', () => {
  function monter(regle: string | undefined, territoire: typeof territoireCommune | null, enAttente = false) {
    const scope = effectScope()
    const etat = scope.run(() => useRegleModele({
      regle: () => regle,
      territoire: () => territoire,
      contexte: () => contexteEvaluationRegles({
        reference: atelierReferenceFixture, cohorts: [], discovery: atelierDiscoveryFixture, territoire,
      }),
      conditions: () => LISTE_NIVEAU_REGION,
      enAttente: () => enAttente,
    }))!
    return { scope, etat }
  }

  it('Non pour une commune (Règle Région) : non appliquée, réglée', () => {
    const { etat } = monter('A', territoireCommune)
    expect(etat.resultat.value.kind).toBe('evaluee')
    expect(etat.nonAppliquee.value).toBe(true)
    expect(etat.texte.value).toContain('S’applique si')
    expect(etat.texte.value).toContain('Région')
  })

  it('Oui pour la Région : appliquée ; sans territoire : rien n’est évalué', () => {
    expect(monter('A', territoireRegion).etat.nonAppliquee.value).toBe(false)
    const sans = monter('A', null)
    expect(sans.etat.resultat.value).toEqual({ kind: 'sans-territoire' })
    expect(sans.etat.nonAppliquee.value).toBe(false)
    expect(sans.etat.enAttente.value).toBe(false)
  })

  it('en attente de lecture : jamais déclarée non appliquée', () => {
    const { etat } = monter('A', territoireCommune, true)
    expect(etat.enAttente.value).toBe(true)
    expect(etat.nonAppliquee.value).toBe(false)
  })

  it('expression vide : aucune Règle, jamais non appliquée', () => {
    const { etat } = monter(undefined, territoireCommune)
    expect(etat.nonAppliquee.value).toBe(false)
    expect(etat.texte.value).toBeNull()
  })

  it('les textes lecteur et auteur vivent dans content.ts, sans vocabulaire de fabrication', () => {
    expect(REGLE_MODELE_BANDEAU_ATELIER_TEXT).toBe('Ce modèle ne serait pas proposé pour ce territoire')
    expect(REGLE_MODELE_PUBLIE_TEXT).toBe('Ce modèle ne s’applique pas à ce territoire')
    expect(regleAppliqueSiLabel(null)).toBe('S’applique si…')
    expect(regleAppliqueSiLabel('Commune')).toBe('S’applique si : Commune')
  })
})

const densiteCell = { resource: 'densite', coordinates: { annee: '2022' } }
const cohorteDensite = [{
  key: cleIndexCohorte(densiteCell, 'commune'), cell: densiteCell, level: 'commune',
  availability: { status: 'available' },
  values: [
    { territory: '22001', type: 'commune', nom: 'A', value: 10, status: 'measured', sources: [] },
    { territory: '22002', type: 'commune', nom: 'B', value: 100, status: 'measured', sources: [] },
    { territory: '22003', type: 'commune', nom: 'C', value: 200, status: 'measured', sources: [] },
  ],
}] as never

describe('étiquette « S’applique si » — panneau partagé, portée Modèle (UI)', () => {
  it('le déclencheur dit « S’applique si… », le dialogue combine les lettres et crée une Condition bornée', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'modele',
        regle: null,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: cohorteDensite,
        discovery: atelierDiscoveryFixture,
      },
    })
    const declencheur = wrapper.get('[data-regle-modele-ouvrir]')
    expect(declencheur.text()).toBe('S’applique si…')
    await declencheur.trigger('click')

    expect(wrapper.get('.cahier-dialog__title').text()).toBe('S’applique si…')
    expect(wrapper.text()).toContain(REGLE_PANNEAU_AIDE_MODELE_TEXT)
    // Une seule zone de défilement : le sélecteur est intégré au dialogue.
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    expect(wrapper.get('[data-filtre-ajouter-condition]').text()).toBe(REGLE_NOUVELLE_CONDITION_LABEL)
    const selecteur = wrapper.get('[data-filtre-selecteur]')
    expect(selecteur.classes()).toContain('filtre-editeur__selecteur--integre')

    await wrapper.get('[data-filtre-choix-cellule="densite"]').trigger('click')
    expect(wrapper.text()).toContain('Choisissez un seuil')
    const appliquer = () => wrapper.get('[data-regle-appliquer]').element as HTMLButtonElement
    expect(appliquer().disabled).toBe(true)

    const borneMin = wrapper.get('[data-filtre-borne-min]') as never as { element: HTMLInputElement }
    borneMin.element.value = '50'
    await wrapper.get('[data-filtre-borne-min]').trigger('change')
    await wrapper.get('[data-filtre-expression]').setValue('A')
    expect(appliquer().disabled).toBe(false)
    await wrapper.get('[data-regle-appliquer]').trigger('click')

    const emis = wrapper.emitted('appliquer')!
    expect(emis).toHaveLength(1)
    const application = emis[0]![0] as { expression?: string; liste: ListeConditionsCahier }
    expect(application.expression).toBe('A')
    expect(application.liste.entrees.A!.condition).toEqual({
      kind: 'valeur', cellule: densiteCell, niveauMesure: 'commune',
      condition: { kind: 'au-moins', valeur: 50 } },
    )
  })

  it('avec une Règle : le déclencheur la verbalise, « Retirer la règle de ce modèle » la retire', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'modele',
        regle: 'A',
        conditionsDuCahier: LISTE_NIVEAU_REGION,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toContain('S’applique si : Région')
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    expect(wrapper.get('[data-regle-modele-retirer]').text()).toBe(REGLE_MODELE_RETIRER_LABEL)
    await wrapper.get('[data-regle-modele-retirer]').trigger('click')
    const application = wrapper.emitted('appliquer')![0]![0] as { expression?: string }
    expect(application.expression).toBeUndefined()
  })

  it('Condition relative : jamais proposée dans une Règle, et son usage dans l’expression bloque l’application', async () => {
    const liste: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['200000001'] } },
        B: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['@territoire'] } },
      },
      allouees: 2,
    }
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'modele',
        regle: 'B',
        conditionsDuCahier: liste,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    // B sélectionnée par défaut ? Non : A d’abord — la sélectionner.
    await wrapper.get('[data-filtre-condition-lettre="B"]').trigger('click')
    // L’entrée relative n’est pas proposée comme case à cocher dans le détail…
    expect(wrapper.find('[data-filtre-categorie="@territoire"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Même EPCI que le territoire')
    expect(wrapper.get('[data-regle-appliquer]').element.hasAttribute('disabled')).toBe(true)
    expect(wrapper.text()).toContain(REGLE_CONDITION_RELATIVE_EXCLUE_TEXT)
  })
})
