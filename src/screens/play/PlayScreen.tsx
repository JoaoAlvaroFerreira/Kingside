/** A game against the computer, from the start or from a position handed over by a board. */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { StackActions, useFocusEffect } from '@react-navigation/native';
import { Chess } from 'chess.js';
import { ChessWorkspace } from '@components/chess/ChessWorkspace/ChessWorkspace';
import { SettingsModal } from '@components/chess/ChessWorkspace/SettingsModal';
import { MoveHistory } from '@components/chess/MoveHistory/MoveHistory';
import { useCompactLandscape } from '@hooks/useCompactLandscape';
import { chooseComputerMove, ComputerMove } from '@services/play/computerOpponent';
import { gameResult } from '@services/play/gameResult';
import { stopMaia } from '@services/play/maia';
import { useStore } from '@store';
import { MoveTree } from '@utils/MoveTree';
import { RepertoireColor } from '@types';

/** An instant answer feels like the board misfiring. */
const MIN_REPLY_MS = 400;

/** The status, the buttons, a few moves and the arrows. */
const MIN_PANEL_HEIGHT = 240;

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
  const [settingsVisible, setSettingsVisible] = useState(false);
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
        refresh();
      })
      .catch(error => {
        console.warn('Computer move failed:', error);
        if (!cancelled) setFailed(true);
      });
    return () => { cancelled = true; };
  }, [moveTree, nodeId, computerToMove, failed, computer, refresh]);

  // The engine holds tens of megabytes; it starts again by itself when next needed
  useFocusEffect(useCallback(() => stopMaia, []));

  const handleMove = (from: string, to: string, promotion?: string) => {
    try {
      moveTree.addMove(new Chess(fen).move({ from, to, promotion }).san);
      refresh();
    } catch { /* not a legal move */ }
  };

  const newGame = () => {
    setMoveTree(buildTree(params));
    setLastSource(null);
    setFailed(false);
  };

  const switchSides = () => {
    setPlayAs(side => (side === 'white' ? 'black' : 'white'));
    setFailed(false);
  };

  const analyse = () => navigation?.dispatch(StackActions.push('LineAnalysis', {
    line: { moves: moveTree.getCurrentPath().map(n => n.san), startFen: moveTree.getStartFen() },
  }));

  const opponent = `Maia ${computer.elo}`;
  const status = result
    ?? (failed ? 'The computer could not move. Tap to try again.'
      : computerToMove ? `${opponent} is thinking…`
      : !yourTurn ? 'Go to the last move to carry on'
      : lastSource === 'masters' ? 'Your move. The last reply came from master games'
      : 'Your move');

  const panel = (
    <View style={styles.panel}>
      <TouchableOpacity disabled={!failed} onPress={() => setFailed(false)}>
        <Text style={styles.opponent}>You are {playAs === 'white' ? 'White' : 'Black'} against {opponent}</Text>
        <Text style={[styles.status, Boolean(result) && styles.result]}>{status}</Text>
      </TouchableOpacity>
      <View style={styles.actions}>
        <Action label={params ? 'Restart' : 'New game'} onPress={newGame} />
        <Action label="Switch sides" onPress={switchSides} />
        <Action label="Analyse" onPress={analyse} disabled={flatMoves.length === 0} />
      </View>
      <View style={styles.moves}>
        <MoveHistory
          moves={flatMoves}
          currentNodeId={nodeId}
          onNavigate={id => { moveTree.navigateToNode(id); refresh(); }}
          onGoBack={() => { moveTree.goBack(); refresh(); }}
          onGoForward={() => { moveTree.goForward(); refresh(); }}
          onGoToStart={() => { moveTree.goToStart(); refresh(); }}
          onGoToEnd={() => { moveTree.goToEnd(); refresh(); }}
          onSettingsPress={() => setSettingsVisible(true)}
          canGoBack={!moveTree.isAtStart()}
          canGoForward={!moveTree.isAtEnd()}
        />
      </View>
    </View>
  );

  const board = {
    fen,
    onMove: handleMove,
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
          <ChessWorkspace {...board} maxHeight={compact.layoutHeight && compact.layoutHeight - MIN_PANEL_HEIGHT} />
          {panel}
        </>
      )}
      <SettingsModal
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        screenKey="play"
        currentSettings={screenSettings}
      />
    </View>
  );
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity style={[styles.action, disabled && styles.actionDisabled]} onPress={onPress} disabled={disabled}>
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#2c2c2c' },
  panel: { flexGrow: 1, flexShrink: 0, flexBasis: MIN_PANEL_HEIGHT, paddingHorizontal: 8, paddingTop: 8, gap: 8 },
  opponent: { color: '#aaa', fontSize: 12 },
  status: { color: '#e0e0e0', fontSize: 15, marginTop: 2 },
  result: { color: '#fff', fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, backgroundColor: '#3a3a3a', borderRadius: 6, paddingVertical: 9, alignItems: 'center' },
  actionDisabled: { opacity: 0.4 },
  actionText: { color: '#e0e0e0', fontSize: 13, fontWeight: '600' },
  moves: { flex: 1 },
});
