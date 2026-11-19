import { Typography } from '@/src/theme/typography';
import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { File, Directory, Paths } from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/BrandName';
import { Colors } from '@/src/theme';
import { useAppTheme, useThemedStyles } from '@/src/theme/AppTheme';

type ImageSearchExercise = { name: string; equipment: string; muscle?: string };

const selectedImageScript = `
(function () {
  if (window.__spiceImageSelectionInstalled) return;
  window.__spiceImageSelectionInstalled = true;
  document.addEventListener('click', function (event) {
    var image = event.target && event.target.closest ? event.target.closest('img') : null;
    if (!image) return;
    var anchor = image.closest('a');
    var selected = '';
    try {
      var link = new URL(anchor ? anchor.href : '', location.href);
      selected = link.searchParams.get('imgurl') || link.searchParams.get('mediaurl') || '';
    } catch (_) {}
    if (!selected) selected = image.currentSrc || image.src || '';
    if (/^https?:\\/\\//i.test(selected) && window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'image', url: selected }));
    }
  }, true);
})();
true;
`;

export function WorkoutImageSearch({ exercise, onSaveImage }: { exercise: ImageSearchExercise; onSaveImage: (uri: string) => void }) {
  const s = useThemedStyles(styles);
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView>(null);
  const [open, setOpen] = useState(false);
  const [searchUrl, setSearchUrl] = useState('');
  const [selectedUrl, setSelectedUrl] = useState('');
  const [canGoBack, setCanGoBack] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const query = [exercise.name.trim(), exercise.equipment.trim(), exercise.muscle?.trim()]
    .filter(Boolean).join(' ');

  const openSearch = () => {
    if (!exercise.name.trim()) return;
    setSearchUrl(`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`);
    setSelectedUrl(''); setError(''); setCanGoBack(false); setOpen(true);
  };
  const goBack = () => {
    if (canGoBack) webRef.current?.goBack();
    else setOpen(false);
  };
  const onNavigation = (navigation: WebViewNavigation) => setCanGoBack(navigation.canGoBack);
  const onMessage = (event: { nativeEvent: { data: string } }) => {
    try {
      const message = JSON.parse(event.nativeEvent.data) as { type?: unknown; url?: unknown };
      if (message.type === 'image' && typeof message.url === 'string') {
        const url = new URL(message.url);
        if (url.protocol === 'https:' || url.protocol === 'http:') { setSelectedUrl(url.href); setError(''); }
      }
    } catch { /* Ignore unrelated page messages. */ }
  };
  const saveImage = async () => {
    if (!selectedUrl || saving) return;
    setSaving(true); setError('');
    try {
      const folder = new Directory(Paths.document, 'workout-exercise-photos');
      folder.create({ idempotent: true, intermediates: true });
      const extension = (() => {
        try { return new URL(selectedUrl).pathname.match(/\.(png|jpe?g|webp|heic)$/i)?.[0] ?? '.jpg'; }
        catch { return '.jpg'; }
      })();
      const target = new File(folder, `web-${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`);
      const downloaded = await File.downloadFileAsync(selectedUrl, target);
      onSaveImage(downloaded.uri);
      setOpen(false);
    } catch {
      setError('Could not save this image. Try another image result or use Take a photo.');
    } finally { setSaving(false); }
  };

  return <>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Search web images for ${query}`} onPress={openSearch}
      style={s.openButton}>
      <Ionicons name="search-outline" size={21} color={Colors.primary} />
      <Text style={s.openLabel}>Search images</Text>
    </TouchableOpacity>
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)}>
      <View style={[s.browser, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back from image search" onPress={goBack} style={s.backButton}>
            <Ionicons name="arrow-back" size={27} color={Colors.text} />
          </TouchableOpacity>
          <BrandLockup fontSize={15} logoSize={26} theme={theme} circularLogo />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save selected image to this exercise" disabled={!selectedUrl || saving}
            onPress={() => void saveImage()} style={[s.saveButton, (!selectedUrl || saving) && s.disabled]}>
            <Ionicons name="download-outline" size={17} color="#FFFFFF" />
            <Text style={s.saveLabel}>{saving ? 'Saving…' : 'Save Image'}</Text>
          </TouchableOpacity>
        </View>
        <Text style={s.query} numberOfLines={2}>Images for {query}</Text>
        <WebView ref={webRef} source={{ uri: searchUrl }} style={s.web} onNavigationStateChange={onNavigation}
          onMessage={onMessage} injectedJavaScript={selectedImageScript} onError={() => setError('Image search could not load. Check your connection and try again.')}
          setSupportMultipleWindows={false} />
        <View style={s.footer}>
          {!!error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text>
            : <Text style={s.hint}>{selectedUrl ? 'Image selected. Tap Save Image to attach it to this exercise.' : 'Tap an image result to select it, then save it from the top bar.'}</Text>}
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  openButton: { flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  openLabel: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.body, fontWeight: '700' },
  browser: { flex: 1, backgroundColor: Colors.background },
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  saveButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginLeft: 'auto', paddingHorizontal: 10, borderRadius: 12, backgroundColor: Colors.primary },
  saveLabel: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  query: { paddingHorizontal: 14, paddingVertical: 8, color: Colors.textSecondary, fontFamily: Typography.fontFamily, fontSize: 12 },
  web: { flex: 1, backgroundColor: '#FFFFFF' },
  footer: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 9, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.surface },
  hint: { color: Colors.textSecondary, fontFamily: Typography.fontFamily, fontSize: 12, textAlign: 'center', lineHeight: 17 },
  error: { color: Colors.primaryLight, fontFamily: Typography.fontFamily, fontSize: 12, textAlign: 'center' },
  disabled: { opacity: 0.5 },
});
