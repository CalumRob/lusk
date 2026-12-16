<script setup lang="ts">
/**
 * La carte interactive (/carte) sur la couche de données v2 (#1506, #1366 Q7).
 *
 * Le lecteur choisit n'importe quelle ressource du catalogue, une clé par axe
 * déclaré et un niveau parmi ceux que la ressource remplit ; les territoires
 * sont colorés par les valeurs de la loi (échelle de l'unité appliquée une
 * fois) et le territoire focal porte son rang de compétition calculé par la
 * loi. Un Statut de Cellule sans valeur est affiché comme tel, jamais zéro.
 *
 * Plus d'acquisition v1 : pas de `mapSemanticAcquisition`, pas de
 * `chargerRangScalaire`, pas de catalogue `/data/theme_<theme>.json`. Seules
 * les géométries statiques `/data/*.geojson` restent lues par le seam
 * `useGeometrie`.
 */
import { AlertCircle, MapPinOff } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import CartePlan from '@/components/carte/CartePlan.vue'
import MapSidebar, { type FocalAffiche } from '@/components/carte/MapSidebar.vue'
import {
  acquerirCarte,
  appliquerChoixAxeCarte,
  celluleDansNiveau,
  coordonneesInitiales,
  echelleCarte,
  modelesRessourcesCarte,
  NIVEAUX_CARTE,
  optionsAxeCarte,
  rangDansNiveau,
  statutsSansValeurDuNiveau,
  TYPE_TERRITOIRE_NIVEAU,
  type CarteAcquise,
  type CleAxeCarte,
  type EchelleCarte,
  type NiveauCarteLu,
  type RessourceCarte,
} from '@/carte/donneesCarte'
import { CARTE_ANCRAGE_COULEUR, CARTE_DEFAUTS, CARTE_TEXTES } from '@/carte/content/carteContent'
import {
  catalogue as chargerCatalogue,
  cleTerritoire,
  ErreurReferencePerimee,
  etatSession,
  reference as chargerReference,
  type Catalogue,
  type Reference,
  type TypeTerritoire,
} from '@/donnees'
import { territoiresDepuisReference } from '@/contenu/decouverteV2'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/atelier/content/atelierContent'
import type { NiveauMasque } from '@/geo/types'
import { useGeometrie } from '@/geo/useGeometrie'
import type { Territoire } from '@/payload/types'

const {
  masques,
  erreur: erreurGeometrie,
  chargement: chargementGeometrie,
  recharger: rechargerGeometrie,
} = useGeometrie()

const session = etatSession()
const miseAJourRequise = computed(() => session.value.miseAJourRequise)

/* ----------------------------------------------------- référence + catalogue v2 */

const referenceV2 = ref<Reference | null>(null)
const catalogueV2 = ref<Catalogue | null>(null)
const chargementDonnees = ref(true)
const erreurDonnees = ref<string | null>(null)
const retryDonnees = ref(0)
let sequenceDonnees = 0

async function chargerDonnees(): Promise<void> {
  const sequence = ++sequenceDonnees
  chargementDonnees.value = true
  erreurDonnees.value = null
  try {
    const [referenceLue, catalogueLu] = await Promise.all([chargerReference(), chargerCatalogue()])
    if (sequence !== sequenceDonnees) return
    referenceV2.value = referenceLue
    catalogueV2.value = catalogueLu
  } catch (cause) {
    if (sequence !== sequenceDonnees) return
    erreurDonnees.value = cause instanceof ErreurReferencePerimee
      ? MISE_A_JOUR_REQUISE_TEXT
      : CARTE_TEXTES.erreurDonnees
  } finally {
    if (sequence === sequenceDonnees) chargementDonnees.value = false
  }
}

watch(retryDonnees, () => { void chargerDonnees() }, { immediate: true })

const ressources = computed<readonly RessourceCarte[]>(() =>
  catalogueV2.value ? modelesRessourcesCarte(catalogueV2.value) : [],
)

const territoires = computed<Territoire[]>(() =>
  referenceV2.value ? territoiresDepuisReference(referenceV2.value) : [],
)

/* ----------------------------------------------------------- choix du lecteur */

const ressourceId = ref<string | null>(null)
watch(
  ressources,
  (liste) => {
    if (liste.length === 0) {
      ressourceId.value = null
      return
    }
    if (ressourceId.value && liste.some((candidat) => candidat.id === ressourceId.value)) return
    ressourceId.value = liste.some((candidat) => candidat.id === CARTE_DEFAUTS.ressource)
      ? CARTE_DEFAUTS.ressource
      : liste[0]!.id
  },
  { immediate: true },
)

const ressource = computed<RessourceCarte | null>(() =>
  ressources.value.find((candidat) => candidat.id === ressourceId.value) ?? null,
)

const coordonnees = ref<Record<string, string>>({})
watch(
  ressource,
  (nouvelle) => {
    coordonnees.value = nouvelle ? coordonneesInitiales(nouvelle) : {}
  },
  { immediate: true },
)

const optionsParAxe = computed<Record<string, readonly CleAxeCarte[]>>(() => {
  const courante = ressource.value
  if (!courante) return {}
  const options: Record<string, readonly CleAxeCarte[]> = {}
  for (const axe of courante.axes) {
    options[axe.nom] = optionsAxeCarte(courante, axe.nom, coordonnees.value)
  }
  return options
})

function choisirRessource(id: string): void {
  ressourceId.value = id
}

function choisirCoordonnee(choix: { axe: string; cle: string }): void {
  const courante = ressource.value
  if (!courante) return
  coordonnees.value = appliquerChoixAxeCarte(courante, coordonnees.value, choix.axe, choix.cle)
}

/* ------------------------------------------------- valeurs : couche v2 + loi */

const carteAcquise = ref<CarteAcquise | null>(null)
const chargementValeurs = ref(false)
const erreurValeurs = ref(false)
const retryValeurs = ref(0)
let sequenceAcquisition = 0

watch(
  [ressource, coordonnees, referenceV2, retryValeurs],
  async ([courante, coordonneesChoisies, referenceLue]) => {
    const sequence = ++sequenceAcquisition
    carteAcquise.value = null
    erreurValeurs.value = false
    if (!courante || !referenceLue) {
      chargementValeurs.value = false
      return
    }
    chargementValeurs.value = true
    try {
      const acquise = await acquerirCarte({
        ressource: courante,
        coordonnees: { ...coordonneesChoisies },
        reference: referenceLue,
      })
      if (sequence !== sequenceAcquisition) return
      carteAcquise.value = acquise
    } catch {
      if (sequence !== sequenceAcquisition) return
      erreurValeurs.value = true
    } finally {
      if (sequence === sequenceAcquisition) chargementValeurs.value = false
    }
  },
  { immediate: true, deep: true },
)

/* ----------------------------------------------------- niveau et géométries */

const niveauDemande = ref<NiveauMasque>(CARTE_DEFAUTS.niveau)

const niveauxGeometrie = computed<NiveauMasque[]>(() => {
  const courants = masques.value
  if (!courants) return []
  return NIVEAUX_CARTE.filter((niveau) => courants[niveau] !== null)
})

const niveauxRemplis = computed<NiveauMasque[]>(() => [...(carteAcquise.value?.niveauxRemplis ?? [])])

const niveauxOfferts = computed<NiveauMasque[]>(() =>
  niveauxRemplis.value.filter((niveau) => niveauxGeometrie.value.includes(niveau)))

const niveauxNonPublies = computed<NiveauMasque[]>(() =>
  NIVEAUX_CARTE.filter((niveau) => carteAcquise.value !== null && !niveauxRemplis.value.includes(niveau)))

const niveau = computed<NiveauMasque>(() => {
  if (niveauxOfferts.value.includes(niveauDemande.value)) return niveauDemande.value
  return niveauxOfferts.value[0] ?? niveauDemande.value
})

watch(niveau, (actuel) => {
  if (actuel !== niveauDemande.value) niveauDemande.value = actuel
})

function choisirNiveau(nouveau: NiveauMasque): void {
  niveauDemande.value = nouveau
}

const niveauLu = computed<NiveauCarteLu | null>(() => {
  const acquise = carteAcquise.value
  if (!acquise) return null
  return acquise.lignes[niveau.value] ?? null
})

const echelle = computed<EchelleCarte | null>(() => {
  const acquise = carteAcquise.value
  if (!acquise || !niveauLu.value) return null
  return echelleCarte(acquise, niveau.value, CARTE_ANCRAGE_COULEUR)
})

const statuts = computed(() =>
  niveauLu.value ? statutsSansValeurDuNiveau(niveauLu.value) : [])

const geometrieAbsente = computed(
  () =>
    !chargementGeometrie.value &&
    !erreurGeometrie.value &&
    masques.value !== null &&
    niveauxGeometrie.value.length === 0,
)

/* ------------------------------------------------------------ territoire focal */

const focal = ref<{ type: TypeTerritoire; territoire: string; nom: string } | null>(null)
const demandeRecherche = ref<{ territoire: Territoire; requete: number } | null>(null)
let compteurRecherche = 0

function surTerritoireClique(cible: { type: TypeTerritoire; territoire: string }): void {
  const nom = referenceV2.value?.parCle.get(cleTerritoire(cible.type, cible.territoire))?.nom
    ?? territoires.value.find((candidat) => candidat.type === cible.type && candidat.territoire === cible.territoire)?.nom
    ?? ''
  focal.value = { type: cible.type, territoire: cible.territoire, nom }
}

function niveauDuType(type: Territoire['type']): NiveauMasque | null {
  if (type === 'commune') return 'communes'
  if (type === 'epci') return 'epcis'
  if (type === 'departement') return 'departements'
  return null
}

function rechercherTerritoire(territoire: Territoire): void {
  const cible = niveauDuType(territoire.type)
  if (!cible || !niveauxOfferts.value.includes(cible)) return
  if (niveauDemande.value !== cible) niveauDemande.value = cible
  focal.value = {
    type: territoire.type as TypeTerritoire,
    territoire: territoire.territoire,
    nom: territoire.nom,
  }
  demandeRecherche.value = { territoire, requete: ++compteurRecherche }
}

const focalAffiche = computed<FocalAffiche | null>(() => {
  const choisi = focal.value
  const lu = niveauLu.value
  if (!choisi || !lu) return null
  if (TYPE_TERRITOIRE_NIVEAU[niveau.value] !== choisi.type) return null
  const cellule = celluleDansNiveau(lu, choisi.territoire)
  if (!cellule) return null
  return {
    nom: choisi.nom || cellule.nom,
    cellule,
    rang: cellule.statut === 'measured' ? rangDansNiveau(lu, choisi.territoire) : null,
  }
})

const ciblePlan = computed(() => {
  const demande = demandeRecherche.value
  if (!demande) return null
  return {
    type: demande.territoire.type as TypeTerritoire,
    territoire: demande.territoire.territoire,
    nom: demande.territoire.nom,
  }
})

function retryDonneesLance(): void { retryDonnees.value += 1 }
function retryValeursLance(): void { retryValeurs.value += 1 }
</script>

<template>
  <section
    class="carte"
    :aria-busy="chargementDonnees || chargementGeometrie ? 'true' : 'false'"
  >
    <div
      v-if="chargementDonnees"
      class="carte-etat carte-etat--plein"
      role="status"
      :aria-label="CARTE_TEXTES.chargementCarte"
    >
      <div class="squelette carte-squelette--ligne" />
      <div class="squelette carte-squelette--ligne" />
    </div>

    <div v-else-if="erreurDonnees" class="carte-etat carte-etat--plein carte-etat--erreur">
      <AppIcon :icone="AlertCircle" :taille="28" class="carte-etat-icone" />
      <p class="carte-etat-texte">{{ erreurDonnees }}</p>
      <p v-if="miseAJourRequise" class="carte-etat-detail" role="status">{{ MISE_A_JOUR_REQUISE_TEXT }}</p>
      <button
        v-if="!miseAJourRequise"
        type="button"
        class="carte-etat-bouton"
        @click="retryDonneesLance"
      >
        {{ CARTE_TEXTES.reessayer }}
      </button>
    </div>

    <div v-else class="carte-corps">
      <div v-if="chargementGeometrie" class="carte-etat" role="status" aria-label="Chargement du fond de carte">
        <div class="squelette carte-squelette--carte" />
      </div>

      <div v-else-if="erreurGeometrie" class="carte-etat carte-etat--erreur">
        <AppIcon :icone="AlertCircle" :taille="28" class="carte-etat-icone" />
        <p class="carte-etat-texte">Impossible de charger le fond de carte.</p>
        <button type="button" class="carte-etat-bouton" @click="rechargerGeometrie">
          {{ CARTE_TEXTES.reessayer }}
        </button>
      </div>

      <div v-else-if="geometrieAbsente" class="carte-etat">
        <AppIcon :icone="MapPinOff" :taille="28" class="carte-etat-icone" />
        <p class="carte-etat-texte">{{ CARTE_TEXTES.fondIndisponible }}</p>
        <p class="carte-etat-detail">{{ CARTE_TEXTES.fondDetail }}</p>
      </div>

      <template v-else>
        <CartePlan
          :masques="masques!"
          :niveau="niveau"
          :niveau-lu="niveauLu"
          :echelle="echelle"
          :unite="ressource?.unite ?? ''"
          :libelle="ressource?.libelle ?? ''"
          :territoire-cible="ciblePlan"
          :requete-zoom="demandeRecherche?.requete ?? 0"
          @territoire-clique="surTerritoireClique"
        />

        <div v-if="chargementValeurs" class="carte-etat carte-etat--cohorte" role="status">
          <p class="carte-etat-texte">{{ CARTE_TEXTES.chargementValeurs }}</p>
        </div>
        <div v-else-if="erreurValeurs" class="carte-etat carte-etat--cohorte carte-etat--erreur" role="alert">
          <p class="carte-etat-texte">{{ CARTE_TEXTES.erreurValeurs }}</p>
          <button type="button" class="carte-etat-bouton" @click="retryValeursLance">
            {{ CARTE_TEXTES.reessayer }}
          </button>
        </div>

        <MapSidebar
          :territoires="territoires"
          :ressources="ressources"
          :ressource="ressource"
          :coordonnees="coordonnees"
          :options-par-axe="optionsParAxe"
          :niveau="niveau"
          :niveaux-offerts="niveauxOfferts"
          :niveaux-non-publies="niveauxNonPublies"
          :niveau-lu="niveauLu"
          :echelle="echelle"
          :statuts="statuts"
          :focal="focalAffiche"
          :sources-ligne="carteAcquise?.sourcesLigne ?? ''"
          @recherche-territoire="rechercherTerritoire"
          @select-ressource="choisirRessource"
          @select-coordonnee="choisirCoordonnee"
          @select-niveau="choisirNiveau"
        />

        <p v-if="miseAJourRequise" class="carte-notice" role="status">{{ MISE_A_JOUR_REQUISE_TEXT }}</p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.carte {
  flex: 0 0 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--header-height));
  height: calc(100dvh - var(--header-height));
  background: var(--surface-secondary);
}

.carte-corps {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}

.carte-etat {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-8);
  text-align: center;
  background: var(--surface-secondary);
}

.carte-etat--plein {
  position: static;
  flex: 1;
}

.carte-etat--cohorte {
  inset: auto auto var(--space-4) var(--space-4);
  align-items: flex-start;
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  box-shadow: var(--shadow-default);
  text-align: start;
  z-index: var(--z-sticky);
}

.carte-etat-icone {
  color: var(--text-tertiary);
}

.carte-etat-texte {
  margin: 0;
  color: var(--text-secondary);
  font: var(--text-body-lg);
}

.carte-etat--cohorte .carte-etat-texte {
  font: var(--text-body-sm);
}

.carte-etat-detail {
  margin: 0;
  color: var(--text-tertiary);
  font: var(--text-body-sm);
}

.carte-etat-bouton {
  height: 36px;
  padding: 0 var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  color: var(--text-primary);
  font: var(--text-body-sm);
  font-weight: 600;
  box-shadow: var(--shadow-subtle);
  cursor: pointer;
}

.carte-etat-bouton:hover {
  background: var(--surface-tertiary);
  border-color: var(--brand-500);
}

.carte-notice {
  position: absolute;
  z-index: var(--z-sticky);
  top: var(--space-3);
  left: var(--space-3);
  margin: 0;
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  color: var(--text-primary);
  font: var(--text-body-sm);
  box-shadow: var(--shadow-default);
}

.carte-squelette--ligne {
  width: min(480px, 80%);
  height: 1rem;
}

.carte-squelette--carte {
  width: min(640px, 90%);
  height: min(320px, 50%);
}
</style>
