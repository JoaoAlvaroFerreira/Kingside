import { useCallback, useState } from 'react';
import { LayoutChangeEvent, useWindowDimensions } from 'react-native';
import { boardBudget } from '@utils/boardBudget';

/** Below this height a landscape screen cannot stack anything under the board. */
const COMPACT_MAX_HEIGHT = 600;

/**
 * Sizes a board that has a panel beside it. The space has to be measured on screen: the
 * window size also counts headers, system bars and side panels, which differ between screens.
 */
export function useCompactLandscape() {
  const { width, height } = useWindowDimensions();
  const [layout, setLayout] = useState<{ width: number; height: number } | null>(null);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setLayout(prev => (prev?.width === w && prev.height === h ? prev : { width: w, height: h }));
  }, []);

  return {
    /** A phone on its side. */
    isCompact: width > height && height < COMPACT_MAX_HEIGHT,
    maxBoardSize: layout ? boardBudget(layout.width, layout.height) : undefined,
    layoutHeight: layout?.height,
    onLayout,
  };
}
