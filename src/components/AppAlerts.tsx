import React from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { answerAlert, dismissingButton, useAlerts } from '@utils/appAlert';
import { createStyles } from '@/theme';

/** Draws whatever `Alert.alert` was asked to show. Mounted once, at the root. */
export function AppAlerts() {
  const styles = useStyles();
  const alert = useAlerts(s => s.alerts[0]);
  if (!alert) return null;

  const cancel = alert.buttons.filter(b => b.style === 'cancel');
  const actions = alert.buttons.filter(b => b.style !== 'cancel');
  const stacked = alert.buttons.length > 2;

  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={() => {
        const button = dismissingButton(alert);
        if (button) answerAlert(button);
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityRole="alert">
          <Text style={styles.title}>{alert.title}</Text>
          {!!alert.message && (
            <ScrollView style={styles.body}>
              <Text style={styles.message}>{alert.message}</Text>
            </ScrollView>
          )}
          <View style={[styles.buttons, stacked && styles.stacked]}>
            {(stacked ? [...actions, ...cancel] : [...cancel, ...actions]).map(button => (
              <TouchableOpacity
                key={button.text}
                accessibilityRole="button"
                style={[
                  styles.button,
                  !stacked && styles.sideBySide,
                  button.style === 'cancel' && styles.cancel,
                  button.style === 'destructive' && styles.destructive,
                ]}
                onPress={() => answerAlert(button)}
              >
                <Text
                  style={[
                    styles.buttonText,
                    button.style === 'cancel' && styles.cancelText,
                    button.style === 'destructive' && styles.destructiveText,
                  ]}
                >
                  {button.text}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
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
    maxWidth: 400,
    maxHeight: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 20,
  },
  title: { color: colors.text, fontSize: 19, fontWeight: '700' },
  body: { flexGrow: 0, flexShrink: 1, marginTop: 10 },
  message: { color: colors.textSecondary, fontSize: 15, lineHeight: 21 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 20 },
  stacked: { flexDirection: 'column' },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideBySide: { flex: 1 },
  cancel: { backgroundColor: colors.control },
  destructive: { backgroundColor: colors.danger },
  buttonText: { color: colors.onAccent, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  cancelText: { color: colors.text },
  destructiveText: { color: colors.onFill },
}));
