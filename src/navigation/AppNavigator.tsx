import { BookKind, HeroColor, TrainingConfig } from '@types';
import { createDrawerNavigator, useDrawerStatus } from '@react-navigation/drawer';
import { createStackNavigator } from '@react-navigation/stack';
import { DarkTheme, DefaultTheme, NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { useMemo } from 'react';
import { Alert, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SessionSnapshot } from '@services/training/SessionSnapshot';
import { rankQuickTrainOptions } from '@services/training/quickTrain';

import AnalysisBoardScreen from '@screens/AnalysisBoardScreen';
import RepertoireScreen from '@screens/RepertoireScreen';
import GameListScreen from '@screens/GameListScreen';
import ImportPGNScreen from '@screens/ImportPGNScreen';
import BuildBookScreen from '@screens/BuildBookScreen';
import PrepareAgainstScreen from '@screens/PrepareAgainstScreen';
import { useEntitlement } from '@hooks/useEntitlement';
import { ProLabel } from '@components/tiers/ProLock';
import RepertoireStudyScreen from '@screens/RepertoireStudyScreen';
import TrainingDashboardScreen from '@screens/training/TrainingDashboardScreen';
import TrainingSessionScreen from '@screens/training/TrainingSessionScreen';
import ListenScreen from '@screens/training/ListenScreen';
import QuickTrainScreen from '@screens/training/QuickTrainScreen';
import GameReviewDashboardScreen from '@screens/gameReview/GameReviewDashboardScreen';
import GameReviewScreen from '@screens/gameReview/GameReviewScreen';
import OpponentSummaryScreen from '@screens/OpponentSummaryScreen';
import SettingsScreen from '@screens/SettingsScreen';
import PaywallScreen from '@screens/PaywallScreen';
import PlayScreen, { PlayParams } from '@screens/play/PlayScreen';
import { canUse, Feature } from '@services/tiers/tiers';
import { useStore } from '@store';
import DrawerContent from '@components/navigation/DrawerContent';
import { withScreenIntro } from '@components/intro/ScreenIntro';
import { createStyles, useColors, useIsDark } from '@/theme';

export type RootStackParamList = {
  Main: undefined;
  Analysis: { opponentBookId?: string; opponentName?: string; opponentColor?: HeroColor } | undefined;
  Repertoire: undefined;
  /** `fromFen` preselects "drill from this position", handed over from the Analysis Board. */
  Training: { fromFen?: string } | undefined;
  QuickTrain: undefined;
  Play: undefined;
  PlayFrom: PlayParams;
  Games: undefined;
  GameReviewDashboard: undefined;
  Settings: undefined;
  Paywall: { feature?: Feature } | undefined;
  Home?: undefined;
  ImportPGN: { target: 'repertoire' | 'my-games' | 'master-games' };
  BuildBook: { refreshBookId?: string; kind?: BookKind; resume?: boolean } | undefined;
  OpponentSummary: { bookId: string; name: string };
  RepertoireStudy: { repertoireId: string; chapterId: string; atFen?: string };
  TrainingSession: TrainingConfig & { resume?: boolean };
  Listen: TrainingConfig;
  GameReview: { gameId: string };
  LineAnalysis: { line: { moves: string[]; startFen?: string } };
  RepertoireLibrary?: undefined;
  Library?: undefined;
  RepertoireViewer?: { repertoireId: string };
  Viewer?: { repertoireId?: string };
  ReviewSession?: { repertoireId: string };
};

const Drawer = createDrawerNavigator();
const Stack = createStackNavigator<RootStackParamList>();

const AnalysisTab = withScreenIntro(AnalysisBoardScreen, 'Analysis');
const RepertoireTab = withScreenIntro(RepertoireScreen, 'Repertoire');
const TrainingTab = withScreenIntro(TrainingDashboardScreen, 'Training');

function QuickTrainLabel({ color }: { color: string }) {
  const styles = useStyles();
  const repertoires = useStore(s => s.repertoires);
  const lineStats = useStore(s => s.lineStats);
  // Lines come due as time passes, so opening the menu counts again
  const drawerStatus = useDrawerStatus();
  const due = useMemo(
    () => rankQuickTrainOptions(repertoires, lineStats, new Date())
      .reduce((total, option) => total + option.due, 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [repertoires, lineStats, drawerStatus]
  );
  return (
    <View style={styles.quickTrainLabel}>
      <Text style={[styles.drawerLabel, { color }]}>Quick Train</Text>
      {due > 0 && (
        <Text style={styles.dueCount} accessibilityLabel={`${due} due`}>{due}</Text>
      )}
    </View>
  );
}

function PrepareAgainstLabel({ color }: { color: string }) {
  const colors = useColors();
  const { can } = useEntitlement();
  return (
    <ProLabel
      feature="prepareAgainst"
      style={{ color: can('prepareAgainst') ? color : colors.textMuted, fontSize: 16, fontWeight: '500' }}
    >
      Prepare Against
    </ProLabel>
  );
}

const PrepareAgainstTab = withScreenIntro(PrepareAgainstScreen, 'PrepareAgainst');
const PlayTab = withScreenIntro(PlayScreen, 'Play');
const GamesTab = withScreenIntro(GameListScreen, 'Games');
const ReviewTab = withScreenIntro(GameReviewDashboardScreen, 'GameReviewDashboard');

function DrawerNavigator() {
  const colors = useColors();
  return (
    <Drawer.Navigator
      initialRouteName="Analysis"
      drawerContent={(props) => <DrawerContent {...props} />}
      screenOptions={{
        headerShown: true,
        drawerType: 'front',
        drawerStyle: { backgroundColor: colors.background, width: 280 },
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        drawerActiveTintColor: colors.accentText,
        drawerInactiveTintColor: colors.text,
        drawerLabelStyle: { fontSize: 16 },
      }}
    >
      <Drawer.Screen
        name="Analysis"
        component={AnalysisTab}
        options={{ title: 'Analysis Board' }}
      />
      <Drawer.Screen
        name="QuickTrain"
        component={QuickTrainScreen}
        options={{
          title: 'Quick Train',
          drawerLabel: ({ color }) => <QuickTrainLabel color={color} />,
        }}
      />
      <Drawer.Screen
        name="Repertoire"
        component={RepertoireTab}
        options={{ title: 'Repertoire' }}
      />
      <Drawer.Screen
        name="Training"
        component={TrainingTab}
        options={{ title: 'Training' }}
      />
      <Drawer.Screen
        name="PrepareAgainst"
        component={PrepareAgainstTab}
        options={{
          title: 'Prepare Against',
          drawerLabel: ({ color }) => <PrepareAgainstLabel color={color} />,
        }}
        listeners={({ navigation }) => ({
          drawerItemPress: event => {
            if (canUse('prepareAgainst', useStore.getState().tier)) return;
            event.preventDefault();
            navigation.closeDrawer();
            navigation.navigate('Paywall', { feature: 'prepareAgainst' });
          },
        })}
      />
      <Drawer.Screen
        name="Play"
        component={PlayTab}
        options={{ title: 'Play Computer' }}
      />
      <Drawer.Screen
        name="Games"
        component={GamesTab}
        options={{ title: 'Game List' }}
      />
      <Drawer.Screen
        name="GameReviewDashboard"
        component={ReviewTab}
        options={{ title: 'Game Review' }}
      />
      <Drawer.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'Settings' }}
      />
    </Drawer.Navigator>
  );
}

const navigationRef = createNavigationContainerRef<any>();

/** Standby can kill the process mid-drill; if a snapshot survived, offer to pick it up. */
async function offerToResumeSession() {
  const saved = await SessionSnapshot.load();
  if (!saved) return;
  Alert.alert(
    'Resume training?',
    `You were ${saved.linesCompleted} of ${saved.totalLineCount} lines into a session.`,
    [
      { text: 'Discard', style: 'destructive', onPress: () => void SessionSnapshot.clear() },
      {
        text: 'Resume',
        onPress: () => navigationRef.navigate('TrainingSession', {
          repertoireId: saved.repertoireId,
          selection: { kind: 'all' },
          order: saved.order,
          guidance: saved.guidance,
          resume: true,
        }),
      },
    ]
  );
}

export default function AppNavigator() {
  const styles = useStyles();
  const colors = useColors();
  const isDark = useIsDark();
  // What shows between screens while one slides over another
  const theme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: colors.background, card: colors.surface, text: colors.text, border: colors.border } };
  }, [isDark, colors]);

  return (
    // Android draws edge-to-edge. Headers already clear the status bar, so only the other
    // edges are inset here; screens without a header add the top one themselves.
    <SafeAreaView style={styles.root} edges={['bottom', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <NavigationContainer ref={navigationRef} theme={theme} onReady={offerToResumeSession}>
        <Stack.Navigator screenOptions={{
          headerShown: false,
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
        }}>
          <Stack.Screen name="Main" component={DrawerNavigator} />
          <Stack.Screen
            name="ImportPGN"
            component={ImportPGNScreen}
            options={{
              headerShown: true,
              presentation: 'modal',
              title: 'Import',
            }}
          />
          <Stack.Screen
            name="Paywall"
            component={PaywallScreen}
            options={{
              headerShown: true,
              presentation: 'modal',
              title: 'Chessfolio Pro',
            }}
          />
          <Stack.Screen
            name="BuildBook"
            component={BuildBookScreen}
            options={{
              headerShown: true,
              title: 'Build Book',
            }}
          />
          <Stack.Screen
            name="OpponentSummary"
            component={OpponentSummaryScreen}
            options={{
              headerShown: true,
              title: 'Opponent Summary',
            }}
          />
          <Stack.Screen
            name="RepertoireStudy"
            component={RepertoireStudyScreen}
            options={{
              headerShown: true,
              title: 'Study Repertoire',
            }}
          />
          <Stack.Screen
            name="TrainingSession"
            component={TrainingSessionScreen}
            options={{
              headerShown: false,
              presentation: 'modal',
            }}
          />
          <Stack.Screen
            name="Listen"
            component={ListenScreen}
            options={{
              headerShown: true,
              title: 'Listen',
            }}
          />
          <Stack.Screen
            name="PlayFrom"
            component={PlayScreen}
            options={{
              headerShown: true,
              title: 'Play From Here',
            }}
          />
          <Stack.Screen
            name="LineAnalysis"
            component={AnalysisBoardScreen}
            options={{
              headerShown: true,
              title: 'Analyse Line',
            }}
          />
          <Stack.Screen
            name="GameReview"
            component={GameReviewScreen}
            options={{
              headerShown: false,
              presentation: 'modal',
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaView>
  );
}

const useStyles = createStyles(colors => ({
  root: { flex: 1, backgroundColor: colors.background },
  quickTrainLabel: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  drawerLabel: { fontSize: 16, fontWeight: '500' },
  dueCount: {
    color: colors.onAccent,
    backgroundColor: colors.accent,
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
}));
