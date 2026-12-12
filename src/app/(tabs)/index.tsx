import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchNearbyPlaces, KIND_LABELS, NEXT_EXIT, type Place } from '@/api/nearbyPlaces';
import { ExternalLink } from '@/components/external-link';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiFetch, getToken } from '@/lib/api';

const FAILED = 'Unable to complete requests at this time. Please try again later.';

type Status = 'loading' | 'error' | 'ready';

export default function NearbyScreen() {
  const theme = useTheme();
  const [status, setStatus] = useState<Status>('loading');
  const [places, setPlaces] = useState<Place[]>([]);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);

  // Load nearby places once, when the screen first opens.
  useEffect(() => {
    let active = true;
    fetchNearbyPlaces()
      .then((result) => {
        if (!active) return;
        setPlaces(result);
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, []);

  // Check for a token each time the tab comes into view (for example, after logging in).
  useFocusEffect(
    useCallback(() => {
      let active = true;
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

  async function handleSave(place: Place) {
    if (savingId) return;
    setErrorId(null);
    setSavingId(place.id);

    try {
      const token = await getToken();
      if (!token) {
        setLoggedIn(false);
        return;
      }
      const response = await apiFetch('/stops', {
        method: 'POST',
        body: JSON.stringify({
          name: place.name,
          type: place.kind,
          address: place.address,
          latitude: place.latitude,
          longitude: place.longitude,
        }),
      });
      if (response.status === 401) {
        router.replace('/login');
        return;
      }
      if (response.status !== 201) {
        setErrorId(place.id);
        return;
      }
      // Only show "Saved" once the server has confirmed it.
      setSavedIds((current) => new Set(current).add(place.id));
    } catch {
      setErrorId(place.id);
    } finally {
      setSavingId(null);
    }
  }

  let message: string | null = null;
  if (status === 'loading') message = 'Loading...';
  else if (status === 'error') message = FAILED;
  else if (places.length === 0) message = 'No stops found nearby.';

  const header = (
    <ThemedView style={styles.header}>
      <ThemedText type="subtitle">Nearby</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {NEXT_EXIT.label}
      </ThemedText>
      {loggedIn === false && (
        <ThemedView type="backgroundElement" style={styles.loginPrompt}>
          <ThemedText type="small">Log in to save stops.</ThemedText>
          <Pressable
            onPress={() => router.push('/login')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.loginButton,
              { backgroundColor: theme.text },
              pressed && styles.dimmed,
            ]}>
            <ThemedText type="small" style={{ color: theme.background }}>
              Log in
            </ThemedText>
          </Pressable>
        </ThemedView>
      )}
    </ThemedView>
  );

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.flex, { backgroundColor: theme.background }]}>
      {message ? (
        <ThemedView style={[styles.flex, styles.content]}>
          {header}
          <ThemedView style={styles.centered}>
            <ThemedText style={styles.centerText} themeColor="textSecondary">
              {message}
            </ThemedText>
          </ThemedView>
        </ThemedView>
      ) : (
        <FlatList
          style={styles.flex}
          data={places}
          keyExtractor={(place) => place.id}
          contentContainerStyle={[styles.content, styles.list]}
          ListHeaderComponent={header}
          renderItem={({ item }) => {
            const saved = savedIds.has(item.id);
            const saving = savingId === item.id;
            return (
              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText type="smallBold">{item.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {KIND_LABELS[item.kind]}
                </ThemedText>
                <ThemedText type="small">{item.address ?? 'No address listed'}</ThemedText>
                {loggedIn !== false && (
                  <Pressable
                    onPress={() => handleSave(item)}
                    disabled={saved || savingId !== null}
                    accessibilityRole="button"
                    accessibilityLabel={saved ? `${item.name} saved` : `Save ${item.name}`}
                    accessibilityState={{ disabled: saved || savingId !== null }}
                    style={({ pressed }) => [
                      styles.saveButton,
                      { borderColor: theme.backgroundSelected },
                      (pressed || (!saved && savingId !== null)) && styles.dimmed,
                    ]}>
                    <ThemedText type="small">
                      {saved ? 'Saved' : saving ? 'Saving…' : 'Save'}
                    </ThemedText>
                  </Pressable>
                )}
                {errorId === item.id && (
                  <ThemedText type="small" style={styles.error}>
                    {FAILED}
                  </ThemedText>
                )}
              </ThemedView>
            );
          }}
        />
      )}

      <ThemedView style={styles.footer}>
        <ThemedText type="small" themeColor="textSecondary">
          Data © OpenStreetMap contributors
        </ThemedText>
        <ExternalLink href="https://www.geoapify.com/">
          <ThemedText type="linkPrimary">Powered by Geoapify</ThemedText>
        </ExternalLink>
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
    paddingHorizontal: Spacing.four,
    paddingTop: Platform.OS === 'web' ? Spacing.six : Spacing.three,
  },
  list: { gap: Spacing.three, paddingBottom: Spacing.three },
  header: { gap: Spacing.one, marginBottom: Spacing.two },
  loginPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  loginButton: {
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  centerText: { textAlign: 'center' },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
  saveButton: {
    alignSelf: 'flex-start',
    marginTop: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  dimmed: { opacity: 0.6 },
  error: { color: '#E5484D' },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    columnGap: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.two,
  },
});
