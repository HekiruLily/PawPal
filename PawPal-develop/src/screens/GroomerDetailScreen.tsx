import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { GroomerAvatar } from '../components/GroomerAvatar';
import { IconButton } from '../components/IconButton';
import { TopBar } from '../components/TopBar';
import { usePublicGroomerDetail } from '../hooks/useGroomers';
import { ROUTES } from '../navigation/routes';
import type { RootScreenProps } from '../navigation/types';
import { colors, spacing, ui } from '../theme';
import { fonts } from '../theme/typography';
import {
  groomerCategoryLabel,
  groomerDescription,
  groomerInitials,
  groomerSpecialties,
  groomerTitle,
  isVeterinaryGroomer,
} from '../utils/groomers';

export function GroomerDetailScreen({
  navigation,
  route,
}: RootScreenProps<'GroomerDetail'>) {
  const { groomerId } = route.params;
  const detail = usePublicGroomerDetail(groomerId);
  const groomer = detail.data;
  const unavailable = detail.errorStatus === 404;

  const tags = groomer ? groomerSpecialties(groomer.specialties) : [];
  const bio = groomer ? groomerDescription(groomer.description) : '';
  const vet = groomer ? isVeterinaryGroomer(groomer) : false;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Giới thiệu nhân viên"
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại"
            onPress={navigation.goBack}
          />
        }
      />
      <ScrollView contentContainerStyle={ui.content}>
        {unavailable ? (
          <View style={ui.stack}>
            <EmptyState
              title="Nhân viên hiện không khả dụng"
              message="Nhân viên hiện tạm ngưng nhận lịch hoặc không còn khả dụng."
            />
            <ActionButton
              title="Xem danh sách nhân viên"
              variant="secondary"
              onPress={() => navigation.popTo(ROUTES.GROOMER_LIST)}
            />
          </View>
        ) : detail.loading || detail.error ? (
          <DataState
            loading={detail.loading}
            error={detail.error}
            onRetry={detail.reload}
          />
        ) : groomer ? (
          <>
            <View style={[ui.card, styles.hero]}>
              <GroomerAvatar
                groomer={groomer}
                size={76}
                initials={groomerInitials(groomer.name)}
              />
              <Text style={[ui.title, styles.center]}>{groomer.name}</Text>
              <Text style={[ui.meta, styles.center]}>
                {groomerTitle(groomer)}
              </Text>
              <View style={styles.badges}>
                <View style={styles.activeBadge}>
                  <Text style={styles.activeBadgeText}>Đang nhận lịch</Text>
                </View>
                <View style={[styles.groupBadge, vet && styles.vetBadge]}>
                  <Text
                    style={[styles.groupBadgeText, vet && styles.vetBadgeText]}
                  >
                    {groomerCategoryLabel(groomer)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={ui.card}>
              <Text style={ui.heading}>Thông tin chung</Text>
              <InfoRow
                label="Kinh nghiệm"
                value={`${groomer.experienceYears || 0} năm`}
              />
              {groomer.rank > 0 ? (
                <InfoRow label="Cấp bậc" value={`Hạng ${groomer.rank}`} />
              ) : null}
              {groomer.gender?.trim() ? (
                <InfoRow label="Giới tính" value={groomer.gender.trim()} />
              ) : null}
              <InfoRow
                label="Nhóm dịch vụ"
                value={
                  vet
                    ? 'Khám thú y (Sức khỏe)'
                    : 'Chăm sóc & làm đẹp (Tắm, Cắt tỉa, Móng, Tai, Spa, Trọn gói)'
                }
              />
            </View>

            <View style={ui.card}>
              <Text style={ui.heading}>Chuyên môn</Text>
              {tags.length ? (
                <View style={ui.wrap}>
                  {tags.map((tag, index) => (
                    <Text key={`${tag}-${index}`} style={styles.tag}>
                      {tag}
                    </Text>
                  ))}
                </View>
              ) : (
                <Text style={ui.meta}>Đang cập nhật chuyên môn.</Text>
              )}
            </View>

            <View style={ui.card}>
              <Text style={ui.heading}>Giới thiệu</Text>
              <Text style={bio ? ui.body : ui.meta}>
                {bio || 'Nhân viên hiện chưa cập nhật mô tả giới thiệu.'}
              </Text>
            </View>

            <Text style={ui.help}>
              {vet
                ? 'Nhân viên này phụ trách các dịch vụ thuộc nhóm Sức khỏe khi đặt lịch.'
                : 'Nhân viên này phụ trách các dịch vụ chăm sóc và làm đẹp thông thường khi đặt lịch.'}
            </Text>
          </>
        ) : null}
      </ScrollView>

      {groomer && !unavailable && !detail.error ? (
        <View style={styles.footer}>
          <ActionButton
            title="Đặt lịch với nhân viên này"
            icon="calendar"
            onPress={() =>
              navigation.navigate(ROUTES.CUSTOMER, {
                screen: ROUTES.BOOKING,
                params: {
                  groomerId: groomer.gid,
                  serviceId: undefined,
                  reset: Date.now(),
                },
              })
            }
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: spacing.lg, gap: 6 },
  center: { textAlign: 'center' },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  activeBadge: {
    borderRadius: spacing.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.tealLight,
  },
  activeBadgeText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: colors.tealDark,
  },
  groupBadge: {
    borderRadius: spacing.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.surface,
  },
  vetBadge: { backgroundColor: colors.tealLight },
  groupBadgeText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  vetBadgeText: { color: colors.tealDark },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowLabel: { ...ui.meta, width: 104 },
  rowValue: { ...ui.body, flex: 1, textAlign: 'right' },
  tag: {
    ...ui.meta,
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: spacing.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    backgroundColor: colors.nav,
  },
});
