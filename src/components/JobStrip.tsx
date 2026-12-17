import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { Job } from '@/lib/jobs';
import { jobHeadline } from '@/pipeline/jobText';
import { border, colors, palette, space } from '@/theme/tokens';
import { T } from '@/ui/T';

export function JobStrip({ jobs }: { readonly jobs: readonly Job[] }) {
  if (jobs.length === 0) return null;
  return (
    <View style={styles.wrap}>
      {jobs.map((job) => {
        const needsYou = job.state === 'awaiting_consent' || job.state === 'failed' || job.state === 'rejected_person';
        return (
          <Pressable
            key={job.id}
            onPress={() => router.push({ pathname: '/processing/[id]', params: { id: job.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Scan in progress: ${jobHeadline(job)}`}
            accessibilityHint="Opens the processing screen"
            style={[styles.row, needsYou && styles.rowAttention]}
          >
            <View style={[styles.pip, { backgroundColor: needsYou ? palette.amber : palette.mint }]} />
            <T variant="bodyStrong" style={styles.label} numberOfLines={1}>
              {jobHeadline(job)}
            </T>
            <T variant="button" color={colors.textMuted}>
              {'>'}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: border.width,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    paddingHorizontal: space.md,
    minHeight: 44,
  },
  rowAttention: { borderColor: palette.amber },
  pip: { width: 10, height: 10 },
  label: { flex: 1 },
});
