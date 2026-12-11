import { useCallback, useState } from 'react';
import { LayoutChangeEvent, useWindowDimensions } from 'react-native';

/** Below this height a landscape screen cannot stack anything under the board. */
const COMPACT_MAX_HEIGHT = 600;
const BOARD_MARGIN = 12;

/**
 * A phone on its side. The board has to be sized from the space measured on screen: the
 * window height also counts headers and system bars, which differ between screens.
 */
export function useCompactLandscape() {
  const { width, height } = useWindowDimensions();
  const [layoutHeight, setLayoutHeight] = useState(0);
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => setLayoutHeight(e.nativeEvent.layout.height),
    []
  );

  return {
    isCompact: width > height && height < COMPACT_MAX_HEIGHT,
    maxBoardSize: layoutHeight ? layoutHeight - BOARD_MARGIN : undefined,
    onLayout,
  };
}
