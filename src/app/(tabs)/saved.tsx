import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiFetch, getToken } from '@/lib/api';

type Stop = {
  _id: string;
  name: string;
  type: string;
  address?: string;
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

type Status = 'loading' | 'loggedOut' | 'error' | 'ready';

export default function SavedScreen() {
  const theme = useTheme();
  const [status, setStatus] = useState<Status>('loading');
  const [stops, setStops] = useState<Stop[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState<Stop | null>(null);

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
          renderItem={({ item }) => (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">{item.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {TYPE_LABELS[item.type] ?? item.type}
              </ThemedText>
              {!!item.address && <ThemedText type="small">{item.address}</ThemedText>}
              {!!item.note && (
                <ThemedText type="small" themeColor="textSecondary">
                  {item.note}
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
                  { borderColor: theme.backgroundSelected },
                  (pressed || deletingId !== null) && styles.dimmed,
                ]}>
                <ThemedText type="small" style={styles.error}>
                  {deletingId === item._id ? 'Deleting…' : 'Delete'}
                </ThemedText>
              </Pressable>
            </ThemedView>
          )}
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
  header: { gap: Spacing.two, marginBottom: Spacing.two },
  card: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.one,
  },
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
  error: { color: '#E5484D' },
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
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
});
