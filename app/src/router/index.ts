import { createRouter, createWebHistory } from 'vue-router'

/** Route identities shared with the inert export router (the router owns them). */
export const CAHIER_EXPORT_ROUTES = {
  territoire: '/territoire/:type/:id',
} as const

import AccueilView from '../views/AccueilView.vue'
import AProposView from '../views/AProposView.vue'
import CommunesView from '../views/CommunesView.vue'
import DepartementsView from '../views/DepartementsView.vue'
import EpcisView from '../views/EpcisView.vue'
import NotFoundView from '../views/NotFoundView.vue'
import TerritoireView from '../views/TerritoireView.vue'
import SourcesView from '../views/SourcesView.vue'

/**
 * The site map (#410 — la bascule atomique) : /, /carte, /communes, /epcis,
 * /departements, /territoire/:type/:id, /sources et /a-propos. Les Pages
 * d'indicateur et leur catalogue sont retirés avec l'API v1 (#1507) : leurs
 * anciennes adresses répondent la page introuvable, sans redirection.
 *
 * History mode (createWebHistory) matches the deploy path: the SPA fallback
 * serves dist/ at the site root (nginx try_files / Vercel rewrites).
 *
 * La carte est chargée paresseusement : maplibre-gl (~230 ko gzip) ne pèse
 * que sur /carte, jamais sur une fiche de territoire.
 */
const CarteView = () => import('../views/CarteView.vue')
// L'Atelier (#1080) se charge à la demande : sa page n'entre dans aucun autre
// chemin de navigation (fiche, carte).
const AtelierView = () => import('../views/AtelierView.vue')
// Le Cahier publié du dépôt (#1279), lu par son identité de contenu.
const CahierPublieView = () => import('../views/CahierPublieView.vue')
export const routes = [
  {
    path: '/',
    name: 'accueil',
    component: AccueilView,
    meta: { title: 'Accueil', filigrane: false },
  },
  {
    // ⚠️ ÉPARGNÉE par ruling produit (2026-08-26, ticket #410) : la route
    // standalone /carte NE retire PAS. Elle reste routée et fonctionnelle
    // comme outil d'exploration personnel du PO — mais AUCUN lien face-
    // utilisateur ne doit pointer vers elle (ni header, ni footer, ni accueil,
    // ni recherche, ni listes). Seule Méthodes est retirée par #410 ; les AC
    // « no standalone map shell » sont amendés en conséquence.
    path: '/carte',
    name: 'carte',
    component: CarteView,
    meta: { title: 'Carte', sansPied: true },
  },
  {
    path: '/communes',
    name: 'communes',
    component: CommunesView,
    meta: { title: 'Communes' },
  },
  {
    path: '/epcis',
    name: 'epcis',
    component: EpcisView,
    meta: { title: 'EPCI' },
  },
  {
    path: '/departements',
    name: 'departements',
    component: DepartementsView,
    meta: { title: 'Départements' },
  },
  {
    path: CAHIER_EXPORT_ROUTES.territoire,
    name: 'territoire',
    component: TerritoireView,
    props: true,
    meta: { title: 'Fiche d’identité' },
  },
  {
    // /methodologie — RETIRÉE (#410) : Méthodes n'est plus une destination.
    // Son contenu vit dans Sources (#406) et À propos ; les liens internes
    // (y compris ceux possédés par le payload, theme_<theme>.json) pointent
    // désormais vers leurs nouvelles maisons. Aucun alias partiel ne survit.
    path: '/sources',
    name: 'sources',
    component: SourcesView,
    meta: { title: 'Sources' },
  },
  {
    path: '/a-propos',
    name: 'a-propos',
    component: AProposView,
    meta: { title: 'À propos' },
  },
  {
    // L'Atelier (#1080, #1271) — page publique qui édite un Cahier. Le travail
    // en cours vit sur l'appareil et se reflète dans le fragment (`#c=…`), jamais
    // dans la requête ; la route n'a donc aucun paramètre.
    path: '/atelier',
    name: 'atelier',
    component: AtelierView,
    meta: { title: 'Atelier' },
  },
  {
    // Un Cahier publié du dépôt (#1279), référencé par son identité de
    // contenu : le fichier est servi sous `/cahiers/<identité>.json` et
    // vérifié contre elle avant rendu.
    path: '/cahiers/:identite',
    name: 'cahier-publie',
    component: CahierPublieView,
    props: true,
    meta: { title: 'Cahier publié' },
  },
  {
    // Les adresses retirées (#1507) répondent la page introuvable, sans
    // redirection. Le catch-all ferme la table.
    path: '/:pathMatch(.*)*',
    name: 'introuvable',
    component: NotFoundView,
    meta: { title: 'Page introuvable' },
  },
] as const

const router = createRouter({
  history: createWebHistory(),
  routes,
})

export default router
