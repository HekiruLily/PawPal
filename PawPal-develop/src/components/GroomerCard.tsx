import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Groomer } from '../api/groomerApi';
import { ActionButton } from './ActionButton';
import { GroomerAvatar } from './GroomerAvatar';
import {
  groomerCategoryLabel,
  groomerDescription,
  groomerInitials,
  groomerSpecialties,
  groomerTitle,
  isVeterinaryGroomer,
} from '../utils/groomers';
import { colors, spacing, ui } from '../theme';
import { fonts } from '../theme/typography';

export type GroomerCardProps = {
  item: Groomer;
  compact?: boolean;
  narrow?: boolean;
  onPress?: (item: Groomer) => void;
  onBook?: (item: Groomer) => void;
  bookTitle?: string;
};

export const GroomerCard = memo(function GroomerCardView({
  item,
  compact = false,
  narrow = false,
  onPress,
  onBook,
  bookTitle,
}: GroomerCardProps) {
  const tags = groomerSpecialties(item.specialties);
  const bio = compact ? '' : groomerDescription(item.description);
  const vet = isVeterinaryGroomer(item);
  const title = groomerTitle(item);
  const experience = `${item.experienceYears || 0} năm${
    compact ? '' : ' kinh nghiệm'
  }`;

  const profileBody = (
    <>
      <View style={[ui.row, styles.topRow]}>
        <GroomerAvatar
          groomer={item}
          size={compact ? (narrow ? 32 : 38) : 48}
          initials={groomerInitials(item.name)}
        />
        <View style={ui.grow}>
          <View style={styles.nameRow}>
            <Text style={compact ? styles.smallTitle : ui.heading}>
              {item.name}
            </Text>
            {vet || !compact ? (
              <View style={[styles.badge, vet && styles.vetBadge]}>
                <Text style={[styles.badgeText, vet && styles.vetBadgeText]}>
                  {groomerCategoryLabel(item)}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={ui.meta}>
            {title} · {experience}
            {!compact && item.rank > 0 ? ` · Hạng ${item.rank}` : ''}
          </Text>
          {tags.length ? (
            <View style={styles.tags}>
              {tags.map((tag, index) => (
                <Text key={`${tag}-${index}`} style={styles.tag}>
                  {tag}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </View>
      {bio ? (
        <Text numberOfLines={2} style={styles.bio}>
          {bio}
        </Text>
      ) : null}
    </>
  );

  if (compact) {
    return (
      <View
        style={[
          ui.card,
          ui.row,
          styles.compactCard,
          narrow && styles.narrowCard,
        ]}
      >
        {onPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xem giới thiệu ${item.name}`}
            onPress={() => onPress(item)}
            style={({ pressed }) => [styles.compactBody, pressed && ui.pressed]}
          >
            {profileBody}
          </Pressable>
        ) : (
          <View style={styles.compactBody}>{profileBody}</View>
        )}
        {onBook ? (
          <ActionButton
            title={bookTitle || 'Chọn'}
            accessibilityLabel={`Đặt lịch với ${item.name}`}
            variant="soft"
            style={styles.choose}
            textStyle={styles.chooseText}
            size="small"
            onPress={() => onBook(item)}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={[ui.card, styles.card]}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xem giới thiệu ${item.name}`}
          onPress={() => onPress(item)}
          style={({ pressed }) => [styles.fullBody, pressed && ui.pressed]}
        >
          {profileBody}
        </Pressable>
      ) : (
        <View style={styles.fullBody}>{profileBody}</View>
      )}
      {onPress || onBook ? (
        <View style={styles.actions}>
          {onPress ? (
            <ActionButton
              title="Xem giới thiệu"
              accessibilityLabel={`Chi tiết giới thiệu ${item.name}`}
              variant="secondary"
              size="small"
              style={styles.action}
              onPress={() => onPress(item)}
            />
          ) : null}
          {onBook ? (
            <ActionButton
              title={bookTitle || 'Đặt lịch'}
              accessibilityLabel={`Đặt lịch với ${item.name}`}
              size="small"
              style={styles.action}
              onPress={() => onBook(item)}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { padding: spacing.md, gap: spacing.sm },
  compactCard: { borderRadius: 14, padding: 9, gap: 9 },
  narrowCard: { padding: 8, gap: 6 },
  compactBody: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  fullBody: { gap: spacing.xs, minHeight: 44 },
  topRow: { alignItems: 'flex-start' },
  nameRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  smallTitle: { ...ui.heading, fontSize: 14 },
  badge: {
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: colors.surface,
  },
  vetBadge: { backgroundColor: colors.tealLight },
  badgeText: {
    fontSize: 10,
    lineHeight: 14,
    fontFamily: fonts.bold,
    color: colors.muted,
  },
  vetBadgeText: { color: colors.tealDark },
  tags: { ...ui.wrap, gap: 4, marginTop: 4 },
  tag: {
    ...ui.meta,
    fontSize: 10,
    lineHeight: 14,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    borderColor: colors.line,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  bio: { ...ui.meta, fontSize: 13, lineHeight: 19, color: colors.ink },
  actions: { flexDirection: 'row', gap: 8, paddingTop: 2 },
  action: { flex: 1 },
  choose: { paddingHorizontal: 9 },
  chooseText: { fontSize: 12 },
});
