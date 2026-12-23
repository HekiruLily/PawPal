import type { CustomerScreenProps } from '../navigation/types';
import React, { useEffect, useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppointments, useInvoice } from '../hooks/useAppointments';
import type { Appointment } from '../api/appointmentApi';
import {
  canCancel,
  canEdit,
  effectiveStatus,
  statusLabels,
} from '../utils/appointments';
import { TopBar } from '../components/TopBar';
import { ChipFilterBar } from '../components/ChipFilterBar';
import { AppointmentCard } from '../components/AppointmentCard';
import { AppointmentDetails } from '../components/AppointmentDetails';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { ActionButton } from '../components/ActionButton';
import { ROUTES } from '../navigation/routes';
import { ui } from '../theme';

export function AppointmentListScreen({
  navigation,
  route,
}: CustomerScreenProps<'Appointments'>) {
  const [tab, setTab] = useState('Sắp tới');
  const [filter, setFilter] = useState('Tất cả');
  const [detail, setDetail] = useState<Appointment | null>(null);
  const data = useAppointments(false, {
    view: tab === 'Sắp tới' ? 'upcoming' : 'history',
    status: Object.entries(statusLabels).find(
      ([, label]) => label === filter,
    )?.[0] as Appointment['status'] | undefined,
    size: 10,
  });
  useEffect(() => {
    if (route.params?.history !== undefined) {
      setTab(route.params.history ? 'Lịch sử' : 'Sắp tới');
      setFilter('Tất cả');
    }
  }, [route.params]);
  const options =
    tab === 'Sắp tới'
      ? ['Tất cả', 'Chờ xác nhận', 'Đã xác nhận']
      : ['Tất cả', 'Hoàn thành', 'Đã hủy', 'Từ chối', 'Hết hạn'];
  const rows = data.items
    .filter(item => {
      const status = effectiveStatus(item);
      const future =
        ['pending', 'confirmed'].includes(status) &&
        Date.parse(item.startTime) > Date.now();
      return (
        (tab === 'Sắp tới' ? future : !future) &&
        (filter === 'Tất cả' || statusLabels[status] === filter)
      );
    })
    .sort((a, b) =>
      tab === 'Sắp tới'
        ? Date.parse(a.startTime) - Date.parse(b.startTime)
        : Date.parse(b.startTime) - Date.parse(a.startTime),
    );
  function cancel(item: Appointment) {
    Alert.alert(
      'Hủy lịch hẹn?',
      `${item.petName} · Lịch đã hủy sẽ không giữ khung giờ.`,
      [
        { text: 'Giữ lịch', style: 'cancel' },
        {
          text: 'Hủy lịch',
          style: 'destructive',
          onPress: () => {
            data.cancel(item);
          },
        },
      ],
    );
  }
  const currentDetail =
    data.items.find(item => item.aid === detail?.aid) || null;
  const { reviewLabel } = useInvoice(currentDetail);
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <TopBar title="Lịch hẹn" />
      <FlatList
        data={rows}
        keyExtractor={item => String(item.aid)}
        contentContainerStyle={ui.content}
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
            <ChipFilterBar
              label="Nhóm lịch hẹn"
              inset={false}
              options={['Sắp tới', 'Lịch sử']}
              value={tab}
              onChange={value => {
                setTab(value);
                setFilter('Tất cả');
              }}
            />
            <ChipFilterBar
              label="Trạng thái lịch hẹn"
              inset={false}
              options={options}
              value={filter}
              onChange={setFilter}
            />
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
              title="Chưa có lịch hẹn"
              message={
                tab === 'Sắp tới'
                  ? 'Đặt lịch chăm sóc để lịch mới hiển thị tại đây.'
                  : 'Các lịch đã kết thúc sẽ được lưu tại đây.'
              }
            />
          ) : null
        }
        renderItem={({ item }) => (
          <AppointmentCard item={item} onDetail={() => setDetail(item)}>
            {canCancel(item) ? (
              <ActionButton
                title="Hủy lịch"
                size="small"
                variant="danger"
                disabled={data.isBusy(item.aid)}
                onPress={() => cancel(item)}
              />
            ) : null}
          </AppointmentCard>
        )}
      />
      <AppointmentDetails
        item={currentDetail}
        onClose={() => setDetail(null)}
        onEdit={
          currentDetail && canEdit(currentDetail)
            ? () => {
                setDetail(null);
                navigation.navigate(ROUTES.BOOKING, { edit: currentDetail });
              }
            : undefined
        }
      >
        {currentDetail ? (
          <>
            <ActionButton
              title="Địa điểm cửa hàng"
              variant="secondary"
              onPress={() => {
                setDetail(null);
                navigation.navigate(ROUTES.STORE_DETAIL);
              }}
            />
            {effectiveStatus(currentDetail) === 'completed' ? (
              <>
                <ActionButton
                  title="Xem hóa đơn"
                  onPress={() => {
                    setDetail(null);
                    navigation.navigate(ROUTES.INVOICE, {
                      appointment: currentDetail,
                    });
                  }}
                />
                {reviewLabel ? (
                  <ActionButton
                    title={reviewLabel}
                    variant="secondary"
                    onPress={() => {
                      setDetail(null);
                      navigation.navigate(ROUTES.SERVICE_REVIEW, {
                        appointment: currentDetail,
                      });
                    }}
                  />
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </AppointmentDetails>
    </SafeAreaView>
  );
}
