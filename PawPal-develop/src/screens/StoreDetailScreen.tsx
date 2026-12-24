import React, { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import type { RootScreenProps } from '../navigation/types';
import { ROUTES } from '../navigation/routes';
import { ActionButton } from '../components/ActionButton';
import {
  StorePage,
  StorePhoto,
  DetailRow,
  storeStyles,
} from '../components/StorePage';
import { useStore, useStoreClock } from '../hooks/useStore';
import { week, closures, storeStatus } from '../utils/store';
import { dateLabel } from '../utils/appointments';
import { ui } from '../theme';

export function StoreDetailScreen({
  navigation,
  route,
}: RootScreenProps<'StoreDetail'>) {
  const state = useStore(route.params?.store ?? null),
    s = state.data;
  const now = useStoreClock(state.reload);
  const days = s ? closures(s, now) : [];
  const contact = s ? [s.phone, s.email].filter(Boolean).join(' · ') : '';
  const [error, setError] = useState('');
  async function open(url: string) {
    try {
      setError('');
      await Linking.openURL(url);
    } catch {
      setError('Không thể mở ứng dụng trên thiết bị này.');
    }
  }
  return (
    <StorePage title="Chi tiết cửa hàng" back={navigation.goBack} state={state}>
      {s ? (
        <>
          <StorePhoto url={s.imageUrl} />
          <Text style={ui.title}>{s.name}</Text>
          <Text style={storeStyles.green}>{storeStatus(s, now)}</Text>
          {s.description ? <Text style={ui.body}>{s.description}</Text> : null}
          <Text style={ui.body}>
            {s.address || 'Chưa cập nhật địa chỉ'}
            {contact ? `\n${contact}` : ''}
          </Text>
          <View style={ui.row}>
            {s.phone ? (
              <ActionButton
                style={ui.grow}
                variant="secondary"
                title="Gọi ngay"
                onPress={() => open('tel:' + s.phone)}
              />
            ) : null}
            {s.address ? (
              <ActionButton
                style={ui.grow}
                variant="secondary"
                title="Chỉ đường"
                onPress={() =>
                  open(
                    'https://www.google.com/maps/search/?api=1&query=' +
                      encodeURIComponent(s.address),
                  )
                }
              />
            ) : null}
          </View>
          {error ? <Text style={ui.error}>{error}</Text> : null}
          <Text style={ui.heading}>Giờ hoạt động</Text>
          {week.map(({ label, day }) => (
            <DetailRow
              key={label}
              label={label}
              value={s.hours[day]?.replace('-', ' – ') || 'Nghỉ'}
            />
          ))}
          <Text style={ui.heading}>Ngày nghỉ sắp tới</Text>
          {days.length ? (
            days.map(date => (
              <DetailRow
                key={date}
                label={dateLabel(date)}
                value={s.closures[date]}
              />
            ))
          ) : (
            <Text style={ui.meta}>Chưa có ngày nghỉ bổ sung.</Text>
          )}
          <ActionButton
            textStyle={ui.grow}
            disabled={!s.active}
            title={
              route.params?.fromBooking
                ? 'Quay lại đặt lịch'
                : 'Đặt lịch tại đây'
            }
            onPress={() =>
              route.params?.fromBooking
                ? navigation.goBack()
                : navigation.navigate(ROUTES.CUSTOMER, {
                    screen: ROUTES.BOOKING,
                    params: { reset: Date.now() },
                  })
            }
          />
        </>
      ) : null}
    </StorePage>
  );
}
