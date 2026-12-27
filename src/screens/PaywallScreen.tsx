/**
 * What Pro adds, opened from whatever Free user just tapped. There is nothing to buy yet:
 * Play Billing is the next step in AUTH_DESIGN.md.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feature, PRO_FEATURES } from '@services/tiers/tiers';
import { colors } from '@/theme';

interface Props {
  navigation: any;
  route: { params?: { feature?: Feature } };
}

export default function PaywallScreen({ navigation, route }: Props) {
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212' },
  content: { padding: 20, paddingBottom: 48 },
  asked: { color: '#fff', fontSize: 17, fontWeight: '600', marginBottom: 16 },
  feature: {
    backgroundColor: '#1c1c1e', borderRadius: 8, padding: 14, marginBottom: 8,
    borderLeftWidth: 3, borderLeftColor: '#1c1c1e',
  },
  featureAsked: { borderLeftColor: colors.accent },
  featureTitle: { color: '#e0e0e0', fontSize: 15, fontWeight: '600', marginBottom: 2 },
  featureText: { color: '#888', fontSize: 13, lineHeight: 19 },
  note: { color: '#888', fontSize: 13, textAlign: 'center', marginTop: 12 },
  button: {
    backgroundColor: '#2c2c2e', borderRadius: 8, paddingVertical: 14,
    alignItems: 'center', marginTop: 12,
  },
  buttonText: { color: colors.accent, fontSize: 16, fontWeight: '600' },
});
