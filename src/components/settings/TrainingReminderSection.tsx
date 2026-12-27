import React from 'react';
import { Alert, PermissionsAndroid, Platform, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useStore } from '@store';
import { pickReminderTime, remindersAvailable } from '@services/reminders/trainingReminder';
import { colors } from '@/theme';

async function mayNotify(): Promise<boolean> {
  if (Number(Platform.Version) < 33) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/** Takes effect as it is changed, unlike the settings behind the Save button. */
export function TrainingReminderSection() {
  const reminder = useStore(s => s.trainingReminder);
  const save = useStore(s => s.saveTrainingReminder);
  if (!remindersAvailable) return null;

  const toggle = async (enabled: boolean) => {
    if (enabled && !(await mayNotify())) {
      Alert.alert('Notifications are off', 'Allow notifications for Bookline in Android settings, then turn this on again.');
      return;
    }
    await save({ ...reminder, enabled });
  };

  const changeTime = async () => {
    const picked = await pickReminderTime(reminder);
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
          trackColor={{ false: '#444', true: colors.accent }}
          thumbColor={reminder.enabled ? '#fff' : '#bbb'}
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

const styles = StyleSheet.create({
  section: { marginBottom: 16 },
  title: { fontSize: 16, fontWeight: '700', color: '#fff', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  label: { flex: 1, marginRight: 10 },
  labelText: { fontSize: 14, fontWeight: '600', color: '#fff' },
  hint: { fontSize: 11, color: '#999', marginTop: 4 },
  timeRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 12, borderRadius: 6, backgroundColor: '#2a2a2a',
  },
  time: { fontSize: 20, fontWeight: '600', color: colors.accent, fontVariant: ['tabular-nums'] },
});
