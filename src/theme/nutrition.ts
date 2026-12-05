// Nutrient identity stays consistent across tracker, dashboard, goals and reports.
export const NUTRIENT_STYLE = {
  proteinG: { color: '#E67B87', icon: 'barbell-outline' },
  carbsG: { color: '#DCA463', icon: 'leaf-outline' },
  fatG: { color: '#739CD9', icon: 'water-outline' },
} as const;
export const calorieRingColor = (light: boolean) => light ? '#19191D' : '#F8F1E8';
