import React from 'react';
import { Alert, PermissionsAndroid, Platform, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useStore } from '@store';
import { pickReminderTime, remindersAvailable } from '@services/reminders/trainingReminder';
import { createStyles, useColors, useIsDark } from '@/theme';

async function mayNotify(): Promise<boolean> {
  if (Number(Platform.Version) < 33) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/** Takes effect as it is changed, unlike the settings behind the Save button. */
export function TrainingReminderSection() {
  const styles = useStyles();
  const colors = useColors();
  const dark = useIsDark();
  const reminder = useStore(s => s.trainingReminder);
  const save = useStore(s => s.saveTrainingReminder);
  if (!remindersAvailable) return null;

  const toggle = async (enabled: boolean) => {
    if (enabled && !(await mayNotify())) {
      Alert.alert('Notifications are off', 'Allow notifications for Chessfolio in Android settings, then turn this on again.');
      return;
    }
    await save({ ...reminder, enabled });
  };

  const changeTime = async () => {
    const picked = await pickReminderTime(reminder, dark);
    if (picked) await save({ ...reminder, ...picked });
  };

  const time = `${String(reminder.hour).padStart(2, '0')}:${String(reminder.minute).padStart(2, '0')}`;

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Training Reminder</Text>
      <View style={styles.row}>
        <View style={styles.label}>
          <Text style={styles.labelText}>Daily reminder</Text>
          <Text style={styles.hint}>One notification a day, only when you have lines due.</Text>
        </View>
        <Switch
          value={reminder.enabled}
          onValueChange={toggle}
          trackColor={{ false: colors.control, true: colors.accent }}
          thumbColor={reminder.enabled ? colors.onFill : colors.onFill}
        />
      </View>
      {reminder.enabled && (
        <>
          <TouchableOpacity style={styles.timeRow} onPress={changeTime}>
            <Text style={styles.labelText}>Time</Text>
            <Text style={styles.time}>{time}</Text>
          </TouchableOpacity>
          <Text style={styles.hint}>Android may deliver it up to an hour late to save battery.</Text>
        </>
      )}
    </View>
  );
}

const useStyles = createStyles(colors => ({
  section: { marginBottom: 16 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  label: { flex: 1, marginRight: 10 },
  labelText: { fontSize: 14, fontWeight: '600', color: colors.text },
  hint: { fontSize: 11, color: colors.textSecondary, marginTop: 4 },
  timeRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 12, borderRadius: 10, backgroundColor: colors.surface,
  },
  time: { fontSize: 20, fontWeight: '600', color: colors.accentText, fontVariant: ['tabular-nums'] },
}));
