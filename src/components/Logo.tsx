import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { palettes } from '@/theme';

/** The mark of the app icon, the same in both themes. */
export function Logo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path fill={palettes.dark.accent} d="M5.7 2 H18.3 A1.1 1.1 0 0 1 19.4 3.1 V22 L12 17.89 L4.6 22 V3.1 A1.1 1.1 0 0 1 5.7 2Z" />
      <Path fill={palettes.dark.onAccent} d="M12 4.25 A2.47 2.47 0 0 1 13.77 8.49 H14.36 A0.59 0.59 0 0 1 14.36 9.67 H13.53 C13.65 11.55 14.36 12.73 15.42 13.91 H15.65 A0.71 0.71 0 0 1 16.36 14.61 V15.32 A0.71 0.71 0 0 1 15.65 16.03 H8.35 A0.71 0.71 0 0 1 7.64 15.32 V14.61 A0.71 0.71 0 0 1 8.35 13.91 H8.58 C9.64 12.73 10.35 11.55 10.47 9.67 H9.64 A0.59 0.59 0 0 1 9.64 8.49 H10.23 A2.47 2.47 0 0 1 12 4.25Z" />
    </Svg>
  );
}
