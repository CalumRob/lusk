/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * La Page de démonstration du prototype d'édition des Blocs. Elle vit en
 * mémoire seulement (aucun appareil, aucun fragment, aucune lecture réelle) et
 * partage son état entre les trois variantes, pour que le propriétaire compare
 * les gestes sur exactement le même modèle.
 */

import { ref, type Ref } from 'vue'

import {
  rangeeInitiale, type CahierBloc, type CahierPage, type FigureBloc, type TextBloc,
} from '@/cahier/cahier'
import { displayedByDefault } from '@/cahier/figure/types'

export const DEMO_PAGE_TITLE = 'Le climat en France'

function texte(id: string, markdown: string): TextBloc {
  return { kind: 'text', id, markdown }
}

function figure(id: string): FigureBloc {
  return {
    kind: 'figure',
    id,
    figure: {
      prereglage: 'demo-nuage-de-points',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: {},
      display: displayedByDefault(),
      texts: { title: 'Nuage de points' },
    },
  }
}

/** La Page de démonstration : un titre, deux textes côte à côte, une figure,
 * un Encadré de deux Blocs empilés, puis un Bloc sous l'Encadré. */
export function creerPageDemo(): CahierPage {
  return {
    id: 'page-demo',
    title: DEMO_PAGE_TITLE,
    rangees: [
      rangeeInitiale([
        texte('bloc-demo-titre', '## Le climat change, les territoires s’adaptent'),
      ], 'rangee-demo-1'),

      {
        id: 'rangee-demo-2',
        alignement: 'haut',
        colonnes: [
          {
            poids: 1,
            blocs: [texte(
              'bloc-demo-texte-1',
              'La température moyenne a augmenté de **1,7 °C** depuis 1950. Les étés sont plus secs et les hivers moins froids.',
            )],
          },
          {
            poids: 1,
            blocs: [texte(
              'bloc-demo-texte-2',
              'Les précipitations restent abondantes, mais se concentrent sur moins de jours : les épisodes extrêmes deviennent plus fréquents.',
            )],
          },
        ],
      },

      rangeeInitiale([figure('bloc-demo-figure')], 'rangee-demo-3'),

      { ...rangeeInitiale([
        texte('bloc-demo-cadre-1', '### Ce que montrent les données'),
      ], 'rangee-demo-4'), encadre: 'encadre-demo' },
      { ...rangeeInitiale([
        texte('bloc-demo-cadre-2', 'Chaque point représente une commune. La taille du point traduit le nombre d’habitants.'),
      ], 'rangee-demo-5'), encadre: 'encadre-demo' },

      rangeeInitiale([
        texte('bloc-demo-dessous', 'Ce Bloc est placé sous l’Encadré : les deux cadres restent visuellement séparés.'),
      ], 'rangee-demo-6'),
    ],
  }
}

/** L'état partagé des trois variantes (module singleton, en mémoire). */
export const pageDemo: Ref<CahierPage> = ref(creerPageDemo())

export function reinitialiserDemo(): void {
  pageDemo.value = creerPageDemo()
}

/** Un Bloc neuf, pour les points d'insertion. */
export function nouveauTexte(markdown = 'Nouveau texte à compléter.'): TextBloc {
  return { kind: 'text', id: `bloc-proto-${crypto.randomUUID()}`, markdown }
}

export function nouvelleFigure(): FigureBloc {
  return figure(`bloc-proto-${crypto.randomUUID()}`)
}

export function estFigure(bloc: CahierBloc): bloc is FigureBloc {
  return bloc.kind === 'figure'
}
