import { formatCurrency } from '../utils/currency';
import type { ManagerScreenProps } from '../navigation/types';
import React, { useEffect, useState } from 'react';
import { Alert, FlatList, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppointments } from '../hooks/useAppointments';
import { useGroomers } from '../hooks/useGroomers';
import type { Appointment, AppointmentStatus } from '../api/appointmentApi';
import { effectiveStatus, statusLabels } from '../utils/appointments';
import { TopBar } from '../components/TopBar';
import { SearchBar } from '../components/SearchBar';
import { FormField } from '../components/FormField';
import { AppointmentCard } from '../components/AppointmentCard';
import { AppointmentDetails } from '../components/AppointmentDetails';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { ActionButton } from '../components/ActionButton';
import { colors, ui } from '../theme';

export function ManageAppointmentsScreen({
  route,
}: ManagerScreenProps<'Appointments'>) {
  const staff = useGroomers();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(
    route.params?.pending ? 'Chờ xác nhận' : 'Tất cả',
  );
  const [today, setToday] = useState(!!route.params?.today);
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const data = useAppointments(true, {
    view: today ? 'today' : 'all',
    status: Object.entries(statusLabels).find(
      ([, label]) => label === filter,
    )?.[0] as AppointmentStatus | undefined,
    q: search,
    size: 10,
  });
  const [detail, setDetail] = useState<Appointment | null>(null);
  const [assigning, setAssigning] = useState<Appointment | null>(null);
  const [gid, setGid] = useState('');
  useEffect(() => {
    if (route.params?.pending !== undefined) {
      setFilter(route.params.pending ? 'Chờ xác nhận' : 'Tất cả');
      setToday(!!route.params.today);
      setQuery('');
      setSearch('');
    }
  }, [route.params]);
  const rows = data.items;
  function change(item: Appointment, status: AppointmentStatus) {
    if (status === 'completed') {
      Alert.alert(
        'Xác nhận đã thu ' + formatCurrency(item.totalPrice),
        'Lịch ' +
          (item.reference || 'PP-' + item.aid) +
          ' · ' +
          item.petName +
          '\nChỉ hoàn thành sau khi đã nhận đủ tiền.',
        [
          { text: 'Quay lại', style: 'cancel' },
          {
            text: 'Tiền mặt',
            onPress: () => {
              data.status(item, status, undefined, 'cash');
            },
          },
          {
            text: 'Chuyển khoản',
            onPress: () => {
              data.status(item, status, undefined, 'transfer');
            },
          },
        ],
      );
      return;
    }
    Alert.alert(
      `${statusLabels[status]}?`,
      `Lịch ${item.reference || `PP-${item.aid}`} · ${item.petName}`,
      [
        { text: 'Quay lại', style: 'cancel' },
        {
          text: 'Xác nhận',
          onPress: () => {
            data.status(item, status);
          },
        },
      ],
    );
  }
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <TopBar title="Lịch hẹn" manager />
      <FlatList
        data={rows}
        keyExtractor={item => String(item.aid)}
        contentContainerStyle={ui.managerContent}
        refreshing={data.loading}
        onRefresh={data.reload}
        ListFooterComponent={
          data.hasMore || data.moreError ? (
            <View style={ui.stack}>
              {data.moreError ? (
                <Text style={ui.error}>{data.moreError}</Text>
              ) : null}
              <ActionButton
                title="Tải thêm lịch hẹn"
                loading={data.loadingMore}
                onPress={data.loadMore}
              />
            </View>
          ) : null
        }
        ListHeaderComponent={
          <View style={ui.stack}>
            <SearchBar
              inset={false}
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm mã lịch, khách hoặc thú cưng"
            />
            <FormField
              label="Trạng thái"
              value={filter}
              onChangeText={setFilter}
              options={['Tất cả', ...Object.values(statusLabels)]}
            />
            <View style={ui.between}>
              <Text style={ui.meta}>
                Đã tải {data.data ? rows.length : '—'} lịch hẹn
              </Text>
              <View style={ui.row}>
                <Text style={ui.meta}>Hôm nay</Text>
                <Switch
                  accessibilityLabel="Chỉ lịch hôm nay"
                  value={today}
                  onValueChange={setToday}
                  trackColor={{ true: colors.button }}
                />
              </View>
            </View>
            <DataState
              loading={data.loading}
              error={data.error}
              onRetry={data.reload}
            />
            {data.actionError ? (
              <Text style={ui.error} accessibilityRole="alert">
                {data.actionError}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !data.loading && !data.error ? (
            <EmptyState
              title="Không có lịch phù hợp"
              message="Thử bộ lọc hoặc từ khóa khác."
            />
          ) : null
        }
        renderItem={({ item }) => {
          const status = effectiveStatus(item);
          const future = Date.parse(item.startTime) > Date.now();
          const finish = item.finishTime
            ? Date.parse(item.finishTime)
            : Date.parse(item.startTime) + item.durationMinutes * 60000;
          const finished = finish <= Date.now();
          return (
            <View style={ui.stack}>
              <AppointmentCard
                item={item}
                manager
                onDetail={() => setDetail(item)}
              >
                <View style={ui.wrap}>
                  {status === 'pending' ? (
                    <>
                      <ActionButton
                        size="small"
                        title="Xác nhận"
                        disabled={data.isBusy(item.aid)}
                        onPress={() => change(item, 'confirmed')}
                      />
                      <ActionButton
                        size="small"
                        title="Từ chối"
                        variant="text"
                        disabled={data.isBusy(item.aid)}
                        onPress={() => change(item, 'rejected')}
                      />
                    </>
                  ) : null}
                  {status === 'confirmed' ? (
                    <>
                      <ActionButton
                        size="small"
                        title="Hủy lịch"
                        variant="text"
                        disabled={data.isBusy(item.aid)}
                        onPress={() => change(item, 'cancelled')}
                      />
                      {finished ? (
                        <ActionButton
                          size="small"
                          title="Hoàn thành"
                          disabled={data.isBusy(item.aid)}
                          onPress={() => change(item, 'completed')}
                        />
                      ) : null}
                    </>
                  ) : null}
                </View>
              </AppointmentCard>
              {future && ['pending', 'confirmed'].includes(status) ? (
                <ActionButton
                  title={`Phân công · ${item.groomerName || 'Chọn nhân viên'}`}
                  variant="secondary"
                  size="small"
                  disabled={data.isBusy(item.aid)}
                  onPress={() => {
                    setGid(String(item.groomerId || ''));
                    setAssigning(item);
                  }}
                />
              ) : null}
            </View>
          );
        }}
      />
      <AppointmentDetails
        item={data.items.find(item => item.aid === detail?.aid) || null}
        onClose={() => setDetail(null)}
      />
      <BottomSheetModal
        title="Phân công nhân viên"
        visible={!!assigning}
        busy={data.isBusy(assigning?.aid)}
        onClose={() => setAssigning(null)}
      >
        <DataState
          loading={staff.loading}
          error={staff.error}
          onRetry={staff.reload}
        />
        {(staff.data || [])
          .filter(
            item =>
              item.acceptingAppointments !== false &&
              (assigning?.items?.[0]?.veterinary == null ||
                !!item.veterinary === assigning.items[0].veterinary),
          )
          .map(item => (
            <ActionButton
              key={item.gid}
              title={`${gid === String(item.gid) ? '✓ ' : ''}${item.name} · ${
                item.title || 'Chăm sóc thú cưng'
              }`}
              variant={gid === String(item.gid) ? 'primary' : 'secondary'}
              onPress={() => setGid(String(item.gid))}
            />
          ))}
        <Text style={ui.help}>
          Nhân viên cần phù hợp chuyên môn và còn trống trong toàn bộ thời lượng
          lịch.
        </Text>
        {data.actionError ? (
          <Text style={ui.error}>{data.actionError}</Text>
        ) : null}
        <ActionButton
          title="Lưu phân công"
          loading={data.isBusy(assigning?.aid)}
          disabled={!gid}
          onPress={async () => {
            if (assigning && (await data.assign(assigning, Number(gid))))
              setAssigning(null);
          }}
        />
        <ActionButton
          title="Đóng"
          variant="text"
          disabled={data.isBusy(assigning?.aid)}
          onPress={() => setAssigning(null)}
        />
      </BottomSheetModal>
    </SafeAreaView>
  );
}
