import React from 'react';
import { Alert, PermissionsAndroid, Platform, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useStore } from '@store';
import { remindersAvailable } from '@services/reminders/trainingReminder';

const MINUTES_IN_DAY = 24 * 60;
const STEPS = [
  { label: '−1h', minutes: -60 },
  { label: '−15m', minutes: -15 },
  { label: '+15m', minutes: 15 },
  { label: '+1h', minutes: 60 },
];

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
      Alert.alert('Notifications are off', 'Allow notifications for Kingside in Android settings, then turn this on again.');
      return;
    }
    await save({ ...reminder, enabled });
  };

  const shift = (minutes: number) => {
    const total = (reminder.hour * 60 + reminder.minute + minutes + MINUTES_IN_DAY) % MINUTES_IN_DAY;
    void save({ ...reminder, hour: Math.floor(total / 60), minute: total % 60 });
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
          trackColor={{ false: '#444', true: '#4a9eff' }}
          thumbColor={reminder.enabled ? '#fff' : '#bbb'}
        />
      </View>
      {reminder.enabled && (
        <>
          <Text style={styles.time}>{time}</Text>
          <View style={styles.steps}>
            {STEPS.map(step => (
              <TouchableOpacity key={step.label} style={styles.step} onPress={() => shift(step.minutes)}>
                <Text style={styles.stepText}>{step.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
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
  time: { fontSize: 32, fontWeight: '600', color: '#fff', textAlign: 'center', fontVariant: ['tabular-nums'] },
  steps: { flexDirection: 'row', gap: 8, marginTop: 8 },
  step: { flex: 1, paddingVertical: 10, borderRadius: 6, backgroundColor: '#2a2a2a', alignItems: 'center' },
  stepText: { color: '#4a9eff', fontSize: 13, fontWeight: '600' },
});
