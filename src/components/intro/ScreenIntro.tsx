import React from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useStore } from '@store';
import { SCREEN_INTROS, IntroId } from './screenIntros';
import { createStyles } from '@/theme';

function ScreenIntro({ id }: { id: IntroId }) {
  const styles = useStyles();
  const focused = useIsFocused();
  const seen = useStore(s => s.seenIntros.includes(id));
  const markIntroSeen = useStore(s => s.markIntroSeen);
  // Drawer screens stay mounted, so without the focus check one would appear over another
  if (seen || !focused) return null;

  const { title, points } = SCREEN_INTROS[id];
  const dismiss = () => void markIntroSeen(id);

  return (
    <Modal transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView>
            <Text style={styles.title}>{title}</Text>
            {points.map(point => (
              <View key={point} style={styles.point}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.text}>{point}</Text>
              </View>
            ))}
          </ScrollView>
          <TouchableOpacity style={styles.button} onPress={dismiss}>
            <Text style={styles.buttonText}>Got it</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/** Shows the screen's introduction over it until it has been dismissed once. */
export function withScreenIntro<P extends object>(Screen: React.ComponentType<P>, id: IntroId) {
  return function ScreenWithIntro(props: P) {
    return (
      <>
        <Screen {...props} />
        <ScreenIntro id={id} />
      </>
    );
  };
}

const useStyles = createStyles(colors => ({
  backdrop: {
    flex: 1,
    backgroundColor: colors.backdrop,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 20,
  },
  title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12 },
  point: { flexDirection: 'row', marginBottom: 10 },
  bullet: { color: colors.accentText, fontSize: 15, lineHeight: 21, marginRight: 8 },
  text: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonText: { color: colors.onAccent, fontSize: 16, fontWeight: '600' },
}));
