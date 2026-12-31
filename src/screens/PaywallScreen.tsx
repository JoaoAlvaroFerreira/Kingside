/**
 * What Pro adds, opened from whatever Free user just tapped. There is nothing to buy yet:
 * Play Billing is the next step in AUTH_DESIGN.md.
 */

import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Feature, PRO_FEATURES } from '@services/tiers/tiers';
import { createStyles } from '@/theme';

interface Props {
  navigation: any;
  route: { params?: { feature?: Feature } };
}

export default function PaywallScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const asked = route.params?.feature;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {asked && <Text style={styles.asked}>{PRO_FEATURES[asked].title} is part of Pro.</Text>}

      {(Object.keys(PRO_FEATURES) as Feature[]).map(feature => (
        <View key={feature} style={[styles.feature, feature === asked && styles.featureAsked]}>
          <Text style={styles.featureTitle}>{PRO_FEATURES[feature].title}</Text>
          <Text style={styles.featureText}>{PRO_FEATURES[feature].description}</Text>
        </View>
      ))}

      <Text style={styles.note}>Pro is not on sale yet.</Text>
      <TouchableOpacity style={styles.button} onPress={() => navigation.goBack()}>
        <Text style={styles.buttonText}>Close</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 48 },
  asked: { color: colors.text, fontSize: 17, fontWeight: '600', marginBottom: 16 },
  feature: {
    backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginBottom: 8,
    borderLeftWidth: 3, borderLeftColor: colors.border,
  },
  featureAsked: { borderLeftColor: colors.accent },
  featureTitle: { color: colors.text, fontSize: 15, fontWeight: '600', marginBottom: 2 },
  featureText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  note: { color: colors.textMuted, fontSize: 13, textAlign: 'center', marginTop: 12 },
  button: {
    backgroundColor: colors.surfaceRaised, borderRadius: 12, paddingVertical: 14,
    alignItems: 'center', marginTop: 12,
  },
  buttonText: { color: colors.accentText, fontSize: 16, fontWeight: '600' },
}));
