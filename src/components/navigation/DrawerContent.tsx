import { DrawerContentScrollView, DrawerItemList } from '@react-navigation/drawer';
import { View, Text } from 'react-native';
import Constants from 'expo-constants';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Logo } from '@components/Logo';
import { Wordmark } from '@components/Wordmark';
import { createStyles, useColors } from '@/theme';

// Read from the build rather than a literal, so the drawer cannot drift from
// the APK a tester is actually running. scripts/bump-version.js keeps
// app.json, package.json and build.gradle in step.
const APP_VERSION = Constants.expoConfig?.version ?? 'dev';

export default function DrawerContent(props: any) {
  const styles = useStyles();
  const colors = useColors();
  return (
    // The inset is taken outside the scroll view, so items never scroll under the status bar
    <SafeAreaView style={styles.container} edges={['top']}>
      <DrawerContentScrollView {...props} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Logo size={44} />
          <View style={styles.name}>
            <Wordmark height={26} colors={colors} />
            <Text style={styles.subtitle}>Tournament-level preparation</Text>
          </View>
        </View>
        <DrawerItemList {...props} />
        <View style={styles.footer}>
          <Text style={styles.version}>v{APP_VERSION}</Text>
          <Text style={styles.credit}>Piece and engine credits: Settings › About</Text>
        </View>
      </DrawerContentScrollView>
    </SafeAreaView>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20, borderBottomWidth: 1, borderBottomColor: colors.border },
  name: { flex: 1 },
  subtitle: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  footer: { padding: 20, marginTop: 'auto' },
  version: { color: colors.textMuted, fontSize: 12 },
  credit: { color: colors.textMuted, fontSize: 10, marginTop: 6 },
}));
