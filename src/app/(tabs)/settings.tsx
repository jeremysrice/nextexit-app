import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HighwayBackground } from '@/components/highway-background';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, SignColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getToken, removeToken } from '@/lib/api';

export default function SettingsScreen() {
  const theme = useTheme();
  // null until the token check finishes, so neither state flashes on screen.
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Check for a token each time the tab comes into view.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError(null);
      getToken()
        .then((token) => {
          if (active) setLoggedIn(token !== null);
        })
        .catch(() => {
          if (active) setLoggedIn(false);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  async function handleLogOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError(null);
    try {
      await removeToken();
      router.replace('/');
    } catch {
      setError('Unable to log out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.flex, { backgroundColor: theme.background }]}>
      <HighwayBackground />
      <ThemedView style={styles.content}>
        <ThemedText type="subtitle">Settings</ThemedText>

        <ThemedView type="backgroundElement" style={styles.section}>
          <ThemedText type="smallBold">Account</ThemedText>

          {loggedIn === false && (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                You&apos;re not logged in.
              </ThemedText>
              <ThemedView type="backgroundElement" style={styles.buttons}>
                <Pressable
                  onPress={() => router.push('/login')}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.button,
                    styles.signButton,
                    pressed && styles.dimmed,
                  ]}>
                  <ThemedText type="small" style={styles.signButtonText}>
                    Log in
                  </ThemedText>
                </Pressable>
                <Pressable
                  onPress={() => router.push('/signup')}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.button,
                    { borderColor: theme.backgroundSelected },
                    pressed && styles.dimmed,
                  ]}>
                  <ThemedText type="small">Sign up</ThemedText>
                </Pressable>
              </ThemedView>
            </>
          )}

          {loggedIn === true && (
            <Pressable
              onPress={handleLogOut}
              disabled={loggingOut}
              accessibilityRole="button"
              accessibilityState={{ disabled: loggingOut }}
              style={({ pressed }) => [
                styles.button,
                styles.logOutButton,
                { borderColor: theme.backgroundSelected },
                (pressed || loggingOut) && styles.dimmed,
              ]}>
              <ThemedText type="small">Log out</ThemedText>
            </Pressable>
          )}

          {error && (
            <ThemedText type="small" style={styles.error}>
              {error}
            </ThemedText>
          )}
        </ThemedView>
      </ThemedView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingTop: Platform.OS === 'web' ? Spacing.six : Spacing.three,
    backgroundColor: 'transparent',
  },
  section: {
    gap: Spacing.two,
    marginTop: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  buttons: { flexDirection: 'row', gap: Spacing.two },
  button: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
  },
  logOutButton: { alignSelf: 'flex-start' },
  dimmed: { opacity: 0.6 },
  // Filled blue "services sign" button: Log in.
  signButton: { backgroundColor: SignColors.servicesBlue, borderColor: SignColors.servicesBlue },
  signButtonText: { color: SignColors.onSign },
  error: { color: '#E5484D' },
});
