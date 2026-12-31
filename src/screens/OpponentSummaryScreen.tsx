/** An opponent's main openings on one page: as White, and as Black against each first move. */

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { BookService } from '@services/books/BookService';
import { OpeningSection, OpeningSummary } from '@services/books/openingSummary';
import { createStyles, useColors } from '@/theme';

const ROWS_SHOWN = 5;
const CODES_SHOWN = 3;
const FIRST_MOVES_SHOWN = 4;

const percent = (share: number) => `${Math.round(share * 100)}%`;
const gameCount = (games: number) => `${games.toLocaleString()} game${games === 1 ? '' : 's'}`;

interface Props {
  route: { params: { bookId: string; name: string } };
}

export default function OpponentSummaryScreen({ route }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { bookId, name } = route.params;
  const [summary, setSummary] = useState<OpeningSummary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    BookService.getOpeningSummary(bookId).then(setSummary).catch(() => setFailed(true));
  }, [bookId]);

  if (failed) return <Message text="These games could not be read. Try Rebuild on the opponent's card." />;
  if (!summary) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={colors.accentText} /></View>;
  }

  const { white, firstMoves, blackVsE4, blackVsD4, blackVsOther } = summary;
  if (white.games + blackVsE4.games + blackVsD4.games + blackVsOther.games === 0) {
    return <Message text={`None of the stored games were played by ${name}.`} />;
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{name}</Text>
      <Text style={styles.note}>
        How often they play each opening, and the share of the points they score with it.
      </Text>
      <Section
        title="As White"
        section={white}
        lead={firstMoves.slice(0, FIRST_MOVES_SHOWN)
          .map(first => `1.${first.move} ${percent(first.games / white.games)}`).join('   ')}
      />
      <Section title="As Black against 1.e4" section={blackVsE4} />
      <Section title="As Black against 1.d4" section={blackVsD4} />
      <Section title="As Black against other first moves" section={blackVsOther} />
    </ScrollView>
  );
}

function Message({ text }: { text: string }) {
  const styles = useStyles();
  return <View style={styles.centered}><Text style={styles.note}>{text}</Text></View>;
}

function Section({ title, section, lead }: { title: string; section: OpeningSection; lead?: string }) {
  const styles = useStyles();
  const [showAll, setShowAll] = useState(false);
  if (section.games === 0) return null;
  const hidden = section.openings.length - ROWS_SHOWN;

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.sub}>
        {gameCount(section.games)}{section.score !== null && ` · scores ${percent(section.score)}`}
      </Text>
      {!!lead && <Text style={styles.lead}>{lead}</Text>}
      {(showAll ? section.openings : section.openings.slice(0, ROWS_SHOWN)).map(opening => (
        <View key={opening.name} style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.name}>{opening.name}</Text>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${(opening.games / section.games) * 100}%` }]} />
            </View>
            <Text style={styles.sub}>
              {[
                opening.codes.slice(0, CODES_SHOWN).join(', '),
                gameCount(opening.games),
                opening.score !== null && `scores ${percent(opening.score)}`,
              ].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Text style={styles.share}>{percent(opening.games / section.games)}</Text>
        </View>
      ))}
      {hidden > 0 && !showAll && (
        <TouchableOpacity style={styles.more} onPress={() => setShowAll(true)}>
          <Text style={styles.moreText}>Show {hidden} more</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 32 },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  note: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: 16 },
  heading: { color: colors.text, fontSize: 17, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  lead: { color: colors.text, fontSize: 14, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 12 },
  rowText: { flex: 1 },
  name: { color: colors.text, fontSize: 15 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceRaised, marginTop: 6, marginBottom: 4 },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  share: { color: colors.text, fontSize: 17, fontWeight: '600', width: 52, textAlign: 'right' },
  more: { paddingTop: 14 },
  moreText: { color: colors.accentText, fontSize: 14, fontWeight: '600' },
}));
