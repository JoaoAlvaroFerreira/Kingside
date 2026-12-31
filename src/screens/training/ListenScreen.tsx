/** Reads lines aloud one after the other, with nothing to answer. */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ChessWorkspace } from '@components/chess/ChessWorkspace/ChessWorkspace';
import { PeekButton, SpeechSpeed, Toggle } from '@components/chess/BlindfoldBoard/BlindfoldPanel';
import { useCompactLandscape } from '@hooks/useCompactLandscape';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { moveText } from '@services/blindfold/announcement';
import { LISTEN_PAUSES } from '@services/blindfold/blindfoldSettings';
import { readLines, ReadingPlace } from '@services/blindfold/readLines';
import { speak, stopSpeaking } from '@services/speech/voice';
import { TrainingService } from '@services/training/TrainingService';
import { useStore } from '@store';
import { TrainingConfig } from '@types';
import { Icon, IconName } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

/** The place, the buttons and the choices under the board. */
const MIN_PANEL_HEIGHT = 300;

interface ListenScreenProps {
  navigation: any;
  route: { params: TrainingConfig };
}

export default function ListenScreen({ navigation, route }: ListenScreenProps) {
  const styles = useStyles();
  const settings = useStore(s => s.blindfold);
  const save = useStore(s => s.saveBlindfold);
  const voice = useStore(s => s.voice);
  const saveVoice = useStore(s => s.saveVoice);
  const { width, height } = useWindowDimensions();
  const compact = useCompactLandscape();
  const isSideBySide = compact.isCompact || (width > 700 && width > height);

  // Chosen once: what is due can change underneath
  const [{ repertoire, lines }] = useState(() => {
    const { repertoires, lineStats } = useStore.getState();
    const found = repertoires.find(r => r.id === route.params.repertoireId);
    if (!found) return { repertoire: undefined, lines: [] };
    const session = TrainingService.startSession(route.params, found, lineStats);
    return { repertoire: found, lines: [...session.lines, ...session.holdbackLines] };
  });

  const [place, setPlace] = useState<ReadingPlace>({ line: 0, moves: 0 });
  const placeRef = useRef(place);
  const [playing, setPlaying] = useState(true);
  /** Goes up on a jump, so reading starts again from the new place. */
  const [jumps, setJumps] = useState(0);
  const [peeking, setPeeking] = useState(false);
  useKeepAwakeWhile(playing);

  const moveTo = useCallback((next: ReadingPlace) => {
    placeRef.current = next;
    setPlace(next);
  }, []);

  useEffect(() => {
    if (lines.length > 0) return;
    Alert.alert('Nothing to read', 'No lines match what you chose.');
    navigation.goBack();
  }, [lines, navigation]);

  useFocusEffect(useCallback(() => () => setPlaying(false), []));

  useEffect(() => {
    if (!playing || lines.length === 0) return;
    let cancelled = false;
    readLines(lines, placeRef.current, {
      say: text => speak(text, useStore.getState().voice),
      wait: ms => new Promise(resolve => setTimeout(resolve, ms)),
      onPlace: moveTo,
      settings: () => useStore.getState().blindfold,
      isCancelled: () => cancelled,
    }).then(finished => {
      if (!finished) return;
      setPlaying(false);
      moveTo({ line: 0, moves: 0 });
    }).catch(error => {
      if (cancelled) return;
      setPlaying(false);
      Alert.alert('No voice', error?.message ?? 'Android could not read this aloud.');
    });
    return () => {
      cancelled = true;
      stopSpeaking();
    };
  }, [playing, jumps, lines, moveTo]);

  const goToLine = (line: number) => {
    moveTo({ line: Math.min(Math.max(line, 0), lines.length - 1), moves: 0 });
    setJumps(n => n + 1);
  };

  const line = lines[place.line];
  const chapter = useMemo(
    () => repertoire?.chapters.find(c => c.id === line?.chapterId),
    [repertoire, line]
  );
  if (!line || !repertoire) return null;

  const read = line.moves.slice(0, place.moves);
  const current = read[read.length - 1];

  const panel = (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.panel}>
      <Text style={styles.where} numberOfLines={1}>
        Line {place.line + 1} of {lines.length}{chapter && ` · ${chapter.name}`}
      </Text>
      <Text style={styles.move}>{current ? moveText([current]) : ' '}</Text>
      <View style={styles.row}>
        {/* Back restarts the line first, as a music player does */}
        <Control icon="first" name="Start of line" onPress={() => goToLine(place.moves > 2 ? place.line : place.line - 1)} />
        <Control icon={playing ? 'pause' : 'play'} name={playing ? 'Pause' : 'Read'} main onPress={() => setPlaying(on => !on)} />
        <Control icon="last" name="Next line" disabled={place.line === lines.length - 1} onPress={() => goToLine(place.line + 1)} />
      </View>
      <View style={styles.row}>
        <PeekButton peeking={peeking} onPeek={setPeeking} />
      </View>
      <View style={styles.chips}>
        <Toggle
          label="Comments"
          on={settings.readComments}
          onChange={readComments => {
            void save({ readComments });
            // Cuts off a comment being read; the next move follows
            if (!readComments) stopSpeaking();
          }}
        />
        <Toggle label="Move list" on={settings.showMoves} onChange={showMoves => save({ showMoves })} />
      </View>
      <View style={styles.chips}>
        <Text style={styles.label}>Pause</Text>
        {LISTEN_PAUSES.map(({ label, pauseMs }) => (
          <Toggle key={label} label={label} on={settings.pauseMs === pauseMs} onChange={() => save({ pauseMs })} />
        ))}
      </View>
      <View style={styles.chips}>
        <Text style={styles.label}>Speed</Text>
        <SpeechSpeed rate={voice.rate} onChange={rate => saveVoice({ ...voice, rate })} />
      </View>
      {settings.showMoves && <Text style={styles.moves}>{moveText(read)}</Text>}
    </ScrollView>
  );

  const board = {
    fen: current?.fen ?? line.moves[0].preFen,
    blindfold: { peeking },
    disabled: true,
    screenKey: 'training' as const,
    orientationOverride: repertoire.color,
    showSettingsGear: false,
  };

  return (
    <View style={styles.container} onLayout={compact.onLayout}>
      {isSideBySide ? (
        <ChessWorkspace
          {...board}
          maxBoardSize={compact.maxBoardSize}
          sidePanel={panel}
          sidePanelHeight={compact.layoutHeight}
        />
      ) : (
        <>
          <ChessWorkspace {...board} maxHeight={compact.layoutHeight && compact.layoutHeight - MIN_PANEL_HEIGHT} />
          {panel}
        </>
      )}
    </View>
  );
}

function Control({ icon, name, main, disabled, onPress }: {
  icon: IconName; name: string; main?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <TouchableOpacity
      style={[styles.control, main && styles.mainControl, disabled && styles.off]}
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={name}
    >
      <Icon name={icon} color={colors.text} size={22} />
    </TouchableOpacity>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  panel: { padding: 12, gap: 10 },
  where: { color: colors.textSecondary, fontSize: 13 },
  move: { color: colors.text, fontSize: 24, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  label: { color: colors.textSecondary, fontSize: 13 },
  moves: { color: colors.text, fontSize: 14, lineHeight: 20 },
  control: { flex: 1, backgroundColor: colors.surfaceRaised, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  mainControl: { backgroundColor: colors.accentMuted },
  off: { opacity: 0.4 },
}));
