// Keep the measurement hues recognizable while using readable text/plot colors
// on the Performance theme's white and pale-gray surfaces.
const LIGHT_ACCENTS: Record<string, string> = {
  '#FFD500': '#805000',
  '#50BDF2': '#12688A',
  '#E252AF': '#A32673',
  '#39CF67': '#1E7541',
  '#F29A75': '#91452C',
  '#A397FF': '#5E4CAF',
  '#7DD3A4': '#23734F',
  '#D2F34E': '#596B0B',
  '#F1B34C': '#805000',
};

export function bodyMeasurementAccent(color: string, light: boolean): string {
  return light ? LIGHT_ACCENTS[color.toUpperCase()] ?? '#18202B' : color;
}
