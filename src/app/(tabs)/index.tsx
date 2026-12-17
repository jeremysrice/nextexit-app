import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  aheadOnly,
  fetchNearbyPlaces,
  getDistanceMiles,
  KIND_LABELS,
  travelDirection,
  type Place,
  type SearchPoint,
} from '@/api/nearbyPlaces';
import { ExternalLink } from '@/components/external-link';
import { HighwayBackground } from '@/components/highway-background';
import { PageTitle } from '@/components/page-title';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, SignColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiFetch, getToken } from '@/lib/api';

const FAILED = 'Unable to complete requests at this time. Please try again later.';
const NO_LOCATION = 'Turn on location to see stops near you.';
const LOCATION_TIMEOUT_MS = 10_000;
// How often Nearby refreshes itself while it's on screen.
const AUTO_REFRESH_MS = 2 * 60 * 1000;
const KM_PER_MILE = 1.609344;
// Mode line under "Nearby": a yellow highlight with dark text (about 15:1 contrast).
const MODE_HIGHLIGHT = '#FFE08A';
const MODE_TEXT = '#11181C';
// "Nothing ahead" buttons: construction-zone orange with black bold text (about 8.6:1 contrast).
const ZONE_ORANGE = '#F28C28';
const ZONE_TEXT = '#000000';
// Logged-out "Log in to save stops." panel: see-through gray, so it stands out from the photo.
// Works in light mode (black text, about 13:1) and dark mode (white text, about 12:1).
const LOGIN_PANEL = 'rgba(128, 128, 128, 0.4)';
// Refresh: ask for a brand-new fix. On web, expo-location passes options straight to the browser,
// whose default there is maximumAge: Infinity (any cached position). 0 = no cached position.
// (expo-location's types don't list maximumAge, and iOS/Android already get a new fix each call.)
const FRESH_FIX: Location.LocationOptions & { maximumAge: number } = { maximumAge: 0 };

// Standard web links for directions; each opens the app if it's installed.
const DIRECTIONS_LINKS = [
  { label: 'Google Maps', url: (ll: string) => `https://www.google.com/maps/dir/?api=1&destination=${ll}` },
  { label: 'Waze', url: (ll: string) => `https://waze.com/ul?ll=${ll}&navigate=yes` },
  { label: 'Apple Maps', url: (ll: string) => `https://maps.apple.com/?daddr=${ll}` },
];

/** "1.2 mi" from a distance in km ("< 0.1 mi" when very close), or null if there's no distance. */
function formatMiles(km: number | null): string | null {
  if (km === null || !Number.isFinite(km)) return null;
  const miles = km / KM_PER_MILE;
  // Anything that would round to 0.0
  if (miles < 0.05) return '< 0.1 mi';
  return `${miles.toFixed(1)} mi`;
}

type Status = 'loading' | 'noLocation' | 'error' | 'ready';

/**
 * The user's location, or null if they say no, it errors,
 * or no location comes back within 10 seconds of permission being given.
 * fresh (Refresh and auto-refresh): never reuse a cached position.
 */
async function getUserLocation(fresh = false): Promise<SearchPoint | null> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return null;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), LOCATION_TIMEOUT_MS);
    });
    try {
      const position = await Promise.race([
        Location.getCurrentPositionAsync(fresh && Platform.OS === 'web' ? FRESH_FIX : undefined),
        timeout,
      ]);
      if (!position) return null;
      return { lat: position.coords.latitude, lon: position.coords.longitude };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/** True when the browser tab (web) or the app (iOS/Android) is in the foreground. */
function isAppVisible(): boolean {
  if (Platform.OS === 'web') {
    return typeof document === 'undefined' || document.visibilityState === 'visible';
  }
  return AppState.currentState === 'active';
}

export default function NearbyScreen() {
  const theme = useTheme();
  const [status, setStatus] = useState<Status>('loading');
  const [places, setPlaces] = useState<Place[]>([]);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [directionsFor, setDirectionsFor] = useState<Place | null>(null);
  const [directionsErrorId, setDirectionsErrorId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  // Set (to the Distance setting) when a direction is known and every stop found is behind you.
  const [nothingAheadMiles, setNothingAheadMiles] = useState<number | null>(null);
  // The full list for this spot (stops behind you included).
  const [allPlaces, setAllPlaces] = useState<Place[] | null>(null);
  // The ahead-only list for this spot, so "Back to stops ahead" needs no new GPS fix.
  const [aheadPlaces, setAheadPlaces] = useState<Place[]>([]);
  // Behind mode: on after "Show stops behind me", and stays on through every refresh
  // until "Back to stops ahead". The ref lets loads read the current mode.
  const [showingBehind, setShowingBehind] = useState(false);
  const behindMode = useRef(false);
  // Each load gets a number; results from an older load (or after leaving the screen) are ignored.
  const loadId = useRef(0);
  // The location the current list was (or is being) loaded for, so Try again can reuse it.
  const lastPoint = useRef<SearchPoint | null>(null);
  // Ahead-only filter, kept in memory only (never saved or sent anywhere):
  // the spot the last direction was measured from, and the last known direction of travel
  // (null = none ever known, so every stop shows).
  const previousFix = useRef<SearchPoint | null>(null);
  const travelHeading = useRef<number | null>(null);

  // Load places near a location. Server first, then Overpass (inside fetchNearbyPlaces).
  // keepList (Refresh): on failure, keep the current list and show the error above it.
  // In behind mode, show the full list (stops behind you included); otherwise ahead-only.
  const loadPlaces = useCallback(
    async (point: SearchPoint, id: number, keepList = false) => {
      try {
        const result = await fetchNearbyPlaces(point);
        if (id !== loadId.current) return;
        // With a direction of travel, hide stops behind you; without one, show every stop.
        const heading = travelHeading.current;
        const ahead = heading === null ? result : aheadOnly(result, point, heading);
        let nothingAhead: number | null = null;
        if (result.length > 0 && ahead.length === 0) {
          nothingAhead = await getDistanceMiles();
          if (id !== loadId.current) return;
        }
        const showBehind = behindMode.current;
        setPlaces(showBehind ? result : ahead);
        setAheadPlaces(ahead);
        setNothingAheadMiles(nothingAhead);
        setAllPlaces(result);
        setShowingBehind(showBehind);
        setStatus('ready');
      } catch {
        if (id === loadId.current) {
          if (keepList) setRefreshError(FAILED);
          else setStatus('error');
        }
      }
    },
    [],
  );

  // Ask for the user's location, then load places near it. No location means no stops.
  // keepList (Refresh): leave the current list on screen and show any error above it.
  const loadFromLocation = useCallback(
    async (keepList: boolean) => {
      const id = ++loadId.current;
      if (keepList) {
        setRefreshing(true);
        setRefreshError(null);
      } else {
        setStatus('loading');
      }

      try {
        const point = await getUserLocation(keepList);
        if (id !== loadId.current) return;
        if (!point && keepList) {
          setRefreshError(NO_LOCATION);
          return;
        }
        lastPoint.current = point;
        if (!point) {
          setPlaces([]);
          setStatus('noLocation');
          return;
        }
        // New GPS fix: after moving 0.1 mi or more, work out a new direction and measure from here next time.
        // Less than 0.1 mi (stopped or creeping): keep the last known direction and the same starting spot.
        const previous = previousFix.current;
        const direction = previous ? travelDirection(previous, point) : null;
        if (direction !== null) travelHeading.current = direction;
        if (!previous || direction !== null) previousFix.current = point;
        await loadPlaces(point, id, keepList);
      } finally {
        if (keepList) setRefreshing(false);
      }
    },
    [loadPlaces],
  );

  const load = useCallback(() => loadFromLocation(false), [loadFromLocation]);
  // Refresh: get a fresh location and reload, keeping the current list on screen meanwhile.
  const refresh = useCallback(() => loadFromLocation(true), [loadFromLocation]);

  // After a failed lookup: try the same location again without asking for location again.
  const retryPlaces = useCallback(() => {
    const point = lastPoint.current;
    if (!point) {
      load();
      return;
    }
    const id = ++loadId.current;
    setStatus('loading');
    loadPlaces(point, id);
  }, [load, loadPlaces]);

  // Load once when the screen first opens.
  useEffect(() => {
    const ids = loadId;
    load();
    return () => {
      ids.current += 1;
    };
  }, [load]);

  // The latest screen state, read by the auto-refresh timer so the timer doesn't restart on every change.
  const autoRefreshState = useRef({ status, refreshing, savingId, directionsFor });
  useEffect(() => {
    autoRefreshState.current = { status, refreshing, savingId, directionsFor };
  });

  // Each time Nearby comes back into view (for example, after saving a new Distance in Settings),
  // reload so the list uses the saved distance. The first view is already loaded by the effect above.
  const seenFirstFocus = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!seenFirstFocus.current) {
        seenFirstFocus.current = true;
        return;
      }
      // A ready list stays on screen while it refreshes; otherwise start over (asks for location again).
      // Behind mode, if on, stays on (loadPlaces reads it).
      if (autoRefreshState.current.status === 'ready') refresh();
      else load();
    }, [load, refresh]),
  );

  // Auto-refresh every AUTO_REFRESH_MS, but only while Nearby is focused and the app or tab is visible.
  // Each tick is skipped unless the list is ready and nothing else (refresh, save, Directions pop-up) is going on.
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setInterval> | null = null;

      function tick() {
        const s = autoRefreshState.current;
        if (s.status !== 'ready') return;
        if (s.refreshing || s.savingId !== null || s.directionsFor !== null) return;
        refresh();
      }
      function start() {
        if (timer === null) timer = setInterval(tick, AUTO_REFRESH_MS);
      }
      function stop() {
        if (timer !== null) {
          clearInterval(timer);
          timer = null;
        }
      }
      function onVisibilityChange() {
        if (isAppVisible()) start();
        else stop();
      }

      if (isAppVisible()) start();

      // Web: the browser tab's visibility. iOS/Android: the app's foreground state.
      let unsubscribe: () => void;
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityChange);
        unsubscribe = () => document.removeEventListener('visibilitychange', onVisibilityChange);
      } else {
        const subscription = AppState.addEventListener('change', onVisibilityChange);
        unsubscribe = () => subscription.remove();
      }

      // Leaving Nearby: stop the timer and stop listening.
      return () => {
        unsubscribe();
        stop();
      };
    }, [refresh]),
  );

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

  function showDirections(place: Place) {
    setDirectionsErrorId(null);
    setDirectionsFor(place);
  }

  // Opens the chosen maps app. Nothing is sent to the server.
  async function openDirections(makeUrl: (ll: string) => string) {
    const place = directionsFor;
    if (!place) return;
    setDirectionsFor(null);
    try {
      await Linking.openURL(makeUrl(`${place.latitude},${place.longitude}`));
    } catch {
      setDirectionsErrorId(place.id);
    }
  }

  // "Show stops behind me": swap in the full list that came back for this spot, in the same closest-first order.
  function showBehind() {
    if (!allPlaces) return;
    behindMode.current = true;
    setPlaces(allPlaces);
    setShowingBehind(true);
  }

  // "Back to stops ahead": the only way out of behind mode. Ahead-only list for the same spot, no new GPS fix.
  function showAhead() {
    behindMode.current = false;
    setPlaces(aheadPlaces);
    setShowingBehind(false);
  }

  let message: string | null = null;
  if (status === 'loading') message = 'Loading...';
  else if (status === 'noLocation') message = NO_LOCATION;
  else if (status === 'error') message = FAILED;
  else if (places.length === 0) {
    message =
      nothingAheadMiles !== null
        ? `Nothing ahead within ${nothingAheadMiles} mi`
        : 'No stops found nearby.';
  }
  // Only alongside "Nothing ahead within N mi".
  const canShowBehind =
    status === 'ready' && places.length === 0 && nothingAheadMiles !== null && allPlaces !== null;

  // Try again: ask for location again if there was none; otherwise reuse the same location.
  const tryAgain =
    status === 'noLocation' ? load : status === 'error' ? retryPlaces : null;

  const header = (
    <ThemedView style={styles.header}>
      <ThemedView style={styles.titleRow}>
        <PageTitle>Nearby</PageTitle>
        {status === 'ready' && (
          <Pressable
            onPress={refresh}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityState={{ disabled: refreshing }}
            style={({ pressed }) => [
              styles.refreshButton,
              styles.signButton,
              (pressed || refreshing) && styles.dimmed,
            ]}>
            <ThemedText type="small" style={styles.signButtonText}>
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </ThemedText>
          </Pressable>
        )}
      </ThemedView>
      {/* Hidden while "Nothing ahead within N mi" and its two buttons are showing. */}
      {status === 'ready' && !canShowBehind && (
        <ThemedText
          type="smallBold"
          style={[styles.modeLine, showingBehind && styles.modeLineBehind]}>
          {showingBehind ? 'Showing stops behind you' : 'Showing stops near you'}
        </ThemedText>
      )}
      {status === 'ready' && showingBehind && (
        <Pressable
          onPress={showAhead}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.refreshButton,
            styles.behindButton,
            styles.backAheadButton,
            styles.signButton,
            pressed && styles.dimmed,
          ]}>
          <ThemedText type="small" style={styles.signButtonText}>
            Back to stops ahead
          </ThemedText>
        </Pressable>
      )}
      {loggedIn === false && (
        <ThemedView style={styles.loginPrompt}>
          <ThemedText type="default">Log in to save stops.</ThemedText>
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
      {status === 'ready' && refreshError && (
        <ThemedText type="small" style={styles.error}>
          {refreshError}
        </ThemedText>
      )}
    </ThemedView>
  );

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.flex, { backgroundColor: theme.background }]}>
      <HighwayBackground />
      {message ? (
        <ThemedView style={[styles.flex, styles.content]}>
          {header}
          <ThemedView style={styles.centered}>
            <ThemedText style={styles.centerText} themeColor="textSecondary">
              {message}
            </ThemedText>
            {canShowBehind && (
              <>
                <Pressable
                  onPress={showBehind}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.refreshButton,
                    styles.behindButton,
                    styles.zoneButton,
                    pressed && styles.dimmed,
                  ]}>
                  <ThemedText type="smallBold" style={styles.zoneButtonText}>
                    Show stops behind me
                  </ThemedText>
                </Pressable>
                <ThemedText type="small" style={styles.centerText} themeColor="textSecondary">
                  or
                </ThemedText>
                {/* Opens Settings, where the Distance slider is (same as the More button). */}
                <Pressable
                  onPress={() => router.navigate('/settings')}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.refreshButton,
                    styles.behindButton,
                    styles.zoneButton,
                    pressed && styles.dimmed,
                  ]}>
                  <ThemedText type="smallBold" style={styles.zoneButtonText}>
                    Increase distance interval
                  </ThemedText>
                </Pressable>
              </>
            )}
            {tryAgain && (
              <Pressable
                onPress={tryAgain}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.tryAgainButton,
                  styles.signButton,
                  pressed && styles.dimmed,
                ]}>
                <ThemedText type="small" style={styles.signButtonText}>
                  Try again
                </ThemedText>
              </Pressable>
            )}
          </ThemedView>
        </ThemedView>
      ) : (
        <FlatList
          style={styles.flex}
          data={places}
          keyExtractor={(place) => place.id}
          contentContainerStyle={[styles.content, styles.list]}
          ListHeaderComponent={header}
          ListFooterComponent={
            <Pressable
              onPress={() => router.navigate('/settings')}
              accessibilityRole="button"
              accessibilityLabel="More: change search distance in Settings"
              style={({ pressed }) => [
                styles.tryAgainButton,
                styles.moreButton,
                styles.signButton,
                pressed && styles.dimmed,
              ]}>
              <ThemedText type="small" style={styles.signButtonText}>
                More
              </ThemedText>
            </Pressable>
          }
          renderItem={({ item }) => {
            const saved = savedIds.has(item.id);
            const saving = savingId === item.id;
            return (
              <ThemedView type="backgroundElement" style={styles.card}>
                {/* Road-sign trim: a thin white line just inside the blue edge. */}
                <View style={styles.cardTrim}>
                  <View style={styles.cardTopRow}>
                    <ThemedText type="smallBold" style={[styles.cardText, styles.cardName]}>
                      {item.name}
                    </ThemedText>
                    {item.exit && (
                      <View style={styles.exitTab}>
                        <ThemedText type="smallBold" style={styles.cardText}>
                          Exit {item.exit}
                        </ThemedText>
                      </View>
                    )}
                  </View>
                  <ThemedText type="small" style={styles.cardTextMuted}>
                    {KIND_LABELS[item.kind]}
                    {formatMiles(item.distanceKm) && ` · ${formatMiles(item.distanceKm)}`}
                  </ThemedText>
                  {loggedIn !== false && (
                    <Pressable
                      onPress={() => handleSave(item)}
                      disabled={saved || savingId !== null}
                      accessibilityRole="button"
                      accessibilityLabel={saved ? `${item.name} saved` : `Save ${item.name}`}
                      accessibilityState={{ disabled: saved || savingId !== null }}
                      style={({ pressed }) => [
                        styles.saveButton,
                        styles.cardButton,
                        (pressed || (!saved && savingId !== null)) && styles.dimmed,
                      ]}>
                      <ThemedText type="small" style={styles.cardButtonText}>
                        {saved ? 'Saved' : saving ? 'Saving…' : 'Save'}
                      </ThemedText>
                    </Pressable>
                  )}
                  {errorId === item.id && (
                    <ThemedText type="small" style={styles.cardError}>
                      {FAILED}
                    </ThemedText>
                  )}
                  <Pressable
                    onPress={() => showDirections(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Directions to ${item.name}`}
                    style={({ pressed }) => [
                      styles.saveButton,
                      styles.cardButton,
                      pressed && styles.dimmed,
                    ]}>
                    <ThemedText type="small" style={styles.cardButtonText}>
                      Directions
                    </ThemedText>
                  </Pressable>
                  {directionsErrorId === item.id && (
                    <ThemedText type="small" style={styles.cardError}>
                      Couldn&apos;t open directions.
                    </ThemedText>
                  )}
                </View>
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

      <Modal
        visible={directionsFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setDirectionsFor(null)}>
        <ThemedView style={styles.backdrop}>
          <ThemedView type="backgroundElement" style={styles.dialog}>
            <ThemedText type="smallBold">Directions</ThemedText>
            {directionsFor && (
              <ThemedText type="small" themeColor="textSecondary">
                {directionsFor.name}
              </ThemedText>
            )}
            <ThemedView type="backgroundElement" style={styles.directionsButtons}>
              {DIRECTIONS_LINKS.map((link) => (
                <Pressable
                  key={link.label}
                  onPress={() => openDirections(link.url)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.dialogButton,
                    styles.signButton,
                    pressed && styles.dimmed,
                  ]}>
                  <ThemedText type="small" style={styles.signButtonText}>
                    {link.label}
                  </ThemedText>
                </Pressable>
              ))}
              <Pressable
                onPress={() => setDirectionsFor(null)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.dialogButton,
                  { borderColor: theme.backgroundSelected },
                  pressed && styles.dimmed,
                ]}>
                <ThemedText type="small">Cancel</ThemedText>
              </Pressable>
            </ThemedView>
          </ThemedView>
        </ThemedView>
      </Modal>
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
    backgroundColor: 'transparent',
  },
  list: { gap: Spacing.three, paddingBottom: Spacing.three },
  header: { gap: Spacing.one, marginBottom: Spacing.two, backgroundColor: 'transparent' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    backgroundColor: 'transparent',
  },
  refreshButton: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  // Same look as Refresh, sized for an easy tap in a car (at least 48 px tall).
  behindButton: {
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Left-aligned under the mode line, instead of stretching across the header.
  backAheadButton: { alignSelf: 'flex-start', marginTop: Spacing.one },
  // Ahead mode: yellow highlight, dark text. Stands out on the light background (and in dark mode).
  modeLine: {
    alignSelf: 'flex-start',
    color: MODE_TEXT,
    backgroundColor: MODE_HIGHLIGHT,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    borderRadius: Spacing.one,
    overflow: 'hidden',
  },
  // Behind mode: red highlight, white bold text (about 5.6:1 contrast).
  modeLineBehind: { color: SignColors.onSign, backgroundColor: SignColors.danger },
  loginPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    backgroundColor: LOGIN_PANEL,
  },
  loginButton: {
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.three,
    backgroundColor: 'transparent',
  },
  centerText: { textAlign: 'center' },
  tryAgainButton: {
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  moreButton: { alignSelf: 'center' },
  card: {
    borderRadius: Spacing.three,
    // A blue service sign: blue face; the white trim sits about 4 pixels in.
    padding: Spacing.one,
    backgroundColor: SignColors.servicesBlue,
  },
  cardTrim: {
    gap: Spacing.one,
    // 4 + 2 + 10 = 16: content sits as far from the card edge as before.
    padding: 10,
    borderWidth: Spacing.half,
    borderColor: SignColors.onSign,
    // 4 pixels less than the outer corner, so the trim curves evenly with the blue edge.
    borderRadius: Spacing.three - Spacing.one,
  },
  cardText: { color: SignColors.onSign },
  // Name on the left, exit tab in the top-right corner.
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  cardName: { flex: 1 },
  // Exit tab: white outline and white text on the blue card, like the card's own trim.
  exitTab: {
    borderWidth: Spacing.half,
    borderColor: SignColors.onSign,
    borderRadius: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  cardTextMuted: { color: SignColors.onSignMuted },
  // White buttons with blue text on the blue cards: Save, Directions.
  cardButton: { backgroundColor: SignColors.onSign, borderColor: SignColors.onSign },
  cardButtonText: { color: SignColors.servicesBlue },
  cardError: { color: SignColors.alertOnSign },
  saveButton: {
    alignSelf: 'flex-start',
    marginTop: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  dimmed: { opacity: 0.6 },
  // Filled blue "services sign" buttons: Save, Directions, Try again and the map buttons.
  signButton: { backgroundColor: SignColors.servicesBlue, borderColor: SignColors.servicesBlue },
  signButtonText: { color: SignColors.onSign },
  // Construction-zone orange: the two "Nothing ahead" buttons only.
  zoneButton: { backgroundColor: ZONE_ORANGE, borderColor: ZONE_ORANGE },
  zoneButtonText: { color: ZONE_TEXT },
  error: { color: '#E5484D' },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    columnGap: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.two,
    backgroundColor: 'transparent',
  },
  // Pop-up styles, the same as the "Delete this stop?" pop-up on the Saved tab.
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  dialog: {
    width: '100%',
    maxWidth: 320,
    borderRadius: Spacing.three,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  dialogButton: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
  },
  directionsButtons: { gap: Spacing.two, marginTop: Spacing.two },
});
