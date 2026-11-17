import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { BrandLockup } from '@/components/BrandName';
import { ProfileMenu } from '@/components/ProfileMenu';
import { HomeButton } from '@/components/HomeButton';

/** Identical brand/menu dimensions and available title width on Home and Recipes. */
export function MainBrandHeader({ showHome = false, circularLogo = false }: { showHome?: boolean; circularLogo?: boolean }) {
  const compact = useWindowDimensions().width < 370;
  return <View style={styles.row}>
    <ProfileMenu iconSize={compact ? 34 : 40} buttonSize={44} />
    <View style={styles.brand}>
      <BrandLockup fontSize={compact ? 28 : 32} logoSize={compact ? 34 : 40} circularLogo={circularLogo} />
    </View>
    {showHome ? <HomeButton /> : <View accessible={false} style={styles.homeSpace} />}
  </View>;
}

const styles = StyleSheet.create({
  row: { width: '100%', maxWidth: 720, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, minHeight: 46, gap: 8 },
  brand: { flex: 1, minWidth: 0, alignItems: 'center' },
  homeSpace: { width: 46, height: 46 },
});
