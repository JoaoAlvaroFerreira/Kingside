import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Platform,
  AppState,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { LineCompleteFlash } from '@components/training/LineCompleteFlash';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '@store';
import { Guidance, TrainingSession, TrainingConfig, TrainingTimingSettings, normalizeFen } from '@types';
import { LineExtractor } from '@services/training/LineExtractor';
import { TrainingService } from '@services/training/TrainingService';
import { SessionSnapshot } from '@services/training/SessionSnapshot';
import { DatabaseService } from '@services/database/DatabaseService';
import { ChessWorkspace } from '@components/chess/ChessWorkspace/ChessWorkspace';
import { BlindfoldPanel } from '@components/chess/BlindfoldBoard/BlindfoldPanel';
import { useBlindfold } from '@hooks/useBlindfold';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { Announcement, announceDrillPosition, announceMoves } from '@services/blindfold/announcement';
import { spokenMove } from '@services/speech/spokenMove';
import { VariationSelector } from '@components/training/VariationSelector';
import { SessionMenu } from '@components/training/SessionMenu';
import { Chess } from 'chess.js';
import { colors } from '@/theme';

/** How long a passed line stays on the board: long enough for the check to play. */
const AUTO_ADVANCE_MS = 1000;

interface TrainingSessionScreenProps {
  navigation: any;
  route: {
    params: TrainingConfig & { resume?: boolean };
  };
}

export default function TrainingSessionScreen({ navigation, route }: TrainingSessionScreenProps) {
  const repertoires = useStore(s => s.repertoires);
  const lineStats = useStore(s => s.lineStats);
  const setTrainingSession = useStore(s => s.setTrainingSession);
  const updateLineStats = useStore(s => s.updateLineStats);
  const removeLineStats = useStore(s => s.removeLineStats);
  const reviewSettings = useStore(s => s.reviewSettings);
  const timing: TrainingTimingSettings = reviewSettings.training;
  const { width, height } = useWindowDimensions();

  const [session, setSession] = useState<TrainingSession | null>(null);
  /**
   * The line you stepped off to try its alternatives. Holding it here is what makes the
   * detour a detour: no flag on the session, and the drill it interrupted is untouched
   * because TrainingService mutates whichever session object it is handed.
   */
  const [pausedSession, setPausedSession] = useState<TrainingSession | null>(null);
  const inAlternatives = pausedSession !== null;
  const [menuVisible, setMenuVisible] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const isFocused = useIsFocused();

  const closeSession = () => {
    setTrainingSession(null);
    void SessionSnapshot.clear();
  };
  const [currentFen, setCurrentFen] = useState<string>(new Chess().fen());
  const [feedback, setFeedback] = useState<'correct' | 'incorrect' | 'alternative' | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [expectedMove, setExpectedMove] = useState<string>('');
  const [hintArrowUci, setHintArrowUci] = useState<string | undefined>(undefined);
  const [currentComment, setCurrentComment] = useState<string | undefined>(undefined);
  const [opponentComment, setOpponentComment] = useState<string | undefined>(undefined);

  // Semi-learn: the teaching arrow shows until you have played the move correctly once,
  // and comes back if you later get it wrong. Keyed on position + move, per repertoire.
  const [seenMoves, setSeenMoves] = useState<Set<string>>(() => new Set());
  const guidance = session?.guidance ?? 'none';
  const showsComments = guidance !== 'none';
  const isBlindfold = session?.presentation === 'blindfold';
  // Blindfold drills say nothing about how well a line is known on the board
  const recordsStats = guidance !== 'learn' && !isBlindfold;
  const showMoveList = useStore(s => s.blindfold.showMoves);

  const seenKey = (fen: string, san: string) => `${normalizeFen(fen)}|${san}`;

  const isMoveTaught = useCallback(
    (fen: string, san: string) => {
      if (guidance === 'learn') return true;
      if (guidance === 'semi-learn') return !seenMoves.has(seenKey(fen, san));
      return false;
    },
    [guidance, seenMoves]
  );

  // Compute learn mode hint arrow for current user move
  const learnArrowUci = useMemo(() => {
    if (!session || guidance === 'none' || isAnimating || session.awaitingRating) return undefined;
    const currentLine = session.lines[session.currentLineIndex];
    if (!currentLine) return undefined;
    const userMoves = currentLine.moves.filter(m => m.isUserMove);
    const currentUserMove = userMoves[session.currentMoveIndex];
    if (!currentUserMove) return undefined;
    if (!isMoveTaught(currentUserMove.preFen, currentUserMove.san)) return undefined;
    try {
      const chess = new Chess(currentUserMove.preFen);
      const move = chess.move(currentUserMove.san);
      if (move) return `${move.from}${move.to}`;
    } catch { /* ignore */ }
    return undefined;
  }, [session, guidance, isAnimating, isMoveTaught]);

  // Update comment when position changes
  const updateComment = (sess: TrainingSession) => {
    if (sess.guidance === 'none') {  // semi-learn keeps comments; only the arrow is conditional
      setCurrentComment(undefined);
      setOpponentComment(undefined);
      return;
    }
    const currentLine = sess.lines[sess.currentLineIndex];
    if (!currentLine) { setCurrentComment(undefined); setOpponentComment(undefined); return; }
    const userMoves = currentLine.moves.filter(m => m.isUserMove);
    const currentUserMove = userMoves[sess.currentMoveIndex];
    setCurrentComment(currentUserMove?.comment || undefined);

    // Find the opponent move immediately before this user move
    if (currentUserMove) {
      const idx = currentLine.moves.findIndex(m => m.nodeId === currentUserMove.nodeId);
      const prevMove = idx > 0 ? currentLine.moves[idx - 1] : null;
      setOpponentComment(prevMove && !prevMove.isUserMove ? (prevMove.comment || undefined) : undefined);
    } else {
      setOpponentComment(undefined);
    }
  };

  const begin = async (newSession: TrainingSession, repertoireId: string) => {
    // First, or a blindfold drill would read out a move that is no longer taught
    if (newSession.guidance === 'semi-learn') {
      setSeenMoves(await DatabaseService.getSeenMoves(repertoireId));
    }

    setSession(newSession);
    setTrainingSession(newSession);

    // Set initial position
    const position = TrainingService.getCurrentPosition(newSession);
    if (position) {
      setCurrentFen(position.fen);
      setExpectedMove(position.expectedMove);
    }
    updateComment(newSession);
  };

  // Initialize session
  useEffect(() => {
    const repertoire = repertoires.find(r => r.id === route.params.repertoireId);
    if (!repertoire) {
      const msg = 'Repertoire not found';
      if (Platform.OS === 'web') {
        window.alert(msg);
      } else {
        Alert.alert('Error', msg);
      }
      navigation.goBack();
      return;
    }

    if (route.params.resume) {
      SessionSnapshot.load().then(saved => {
        if (saved && saved.repertoireId === repertoire.id) begin(saved, repertoire.id);
        else {
          Alert.alert('Session not found', 'The saved training session is no longer available.');
          navigation.goBack();
        }
      });
      return;
    }

    const newSession = TrainingService.startSession(route.params, repertoire, lineStats);

    if (newSession.lines.length === 0) {
      const msg = 'No lines available for training';
      if (Platform.OS === 'web') {
        window.alert(msg);
      } else {
        Alert.alert('Error', msg);
      }
      navigation.goBack();
      return;
    }

    begin(newSession, repertoire.id);
  }, []);

  // Standby can kill the process, so snapshot on the way out. A detour is not saved: the
  // line it interrupted is, and the detour is cheap to start again.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      const toSave = pausedSession ?? session;
      if (state !== 'active' && toSave && !toSave.isComplete) {
        void SessionSnapshot.save(toSave);
      }
    });
    return () => sub.remove();
  }, [session, pausedSession]);

  // Progress info
  const progress = useMemo(() => {
    if (!session) return null;
    return TrainingService.getProgress(session);
  }, [session]);

  const handleMove = async (from: string, to: string, promotion?: string) => {
    if (!session || isAnimating || session.awaitingRating) return;

    const result = TrainingService.processUserMove(session, from, to, promotion);

    if (!result.isCorrect) {
      // Wrong move (or alternative) — show feedback and hint arrow for expected move
      // Getting it wrong un-teaches the move, so semi-learn puts the arrow back next time.
      if (session.guidance === 'semi-learn' && result.feedback !== 'alternative') {
        const key = seenKey(currentFen, result.expectedMove);
        if (seenMoves.has(key)) {
          setSeenMoves(prev => { const next = new Set(prev); next.delete(key); return next; });
          if (!isBlindfold) void DatabaseService.unmarkMoveSeen(session.repertoireId, currentFen, result.expectedMove);
        }
      }
      setFeedback(result.feedback === 'alternative' ? 'alternative' : 'incorrect');
      if (isBlindfold) {
        const opening = result.feedback === 'alternative' ? 'Also yours. This line plays' : 'No.';
        blind.say(`${opening} ${spokenMove(result.expectedMove)}`);
      }
      try {
        const hint = new Chess(currentFen);
        const move = hint.move(result.expectedMove);
        if (move) setHintArrowUci(`${move.from}${move.to}`);
      } catch { /* ignore */ }
      setTimeout(() => {
        setFeedback(null);
        setHintArrowUci(undefined);
      }, timing.incorrectDelayMs);
      return;
    }

    // Correct move
    if (session.guidance === 'semi-learn') {
      const key = seenKey(currentFen, result.expectedMove);
      if (!seenMoves.has(key)) {
        setSeenMoves(prev => new Set(prev).add(key));
        if (!isBlindfold) void DatabaseService.markMoveSeen(session.repertoireId, currentFen, result.expectedMove);
      }
    }

    setFeedback('correct');
    setHintArrowUci(undefined);
    if (result.resultFen) setCurrentFen(result.resultFen);

    if (result.feedback === 'line-complete') {
      setSession({ ...session, awaitingRating: true });
      return;
    }

    // Check if there's an opponent move to play
    if (result.opponentMove && result.opponentFen) {
      setIsAnimating(true);

      // Show opponent's comment if guidance is on
      if (showsComments) {
        const currentLine = session.lines[session.currentLineIndex];
        const userMoves = currentLine.moves.filter(m => m.isUserMove);
        const currentUserMove = userMoves[session.currentMoveIndex];
        if (currentUserMove) {
          const currentIdx = currentLine.moves.findIndex(m => m.nodeId === currentUserMove.nodeId);
          const opponentMove = currentLine.moves[currentIdx + 1];
          if (opponentMove?.comment) {
            setCurrentComment(opponentMove.comment);
          }
        }
      }

      const advanceAfterOpponent = () => {
        setIsAnimating(false);
        setFeedback(null);

        // Advance FIRST (may switch to a different line in WFS mode),
        // then read the new position so board FEN and expected move are in sync.
        const hasMore = TrainingService.advanceToNextPosition(session);
        setSession({ ...session });

        if (hasMore) {
          const position = TrainingService.getCurrentPosition(session);
          if (position) {
            setCurrentFen(position.fen);
            setExpectedMove(position.expectedMove);
          }
          updateComment(session);
        } else {
          setCurrentComment(undefined);
          setOpponentComment(undefined);
          setSession({ ...session, awaitingRating: true });
        }
      };

      // Brief pause to show correct feedback, then play opponent move
      setTimeout(() => {
        setCurrentFen(result.opponentFen!);

        if (timing.opponentAnimation) {
          // Animate: show opponent position, then advance after 200ms
          setTimeout(advanceAfterOpponent, 200);
        } else {
          advanceAfterOpponent();
        }
      }, timing.correctDelayMs);
    } else if (result.nextPosition) {
      // Next move is also user's turn
      setIsAnimating(true);
      setTimeout(() => {
        setIsAnimating(false);
        setFeedback(null);
        const hasMore = TrainingService.advanceToNextPosition(session);
        setSession({ ...session });

        if (hasMore) {
          const position = TrainingService.getCurrentPosition(session);
          if (position) {
            setCurrentFen(position.fen);
            setExpectedMove(position.expectedMove);
          }
          updateComment(session);
        } else {
          setCurrentComment(undefined);
          setOpponentComment(undefined);
          setSession({ ...session, awaitingRating: true });
        }
      }, timing.correctDelayMs);
    }
  };

  const blind = useBlindfold(currentFen, handleMove);
  const { say } = blind;
  useKeepAwakeWhile(isBlindfold);

  const [announcement, setAnnouncement] = useState<Announcement>({ text: '', speech: '' });
  const announcedKey = useRef<string | null>(null);
  /** The last position the user has followed in their head. */
  const knownFen = useRef<string | null>(null);

  useEffect(() => {
    if (!session || !isBlindfold || isAnimating) return;
    if (session.awaitingRating) {
      announcedKey.current = null;
      return;
    }
    const line = session.lines[session.currentLineIndex];
    const next = line?.moves.filter(m => m.isUserMove)[session.currentMoveIndex];
    const key = `${session.id}|${line?.id}|${session.currentMoveIndex}`;
    if (!next || announcedKey.current === key) return;

    announcedKey.current = key;
    const { text, speech } = announceDrillPosition(line, session.currentMoveIndex, knownFen.current);
    knownFen.current = next.fen;
    const said = learnArrowUci
      ? { text: `${text}\nPlay ${next.san}`.trim(), speech: [speech, `play ${spokenMove(next.san)}`].filter(Boolean).join('. ') }
      : { text, speech };
    setAnnouncement(said);
    say(said.speech);
  }, [session, isBlindfold, isAnimating, learnArrowUci, say]);

  const finishLine = async () => {
    if (!session?.awaitingRating) return;

    const { updatedStats, alsoCompleted, hasMore } = TrainingService.completeLineAndAdvance(
      session,
      lineStats
    );

    if (recordsStats) {
      await updateLineStats(updatedStats);
      // Width-first can finish shorter lines as a side effect of drilling a longer one.
      for (const covered of alsoCompleted) await updateLineStats(covered);
    }

    if (hasMore) {
      // Move to next line
      setFeedback(null);
      setHintArrowUci(undefined);
      setSession({ ...session });
      const position = TrainingService.getCurrentPosition(session);
      if (position) {
        setCurrentFen(position.fen);
        setExpectedMove(position.expectedMove);
      }
      updateComment(session);
    } else {
      // Session complete
      const msg = `Training complete! You drilled ${session.linesCompleted} of ${session.totalLineCount} lines.`;
      if (Platform.OS === 'web') {
        window.alert(msg);
      } else {
        Alert.alert('Session Complete', msg);
      }
      closeSession();
      navigation.goBack();
    }
  };

  const handlePlayFromPosition = () => {
    const line = session?.lines[session.currentLineIndex];
    if (!session || !line?.moves.length) return;
    const next = line.moves.findIndex(m => m.preFen === currentFen);
    // Pushed for the same reason as LineAnalysis below: the drill waits underneath
    navigation.push('PlayFrom', {
      // No next move: the line is finished and the board shows its last position
      moves: (next < 0 ? line.moves : line.moves.slice(0, next)).map(m => m.san),
      startFen: line.moves[0].preFen,
      playAs: session.color,
    });
  };

  const handleAnalyseLine = () => {
    const currentLine = session?.lines[session.currentLineIndex];
    if (!currentLine?.moves.length) return;
    // Pushed on top of the session rather than navigating to the drawer's
    // Analysis screen: that would pop this screen and the session is rebuilt
    // from route params on mount, so the drill progress would be lost.
    navigation.push('LineAnalysis', {
      line: {
        moves: currentLine.moves.map(m => m.san),
        startFen: currentLine.moves[0].preFen,
      },
    });
  };

  const graded = !!session?.awaitingRating && !inAlternatives && guidance !== 'learn';
  const lineFailed = graded && TrainingService.isCurrentLineFailed(session!);
  const autoAdvance = graded && !lineFailed && isFocused && !menuVisible && !confirming;

  useEffect(() => {
    if (!autoAdvance) return;
    const timer = setTimeout(finishLine, AUTO_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [autoAdvance, session]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRetry = async () => {
    if (!session?.awaitingRating) return;
    const failed = TrainingService.failLineAndRestart(session, lineStats);
    showRestartedLine();
    if (recordsStats) await updateLineStats(failed);
  };

  const handleRepeatVariation = () => {
    if (!session) return;
    TrainingService.restartLine(session);
    showRestartedLine();
  };

  const showRestartedLine = () => {
    if (!session) return;
    setFeedback(null);
    setHintArrowUci(undefined);
    setSession({ ...session });
    const position = TrainingService.getCurrentPosition(session);
    if (position) {
      setCurrentFen(position.fen);
      setExpectedMove(position.expectedMove);
    }
    updateComment(session);
  };

  // Guidance is a property of the whole drill, so a detour and the line it interrupted
  // change together — otherwise Resume Line would come back with the old setting.
  const handleChangeGuidance = (next: Guidance) => {
    if (!session) return;
    session.guidance = next;
    if (pausedSession) pausedSession.guidance = next;
    if (next === 'semi-learn') {
      DatabaseService.getSeenMoves(session.repertoireId).then(setSeenMoves);
    }
    setSession({ ...session });
    updateComment(session);
  };

  const handleLoadMore = () => {
    if (!session || TrainingService.loadMoreFromHoldback(session) === 0) return;
    setSession({ ...session });
  };

  const handleTestAlternatives = () => {
    if (!session || isAnimating || session.awaitingRating) return;
    const repertoire = repertoires.find(r => r.id === session.repertoireId);
    if (!repertoire) return;

    const detour = TrainingService.startAlternativesSession(session, repertoire);
    if (!detour) {
      const msg = 'Nothing else is prepared against the move that led here.';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('No Alternatives', msg);
      return;
    }

    setPausedSession(session);
    setSession(detour);
    setFeedback(null);
    setHintArrowUci(undefined);
    const position = TrainingService.getCurrentPosition(detour);
    if (position) {
      setCurrentFen(position.fen);
      setExpectedMove(position.expectedMove);
    }
    updateComment(detour);
  };

  const resumeMainSession = useCallback(() => {
    const main = pausedSession;
    if (!main) return;
    setPausedSession(null);
    setSession(main);
    setFeedback(null);
    setHintArrowUci(undefined);
    const position = TrainingService.getCurrentPosition(main);
    if (position) {
      setCurrentFen(position.fen);
      setExpectedMove(position.expectedMove);
    }
    updateComment(main);
  }, [pausedSession]);

  // A detour line finishes by advancing, never by asking for a rating: these are two-move
  // fragments, and SM-2 evidence about the whole line is not what answering one of them
  // is. Runs before paint so the line-complete state never flashes.
  useLayoutEffect(() => {
    if (!session || !inAlternatives || !session.awaitingRating) return;
    const { hasMore } = TrainingService.completeLineAndAdvance(session, []);
    if (!hasMore) {
      resumeMainSession();
      return;
    }
    setSession({ ...session });
    const position = TrainingService.getCurrentPosition(session);
    if (position) {
      setCurrentFen(position.fen);
      setExpectedMove(position.expectedMove);
    }
    updateComment(session);
  }, [session, inAlternatives, resumeMainSession]);

  const endSession = () => {
    // A line finished a moment ago has not been advanced past yet, but it was drilled
    if (session?.awaitingRating && !inAlternatives && recordsStats) {
      const { updatedStats, alsoCompleted } = TrainingService.completeLineAndAdvance(session, lineStats);
      for (const stats of [updatedStats, ...alsoCompleted]) void updateLineStats(stats);
    }
    closeSession();
    navigation.goBack();
  };

  const handleEndSession = () => {
    const msg = 'Are you sure you want to end this training session?';
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) endSession();
    } else {
      setConfirming(true);
      Alert.alert('End Session', msg, [
        { text: 'Cancel', style: 'cancel', onPress: () => setConfirming(false) },
        { text: 'End', style: 'destructive', onPress: endSession },
      ]);
    }
  };

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!session) return false;
        if (inAlternatives) resumeMainSession();
        else handleEndSession();
        return true;
      });
      return () => sub.remove();
    }, [session, inAlternatives, guidance, lineStats, resumeMainSession])
  );

  const handleLongPressLine = (lineIndex: number) => {
    if (!session) return;
    const lineToDelete = session.lines[lineIndex];
    const confirmMsg = 'Delete this line\'s training stats? It will be treated as new next session.';
    if (Platform.OS === 'web') {
      if (window.confirm(confirmMsg)) {
        deleteLine(lineIndex, lineToDelete.id);
      }
    } else {
      setConfirming(true);
      Alert.alert('Delete Training Line', confirmMsg, [
        { text: 'Cancel', style: 'cancel', onPress: () => setConfirming(false) },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => { setConfirming(false); void deleteLine(lineIndex, lineToDelete.id); },
        },
      ]);
    }
  };

  const deleteLine = async (lineIndex: number, lineId: string) => {
    if (!session) return;
    await removeLineStats(lineId);

    const newLines = session.lines.filter((_, i) => i !== lineIndex);
    if (newLines.length === 0) {
      closeSession();
      navigation.goBack();
      return;
    }

    let newIndex = session.currentLineIndex;
    if (lineIndex < session.currentLineIndex) {
      newIndex--;
    } else if (lineIndex === session.currentLineIndex) {
      newIndex = Math.min(session.currentLineIndex, newLines.length - 1);
    }

    session.lines = newLines;
    session.currentLineIndex = newIndex;
    session.currentMoveIndex = 0;
    session.totalLineCount = Math.max(0, session.totalLineCount - 1);
    session.awaitingRating = false;

    setSession({ ...session });
    setFeedback(null);
    const position = TrainingService.getCurrentPosition(session);
    if (position) {
      setCurrentFen(position.fen);
      setExpectedMove(position.expectedMove);
    }
    updateComment(session);
  };

  const handleSelectLine = (lineIndex: number) => {
    if (!session || session.awaitingRating || isAnimating) return;

    // Switch to selected line
    session.currentLineIndex = lineIndex;
    session.currentMoveIndex = session.lineProgress[session.lines[lineIndex].id] || 0;

    setSession({ ...session });
    setFeedback(null);

    // Update position
    const position = TrainingService.getCurrentPosition(session);
    if (position) {
      setCurrentFen(position.fen);
      setExpectedMove(position.expectedMove);
    }
    updateComment(session);
  };

  if (!session || !progress) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Text style={styles.loadingText}>Loading...</Text>
      </SafeAreaView>
    );
  }

  const isWideScreen = width > 900;
  // The list writes out every move already played
  const showsLines = !isBlindfold || showMoveList;
  const blindfoldPanel = isBlindfold && (
    <View style={styles.blindfoldPanel}>
      <BlindfoldPanel
        blindfold={blind}
        announcement={announcement}
        soFar={announceMoves(LineExtractor.revealedMoves(
          session.lines[session.currentLineIndex], session.currentMoveIndex
        )).speech}
        canMove={!isAnimating && !session.awaitingRating}
      />
    </View>
  );

  // In wide landscape mode, the board shares a row with the variation selector.
  // Cap the board so it fits in the available height (minus header + padding)
  // and doesn't exceed ~45% of the screen width.
  const HEADER_HEIGHT = 54;
  const maxBoardSize = isWideScreen
    ? Math.min(width * 0.45, height - HEADER_HEIGHT - 16)
    : undefined;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <SessionMenu
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        guidance={guidance}
        onChangeGuidance={handleChangeGuidance}
        inAlternatives={inAlternatives}
        alternativesDisabled={isAnimating || session.awaitingRating}
        onAlternatives={handleTestAlternatives}
        onResume={resumeMainSession}
        onDeleteLine={() => handleLongPressLine(session.currentLineIndex)}
        playDisabled={isAnimating}
        onPlayFromPosition={handlePlayFromPosition}
        isBlindfold={isBlindfold}
      />

      {/* Progress Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[
            styles.modeBadge,
            showsComments && styles.modeBadgeLearn,
            isBlindfold && styles.modeBadgeBlind,
            inAlternatives && styles.modeBadgeAlt,
          ]}>
            <Text style={styles.modeBadgeText}>
              {inAlternatives ? 'Alts'
                : isBlindfold ? 'Blind'
                : guidance === 'learn' ? 'Learn'
                : guidance === 'semi-learn' ? 'Semi' : 'Drill'}
            </Text>
          </View>
          <View style={styles.headerProgress}>
            <Text style={styles.progressText} numberOfLines={1}>
              Line {progress.lineNumber}/{progress.totalLines}
            </Text>
            <Text style={styles.subProgressText} numberOfLines={1}>
              Move {progress.moveNumber}/{progress.totalMovesInLine}
              {progress.holdbackCount > 0 && ` · ${progress.holdbackCount} on hold`}
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity onPress={() => setMenuVisible(true)} style={styles.menuButton}>
            <Text style={styles.menuButtonText}>{'\u2022\u2022\u2022'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleEndSession} style={styles.endButton}>
            <Text style={styles.endButtonText}>End Session</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
      >
        {/* Main Content Area */}
        <View style={[styles.mainContent, isWideScreen && styles.mainContentWide]}>
          {/* Chess Board */}
          <View style={[styles.boardContainer, isWideScreen && { maxWidth: (maxBoardSize || width * 0.45) + 20 }]}>
            <ChessWorkspace
              fen={currentFen}
              onMove={isBlindfold ? blind.tryMove : handleMove}
              blindfold={isBlindfold ? { peeking: blind.peeking } : undefined}
              disabled={isAnimating || session.awaitingRating}
              screenKey="training"
              showSettingsGear={false}
              orientationOverride={session.color}
              hintArrow={isBlindfold ? undefined : learnArrowUci ?? hintArrowUci}
              hintArrowColor={learnArrowUci ? 'rgba(156, 39, 176, 0.7)' : undefined}
              verticalOffset={HEADER_HEIGHT}
              maxBoardSize={maxBoardSize}
            />
            <LineCompleteFlash active={session.awaitingRating && !inAlternatives} />
          </View>

          {/* Variation Selector */}
          {isWideScreen && (
            <View style={{ flex: 1, maxHeight: maxBoardSize || undefined }}>
              {blindfoldPanel}
              {showsLines &&
              <VariationSelector
                lines={session.lines}
                currentLineIndex={session.currentLineIndex}
                onSelectLine={handleSelectLine}
                onLongPressLine={handleLongPressLine}
                lineProgress={session.lineProgress}
                currentAnswered={session.awaitingRating ? Infinity : session.currentMoveIndex}
                showAll={guidance === 'learn'}
                holdbackCount={session.holdbackLines.length}
                onLoadMore={handleLoadMore}
              />}
            </View>
          )}
        </View>

        {!isWideScreen && blindfoldPanel}

        {/* Comment Boxes (learn and semi-learn) */}
        {showsComments && (opponentComment || currentComment) && (
          <View>
            {opponentComment && (
              <ScrollView
                style={[styles.commentBox, styles.commentBoxOpponent]}
                contentContainerStyle={{ paddingBottom: 10 }}
                nestedScrollEnabled
              >
                {(opponentComment && currentComment) && (
                  <Text style={styles.commentLabel}>{"Opponent's move:"}</Text>
                )}
                <Text style={styles.commentText}>{opponentComment}</Text>
              </ScrollView>
            )}
            {currentComment && (
              <ScrollView
                style={styles.commentBox}
                contentContainerStyle={{ paddingBottom: 10 }}
                nestedScrollEnabled
              >
                {(opponentComment && currentComment) && (
                  <Text style={styles.commentLabel}>Your move:</Text>
                )}
                <Text style={styles.commentText}>{currentComment}</Text>
              </ScrollView>
            )}
          </View>
        )}

        {/* Feedback — directly below board so it's always visible */}
        {feedback && (
          <View style={[
            styles.feedbackContainer,
            feedback === 'incorrect' && styles.feedbackIncorrect,
            feedback === 'alternative' && styles.feedbackAlternative,
          ]}>
            <Text style={styles.feedbackText}>
              {feedback === 'correct' ? 'Correct!' : feedback === 'alternative' ? 'Alternative!' : 'Try Again'}
            </Text>
            {(feedback === 'incorrect' || feedback === 'alternative') && expectedMove && (
              <Text style={styles.suggestionText}>
                {feedback === 'alternative' ? 'This line expects:' : 'Correct move:'} {expectedMove}
              </Text>
            )}
          </View>
        )}

        {/* A passed line advances by itself; only Learn and a failed line stop here */}
        {session.awaitingRating && !inAlternatives && (guidance === 'learn' || lineFailed) && (
          <View style={styles.lineEndContainer}>
            <View style={styles.lineEndButtons}>
              <TouchableOpacity
                style={[styles.lineEndButton, styles.lineEndRetry]}
                onPress={lineFailed ? handleRetry : handleRepeatVariation}
              >
                <Text style={styles.lineEndButtonText}>{lineFailed ? 'Retry' : 'Repeat'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.lineEndButton, styles.lineEndNext]}
                onPress={finishLine}
              >
                <Text style={styles.lineEndButtonText}>Next</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.analyseLineButton} onPress={handleAnalyseLine}>
              <Text style={styles.analyseLineText}>Analyse on Board</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Variation Selector (narrow screens) */}
        {!isWideScreen && showsLines && (
          <View style={styles.variationSelectorNarrow}>
            <VariationSelector
              lines={session.lines}
              currentLineIndex={session.currentLineIndex}
              onSelectLine={handleSelectLine}
              onLongPressLine={handleLongPressLine}
              lineProgress={session.lineProgress}
              currentAnswered={session.awaitingRating ? Infinity : session.currentMoveIndex}
              showAll={guidance === 'learn'}
              holdbackCount={session.holdbackLines.length}
                onLoadMore={handleLoadMore}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1e1e1e',
  },
  loadingText: {
    color: '#fff',
    fontSize: 18,
    textAlign: 'center',
    marginTop: 100,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#2a2a2a',
    borderBottomWidth: 1,
    borderBottomColor: '#444',
  },
  // The counts grow with the repertoire — three digits a side, plus "120 on hold" — while
  // the buttons are a fixed width. Without a shrinking left half the row simply overflowed
  // and pushed End Session off the screen.
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    minWidth: 0,
  },
  headerProgress: {
    flexShrink: 1,
    minWidth: 0,
  },
  modeBadge: {
    backgroundColor: '#f57c00',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  modeBadgeLearn: {
    backgroundColor: '#1976d2',
  },
  modeBadgeBlind: {
    backgroundColor: '#5e35b1',
  },
  modeBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  progressText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  subProgressText: {
    color: '#bbb',
    fontSize: 12,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  menuButton: {
    backgroundColor: '#455a64',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  menuButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  modeBadgeAlt: {
    backgroundColor: '#455a64',
  },
  endButton: {
    backgroundColor: '#d32f2f',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  endButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 20,
  },
  mainContent: {
    paddingTop: 8,
  },
  mainContentWide: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 12,
  },
  boardContainer: {
    alignItems: 'center',
  },
  blindfoldPanel: {
    marginHorizontal: 12,
    marginTop: 8,
  },
  variationSelectorNarrow: {
    marginHorizontal: 12,
    marginTop: 8,
    height: 300,
  },
  commentBox: {
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#3a3a3a',
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    borderRadius: 4,
    maxHeight: 120,
  },
  commentText: {
    color: '#e0e0e0',
    fontSize: 13,
    lineHeight: 18,
  },
  commentBoxOpponent: {
    borderLeftColor: '#FFA726',
    marginBottom: 4,
  },
  commentLabel: {
    color: '#aaa',
    fontSize: 11,
    marginBottom: 4,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  feedbackContainer: {
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#2e7d32',
    borderRadius: 4,
    alignItems: 'center',
  },
  feedbackIncorrect: {
    backgroundColor: '#c62828',
  },
  feedbackAlternative: {
    backgroundColor: '#e65100',
  },
  feedbackText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  suggestionText: {
    color: '#fff',
    fontSize: 13,
    marginTop: 4,
    opacity: 0.9,
  },
  lineEndContainer: {
    marginHorizontal: 12,
    marginTop: 8,
    padding: 12,
    backgroundColor: '#2a2a2a',
    borderRadius: 6,
  },
  lineEndButtons: {
    flexDirection: 'row',
    gap: 6,
  },
  lineEndButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 4,
    alignItems: 'center',
  },
  lineEndRetry: {
    backgroundColor: '#c62828',
  },
  lineEndNext: {
    flex: 2,
    backgroundColor: '#388e3c',
  },
  lineEndButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  analyseLineButton: {
    marginTop: 8,
    alignItems: 'center',
    paddingVertical: 6,
  },
  analyseLineText: {
    color: colors.accent,
    fontSize: 12,
  },
});
