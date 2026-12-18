import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, View, StyleSheet, useWindowDimensions } from 'react-native';

import { MaxContentWidth, SignColors, Spacing } from '@/constants/theme';

import { ThemedText } from './themed-text';

// Below this width (phones) the bar uses less padding, so it fits on a 360-pixel screen.
// At this width and wider it looks exactly as before.
const NARROW_WIDTH = 480;

export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="home" href="/" asChild>
            <TabButton>Nearby</TabButton>
          </TabTrigger>
          <TabTrigger name="saved" href="/saved" asChild>
            <TabButton>Saved</TabButton>
          </TabTrigger>
          <TabTrigger name="settings" href="/settings" asChild>
            <TabButton>Settings</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & Pick<ComponentProps<typeof Pressable>, 'ref'>;

export function TabButton({ children, isFocused, ...props }: TabButtonProps) {
  const narrow = useWindowDimensions().width < NARROW_WIDTH;
  return (
    <Pressable {...props} style={({ pressed }) => pressed && styles.pressed}>
      {/* Selected tab: a white pill with green bold text. Others: white text on the green bar. */}
      <View
        style={[
          styles.tabButtonView,
          narrow && styles.tabButtonViewNarrow,
          isFocused && styles.tabButtonSelected,
        ]}>
        <ThemedText
          type="small"
          style={isFocused ? styles.tabTextSelected : styles.tabText}>
          {children}
        </ThemedText>
      </View>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const narrow = useWindowDimensions().width < NARROW_WIDTH;
  return (
    <View {...props} style={[styles.tabListContainer, narrow && styles.tabListContainerNarrow]}>
      <View style={styles.innerContainer}>
        {/* Road-sign trim: a thin white line just inside the green edge. */}
        <View style={[styles.signTrim, narrow && styles.signTrimNarrow]}>
          <ThemedText type="smallBold" style={styles.brandText}>
            NextExit
          </ThemedText>

          {props.children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    width: '100%',
    padding: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  tabListContainerNarrow: { padding: Spacing.two },
  innerContainer: {
    // The green edge outside the white trim: about 4 pixels.
    padding: Spacing.one,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    backgroundColor: SignColors.highwayGreen,
  },
  signTrim: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.four,
    borderWidth: Spacing.half,
    borderColor: SignColors.onSign,
    // 4 pixels less than the outer corner, so the trim curves evenly with the green edge.
    borderRadius: Spacing.five - Spacing.one,
  },
  signTrimNarrow: { gap: Spacing.one, paddingHorizontal: Spacing.three },
  brandText: {
    marginRight: 'auto',
    // The app's title: sign yellow and heavier than the white tab links, so it doesn't read as a tab.
    color: SignColors.alertOnSign,
    fontWeight: 800,
    letterSpacing: 0.5,
    // 4 pixels bigger than the smallBold text style (14). The line height stays 20, so the bar doesn't get taller.
    fontSize: 18,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  tabButtonViewNarrow: { paddingHorizontal: Spacing.two },
  tabButtonSelected: { backgroundColor: SignColors.onSign },
  tabText: { color: SignColors.onSign },
  tabTextSelected: { color: SignColors.highwayGreen, fontWeight: 700 },
});
