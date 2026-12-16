import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getFirstName, getToken, onAuthChange } from '@/lib/api';

import { ThemedText } from './themed-text';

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

/**
 * A page title, followed by a person icon and the first name when logged in (nothing when logged out).
 * large: a bigger name (20) and icon (24 px), used on Saved and Settings.
 */
export function PageTitle({ children, large = false }: { children: string; large?: boolean }) {
  const theme = useTheme();
  const firstName = useFirstName();
  return (
    <View style={styles.titleRow}>
      <ThemedText type="subtitle">{children}</ThemedText>
      {firstName && (
        <View style={styles.userTag} accessibilityLabel={`Logged in as ${firstName}`}>
          <SymbolView
            name={{ ios: 'person', android: 'person', web: 'person' }}
            size={large ? 24 : 20}
            tintColor={theme.text}
          />
          <ThemedText
            type="default"
            style={[styles.userName, large && styles.userNameLarge]}
            numberOfLines={1}>
            {firstName}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, flexShrink: 1 },
  userTag: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexShrink: 1 },
  userName: { flexShrink: 1 },
  // Bigger name for Saved and Settings; line height raised to match so it isn't clipped.
  userNameLarge: { fontSize: 20, lineHeight: 28 },
});
