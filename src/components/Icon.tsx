import React from 'react';
import Svg, { Path } from 'react-native-svg';

/** Drawn on a 24-unit square. `fill` shapes are solid; the rest are strokes. */
const ICONS = {
  check: { d: 'M5 12.5 L10 17.5 L19 7' },
  close: { d: 'M6 6 L18 18 M18 6 L6 18' },
  menu: { d: 'M5 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z M12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z M19 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z', fill: true },
  settings: { d: 'M4 7h8 M18 7h2 M15 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z M4 17h2 M12 17h8 M9 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z' },
  first: { d: 'M7 6v12 M18 6l-7 6l7 6' },
  previous: { d: 'M15 6l-7 6l7 6' },
  next: { d: 'M9 6l7 6l-7 6' },
  last: { d: 'M17 6v12 M6 6l7 6l-7 6' },
  up: { d: 'M6 15l6-6l6 6' },
  down: { d: 'M6 9l6 6l6-6' },
  play: { d: 'M8 5.5v13a.8.8 0 0 0 1.2.7l10-6.5a.8.8 0 0 0 0-1.4l-10-6.5a.8.8 0 0 0-1.2.7z', fill: true },
  pause: { d: 'M8 5v14 M16 5v14' },
  star: { d: 'M12 3l2.7 5.8l6.3.8l-4.6 4.3l1.2 6.2L12 17l-5.6 3.1l1.2-6.2L3 9.6l6.3-.8z', fill: true },
  comment: { d: 'M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-5 4v-4H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z', fill: true },
  mic: { d: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M6 11a6 6 0 0 0 12 0 M12 17v4' },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, color, size = 20, strokeWidth = 2 }: {
  name: IconName;
  color: string;
  size?: number;
  strokeWidth?: number;
}) {
  const icon: { d: string; fill?: boolean } = ICONS[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={icon.d}
        fill={icon.fill ? color : 'none'}
        stroke={icon.fill ? undefined : color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
