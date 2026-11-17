import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { claimPartnerReferral } from '@/services/partnerService';
import { identifySignedInPurchaser, redeemStoreOffer } from '@/services/purchaseService';
import { Colors, Spacing } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';

export default function PartnerReferral({ disabled, onBusyChange }: { disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const styles = useThemedStyles(baseStyles);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [redemption, setRedemption] = useState<{ code: string; url: string; kind: 'half_price' | 'free_month' } | null>(null);
  const apply = async () => {
    if (busy || disabled) return;
    setBusy(true); onBusyChange(true); setMessage('');
    try {
      const result = await claimPartnerReferral(code);
      setMessage(result.message);
      setRedemption(result.redemption_code && result.redemption_url ? { code: result.redemption_code, url: result.redemption_url, kind: result.discount_kind ?? 'free_month' } : null);
    }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save this code.'); }
    finally { setBusy(false); onBusyChange(false); }
  };
  return <View style={styles.card}>
    <Text style={styles.title}>Have a partner coupon or referral code?</Text>
    <Text style={styles.body}>For new monthly subscribers. Apply before checkout. Coupon codes provide the stated store offer; a tracking-only referral code provides no discount.</Text>
    <TextInput accessibilityLabel="Partner referral code" placeholder="SS-…" placeholderTextColor={Colors.textSecondary}
      autoCapitalize="characters" autoCorrect={false} value={code} onChangeText={setCode} maxLength={24}
      editable={!disabled && !busy} style={styles.input} />
    <TouchableOpacity accessibilityRole="button" disabled={disabled || busy || !code.trim()} onPress={() => void apply()} style={styles.button}>
      {busy ? <ActivityIndicator color={Colors.text} /> : <Text style={styles.title}>Apply referral code</Text>}
    </TouchableOpacity>
    {!!message && <Text accessibilityLiveRegion="polite" style={styles.body}>{message}</Text>}
    {redemption && <>
      <Text selectable style={styles.title}>Your personal store code: {redemption.code}</Text>
      <TouchableOpacity accessibilityRole="button" disabled={disabled || busy} onPress={async () => {
        setBusy(true); onBusyChange(true);
        try { await identifySignedInPurchaser(); await Linking.openURL(redemption.url); }
        catch (error) { setMessage(error instanceof Error ? error.message : 'Could not open store redemption.'); }
        finally { setBusy(false); onBusyChange(false); }
      }}><Text style={styles.link}>{redemption.kind === 'half_price' ? 'Redeem 50% off the first month' : 'Redeem your reserved free month'}</Text></TouchableOpacity>
      <Text style={styles.body}>Redeem this code before making a regular-price purchase. The store confirms your eligibility and renewal price.</Text>
    </>}
    {Platform.OS === 'ios' && <TouchableOpacity accessibilityRole="button" disabled={disabled || busy} onPress={async () => {
      setBusy(true); onBusyChange(true);
      try { await redeemStoreOffer(); }
      catch (error) { setMessage(error instanceof Error ? error.message : 'Could not open offer redemption.'); }
      finally { setBusy(false); onBusyChange(false); }
    }}><Text style={styles.link}>Redeem an App Store offer code</Text></TouchableOpacity>}
  </View>;
}

const baseStyles = StyleSheet.create({
  card: { padding: Spacing.md, marginBottom: Spacing.md, backgroundColor: Colors.surface, borderRadius: Spacing.sm, gap: Spacing.sm },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontWeight: '700', fontSize: Typography.label },
  body: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: Typography.caption, lineHeight: 18 },
  input: { color: Colors.text, borderColor: Colors.border, borderWidth: 1, borderRadius: Spacing.sm, padding: Spacing.sm },
  button: { backgroundColor: Colors.primary, borderRadius: Spacing.sm, padding: Spacing.sm, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  link: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, paddingVertical: Spacing.sm, fontSize: 13 },
});
