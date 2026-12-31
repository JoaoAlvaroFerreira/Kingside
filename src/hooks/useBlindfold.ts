import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Chess } from 'chess.js';
import { matchSpokenMove, spokenMove } from '@services/speech/spokenMove';
import { listen, mayListen, speak, stopListening, stopSpeaking, voiceAvailable } from '@services/speech/voice';
import { useStore } from '@store';

type Move = (from: string, to: string, promotion?: string) => void;

/** Between two rounds of listening, so a recognizer that keeps failing cannot spin. */
const LISTEN_AGAIN_MS = 300;

/** A busy recognizer or a lost connection passes; this many failures in a row do not. */
const MAX_FAILURES = 3;

/** Speech, the microphone and peeking for a board with hidden pieces. */
export function useBlindfold(
  fen: string, onMove: Move, { active, canMove }: { active: boolean; canMove: boolean }
) {
  const [peeking, setPeeking] = useState(false);
  /** Stays on from move to move until it is switched off. */
  const [micOn, setMicOn] = useState(false);
  const [appShown, setAppShown] = useState(true);
  const listening = micOn && canMove && appShown;
  const [note, setNote] = useState<string | null>(null);
  /** Moves the microphone could not decide between, for the user to pick from. */
  const [choices, setChoices] = useState<string[]>([]);
  const latest = useRef({ fen, onMove });
  latest.current = { fen, onMove };
  /** Settles when the last thing said is over: the microphone would hear it. */
  const speaking = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    setNote(null);
    setChoices([]);
  }, [fen]);

  useEffect(() => {
    if (!active) setMicOn(false);
  }, [active]);

  // A dialog of Android's counts as leaving too, so the microphone waits rather than going off
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setAppShown(state === 'active'));
    return () => subscription.remove();
  }, []);

  useFocusEffect(useCallback(() => () => {
    stopSpeaking();
    setMicOn(false);
    setPeeking(false);
  }, []));

  const say = useCallback((speech: string) => {
    const { blindfold, voice } = useStore.getState();
    if (!speech || !blindfold.speakMoves || !voiceAvailable) return;
    speaking.current = speak(speech, voice).catch(error => console.warn('Could not speak:', error));
  }, []);

  /** An impossible move is only reported: without the pieces it is a slip, not an answer. */
  const tryMove = useCallback<Move>((from, to, promotion) => {
    setChoices([]);
    try {
      new Chess(latest.current.fen).move({ from, to, promotion });
    } catch {
      setNote(`${from} to ${to} is not possible here`);
      say('Not possible');
      return;
    }
    setNote(null);
    latest.current.onMove(from, to, promotion);
  }, [say]);

  const playSan = useCallback((san: string) => {
    const { from, to, promotion } = new Chess(latest.current.fen).move(san);
    tryMove(from, to, promotion);
  }, [tryMove]);

  const toggleMic = async () => {
    if (micOn) { setMicOn(false); return; }
    if (!(await mayListen())) {
      Alert.alert('Microphone is off', 'Allow the microphone for Chessfolio in Android settings to say moves.');
      return;
    }
    setMicOn(true);
  };

  const hear = useCallback((alternatives: string[]) => {
    // Silence is normal with the microphone left on
    if (alternatives.length === 0) return;
    const { moves, guessed } = matchSpokenMove(alternatives, new Chess(latest.current.fen).moves());
    if (moves.length === 1 && !guessed) {
      playSan(moves[0]);
      return;
    }
    setChoices(moves);
    setNote(moves.length > 0 ? 'Did you mean' : `Heard “${alternatives[0]}”, which is not possible here`);
  }, [playSan]);

  useEffect(() => {
    if (!listening) return;
    let on = true;
    let failures = 0;
    const listenOn = async () => {
      while (on) {
        const said = speaking.current;
        await said;
        if (!on) return;
        // Something else was said meanwhile
        if (said !== speaking.current) continue;
        try {
          const { alternatives } = await listen(new Chess(fen).moves().map(spokenMove));
          if (!on) return;
          failures = 0;
          // The app spoke over the microphone, so this may be its own voice
          if (said === speaking.current) hear(alternatives);
        } catch (error) {
          if (++failures === MAX_FAILURES) throw error;
        }
        await new Promise(resolve => setTimeout(resolve, LISTEN_AGAIN_MS));
      }
    };
    listenOn().catch((error: any) => {
      if (!on) return;
      setMicOn(false);
      Alert.alert('Could not listen', error?.message ?? 'Speech recognition failed.');
    });
    return () => {
      on = false;
      stopListening();
    };
  }, [listening, fen, hear]);

  return { peeking, setPeeking, micOn, listening, toggleMic, note, choices, playSan, tryMove, say };
}

export type Blindfold = ReturnType<typeof useBlindfold>;
