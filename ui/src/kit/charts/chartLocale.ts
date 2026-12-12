/*
 * chartLocale: one place for every user-visible string and number/date format a chart shows.
 *
 *   <ChartLocaleProvider locale="fr-FR" localeText={{ noData: 'Rien à afficher' }}> ...charts... </ChartLocaleProvider>
 *
 * Charts read it with useChartLocale(). With no provider the English defaults are used, so existing charts are unchanged.
 * Pure helpers (interpolate, resolveLocale) are unit-tested; the provider is a plain context (no JSX, no deps).
 */
import { createContext, createElement, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';

export interface ChartLocaleText {
  loading: string;
  noData: string;
  chart: string;
  legend: string;
  exportChart: string;
  downloadPng: string;
  downloadJpeg: string;
  downloadSvg: string;
  downloadCsv: string;
  downloadXlsx: string;
  print: string;
  resetZoom: string;
  zoomIn: string;
  zoomOut: string;
  zoomSliderStart: string;
  zoomSliderEnd: string;
  /** "{start} to {end}" window announcement; {axis} is "horizontal" / "vertical". */
  zoomRange: string;
  other: string;
  total: string;
  /** Focused-item announcements; tokens: {series} {label} {value} {index} {count} {seriesIndex} {seriesCount}. */
  itemDescription: string;
  /** Pie / funnel / heatmap style items without a series position. */
  sliceDescription: string;
  clearSelection: string;
  rangeAll: string;
}

export const EN_TEXT: ChartLocaleText = {
  loading: 'Loading chart',
  noData: 'No data to display',
  chart: 'Chart',
  legend: 'Legend',
  exportChart: 'Export chart',
  downloadPng: 'Download PNG',
  downloadJpeg: 'Download JPEG',
  downloadSvg: 'Download SVG',
  downloadCsv: 'Download CSV',
  downloadXlsx: 'Download Excel',
  print: 'Print',
  resetZoom: 'Reset zoom',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomSliderStart: 'Zoom window start',
  zoomSliderEnd: 'Zoom window end',
  zoomRange: 'Showing {start} to {end} of the {axis} axis',
  other: 'Other',
  total: 'Total',
  itemDescription: '{series}, {label}, {value}. Item {index} of {count}',
  sliceDescription: '{label}, {value}',
  clearSelection: 'Clear selection',
  rangeAll: 'All',
};

/** Community packs. Anything not listed falls back to English. */
export const LOCALE_PACKS: Record<string, Partial<ChartLocaleText>> = {
  'fr-FR': { loading: 'Chargement du graphique', noData: 'Aucune donnée à afficher', chart: 'Graphique', legend: 'Légende', exportChart: 'Exporter le graphique', downloadPng: 'Télécharger en PNG', downloadJpeg: 'Télécharger en JPEG', downloadSvg: 'Télécharger en SVG', downloadCsv: 'Télécharger en CSV', print: 'Imprimer', resetZoom: 'Réinitialiser le zoom', zoomIn: 'Zoom avant', zoomOut: 'Zoom arrière', other: 'Autres', total: 'Total', rangeAll: 'Tout', zoomRange: 'Affichage de {start} à {end} sur l’axe {axis}', itemDescription: '{series}, {label}, {value}. Élément {index} sur {count}', sliceDescription: '{label}, {value}', clearSelection: 'Effacer la sélection' },
  'es-ES': { loading: 'Cargando gráfico', noData: 'No hay datos para mostrar', chart: 'Gráfico', legend: 'Leyenda', exportChart: 'Exportar gráfico', downloadPng: 'Descargar PNG', downloadJpeg: 'Descargar JPEG', downloadSvg: 'Descargar SVG', downloadCsv: 'Descargar CSV', downloadXlsx: 'Descargar Excel', print: 'Imprimir', resetZoom: 'Restablecer zoom', zoomIn: 'Acercar', zoomOut: 'Alejar', other: 'Otros', total: 'Total', rangeAll: 'Todo', zoomRange: 'Mostrando de {start} a {end} del eje {axis}', itemDescription: '{series}, {label}, {value}. Elemento {index} de {count}', sliceDescription: '{label}, {value}', clearSelection: 'Borrar selección' },
  'de-DE': { loading: 'Diagramm wird geladen', noData: 'Keine Daten vorhanden', chart: 'Diagramm', legend: 'Legende', exportChart: 'Diagramm exportieren', downloadPng: 'Als PNG herunterladen', downloadJpeg: 'Als JPEG herunterladen', downloadSvg: 'Als SVG herunterladen', downloadCsv: 'Als CSV herunterladen', downloadXlsx: 'Als Excel herunterladen', print: 'Drucken', resetZoom: 'Zoom zurücksetzen', zoomIn: 'Vergrößern', zoomOut: 'Verkleinern', other: 'Sonstige', total: 'Gesamt', rangeAll: 'Alle', zoomRange: 'Zeige {start} bis {end} der {axis} Achse', itemDescription: '{series}, {label}, {value}. Element {index} von {count}', sliceDescription: '{label}, {value}', clearSelection: 'Auswahl aufheben' },
};

export interface ChartLocale {
  /** BCP 47 tag used for Intl formatting. */
  locale: string;
  text: ChartLocaleText;
  rtl: boolean;
  formatNumber: (v: number, opts?: Intl.NumberFormatOptions) => string;
  formatDate: (v: number | Date, opts?: Intl.DateTimeFormatOptions) => string;
  /** Compact notation (1.2K, 3,4 Mio.). */
  formatCompact: (v: number) => string;
  formatPercent: (frac: number, digits?: number) => string;
}

const RTL = new Set(['ar', 'he', 'iw', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb']);

export function interpolate(tpl: string, vars: Record<string, string | number | undefined | null>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));
}

/** Builds a ChartLocale. Unknown tags still format via Intl; text falls back to English (or the closest pack by language). */
export function resolveLocale(locale = 'en-US', localeText?: Partial<ChartLocaleText>, rtl?: boolean): ChartLocale {
  const lang = locale.split('-')[0];
  const pack = LOCALE_PACKS[locale] || LOCALE_PACKS[Object.keys(LOCALE_PACKS).find((k) => k.split('-')[0] === lang) || ''] || {};
  const text = { ...EN_TEXT, ...pack, ...localeText } as ChartLocaleText;
  let tag = locale;
  try { Intl.NumberFormat.supportedLocalesOf(locale).length || (tag = 'en-US'); } catch { tag = 'en-US'; }
  const nf = (opts?: Intl.NumberFormatOptions) => { try { return new Intl.NumberFormat(tag, opts); } catch { return new Intl.NumberFormat('en-US', opts); } };
  return {
    locale: tag,
    text,
    rtl: rtl ?? RTL.has(lang),
    // -0 prints as 0; magnitudes below 1e-4 keep 4 significant digits instead of rounding to 0
    formatNumber: (v, opts) => (isFinite(v) ? nf(opts ? { maximumFractionDigits: 4, ...opts } : Math.abs(v) > 0 && Math.abs(v) < 1e-4 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 4 }).format(v === 0 ? 0 : v) : ''),
    formatDate: (v, opts) => { try { return new Intl.DateTimeFormat(tag, opts || { dateStyle: 'medium', timeStyle: 'short' }).format(typeof v === 'number' ? new Date(v) : v); } catch { return String(v); } },
    formatCompact: (v) => (isFinite(v) ? nf({ notation: 'compact', maximumFractionDigits: 1 }).format(v) : ''),
    formatPercent: (f, digits = 1) => (isFinite(f) ? nf({ style: 'percent', maximumFractionDigits: digits }).format(f) : ''),
  };
}

export const DEFAULT_LOCALE: ChartLocale = resolveLocale('en-US');

const LocaleCtx = createContext<ChartLocale>(DEFAULT_LOCALE);

export interface ChartLocaleProviderProps { locale?: string; localeText?: Partial<ChartLocaleText>; rtl?: boolean; children?: ReactNode; }

export function ChartLocaleProvider({ locale, localeText, rtl, children }: ChartLocaleProviderProps) {
  const value = useMemo(() => resolveLocale(locale, localeText, rtl), [locale, localeText, rtl]);
  return createElement(LocaleCtx.Provider, { value }, children);
}

export const useChartLocale = (): ChartLocale => useContext(LocaleCtx);
