import { StyleSheet, View } from 'react-native';
import Svg, {
  Defs,
  Ellipse,
  LinearGradient,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { useColorScheme } from '@/hooks/use-color-scheme';

// A highway seen from the driver's seat, drawn on a 100 x 100 grid stretched to fill the screen.
// Shown at low strength behind the tab screens; it's decoration only and ignores touches.

const HORIZON = 50;

const LIGHT = {
  skyTop: '#D6E8F5',
  skyHorizon: '#EEF5FA',
  grass: '#9DBF94',
  trees: '#4F7F55',
  road: '#55595F',
  lane: '#FFFFFF',
  edge: '#E8C547',
};

const DARK = {
  skyTop: '#141C26',
  skyHorizon: '#24303D',
  grass: '#1E2E22',
  trees: '#183524',
  road: '#2B2E33',
  lane: '#C9CDD2',
  edge: '#A88F35',
};

// Depths go from 0 (the horizon) to 1 (the bottom of the screen).
// Lane dashes get longer and further apart as they come closer.
const LANE_DASHES: [number, number][] = [
  [0.04, 0.07],
  [0.11, 0.16],
  [0.22, 0.31],
  [0.4, 0.55],
  [0.68, 0.92],
];
const TREE_DEPTHS = [0.02, 0.06, 0.12, 0.2, 0.3, 0.42, 0.56];

/** Half the road's width at a depth. */
function halfWidth(t: number) {
  return 0.5 + 44.5 * t;
}

/** Screen height at a depth. */
function yAt(t: number) {
  return HORIZON + 50 * t;
}

/**
 * A strip that follows the road's perspective between two depths.
 * position: -1 is the left road edge, 0 the middle, 1 the right edge.
 * thickness: as a share of the road's half-width.
 */
function strip(position: number, thickness: number, t1: number, t2: number) {
  const corners: [number, number][] = [
    [t1, -1],
    [t1, 1],
    [t2, 1],
    [t2, -1],
  ];
  return corners
    .map(([t, side]) => {
      const center = 50 + position * halfWidth(t);
      const half = (thickness * halfWidth(t)) / 2;
      return `${(center + side * half).toFixed(2)},${yAt(t).toFixed(2)}`;
    })
    .join(' ');
}

export function HighwayBackground() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? DARK : LIGHT;

  return (
    <View style={styles.container}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="highway-sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.skyTop} />
            <Stop offset="1" stopColor={c.skyHorizon} />
          </LinearGradient>
          {/* Fades to nothing at the edges, so each tree clump looks blurred. */}
          <RadialGradient id="highway-trees" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={c.trees} stopOpacity={0.9} />
            <Stop offset="1" stopColor={c.trees} stopOpacity={0} />
          </RadialGradient>
        </Defs>

        {/* Pale sky above the horizon, grass below it. */}
        <Rect x="0" y="0" width="100" height={HORIZON} fill="url(#highway-sky)" />
        <Rect x="0" y={HORIZON} width="100" height={100 - HORIZON} fill={c.grass} />

        {/* Tree lines on both sides, growing as they come closer. */}
        {TREE_DEPTHS.flatMap((t) =>
          [-1, 1].map((side) => {
            const rx = 2 + 14 * t;
            const ry = 1 + 6 * t;
            return (
              <Ellipse
                key={`tree-${side}-${t}`}
                cx={50 + side * 1.9 * halfWidth(t)}
                cy={yAt(t) - ry * 0.8}
                rx={rx}
                ry={ry}
                fill="url(#highway-trees)"
              />
            );
          }),
        )}

        {/* Asphalt: a point on the horizon, wide at the bottom. */}
        <Polygon points={strip(0, 2, 0, 1)} fill={c.road} />

        {/* Solid yellow edge lines. */}
        <Polygon points={strip(-0.92, 0.03, 0, 1)} fill={c.edge} />
        <Polygon points={strip(0.92, 0.03, 0, 1)} fill={c.edge} />

        {/* Dashed white lane lines: three lanes. */}
        {LANE_DASHES.flatMap(([t1, t2]) =>
          [-1 / 3, 1 / 3].map((position) => (
            <Polygon
              key={`dash-${position}-${t1}`}
              points={strip(position, 0.035, t1, t2)}
              fill={c.lane}
            />
          )),
        )}
      </Svg>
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
    // Soft and low-contrast, so it stays behind the content.
    opacity: 0.2,
    pointerEvents: 'none',
  },
});
