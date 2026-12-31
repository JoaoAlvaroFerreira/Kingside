/** A game against the computer, from the start or from a position handed over by a board. */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, View, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { StackActions, useFocusEffect } from '@react-navigation/native';
import { Chess } from 'chess.js';
import { ChessWorkspace } from '@components/chess/ChessWorkspace/ChessWorkspace';
import { SettingsModal } from '@components/chess/ChessWorkspace/SettingsModal';
import { BlindfoldPanel, Toggle } from '@components/chess/BlindfoldBoard/BlindfoldPanel';
import { MoveNavBar } from '@components/chess/MoveHistory/MoveNavBar';
import { MoveHistory } from '@components/chess/MoveHistory/MoveHistory';
import { useCompactLandscape } from '@hooks/useCompactLandscape';
import { useBlindfold } from '@hooks/useBlindfold';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { announceMoves, moveText } from '@services/blindfold/announcement';
import { spokenMove } from '@services/speech/spokenMove';
import { chooseComputerMove, ComputerMove } from '@services/play/computerOpponent';
import { gameResult } from '@services/play/gameResult';
import { toUserGame } from '@services/games/myGame';
import { stopMaia } from '@services/play/maia';
import { useStore } from '@store';
import { MoveTree } from '@utils/MoveTree';
import { RepertoireColor } from '@types';
import { createStyles } from '@/theme';

/** An instant answer feels like the board misfiring. */
const MIN_REPLY_MS = 400;

/** The status, the buttons, a few moves and the arrows. */
const MIN_PANEL_HEIGHT = 240;
/** The same with the blindfold buttons above the arrows. */
const MIN_BLINDFOLD_PANEL_HEIGHT = 320;

export interface PlayParams {
  /** The moves that led to the position, which Maia takes into account. */
  moves: string[];
  startFen: string;
  playAs: RepertoireColor;
}

interface PlayScreenProps {
  navigation?: any;
  route?: { params?: PlayParams };
}

function buildTree(params?: PlayParams): MoveTree {
  const tree = new MoveTree(params?.startFen);
  for (const san of params?.moves ?? []) tree.addMove(san);
  return tree;
}

export default function PlayScreen({ navigation, route }: PlayScreenProps) {
  const styles = useStyles();
  const params = route?.params;
  const computer = useStore(s => s.computerOpponent);
  const screenSettings = useStore(s => s.screenSettings.play);
  const { width, height } = useWindowDimensions();
  const compact = useCompactLandscape();
  const isSideBySide = compact.isCompact || (width > 700 && width > height);

  const [moveTree, setMoveTree] = useState(() => buildTree(params));
  const [playAs, setPlayAs] = useState<RepertoireColor>(params?.playAs ?? 'white');
  const [lastSource, setLastSource] = useState<ComputerMove['source'] | null>(null);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(false);
  const showMoveList = useStore(s => s.blindfold.showMoves);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const addUserGames = useStore(s => s.addUserGames);
  const userName = useStore(s => s.userName);
  /** The final move of the game already in My Games. */
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [, forceUpdate] = useState(0);
  const refresh = useCallback(() => forceUpdate(n => n + 1), []);

  const fen = moveTree.getCurrentFen();
  const nodeId = moveTree.getCurrentNode()?.id ?? null;
  const structureVersion = moveTree.structureVersion;
  const flatMoves = useMemo(
    () => moveTree.getFlatMoves(),
    [moveTree, structureVersion] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const result = useMemo(
    () => gameResult(moveTree.getStartFen(), moveTree.getCurrentPath().map(n => n.san)),
    [moveTree, nodeId] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const yourTurn = fen.split(' ')[1] === playAs[0];
  // Stepping back through the game must not make the computer play again
  const handleMove = (from: string, to: string, promotion?: string) => {
    try {
      moveTree.addMove(new Chess(fen).move({ from, to, promotion }).san);
      refresh();
    } catch { /* not a legal move */ }
  };

  // The game is over, so there is nothing left to give away
  const isBlindfold = hidden && !result;
  const blind = useBlindfold(fen, handleMove, { active: isBlindfold, canMove: yourTurn });
  const { say } = blind;
  useKeepAwakeWhile(isBlindfold);
  // Read when the reply arrives, so switching meanwhile does not make the computer start over
  const hiddenRef = useRef(hidden);
  const movesPlayed = useRef<ScrollView>(null);
  hiddenRef.current = hidden;

  const computerToMove = !result && !yourTurn && moveTree.isAtEnd();

  useEffect(() => {
    if (!computerToMove || failed) return;
    let cancelled = false;
    const fens = [moveTree.getStartFen(), ...moveTree.getCurrentPath().map(n => n.fen)];
    const pause = new Promise(resolve => setTimeout(resolve, MIN_REPLY_MS));
    Promise.all([chooseComputerMove(fens, computer), pause])
      .then(([move]) => {
        if (cancelled) return;
        moveTree.addMove(move.san);
        setLastSource(move.source);
        if (hiddenRef.current) say(spokenMove(move.san));
        refresh();
      })
      .catch(error => {
        console.warn('Computer move failed:', error);
        if (!cancelled) setFailed(true);
      });
    return () => { cancelled = true; };
  }, [moveTree, nodeId, computerToMove, failed, computer, refresh, say]);

  // The engine holds tens of megabytes; it starts again by itself when next needed
  useFocusEffect(useCallback(() => stopMaia, []));

  const startGame = (side: RepertoireColor) => {
    setMoveTree(buildTree(params));
    setPlayAs(side);
    setLastSource(null);
    setFailed(false);
  };

  // From a position the side came with it, so there is nothing to ask
  const newGame = () => (params ? startGame(playAs) : Alert.alert('New game', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'White', onPress: () => startGame('white') },
    { text: 'Black', onPress: () => startGame('black') },
  ]));

  const analyse = () => navigation?.dispatch(StackActions.push('LineAnalysis', {
    line: { moves: moveTree.getCurrentPath().map(n => n.san), startFen: moveTree.getStartFen() },
  }));

  const opponent = `Maia ${computer.elo}`;

  const addToMyGames = async () => {
    if (!result) return;
    setSavedAt(nodeId);
    try {
      await addUserGames([toUserGame({
        source: 'maia', playedAs: playAs, userName, opponent: `Maia (${computer.elo})`, result: result.score,
        moves: moveTree.getCurrentPath().map(n => n.san), startFen: moveTree.getStartFen(),
      })]);
    } catch (error: any) {
      setSavedAt(null);
      Alert.alert('Could not add the game', error?.message ?? `${error}`);
    }
  };

  const status = result?.text
    ?? (failed ? 'The computer could not move. Tap to try again.'
      : computerToMove ? `${opponent} is thinking…`
      : !yourTurn ? 'Go to the last move to carry on'
      : lastSource === 'masters' ? 'Your move. The last reply came from master games'
      : 'Your move');

  const navigate = {
    onGoBack: () => { moveTree.goBack(); refresh(); },
    onGoForward: () => { moveTree.goForward(); refresh(); },
    onGoToStart: () => { moveTree.goToStart(); refresh(); },
    onGoToEnd: () => { moveTree.goToEnd(); refresh(); },
    onSettingsPress: () => setSettingsVisible(true),
    canGoBack: !moveTree.isAtStart(),
    canGoForward: !moveTree.isAtEnd(),
  };

  const lastMove = moveTree.getCurrentNode();
  const minPanelHeight = isBlindfold ? MIN_BLINDFOLD_PANEL_HEIGHT : MIN_PANEL_HEIGHT;

  const panel = (
    <View style={[styles.panel, isSideBySide ? styles.sidePanel : { flexBasis: minPanelHeight }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerText} disabled={!failed} onPress={() => setFailed(false)}>
          <Text style={styles.opponent}>You are {playAs === 'white' ? 'White' : 'Black'} against {opponent}</Text>
          <Text style={[styles.status, Boolean(result) && styles.result]}>{status}</Text>
        </TouchableOpacity>
        <Toggle label="Blindfold" on={hidden} onChange={setHidden} />
      </View>
      <View style={styles.actions}>
        <Action label={params ? 'Restart' : 'New game'} onPress={newGame} />
        {Boolean(result) && (savedAt === nodeId
          ? <Action label="Added ✓" onPress={addToMyGames} disabled />
          : <Action label="Add to My Games" onPress={addToMyGames} />)}
        <Action label="Analyse" onPress={analyse} disabled={flatMoves.length === 0} />
      </View>
      {isBlindfold ? <>
        <BlindfoldPanel
          blindfold={blind}
          announcement={lastMove ? announceMoves([lastMove]) : { text: 'Starting position', speech: '' }}
          soFar={announceMoves(moveTree.getCurrentPath()).speech}
        />
        {showMoveList && (
          // The full move list needs more height than a phone on its side has left
          <ScrollView
            ref={movesPlayed}
            style={styles.moves}
            onContentSizeChange={() => movesPlayed.current?.scrollToEnd({ animated: false })}
          >
            <Text style={styles.movesPlayed}>{moveText(moveTree.getCurrentPath())}</Text>
          </ScrollView>
        )}
        <MoveNavBar {...navigate} />
      </> : <View style={styles.moves}>
        <MoveHistory
          moves={flatMoves}
          currentNodeId={nodeId}
          onNavigate={id => { moveTree.navigateToNode(id); refresh(); }}
          {...navigate}
        />
      </View>}
    </View>
  );

  const board = {
    fen,
    onMove: isBlindfold ? blind.tryMove : handleMove,
    blindfold: isBlindfold ? { peeking: blind.peeking } : undefined,
    disabled: !yourTurn || Boolean(result),
    moveTree,
    currentNodeId: nodeId,
    screenKey: 'play' as const,
    orientationOverride: playAs,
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
          <ChessWorkspace {...board} maxHeight={compact.layoutHeight && compact.layoutHeight - minPanelHeight} />
          {panel}
        </>
      )}
      <SettingsModal
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        screenKey="play"
        currentSettings={screenSettings}
        showSpeechSpeed={isBlindfold}
      />
    </View>
  );
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <TouchableOpacity style={[styles.action, disabled && styles.actionDisabled]} onPress={onPress} disabled={disabled}>
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  panel: { flexGrow: 1, flexShrink: 0, paddingHorizontal: 8, paddingTop: 8, gap: 8 },
  sidePanel: { flexBasis: 0, flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerText: { flex: 1 },
  opponent: { color: colors.textSecondary, fontSize: 12 },
  status: { color: colors.text, fontSize: 15, marginTop: 2 },
  result: { color: colors.text, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, backgroundColor: colors.surfaceRaised, borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  actionDisabled: { opacity: 0.4 },
  actionText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  moves: { flex: 1 },
  movesPlayed: { color: colors.text, fontSize: 14, lineHeight: 20 },
}));
