import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { useAppDispatch } from '../../store/hooks';
import { setActiveWebView } from '../../store/activeWebViewSlice';
import { setWebViewRef } from '../../automation/webviewRefRegistry';
import { handleWebViewMessage, fillAmount } from '../../automation/automationEngine';
import { useSettingsQuery } from '../../api/settingsApi';
import { SELECTOR_PROFILE_REGISTRY } from '../../config/selectorProfiles';

type Props = NativeStackScreenProps<HomeStackParamList, 'WebViewScreen'>;

const WebViewScreen: React.FC<Props> = ({ route, navigation }) => {
  const { type, url } = route.params;
  const dispatch = useAppDispatch();
  const webviewRef = useRef<WebView>(null);
  const { data: settings } = useSettingsQuery();

  useEffect(() => {
    navigation.setOptions({ title: url });
  }, [navigation, url]);

  // Mark this Type/URL as the active WebView — and register its ref for the
  // automation engine — only once it has finished loading. The auto-trigger
  // must never fire against a page that hasn't rendered the target elements
  // yet (per PRD §2.5: foreground + loaded only).
  const handleLoadEnd = () => {
    setWebViewRef(webviewRef.current);
    dispatch(setActiveWebView({ type, url }));

    // Pre-fill the amount as soon as the page is ready — don't wait for a
    // signal. Only the button click should be gated on a matching signal.
    const selectorKey = settings?.selectorKeys?.[type];
    const profile = selectorKey ? SELECTOR_PROFILE_REGISTRY[selectorKey] : undefined;
    if (settings && profile) {
      fillAmount(profile, settings.defaultStake);
    }
  };

  useEffect(() => {
    return () => {
      setWebViewRef(null);
      dispatch(setActiveWebView(null));
    };
  }, [dispatch]);

  return (
    <WebView
      ref={webviewRef}
      source={{ uri: url }}
      style={styles.webview}
      onLoadEnd={handleLoadEnd}
      onMessage={handleWebViewMessage}
    />
  );
};

const styles = StyleSheet.create({
  webview: { flex: 1 },
});

export default WebViewScreen;
