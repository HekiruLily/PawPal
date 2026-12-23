import React from 'react';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { IconButton } from '../components/IconButton';
import { StatusPill } from '../components/StatusPill';
import { TopBar } from '../components/TopBar';
import { useAppointments } from '../hooks/useAppointments';
import type { RootScreenProps } from '../navigation/types';
import { ui } from '../theme';
import {
  appointmentServices,
  dateLabel,
  timeLabel,
} from '../utils/appointments';

export function GroomerScheduleScreen({
  navigation,
  route,
}: RootScreenProps<'GroomerSchedule'>) {
  const { groomerId, groomerName } = route.params;
  const data = useAppointments(true, { view: 'upcoming', groomerId, size: 10 });

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Lịch sắp tới"
        subtitle={groomerName}
        manager
        left={
          <IconButton
            label="Quay lại danh sách nhân viên"
            name="arrow-left"
            onPress={navigation.goBack}
          />
        }
      />
      <FlatList
        data={data.items}
        keyExtractor={item => String(item.aid)}
        contentContainerStyle={ui.managerContent}
        refreshing={data.loading && data.data !== null}
        onRefresh={data.reload}
        ListEmptyComponent={
          data.data === null ? (
            <DataState
              loading={data.loading}
              error={data.error}
              onRetry={data.reload}
            />
          ) : !data.loading ? (
            <EmptyState message="Nhân viên này chưa có lịch sắp tới." />
          ) : null
        }
        ListFooterComponent={
          !data.loading && !data.error && data.hasMore ? (
            <View style={ui.stack}>
              {data.moreError ? (
                <Text style={ui.error} accessibilityRole="alert">
                  {data.moreError}
                </Text>
              ) : null}
              <ActionButton
                title={data.moreError ? 'Thử lại' : 'Tải thêm'}
                variant="secondary"
                loading={data.loadingMore}
                onPress={data.loadMore}
              />
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const start = timeLabel(item.startTime);
          const hours = item.finishTime
            ? `${start}–${timeLabel(item.finishTime)}`
            : start;
          return (
            <View style={ui.managerCard}>
              <Text style={ui.meta}>{`${dateLabel(
                item.startTime,
              )} · ${hours}`}</Text>
              <Text style={ui.heading}>{item.petName}</Text>
              <Text style={ui.meta}>{appointmentServices(item)}</Text>
              <View style={ui.between}>
                <StatusPill status={item.status} />
                <Text style={ui.meta}>
                  {item.reference || `PP-${item.aid}`}
                </Text>
              </View>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}
