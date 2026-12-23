import React from 'react';
import { FlatList, StyleSheet, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotifications } from '../hooks/useNotifications';
import type { Notification } from '../api/notificationApi';
import { ActionButton } from '../components/ActionButton';
import { TopBar } from '../components/TopBar';
import { IconButton } from '../components/IconButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { AppointmentDetails } from '../components/AppointmentDetails';
import Feather from 'react-native-vector-icons/Feather';
import { colors, ui } from '../theme';
import { statusLabels } from '../utils/appointments';
export function NotificationsScreen({ navigation }: { navigation: any }) {
  const data = useNotifications();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Thông báo"
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại trang chủ"
            onPress={navigation.goBack}
          />
        }
      />
      <FlatList
        data={data.data || []}
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={5}
        refreshing={data.loading && !!data.data}
        onRefresh={data.reload}
        keyExtractor={item => String(item.id)}
        contentContainerStyle={ui.content}
        ListHeaderComponent={
          <View style={ui.stack}>
            <DataState
              loading={data.loading}
              error={data.error}
              onRetry={data.reload}
            />
            {data.actionError ? (
              <Text style={ui.error}>{data.actionError}</Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !data.loading && !data.error ? (
            <EmptyState
              title="Chưa có thông báo"
              message="Cập nhật lịch hẹn sẽ hiển thị tại đây."
            />
          ) : null
        }
        ListFooterComponent={
          data.hasMore ? (
            <View style={ui.stack}>
              {data.pageError ? (
                <Text style={ui.error}>{data.pageError}</Text>
              ) : null}
              <ActionButton
                title={data.pageError ? 'Thử lại' : 'Xem thêm thông báo'}
                onPress={data.loadMore}
                disabled={data.loading || data.loadingMore}
                loading={data.loadingMore}
                variant="secondary"
              />
            </View>
          ) : null
        }
        renderItem={({ item }) => <NoticeRow item={item} onOpen={data.open} />}
      />
      <AppointmentDetails item={data.detail} onClose={data.close} />
    </SafeAreaView>
  );
}
const NoticeRow = React.memo(function NoticeRowView({
  item,
  onOpen,
}: {
  item: Notification;
  onOpen: (item: Notification) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(item)}
      style={styles.notice}
    >
      <View style={styles.icon}>
        <Feather name="calendar" size={16} color={colors.tealDark} />
      </View>
      <View style={ui.grow}>
        <View style={ui.between}>
          <Text style={styles.title}>{item.title || 'Cập nhật lịch hẹn'}</Text>
          {!item.readAt ? <Text style={ui.error}>Mới</Text> : null}
        </View>
        <Text style={styles.message}>
          {item.status &&
          statusLabels[item.status] &&
          item.message.endsWith(': ' + item.status)
            ? item.message.slice(0, -item.status.length) +
              statusLabels[item.status]
            : item.message}
        </Text>
      </View>
      <Feather name="chevron-right" size={16} color={colors.muted} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  notice: {
    ...ui.card,
    ...ui.row,
    minHeight: 56,
    borderRadius: 12,
    padding: 8,
    gap: 9,
  },
  icon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tealLight,
    borderRadius: 9,
  },
  title: { ...ui.heading, fontSize: 13, flexShrink: 1 },
  message: { ...ui.meta, fontSize: 11, marginTop: 2 },
});
