import { NativeTabs } from 'expo-router/native-tabs';
import { Platform, useColorScheme } from 'react-native';

import { Colors, SignColors } from '@/constants/theme';

// On iOS 26+ the system draws the tab bar (Liquid Glass) and ignores backgroundColor,
// so white labels would land on a light background. Keep the system colors there.
const systemDrawsTabBar =
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  const tabBarColors = systemDrawsTabBar
    ? {
        backgroundColor: colors.background,
        indicatorColor: colors.backgroundElement,
        labelStyle: { selected: { color: colors.text } },
      }
    : {
        // Green bar. Selected tab: solid white, bold label; on Android also a light pill behind it.
        // Unselected labels stay at 85% white so they still pass contrast on the green.
        backgroundColor: SignColors.highwayGreen,
        indicatorColor: 'rgba(255, 255, 255, 0.25)',
        iconColor: { default: 'rgba(255, 255, 255, 0.6)', selected: SignColors.onSign },
        labelStyle: {
          default: { color: 'rgba(255, 255, 255, 0.85)' },
          selected: { color: SignColors.onSign, fontWeight: '700' as const },
        },
      };

  return (
    <NativeTabs {...tabBarColors}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Nearby</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="saved">
        <NativeTabs.Trigger.Label>Saved</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bookmark" md="bookmark" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
