import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Chess } from 'chess.js';
import { matchSpokenMove, spokenMove } from '@services/speech/spokenMove';
import { listen, mayListen, speak, stopListening, stopSpeaking, voiceAvailable } from '@services/speech/voice';
import { useStore } from '@store';

type Move = (from: string, to: string, promotion?: string) => void;

/** Speech, the microphone and peeking for a board with hidden pieces. */
export function useBlindfold(fen: string, onMove: Move) {
  const [peeking, setPeeking] = useState(false);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** Moves the microphone could not decide between, for the user to pick from. */
  const [choices, setChoices] = useState<string[]>([]);
  const latest = useRef({ fen, onMove });
  latest.current = { fen, onMove };

  useEffect(() => {
    setNote(null);
    setChoices([]);
  }, [fen]);

  useFocusEffect(useCallback(() => () => {
    stopSpeaking();
    stopListening();
    setPeeking(false);
  }, []));

  const say = useCallback((speech: string) => {
    const { blindfold, voice } = useStore.getState();
    if (!speech || !blindfold.speakMoves || !voiceAvailable) return;
    speak(speech, voice).catch(error => console.warn('Could not speak:', error));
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

  const toggleListening = async () => {
    if (listening) { stopListening(); return; }
    if (!(await mayListen())) {
      Alert.alert('Microphone is off', 'Allow the microphone for Chessfolio in Android settings to say moves.');
      return;
    }
    const askedAt = latest.current.fen;
    const legal = new Chess(askedAt).moves();
    setNote(null);
    setChoices([]);
    setListening(true);
    try {
      const { alternatives } = await listen(legal.map(spokenMove));
      if (latest.current.fen !== askedAt) return;
      const { moves, guessed } = matchSpokenMove(alternatives, legal);
      if (moves.length === 1 && !guessed) {
        playSan(moves[0]);
      } else if (moves.length > 0) {
        setNote('Did you mean');
        setChoices(moves);
      } else {
        setNote(alternatives.length > 0
          ? `Heard “${alternatives[0]}”, which is not possible here`
          : 'Heard nothing. Try again.');
      }
    } catch (error: any) {
      Alert.alert('Could not listen', error?.message ?? 'Speech recognition failed.');
    } finally {
      setListening(false);
    }
  };

  return { peeking, setPeeking, listening, toggleListening, note, choices, playSan, tryMove, say };
}

export type Blindfold = ReturnType<typeof useBlindfold>;
