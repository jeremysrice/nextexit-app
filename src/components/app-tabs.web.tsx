import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ComponentProps } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';

import { MaxContentWidth, SignColors, Spacing } from '@/constants/theme';
import { getFirstName, getToken, onAuthChange } from '@/lib/api';

import { ThemedText } from './themed-text';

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
  return (
    <Pressable {...props} style={({ pressed }) => pressed && styles.pressed}>
      {/* Selected tab: a white pill with green bold text. Others: white text on the green bar. */}
      <View style={[styles.tabButtonView, isFocused && styles.tabButtonSelected]}>
        <ThemedText
          type="small"
          style={isFocused ? styles.tabTextSelected : styles.tabText}>
          {children}
        </ThemedText>
      </View>
    </Pressable>
  );
}

/** The logged-in user's first name, or null when logged out. Updates on log in and log out. */
function useFirstName(): string | null {
  const [firstName, setFirstNameState] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const [token, name] = await Promise.all([getToken(), getFirstName()]);
        if (active) setFirstNameState(token && name ? name : null);
      } catch {
        if (active) setFirstNameState(null);
      }
    }
    read();
    const unsubscribe = onAuthChange(read);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return firstName;
}

export function CustomTabList(props: TabListProps) {
  const firstName = useFirstName();
  return (
    <View {...props} style={styles.tabListContainer}>
      <View style={styles.innerContainer}>
        {/* Road-sign trim: a thin white line just inside the green edge. */}
        <View style={styles.signTrim}>
          <View style={styles.brandRow}>
            <ThemedText type="smallBold" style={styles.brandText}>
              NextExit
            </ThemedText>
            {/* Logged in: person icon + first name, in the tab labels' size and style. */}
            {firstName && (
              <View style={styles.userTag} accessibilityLabel={`Logged in as ${firstName}`}>
                <SymbolView name={{ web: 'person' }} size={16} tintColor={SignColors.onSign} />
                <ThemedText type="small" style={[styles.tabText, styles.userName]} numberOfLines={1}>
                  {firstName}
                </ThemedText>
              </View>
            )}
          </View>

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
  // "NextExit" and the user's name stay on the left; the tabs stay on the right.
  brandRow: {
    marginRight: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
    flexShrink: 1,
  },
  brandText: {
    color: SignColors.onSign,
  },
  userTag: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexShrink: 1 },
  userName: { flexShrink: 1 },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  tabButtonSelected: { backgroundColor: SignColors.onSign },
  tabText: { color: SignColors.onSign },
  tabTextSelected: { color: SignColors.highwayGreen, fontWeight: 700 },
});
