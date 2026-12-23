import React, { useState } from 'react';
import { View, Text, Alert, StyleSheet } from 'react-native';
import { ActionButton } from '../components/ActionButton';
import { FormField } from '../components/FormField';
import { StorePage, StoreCheckbox } from '../components/StorePage';
import { week } from '../utils/store';
import { storeApi, Store } from '../api/storeApi';
import { useManagerStore, useSaveChanges } from '../hooks/useStore';
import type { RootScreenProps } from '../navigation/types';
import { ui } from '../theme';

const styles = StyleSheet.create({
  card: { ...ui.card, paddingTop: 6, gap: 5 },
  times: { ...ui.row, alignItems: 'flex-start' },
});
const times = Array.from(
  { length: 48 },
  (_, i) =>
    String(Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00'),
);
export function WorkingHoursScreen({
  navigation,
  route,
}: RootScreenProps<'WorkingHours'>) {
  const state = useManagerStore(route.params?.store ?? null),
    mutation = useSaveChanges();
  const [draft, setDraft] = useState<Store | null>(null);
  const s = draft || state.data;
  function update(day: number, range?: string) {
    if (!s) return;
    const hours = { ...s.hours };
    if (range) hours[day] = range;
    else delete hours[day];
    setDraft({ ...s, hours });
  }
  const stale = !!draft && !!state.data && draft.version !== state.data.version;
  const invalid = Object.values(s?.hours || {}).some(
    range => range.slice(0, 5) >= range.slice(6),
  );
  return (
    <StorePage
      manager
      title="Giờ hoạt động"
      state={state}
      back={navigation.goBack}
    >
      <Text style={ui.meta}>
        Khung giờ mới áp dụng cho lịch đặt sau khi lưu. Bỏ chọn ngày cửa hàng
        nghỉ.
      </Text>
      {s
        ? week.map(({ label, day }) => {
            const range = s.hours[day],
              [start, end] = (range || '08:00-18:00').split('-');
            return (
              <View key={day} style={styles.card}>
                <StoreCheckbox
                  label={label}
                  checked={!!range}
                  disabled={mutation.busy}
                  onPress={() =>
                    update(
                      day,
                      range
                        ? undefined
                        : state.data?.hours[day] || '08:00-18:00',
                    )
                  }
                />
                {range ? (
                  <View style={styles.times}>
                    <View style={ui.grow}>
                      <FormField
                        label="Mở cửa"
                        options={times}
                        clock
                        editable={!mutation.busy}
                        value={start}
                        onChangeText={v => update(day, v + '-' + end)}
                      />
                    </View>
                    <View style={ui.grow}>
                      <FormField
                        label="Đóng cửa"
                        options={times}
                        clock
                        editable={!mutation.busy}
                        value={end}
                        onChangeText={v => update(day, start + '-' + v)}
                      />
                    </View>
                  </View>
                ) : null}
                {range && start >= end ? (
                  <Text style={ui.error}>
                    Giờ đóng cửa phải sau giờ mở cửa.
                  </Text>
                ) : null}
              </View>
            );
          })
        : null}
      {stale ? (
        <Text accessibilityRole="alert" style={ui.error}>
          Lịch cửa hàng đã thay đổi. Hãy kiểm tra bản nháp trước khi hủy và tải
          lại.
        </Text>
      ) : null}
      {mutation.error ? <Text style={ui.error}>{mutation.error}</Text> : null}
      <ActionButton
        title="Lưu thay đổi"
        disabled={!draft || stale || invalid || state.refreshing}
        loading={mutation.busy}
        onPress={() =>
          draft &&
          mutation.save(
            () => storeApi.hours(draft.version, draft.hours),
            () => {
              Alert.alert('Đã lưu giờ hoạt động');
              navigation.goBack();
            },
          )
        }
      />
      {draft ? (
        <ActionButton
          variant="text"
          title="Hủy thay đổi và tải lại"
          onPress={() => {
            setDraft(null);
            state.reload();
          }}
        />
      ) : null}
    </StorePage>
  );
}
