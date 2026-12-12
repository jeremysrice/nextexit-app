import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

// ─── Background photos ──────────────────────────────────────────────────────
// To add a photo later: save it in assets/images, then add one line to this list.
// Each time the app opens, one of these is picked at random.
const HIGHWAY_PHOTOS = [
  require('@/assets/images/highway-bg-1.jpg'),
  require('@/assets/images/highway-bg-2.jpg'),
];
// ────────────────────────────────────────────────────────────────────────────

// How strongly the photo shows through: 0 is invisible, 1 is full strength.
// Kept low so headings and messages sitting on the page stay easy to read.
const PHOTO_OPACITY = 0.2;

// Picked once when the app loads, so every tab shows the same photo
// and it never switches while the app is open.
const PHOTO = HIGHWAY_PHOTOS[Math.floor(Math.random() * HIGHWAY_PHOTOS.length)];

/** A highway photo filling the screen behind the tab screens. Decoration only; ignores touches. */
export function HighwayBackground() {
  return (
    <View style={styles.container}>
      <Image
        source={PHOTO}
        style={styles.photo}
        contentFit="cover"
        contentPosition="center"
        accessible={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: PHOTO_OPACITY,
    pointerEvents: 'none',
  },
  photo: { width: '100%', height: '100%' },
});
