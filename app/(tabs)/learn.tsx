import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LearnContent } from '@/components/LearnContent';
import { useStrings } from '@/i18n';
import { colors } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export default function LearnScreen() {
  const insets = useSafeAreaInsets();
  const s = useStrings();
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{s.learn.title}</Text>
        <Text style={styles.sub}>{s.learn.sub}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <LearnContent />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, gap: 4 },
  title: { fontFamily: fonts.extrabold, fontSize: 24, color: colors.tprim },
  sub: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.tsec },
  body: { paddingHorizontal: 16, paddingBottom: 150 },
});
