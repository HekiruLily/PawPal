import { formatCurrency } from '../utils/currency';
import type { ManagerScreenProps } from '../navigation/types';
import React, { useEffect, useState } from 'react';
import { Alert, FlatList, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApiData } from '../hooks/useApiData';
import { useAppointments } from '../hooks/useAppointments';
import { useGroomers } from '../hooks/useGroomers';
import {
  appointmentApi,
  type Appointment,
  type AppointmentStatus,
} from '../api/appointmentApi';
import {
  dateLabel,
  effectiveStatus,
  statusLabels,
  timeLabel,
} from '../utils/appointments';
import { TopBar } from '../components/TopBar';
import { SearchBar } from '../components/SearchBar';
import { FormField } from '../components/FormField';
import { AppointmentCard } from '../components/AppointmentCard';
import { AppointmentDateFilter } from '../components/AppointmentDateFilter';
import { AppointmentDetails } from '../components/AppointmentDetails';
import {
  canReschedule,
  RescheduleAppointmentSheet,
} from '../components/RescheduleAppointmentSheet';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { ActionButton } from '../components/ActionButton';
import { colors, ui } from '../theme';

export function ManageAppointmentsScreen({
  route,
}: ManagerScreenProps<'Appointments'>) {
  const staff = useGroomers();
  const capabilities = useApiData(appointmentApi.managerCapabilities);
  const { pending, today, request } = route.params || {};
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(pending ? 'Chờ xác nhận' : 'Tất cả');
  const [day, setDay] = useState(today ? 'today' : '');
  const [groomerId, setGroomerId] = useState<number>();
  const [choosingGroomer, setChoosingGroomer] = useState(false);
  const [search, setSearch] = useState('');
  useEffect(() => {
    const keyword = query.trim();
    if (!keyword) {
      setSearch('');
      return;
    }
    const timer = setTimeout(() => setSearch(keyword), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const data = useAppointments(true, {
    includeTotal: true,
    view: day === 'today' ? 'today' : 'all',
    status: Object.entries(statusLabels).find(
      ([, label]) => label === filter,
    )?.[0] as AppointmentStatus | undefined,
    q: search,
    date: day && day !== 'today' ? day : undefined,
    groomerId,
    size: 10,
  });
  const [detail, setDetail] = useState<Appointment | null>(null);
  const [assigning, setAssigning] = useState<Appointment | null>(null);
  const [rescheduling, setRescheduling] = useState<Appointment | null>(null);
  const [gid, setGid] = useState('');
  useEffect(() => {
    if (pending !== undefined || today !== undefined || request !== undefined) {
      setFilter(pending ? 'Chờ xác nhận' : 'Tất cả');
      setDay(today ? 'today' : '');
      setGroomerId(undefined);
      setQuery('');
      setSearch('');
    }
  }, [pending, today, request]);
  const staffRows = staff.data || [];
  const nameCounts = new Map<string, number>();
  for (const item of staffRows) {
    const name = item.name.trim().toLocaleLowerCase();
    nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }
  const staffOptions = staffRows.map(item => ({
    id: item.gid,
    label:
      (nameCounts.get(item.name.trim().toLocaleLowerCase()) || 0) > 1
        ? `${item.name} · #${item.gid}`
        : item.name,
  }));
  const staffLabel =
    groomerId === undefined
      ? 'Tất cả nhân viên'
      : staffOptions.find(item => item.id === groomerId)?.label ||
        `Nhân viên #${groomerId}`;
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
    const confirmTitles: Partial<Record<AppointmentStatus, string>> = {
      confirmed: 'Xác nhận lịch hẹn?',
      rejected: 'Từ chối lịch hẹn?',
      cancelled: 'Hủy lịch hẹn?',
    };
    Alert.alert(
      confirmTitles[status] || `${statusLabels[status]}?`,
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
            <View style={ui.wrap}>
              <AppointmentDateFilter
                date={day === 'today' ? '' : day}
                onChange={setDay}
              />
              <ActionButton
                title={staffLabel}
                accessibilityLabel={`Lọc theo nhân viên, ${staffLabel}`}
                icon="user"
                variant="secondary"
                size="small"
                onPress={() => setChoosingGroomer(true)}
              />
            </View>
            {staff.error ? (
              <DataState
                loading={staff.loading}
                error={`Danh sách nhân viên · ${staff.error}`}
                onRetry={staff.reload}
              />
            ) : null}
            {capabilities.error ? (
              <DataState
                loading={capabilities.loading}
                error={`Quyền dời lịch · ${capabilities.error}`}
                onRetry={capabilities.reload}
              />
            ) : null}
            <View style={ui.between}>
              <Text style={[ui.meta, ui.grow]}>
                {data.total === undefined
                  ? `Đã tải ${data.data ? rows.length : '—'} lịch hẹn`
                  : `Đang hiển thị ${rows.length}/${data.total} lịch hẹn`}
              </Text>
              <View style={ui.row}>
                <Text style={ui.meta}>Hôm nay</Text>
                <Switch
                  accessibilityLabel="Chỉ lịch hôm nay"
                  value={day === 'today'}
                  onValueChange={value => setDay(value ? 'today' : '')}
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
              {future && (status === 'pending' || status === 'confirmed') ? (
                <View style={ui.wrap}>
                  <ActionButton
                    title={`Phân công · ${
                      item.groomerName || 'Chọn nhân viên'
                    }`}
                    variant="secondary"
                    size="small"
                    disabled={data.isBusy(item.aid)}
                    onPress={() => {
                      setGid(String(item.groomerId || ''));
                      setAssigning(item);
                    }}
                  />
                  {capabilities.data?.managerRescheduleEnabled &&
                  canReschedule(item) ? (
                    <ActionButton
                      title="Dời lịch"
                      variant="secondary"
                      size="small"
                      disabled={data.isBusy(item.aid)}
                      onPress={() => setRescheduling(item)}
                    />
                  ) : null}
                </View>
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
        title="Lọc theo nhân viên"
        visible={choosingGroomer}
        onClose={() => setChoosingGroomer(false)}
      >
        <ActionButton
          title="Tất cả nhân viên"
          variant={groomerId === undefined ? 'primary' : 'secondary'}
          onPress={() => {
            setGroomerId(undefined);
            setChoosingGroomer(false);
          }}
        />
        <DataState
          loading={staff.loading}
          error={staff.error}
          onRetry={staff.reload}
        />
        {staffOptions.map(item => (
          <ActionButton
            key={item.id}
            title={item.label}
            variant={groomerId === item.id ? 'primary' : 'secondary'}
            onPress={() => {
              setGroomerId(item.id);
              setChoosingGroomer(false);
            }}
          />
        ))}
      </BottomSheetModal>
      {rescheduling ? (
        <RescheduleAppointmentSheet
          item={rescheduling}
          onClose={() => setRescheduling(null)}
          onSaved={item => {
            setRescheduling(null);
            data.reload();
            Alert.alert(
              'Đã dời lịch',
              `${dateLabel(item.startTime)} lúc ${timeLabel(item.startTime)}`,
            );
          }}
          onUnavailable={() => {
            setRescheduling(null);
            capabilities.reload();
            Alert.alert(
              'Không thể dời lịch',
              'Kiểm tra lại quyền dời lịch của cửa hàng.',
            );
          }}
        />
      ) : null}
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
        {staffRows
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
