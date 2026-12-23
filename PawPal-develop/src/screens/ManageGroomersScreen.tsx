import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroomerAvatar } from '../components/GroomerAvatar';
import { PREVIEW_FRESH_MS } from '../hooks/useApiData';
import { useGroomers } from '../hooks/useGroomers';
import { useImageUpload } from '../hooks/useImageUpload';
import { useToast } from '../context/ToastContext';
import type { Groomer } from '../api/groomerApi';
import { TopBar } from '../components/TopBar';
import { ActionButton } from '../components/ActionButton';
import { SearchBar } from '../components/SearchBar';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { GroomerForm } from '../components/GroomerForm';
import { ROUTES } from '../navigation/routes';
import type { ManagerScreenProps } from '../navigation/types';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';
import { errorMessage, isNetworkFailure } from '../utils/errors';
import { searchText } from '../utils/validators';

export function ManageGroomersScreen({
  navigation,
}: ManagerScreenProps<'Groomers'>) {
  const data = useGroomers(true, PREVIEW_FRESH_MS);
  const image = useImageUpload();
  const { showSuccess } = useToast();
  const [form, setForm] = useState<Partial<Groomer> | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const keyword = searchText(query);
  const rows = React.useMemo(
    () =>
      keyword
        ? data.items.filter(item =>
            searchText(
              `${item.name} ${item.title} ${item.specialties}`,
            ).includes(keyword),
          )
        : data.items,
    [data.items, keyword],
  );
  const running = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function perform(task: () => Promise<unknown>, close = false) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
      if (!live.current) return;
      if (close) setForm(null);
      showSuccess('Đã cập nhật nhân viên.');
    } catch (reason) {
      if (!live.current) return;
      if (isNetworkFailure(reason)) {
        if (close && form?.name) {
          setQuery(form.name.trim());
          setForm(null);
        }
        setError(
          'Chưa rõ kết quả lưu. Kiểm tra danh sách nhân viên trước khi gửi lại.',
        );
        await data.reload();
      } else {
        setError(errorMessage(reason));
      }
    } finally {
      running.current = false;
      if (live.current) setBusy(false);
    }
  }
  function save() {
    if (!form) return;
    if (!form.name?.trim() || !form.gender?.trim()) {
      setError('Nhập tên và giới tính nhân viên.');
      return;
    }
    if (form.phoneNumber && !/^[+\d(). -]{7,20}$/.test(form.phoneNumber)) {
      setError('Số điện thoại không hợp lệ.');
      return;
    }
    if (
      !Number.isInteger(form.experienceYears) ||
      form.experienceYears! < 0 ||
      form.experienceYears! > 80
    ) {
      setError('Kinh nghiệm từ 0 đến 80 năm.');
      return;
    }
    const value = { ...form, name: form.name.trim() };
    perform(() => (value.gid ? data.update(value) : data.create(value)), true);
  }
  const change = <K extends keyof Groomer>(key: K, value: Groomer[K]) =>
    setForm(current => ({ ...current, [key]: value }));
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <TopBar
        title="Nhân viên"
        manager
        right={
          <ActionButton
            title="Thêm"
            icon="plus"
            size="small"
            disabled={busy}
            onPress={() => {
              setError('');
              setForm({
                name: '',
                gender: 'Nữ',
                rank: 1,
                title: '',
                experienceYears: 0,
                specialties: '',
                address: '',
                phoneNumber: '',
                imageURL: '',
                description: '',
                acceptingAppointments: true,
              });
            }}
          />
        }
      />
      <FlatList
        data={rows}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        keyExtractor={item => String(item.gid)}
        contentContainerStyle={ui.managerContent}
        refreshing={data.loading}
        onRefresh={data.reload}
        ListHeaderComponent={
          <View style={ui.stack}>
            <Text style={ui.meta}>
              Tạm ngưng sẽ ẩn nhân viên khỏi lượt đặt mới. Các lịch đã phân công
              vẫn hiển thị.
            </Text>
            <SearchBar
              inset={false}
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm tên hoặc chuyên môn"
            />
            <DataState
              loading={data.loading}
              error={data.error}
              onRetry={data.reload}
            />
            {error && !form ? (
              <Text style={ui.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !data.loading && !data.error ? (
            <EmptyState message="Không tìm thấy nhân viên." />
          ) : null
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <StaffInfo item={item} />
            <View style={styles.actions}>
              <ActionButton
                title={`Xem lịch sắp tới (${
                  item.upcomingAppointmentCount ?? 0
                })`}
                accessibilityLabel={`Xem ${
                  item.upcomingAppointmentCount ?? 0
                } lịch sắp tới của ${item.name}`}
                icon="calendar"
                variant="secondary"
                size="small"
                onPress={() =>
                  navigation.navigate(ROUTES.GROOMER_SCHEDULE, {
                    groomerId: item.gid,
                    groomerName: item.name,
                  })
                }
              />
              <ActionButton
                title={
                  item.acceptingAppointments !== false
                    ? 'Tạm ngưng nhận lịch'
                    : 'Mở nhận lịch'
                }
                variant="secondary"
                size="small"
                disabled={busy}
                onPress={() =>
                  perform(() =>
                    data.setAccepting(
                      item.gid,
                      item.acceptingAppointments === false,
                    ),
                  )
                }
              />
              <View style={styles.actionRow}>
                <ActionButton
                  title="Sửa thông tin"
                  variant="secondary"
                  size="small"
                  disabled={busy}
                  style={styles.action}
                  onPress={() => {
                    setError('');
                    setForm({ ...item });
                  }}
                />
                <ActionButton
                  title="Xóa"
                  variant="secondary"
                  size="small"
                  disabled={busy}
                  style={styles.action}
                  onPress={() =>
                    Alert.alert(
                      'Xóa nhân viên?',
                      `Xóa ${item.name}? Nhân viên có lịch sử sẽ được giữ lại.`,
                      [
                        { text: 'Giữ lại', style: 'cancel' },
                        {
                          text: 'Xóa',
                          style: 'destructive',
                          onPress: () => perform(() => data.remove(item.gid)),
                        },
                      ],
                    )
                  }
                />
              </View>
            </View>
          </View>
        )}
      />
      <BottomSheetModal
        visible={!!form}
        title={form?.gid ? 'Sửa nhân viên' : 'Thêm nhân viên'}
        busy={busy || image.uploading}
        onClose={() => setForm(null)}
      >
        {form ? (
          <GroomerForm
            value={form}
            busy={busy}
            uploading={image.uploading}
            uploadError={image.error}
            error={error}
            onChange={change}
            onChooseImage={image.selectImage}
            onSubmit={save}
            onCancel={() => setForm(null)}
          />
        ) : null}
      </BottomSheetModal>
    </SafeAreaView>
  );
}
const StaffInfo = React.memo(function StaffInfoView({
  item,
}: {
  item: Groomer;
}) {
  return (
    <>
      <View style={ui.row}>
        <GroomerAvatar
          groomer={item}
          size={44}
          initials={item.name
            .split(' ')
            .map(part => part[0])
            .slice(-2)
            .join('')}
        />
        <View style={ui.grow}>
          <Text style={ui.heading}>{item.name}</Text>
          <Text style={ui.meta}>
            {item.title || 'Chăm sóc thú cưng'} · {item.experienceYears || 0}{' '}
            năm kinh nghiệm
          </Text>
          <View style={styles.tags}>
            {(item.specialties || '')
              .split(/[,;]+/)
              .filter(Boolean)
              .map(tag => (
                <Text key={tag} style={styles.tag}>
                  {tag.trim()}
                </Text>
              ))}
          </View>
        </View>
      </View>
      <View style={ui.between}>
        <Text style={styles.status}>
          {item.acceptingAppointments !== false
            ? 'Đang nhận lịch'
            : 'Tạm ngưng'}
        </Text>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  card: { ...ui.card, borderRadius: 15, padding: 12 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 5 },
  tag: {
    backgroundColor: colors.surface,
    borderRadius: 7,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
    color: colors.ink,
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  status: {
    ...ui.meta,
    fontSize: 11,
    fontFamily: fonts.extraBold,
    color: colors.tealDark,
  },
  actions: { gap: 8 },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});
