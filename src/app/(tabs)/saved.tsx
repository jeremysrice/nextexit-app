import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HighwayBackground } from '@/components/highway-background';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, SignColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiFetch, getToken } from '@/lib/api';

type Stop = {
  _id: string;
  name: string;
  type: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  note?: string;
};

const TYPE_LABELS: Record<string, string> = {
  gas: 'Gas',
  fast_food: 'Fast food',
  restaurant: 'Restaurant',
  restroom: 'Restroom',
  rest_area: 'Rest area',
  travel_center: 'Travel center',
};

const FAILED = 'Unable to complete requests at this time. Please try again later.';
const NOTE_MAX = 200;
// The note box is always white with dark text, in light and dark mode.
const NOTE_TEXT = '#11181C';
const NOTE_PLACEHOLDER = '#60646C'; // about 6:1 on white

// Standard web links for directions; each opens the app if it's installed.
const DIRECTIONS_LINKS = [
  { label: 'Google Maps', url: (ll: string) => `https://www.google.com/maps/dir/?api=1&destination=${ll}` },
  { label: 'Waze', url: (ll: string) => `https://waze.com/ul?ll=${ll}&navigate=yes` },
  { label: 'Apple Maps', url: (ll: string) => `https://maps.apple.com/?daddr=${ll}` },
];

type Status = 'loading' | 'loggedOut' | 'error' | 'ready';

export default function SavedScreen() {
  const theme = useTheme();
  const [status, setStatus] = useState<Status>('loading');
  const [stops, setStops] = useState<Stop[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState<Stop | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [directionsFor, setDirectionsFor] = useState<Stop | null>(null);
  const [directionsErrorId, setDirectionsErrorId] = useState<string | null>(null);

  // Reload every time the tab comes into view, so the list is fresh after logging in.
  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function load() {
        setStatus('loading');
        setDeleteError(null);

        const token = await getToken();
        if (!active) return;
        if (!token) {
          setStatus('loggedOut');
          return;
        }

        try {
          const response = await apiFetch('/stops');
          if (!active) return;
          if (response.status === 401) {
            router.replace('/login');
            return;
          }
          if (!response.ok) {
            setStatus('error');
            return;
          }
          const data: unknown = await response.json();
          if (!active) return;
          if (!Array.isArray(data)) {
            setStatus('error');
            return;
          }
          setStops(data as Stop[]);
          setStatus('ready');
        } catch {
          if (active) setStatus('error');
        }
      }

      load();
      return () => {
        active = false;
      };
    }, []),
  );

  async function handleDelete(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    setDeleteError(null);

    try {
      const response = await apiFetch(`/stops/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (response.status === 401) {
        router.replace('/login');
        return;
      }
      if (!response.ok) {
        setDeleteError(FAILED);
        return;
      }
      // Only remove the stop once the server has confirmed the delete.
      setStops((current) => current.filter((stop) => stop._id !== id));
      if (editingId === id) setEditingId(null);
    } catch {
      setDeleteError(FAILED);
    } finally {
      setDeletingId(null);
    }
  }

  function confirmDelete() {
    if (!confirmStop) return;
    const id = confirmStop._id;
    setConfirmStop(null);
    handleDelete(id);
  }

  function startEdit(stop: Stop) {
    if (editingId !== null) return; // only one stop at a time
    setEditingId(stop._id);
    setDraft(stop.note ?? '');
    setNoteError(null);
  }

  function cancelEdit() {
    if (savingNote) return;
    setEditingId(null);
    setDraft('');
    setNoteError(null);
  }

  async function saveNote(id: string) {
    if (savingNote) return;
    setSavingNote(true);
    setNoteError(null);

    try {
      // An empty note tells the server to clear it.
      const response = await apiFetch(`/stops/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ note: draft }),
      });
      if (response.status === 401) {
        router.replace('/login');
        return;
      }
      let data: { note?: unknown; error?: unknown } | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok) {
        setNoteError(typeof data?.error === 'string' && data.error ? data.error : FAILED);
        return;
      }
      // Only change the note on screen once the server has confirmed it.
      const saved = typeof data?.note === 'string' ? data.note : undefined;
      setStops((current) =>
        current.map((stop) => (stop._id === id ? { ...stop, note: saved } : stop)),
      );
      setEditingId(null);
      setDraft('');
    } catch {
      setNoteError(FAILED);
    } finally {
      setSavingNote(false);
    }
  }

  function showDirections(stop: Stop) {
    setDirectionsErrorId(null);
    setDirectionsFor(stop);
  }

  // Opens the chosen maps app. Nothing is sent to the server.
  async function openDirections(makeUrl: (ll: string) => string) {
    const stop = directionsFor;
    if (!stop) return;
    setDirectionsFor(null);
    try {
      await Linking.openURL(makeUrl(`${stop.latitude},${stop.longitude}`));
    } catch {
      setDirectionsErrorId(stop._id);
    }
  }

  let message: string | null = null;
  if (status === 'loading') message = 'Loading...';
  else if (status === 'error') message = FAILED;
  else if (status === 'ready' && stops.length === 0) {
    message = 'Save stops from the Nearby screen to see a list here.';
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.flex, { backgroundColor: theme.background }]}>
      <HighwayBackground />
      {status === 'loggedOut' ? (
        <ThemedView style={styles.centered}>
          <ThemedText style={styles.centerText}>Log in to see your saved stops.</ThemedText>
          <Pressable
            onPress={() => router.push('/login')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: theme.text },
              pressed && styles.dimmed,
            ]}>
            <ThemedText style={{ color: theme.background }}>Log in</ThemedText>
          </Pressable>
        </ThemedView>
      ) : message ? (
        <ThemedView style={styles.centered}>
          <ThemedText style={styles.centerText} themeColor="textSecondary">
            {message}
          </ThemedText>
        </ThemedView>
      ) : (
        <FlatList
          data={stops}
          keyExtractor={(stop) => stop._id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <ThemedView style={styles.header}>
              <ThemedText type="subtitle">Saved</ThemedText>
              {deleteError && (
                <ThemedText type="small" style={styles.error}>
                  {deleteError}
                </ThemedText>
              )}
            </ThemedView>
          }
          renderItem={({ item }) => {
            const editing = editingId === item._id;
            const otherEditing = editingId !== null && !editing;
            const hasLocation =
              typeof item.latitude === 'number' && typeof item.longitude === 'number';
            return (
              <ThemedView type="backgroundElement" style={styles.card}>
                {/* Road-sign trim: a thin white line just inside the blue edge. */}
                <View style={styles.cardTrim}>
                  <ThemedText type="smallBold" style={styles.cardText}>
                    {item.name}
                  </ThemedText>
                  <ThemedText type="small" style={styles.cardTextMuted}>
                    {TYPE_LABELS[item.type] ?? item.type}
                  </ThemedText>
                  {!!item.address && (
                    <ThemedText type="small" style={styles.cardTextMuted}>
                      {item.address}
                    </ThemedText>
                  )}

                  {editing ? (
                    <ThemedView style={styles.editBox}>
                      <TextInput
                        style={styles.noteInput}
                        value={draft}
                        onChangeText={setDraft}
                        maxLength={NOTE_MAX}
                        multiline
                        autoFocus
                        editable={!savingNote}
                        placeholder="Add a note"
                        placeholderTextColor={NOTE_PLACEHOLDER}
                        accessibilityLabel={`Note for ${item.name}`}
                      />
                      <ThemedText type="small" style={styles.cardTextMuted}>
                        {draft.length}/{NOTE_MAX}
                      </ThemedText>
                      <ThemedView style={styles.editButtons}>
                        <Pressable
                          onPress={cancelEdit}
                          disabled={savingNote}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: savingNote }}
                          style={({ pressed }) => [
                            styles.smallButton,
                            styles.cardOutlineButton,
                            (pressed || savingNote) && styles.dimmed,
                          ]}>
                          <ThemedText type="small" style={styles.cardText}>
                            Cancel
                          </ThemedText>
                        </Pressable>
                        <Pressable
                          onPress={() => saveNote(item._id)}
                          disabled={savingNote}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: savingNote }}
                          style={({ pressed }) => [
                            styles.smallButton,
                            styles.cardButton,
                            (pressed || savingNote) && styles.dimmed,
                          ]}>
                          <ThemedText type="small" style={styles.cardButtonText}>
                            {savingNote ? 'Saving...' : 'Save'}
                          </ThemedText>
                        </Pressable>
                      </ThemedView>
                      {noteError && (
                        <ThemedText type="small" style={styles.cardError}>
                          {noteError}
                        </ThemedText>
                      )}
                    </ThemedView>
                  ) : (
                    <>
                      {!!item.note && (
                        <ThemedText type="small" style={styles.cardTextMuted}>
                          {item.note}
                        </ThemedText>
                      )}
                      <Pressable
                        onPress={() => startEdit(item)}
                        disabled={otherEditing}
                        accessibilityRole="button"
                        accessibilityLabel={
                          item.note ? `Edit note for ${item.name}` : `Add a note to ${item.name}`
                        }
                        accessibilityState={{ disabled: otherEditing }}
                        style={({ pressed }) => [
                          styles.smallButton,
                          styles.noteButton,
                          styles.cardButton,
                          (pressed || otherEditing) && styles.dimmed,
                        ]}>
                        <ThemedText type="small" style={styles.cardButtonText}>
                          {item.note ? '✎' : '✎ Add a note'}
                        </ThemedText>
                      </Pressable>
                    </>
                  )}

                  {hasLocation && (
                    <Pressable
                      onPress={() => showDirections(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`Directions to ${item.name}`}
                      style={({ pressed }) => [
                        styles.smallButton,
                        styles.noteButton,
                        styles.cardButton,
                        pressed && styles.dimmed,
                      ]}>
                      <ThemedText type="small" style={styles.cardButtonText}>
                        Directions
                      </ThemedText>
                    </Pressable>
                  )}
                  {directionsErrorId === item._id && (
                    <ThemedText type="small" style={styles.cardError}>
                      Couldn&apos;t open directions.
                    </ThemedText>
                  )}

                  <Pressable
                    onPress={() => setConfirmStop(item)}
                    disabled={deletingId !== null}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${item.name}`}
                    accessibilityState={{ disabled: deletingId !== null }}
                    style={({ pressed }) => [
                      styles.deleteButton,
                      styles.cardDeleteButton,
                      (pressed || deletingId !== null) && styles.dimmed,
                    ]}>
                    <ThemedText type="small" style={styles.cardDeleteText}>
                      {deletingId === item._id ? 'Deleting…' : 'Delete'}
                    </ThemedText>
                  </Pressable>
                </View>
              </ThemedView>
            );
          }}
        />
      )}

      <Modal
        visible={confirmStop !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmStop(null)}>
        <ThemedView style={styles.backdrop}>
          <ThemedView type="backgroundElement" style={styles.dialog}>
            <ThemedText type="smallBold">Delete this stop?</ThemedText>
            {confirmStop && (
              <ThemedText type="small" themeColor="textSecondary">
                {confirmStop.name}
              </ThemedText>
            )}
            <ThemedView type="backgroundElement" style={styles.dialogButtons}>
              <Pressable
                onPress={() => setConfirmStop(null)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.dialogButton,
                  { borderColor: theme.backgroundSelected },
                  pressed && styles.dimmed,
                ]}>
                <ThemedText type="small">Cancel</ThemedText>
              </Pressable>
              <Pressable
                onPress={confirmDelete}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.dialogButton,
                  { borderColor: theme.backgroundSelected },
                  pressed && styles.dimmed,
                ]}>
                <ThemedText type="small" style={styles.error}>
                  Delete
                </ThemedText>
              </Pressable>
            </ThemedView>
          </ThemedView>
        </ThemedView>
      </Modal>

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
                    styles.directionsOption,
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
                  styles.directionsOption,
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
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    backgroundColor: 'transparent',
  },
  centerText: { textAlign: 'center' },
  list: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Platform.OS === 'web' ? Spacing.six : Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  header: { gap: Spacing.two, marginBottom: Spacing.two, backgroundColor: 'transparent' },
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
  cardTextMuted: { color: SignColors.onSignMuted },
  // White buttons with blue text on the blue cards: pencil, note Save, Directions.
  cardButton: { backgroundColor: SignColors.onSign, borderColor: SignColors.onSign },
  cardButtonText: { color: SignColors.servicesBlue },
  // Note editor Cancel: white outline, white text, so it reads as secondary to Save.
  cardOutlineButton: { borderColor: SignColors.onSign },
  // Delete: white with a red border and red text, so it never looks like the blue-text buttons.
  cardDeleteButton: { backgroundColor: SignColors.onSign, borderColor: SignColors.danger },
  cardDeleteText: { color: SignColors.danger },
  cardError: { color: SignColors.alertOnSign },
  button: {
    borderRadius: Spacing.three,
    paddingVertical: 14,
    paddingHorizontal: Spacing.five,
    alignItems: 'center',
  },
  deleteButton: {
    alignSelf: 'flex-start',
    marginTop: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  dimmed: { opacity: 0.6 },
  // Filled blue "services sign" buttons: note Save, pencil, Directions and the map buttons.
  signButton: { backgroundColor: SignColors.servicesBlue, borderColor: SignColors.servicesBlue },
  signButtonText: { color: SignColors.onSign },
  error: { color: '#E5484D' },
  editBox: { gap: Spacing.two, marginTop: Spacing.two, backgroundColor: 'transparent' },
  noteInput: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
    minHeight: 80,
    textAlignVertical: 'top',
    color: NOTE_TEXT,
    backgroundColor: SignColors.onSign,
    borderColor: SignColors.onSign,
  },
  editButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    backgroundColor: 'transparent',
  },
  smallButton: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  noteButton: { alignSelf: 'flex-start', marginTop: Spacing.two },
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
  dialogButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  dialogButton: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  directionsButtons: { gap: Spacing.two, marginTop: Spacing.two },
  directionsOption: { alignItems: 'center', paddingVertical: Spacing.two },
});
