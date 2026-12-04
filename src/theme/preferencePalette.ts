/** The restrained blue, teal, purple, and copper accents used by onboarding questions. */
export function themePreferencePalette(light: boolean) {
  const tone = { ink: light ? '#1664D9' : '#E8A87C', surface: light ? '#F3F6FA' : '#1D1814',
    border: light ? '#BCD1F0' : '#49382D', choice: light ? '#FFFFFF' : '#29231E', active: light ? '#1664D9' : '#8F3A1F' };
  return [tone, tone, tone, tone] as const;
}

export function preferencePalette(light: boolean) {
  return [
    { ink: light ? '#174B9C' : '#B6D2FF', surface: light ? '#EEF5FF' : '#14243A', border: light ? '#B5CDF3' : '#3E6292', choice: light ? '#FFFFFF' : '#1D314B', active: '#235DC8' },
    { ink: light ? '#0A6259' : '#A4E7D7', surface: light ? '#EDFAF5' : '#132F2A', border: light ? '#A4DCCD' : '#3E7569', choice: light ? '#FFFFFF' : '#1C3C35', active: '#08796B' },
    { ink: light ? '#653C9C' : '#DBC4FF', surface: light ? '#F5EFFF' : '#2D213F', border: light ? '#D3BCEE' : '#755991', choice: light ? '#FFFFFF' : '#3A2A50', active: '#7145AC' },
    { ink: light ? '#8C3E20' : '#FFC6A5', surface: light ? '#FFF1E7' : '#38251C', border: light ? '#E6B79D' : '#8B5B40', choice: light ? '#FFFFFF' : '#4A3023', active: '#A84A24' },
  ] as const;
}
