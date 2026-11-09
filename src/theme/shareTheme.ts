import { useAppTheme } from './AppTheme';

// Dedicated export colors: explicit foreground/background pairs avoid the
// legacy dark-to-light conversion turning text white inside light panels.
export function useSharePalette() {
  const { theme } = useAppTheme();
  return theme === 'performance' ? {
    background: '#FFFFFF', panel: '#F3F6FA', panelAlt: '#EDF4FF',
    text: '#172334', secondary: '#526175', accent: '#1664D9',
    banner: '#1664D9', onBanner: '#FFFFFF', border: '#D7E0EC',
    track: '#DCE4EF', positive: '#18794E', negative: '#B42332',
    photoBorder: '#D7E0EC', photoText: '#FFFFFF', photoScrim: 'rgba(0,0,0,0.65)',
  } : {
    background: '#0D0B09', panel: '#1D1814', panelAlt: '#2A211B',
    text: '#F8F1E8', secondary: '#D8C8B8', accent: '#E8A87C',
    banner: '#8F3A1F', onBanner: '#FFFFFF', border: '#574438',
    track: '#4B3A2C', positive: '#86D5A3', negative: '#FFA59B',
    photoBorder: '#D8C8B8', photoText: '#FFFFFF', photoScrim: 'rgba(0,0,0,0.65)',
  };
}
