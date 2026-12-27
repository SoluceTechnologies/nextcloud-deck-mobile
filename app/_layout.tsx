import { useTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useCallback, useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Providers } from '@/components/Providers';
import { RootNavigator } from '@/components/RootNavigator';
import FakeSplash from '@/components/FakeSplash';
import { OfflineBanner } from '@/components/OfflineBanner';
import { useAppInitialization } from '@/hooks/useAppInitialization';
import '@/utils/i18n';
import { useCapabilitiesSync } from '@/hooks/useCapabilitiesSync';
import { useLanguageSync } from '@/hooks/useLanguageSync';
import { useDeckSync } from '@/sync/useDeckSync';
import { isLargeWindow } from '@/utils/device';

function useOrientationLock() {
  const large = isLargeWindow(useWindowDimensions());
  useEffect(() => {
    ScreenOrientation.lockAsync(
      large
        ? ScreenOrientation.OrientationLock.DEFAULT
        : ScreenOrientation.OrientationLock.PORTRAIT_UP,
    ).catch(() => undefined);
  }, [large]);
}

function ThemedStatusBar() {
  const { dark } = useTheme();
  return <StatusBar style={dark ? 'light' : 'dark'} />;
}

export default function RootLayout() {
  const { isAppReady } = useAppInitialization();
  useCapabilitiesSync();
  useLanguageSync();
  useDeckSync();
  useOrientationLock();

  const onLayoutRootView = useCallback(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <Providers>
      <View style={{ flex: 1 }} onLayout={onLayoutRootView}>
        <ThemedStatusBar />
        {isAppReady ? <OfflineBanner /> : null}
        {isAppReady ? <RootNavigator /> : <FakeSplash />}
      </View>
    </Providers>
  );
}
