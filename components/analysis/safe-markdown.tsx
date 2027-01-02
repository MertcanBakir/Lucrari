import React from 'react';
import { Text } from '@/components/ui/app-text';
import { useWindowDimensions, Linking, ScrollView, StyleSheet, View } from 'react-native';

import { Colors } from '@/constants/theme';
import { useAppTheme } from '@/context/theme-context';
import { isSafeMarkdownUrl, tokenizeMarkdown } from '@/utils/safe-markdown';

export { sanitizeMarkdownSource, tokenizeMarkdown } from '@/utils/safe-markdown';

function InlineMarkdown({ text, color, linkColor }: { text: string; color: string; linkColor: string }) {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^\s)]+\))/g;
  const parts = text.split(pattern).filter(Boolean);

  return (
    <Text style={{ color }}>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <Text key={index} style={styles.bold}>{part.slice(2, -2)}</Text>;
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return <Text key={index} style={styles.inlineCode}>{part.slice(1, -1)}</Text>;
        }
        const link = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(part);
        if (link && isSafeMarkdownUrl(link[2])) {
          return (
            <Text
              key={index}
              accessibilityRole="link"
              onPress={() => Linking.openURL(link[2]).catch(() => {})}
              style={[styles.link, { color: linkColor }]}
            >
              {link[1]}
            </Text>
          );
        }
        return part;
      })}
    </Text>
  );
}

export function SafeMarkdown({ source }: { source: string }) {
  const { colorScheme } = useAppTheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const { fontScale } = useWindowDimensions();
  const blocks = React.useMemo(() => tokenizeMarkdown(source), [source]);

  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        if (block.type === 'divider') {
          return <View key={index} style={[styles.divider, { backgroundColor: theme.borderSubtle }]} />;
        }
        if (block.type === 'table') {
          const columns = block.headers.map((header, column) => {
            let length = header.length;
            let numeric = false;
            let mixed = false;
            for (const row of block.rows) {
              const value = row[column].replace(/\*\*/g, '').trim();
              length = Math.max(length, value.length);
              if (!value || /^[—–-]$/.test(value)) continue;
              if (/^[+−–(₺$€£%\s-]*\d[\d.,\s]*(?:[KMBT]|USD|EUR|TRY|TL|x)?[%₺$€£)]*$/i.test(value)) numeric = true;
              else mixed = true;
            }
            return {
              width: Math.min(224, Math.max(84, length * 8 + 24)) * Math.max(1, fontScale),
              textAlign: numeric && !mixed ? 'right' as const : block.alignments[column],
            };
          });
          return (
            <ScrollView key={index} horizontal accessibilityLabel="Tablo, yatay kaydırılabilir" style={[styles.table, { borderColor: theme.borderSubtle }]}>
              <View>
                {[block.headers, ...block.rows].map((row, rowIndex) => (
                  <View key={rowIndex} style={[styles.tableRow, { borderColor: theme.borderSubtle }, { backgroundColor: rowIndex === 0 ? theme.tintMuted : rowIndex % 2 ? theme.surface : theme.backgroundSecondary }]}>
                    {row.map((cell, cellIndex) => (
                      <Text key={cellIndex} style={[styles.tableCell, columns[cellIndex], { color: theme.text }, rowIndex === 0 && styles.bold]}>
                        <InlineMarkdown text={cell} color={theme.text} linkColor={theme.tint} />
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
        }
        if (block.type === 'heading') {
          return (
            <Text
              key={index}
              accessibilityRole="header"
              style={[
                styles.heading,
                index > 0 && styles.headingSpace,
                { color: theme.text, fontSize: Math.max(16, 23 - block.level * 1.5) },
              ]}
            >
              <InlineMarkdown text={block.text} color={theme.text} linkColor={theme.tint} />
            </Text>
          );
        }
        if (block.type === 'bullet' || block.type === 'numbered') {
          return (
            <View key={index} style={styles.listRow}>
              <Text style={[styles.marker, { color: theme.tint }]}>
                {block.type === 'bullet' ? '•' : `${block.number}.`}
              </Text>
              <Text style={styles.listContent}>
                <InlineMarkdown text={block.text} color={theme.text} linkColor={theme.tint} />
              </Text>
            </View>
          );
        }
        if (block.type === 'quote') {
          return (
            <View key={index} style={[styles.quote, { borderLeftColor: theme.tintBorder }]}>
              <Text style={styles.body}>
                <InlineMarkdown text={block.text} color={theme.textSecondary} linkColor={theme.tint} />
              </Text>
            </View>
          );
        }
        if (block.type === 'code') {
          return (
            <View key={index} style={[styles.code, { backgroundColor: theme.backgroundSecondary }]}>
              <Text selectable style={[styles.codeText, { color: theme.text }]}>{block.text}</Text>
            </View>
          );
        }
        return (
          <Text key={index} style={styles.body}>
            <InlineMarkdown text={block.text} color={theme.text} linkColor={theme.tint} />
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  heading: { fontWeight: '800', lineHeight: 29 },
  headingSpace: { marginTop: 10 },
  body: { fontSize: 15, lineHeight: 25 },
  bold: { fontWeight: '800' },
  inlineCode: { fontFamily: 'monospace', fontSize: 14 },
  link: { textDecorationLine: 'underline', fontWeight: '600' },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  marker: { width: 22, fontSize: 15, lineHeight: 25, fontWeight: '700', textAlign: 'right' },
  listContent: { flex: 1, fontSize: 15, lineHeight: 25 },
  quote: { borderLeftWidth: 3, paddingLeft: 12 },
  code: { borderRadius: 10, padding: 12 },
  codeText: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  table: { borderWidth: 1, borderRadius: 10 },
  tableRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tableCell: { padding: 12, fontSize: 14, lineHeight: 22, fontVariant: ['tabular-nums'] },
});
