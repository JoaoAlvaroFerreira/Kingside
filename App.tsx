import { useEffect, useState } from 'react';
import { View, ActivityIndicator, Text, TouchableOpacity, StyleSheet, Alert, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '@utils/appAlert';
import AppNavigator from '@navigation/AppNavigator';
import { useStore } from '@store';
import { StockfishProvider } from '@services/engine/StockfishContext';
import { ErrorBoundary } from '@components/ErrorBoundary';
import { startReminderSync } from '@services/reminders/trainingReminder';
import { AppAlerts } from '@components/AppAlerts';
import { Logo } from '@components/Logo';
import { Wordmark } from '@components/Wordmark';
import { palettes } from '@/theme';

const SLOW_LOAD_MS = 5000;

function SlowLoadHint() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => clearTimeout(timer);
  }, []);

  return slow && (
    <Text style={loadingStyles.hint}>
      Loading takes longer the more repertoires you have, and the larger they are.
    </Text>
  );
}

function AppContent() {
  const initialize = useStore(state => state.initialize);
  const isLoading = useStore(state => state.isLoading);
  const initStatus = useStore(state => state.initStatus);
  const dbError = useStore(state => state.dbError);
  const resetDatabase = useStore(state => state.resetDatabase);

  useEffect(() => {
    initialize();
  }, [initialize]);

  // Not before the data is in: an empty store would read as nothing due and cancel the alarm
  useEffect(() => {
    if (isLoading || dbError) return;
    return startReminderSync();
  }, [isLoading, dbError]);

  if (isLoading) {
    return (
      <View style={loadingStyles.container}>
        <Logo size={96} />
        <Wordmark height={36} colors={palettes.dark} />
        <ActivityIndicator size="large" color={palettes.dark.accent} />
        <Text style={loadingStyles.statusText}>{initStatus || 'Starting…'}</Text>
        <SlowLoadHint />
      </View>
    );
  }

  if (dbError) {
    const handleReset = () => {
      const msg = 'This will delete all your games, repertoires, and settings. This cannot be undone.';
      if (Platform.OS === 'web') {
        if (window.confirm(`Reset database?\n\n${msg}`)) resetDatabase();
      } else {
        Alert.alert('Reset Database?', msg, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Reset', style: 'destructive', onPress: resetDatabase },
        ]);
      }
    };

    return (
      <View style={loadingStyles.container}>
        <Text style={loadingStyles.title}>Database Error</Text>
        <Text style={loadingStyles.errorText}>
          The database could not be opened. This can happen after an app update if a file was left in a bad state.
        </Text>
        <TouchableOpacity style={loadingStyles.resetButton} onPress={handleReset}>
          <Text style={loadingStyles.resetButtonText}>Reset Database</Text>
        </TouchableOpacity>
        <Text style={loadingStyles.warningText}>All data will be lost.</Text>
      </View>
    );
  }

  return <AppNavigator />;
}

const loadingStyles = StyleSheet.create({
  container: {
    flex: 1,
    // The splash screen's ink, so the one turns into the other without a step
    backgroundColor: palettes.dark.onAccent,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 32,
  },
  title: {
    color: palettes.dark.text,
    fontSize: 24,
    fontWeight: '600',
  },
  statusText: {
    color: palettes.dark.textMuted,
    fontSize: 13,
  },
  hint: {
    color: palettes.dark.textMuted,
    fontSize: 13,
    textAlign: 'center',
  },
  errorText: {
    color: palettes.dark.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  resetButton: {
    backgroundColor: palettes.dark.danger,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 6,
    marginTop: 8,
  },
  resetButtonText: {
    color: palettes.dark.onFill,
    fontSize: 15,
    fontWeight: '600',
  },
  warningText: {
    color: palettes.dark.textMuted,
    fontSize: 12,
  },
});

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <StockfishProvider>
          <AppContent />
          <AppAlerts />
        </StockfishProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
