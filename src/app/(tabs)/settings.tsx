import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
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
          {/* Road-sign trim: a thin white line just inside the blue edge. */}
          <View style={styles.sectionTrim}>
            <ThemedText type="smallBold" style={styles.cardText}>
              Account
            </ThemedText>

            {loggedIn === false && (
              <>
                <ThemedText type="small" style={styles.cardTextMuted}>
                  You&apos;re not logged in.
                </ThemedText>
                <ThemedView style={styles.buttons}>
                  <Pressable
                    onPress={() => router.push('/login')}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.button,
                      styles.cardButton,
                      pressed && styles.dimmed,
                    ]}>
                    <ThemedText type="small" style={styles.cardButtonText}>
                      Log in
                    </ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push('/signup')}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.button,
                      styles.cardButton,
                      pressed && styles.dimmed,
                    ]}>
                    <ThemedText type="small" style={styles.cardButtonText}>
                      Sign up
                    </ThemedText>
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
                  styles.cardButton,
                  (pressed || loggingOut) && styles.dimmed,
                ]}>
                <ThemedText type="small" style={styles.cardButtonText}>
                  Log out
                </ThemedText>
              </Pressable>
            )}

            {error && (
              <ThemedText type="small" style={styles.cardError}>
                {error}
              </ThemedText>
            )}
          </View>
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
    marginTop: Spacing.two,
    borderRadius: Spacing.three,
    // A blue service sign: blue face; the white trim sits about 4 pixels in.
    padding: Spacing.one,
    backgroundColor: SignColors.servicesBlue,
  },
  sectionTrim: {
    gap: Spacing.two,
    // 4 + 2 + 10 = 16: content sits as far from the box edge as before.
    padding: 10,
    borderWidth: Spacing.half,
    borderColor: SignColors.onSign,
    // 4 pixels less than the outer corner, so the trim curves evenly with the blue edge.
    borderRadius: Spacing.three - Spacing.one,
  },
  buttons: { flexDirection: 'row', gap: Spacing.two, backgroundColor: 'transparent' },
  button: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
  },
  logOutButton: { alignSelf: 'flex-start' },
  dimmed: { opacity: 0.6 },
  cardText: { color: SignColors.onSign },
  cardTextMuted: { color: SignColors.onSignMuted },
  // White buttons with blue text on the blue Account box: Log in, Sign up, Log out.
  cardButton: { backgroundColor: SignColors.onSign, borderColor: SignColors.onSign },
  cardButtonText: { color: SignColors.servicesBlue },
  cardError: { color: SignColors.alertOnSign },
});
