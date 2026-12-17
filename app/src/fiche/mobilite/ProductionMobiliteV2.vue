<script setup lang="ts">
/**
 * Le Cahier Mobilité de production sur la couche v2 (#1505).
 *
 * La page Territoire ne monte plus le wrapper AEDAR v1 : le contenu vient du
 * Cahier `resolveMobiliteThemeContent` complété par les sections AEDAR v2
 * (`aedarMobiliteV2.ts`), et le composant partagé `VarianteCahierLibre` rend
 * les figures et le PDF. Le générateur PDF garde la même frontière paresseuse :
 * le composeur (et jsPDF) n'est chargé qu'à l'intention d'export.
 */
import { shallowRef } from 'vue'
import VarianteCahierLibre from '../prototype/VarianteCahierLibre.vue'
import type { CahierPagination } from '../prototype/cahierPagination'
import type { CahierPdfGenerator } from '../prototype/cahierPdfExportController'
import type { ThemeContent } from '../content/themeContent'

withDefaults(defineProps<{
  content: ThemeContent
  pagination: CahierPagination
  nativeComparisonStatus?: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable'
  nativeComparisonError?: string
  retryNativeComparison?: () => void
  ensureDocumentReady?: (() => Promise<void>) | null
  horizonMinutes?: import('../content/aedarEquipmentBuckets').AedarEquipmentHorizon | null
  sectionsChargement?: readonly string[]
}>(), { ensureDocumentReady: null, horizonMinutes: null, sectionsChargement: () => [] })
const emit = defineEmits<{
  'chapitre-visible': [anchor: string]
  'update:horizonMinutes': [horizon: import('../content/aedarEquipmentBuckets').AedarEquipmentHorizon]
}>()

const pdfGenerator = shallowRef<CahierPdfGenerator | null>((request, options) =>
  import('../prototype/cahierPdfComposer').then(({ creerGenerateurCahierPdf }) =>
    creerGenerateurCahierPdf()(request, options)))
</script>

<template>
  <VarianteCahierLibre
    :content="content"
    :pagination="pagination"
    :native-comparison-status="nativeComparisonStatus"
    :native-comparison-error="nativeComparisonError"
    :retry-native-comparison="retryNativeComparison"
    :pdf-generator="pdfGenerator"
    :ensure-document-ready="ensureDocumentReady"
    :horizon-minutes="horizonMinutes"
    :sections-chargement="sectionsChargement"
    @chapitre-visible="emit('chapitre-visible', $event)"
    @update:horizon-minutes="emit('update:horizonMinutes', $event)"
    show-all-units
    presentation="plain"
    layout-variant="indexed-sections"
    page-unique
    network-figure-variant="traces"
    aedar-access-enabled
    aedar-status="ready"
    comparison-status="ready"
  />
</template>
