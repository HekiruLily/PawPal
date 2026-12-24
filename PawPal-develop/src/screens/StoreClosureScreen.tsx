import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { ActionButton } from '../components/ActionButton';
import { CalendarField } from '../components/BookingDatePicker';
import { FormField } from '../components/FormField';
import { StorePage, storeStyles } from '../components/StorePage';
import { closures } from '../utils/store';
import { dateLabel, storeDate, validBookingDate } from '../utils/appointments';
import { storeApi } from '../api/storeApi';
import { useManagerStore, useSaveChanges } from '../hooks/useStore';
import type { RootScreenProps } from '../navigation/types';
import { ui } from '../theme';

export function StoreClosureScreen({
  navigation,
  route,
}: RootScreenProps<'StoreClosure'>) {
  const state = useManagerStore(route.params?.store ?? null),
    s = state.data,
    mutation = useSaveChanges();
  const [date, setDate] = useState(storeDate());
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState<string>();
  const [editVersion, setEditVersion] = useState<number>();
  const stale = editVersion !== undefined && editVersion !== s?.version;
  const days = s ? closures(s) : [];
  function reset() {
    setEditing(undefined);
    setEditVersion(undefined);
    setReason('');
    setDate(storeDate());
  }
  function refresh() {
    reset();
    state.reload();
  }
  return (
    <StorePage manager title="Ngày nghỉ" state={state} back={navigation.goBack}>
      <Text style={ui.heading}>Ngày nghỉ sắp tới</Text>
      {!days.length ? (
        <Text style={ui.meta}>Chưa có ngày nghỉ bổ sung.</Text>
      ) : null}
      {s
        ? days.map(d => (
            <View key={d} style={ui.card}>
              <Text style={ui.label}>
                {dateLabel(d)} · {s.closures[d]}
              </Text>
              <View style={ui.row}>
                <ActionButton
                  size="small"
                  title="Sửa"
                  variant="secondary"
                  disabled={mutation.busy || state.refreshing}
                  onPress={() => {
                    setDate(d);
                    setEditing(d);
                    setEditVersion(s.version);
                    setReason(s.closures[d]);
                  }}
                />
                <ActionButton
                  size="small"
                  title="Xóa"
                  variant="text"
                  disabled={mutation.busy || state.refreshing}
                  onPress={() =>
                    Alert.alert(
                      'Mở lại ngày ' + dateLabel(d) + '?',
                      undefined,
                      [
                        { text: 'Giữ lại' },
                        {
                          text: 'Xóa ngày nghỉ',
                          onPress: () =>
                            mutation.save(
                              () => storeApi.remove(s.version, d),
                              refresh,
                            ),
                        },
                      ],
                    )
                  }
                />
              </View>
            </View>
          ))
        : null}
      <CalendarField
        label="Ngày nghỉ"
        date={date}
        onChange={setDate}
        disabled={mutation.busy || state.refreshing}
      />
      <FormField
        style={storeStyles.input}
        label="Lý do"
        value={reason}
        placeholder="Ví dụ: Bảo trì cửa hàng"
        onChangeText={setReason}
        maxLength={160}
      />
      {stale ? (
        <Text style={ui.error} accessibilityRole="alert">
          Lịch cửa hàng đã thay đổi. Hãy tải lại trước khi sửa ngày nghỉ.
        </Text>
      ) : null}
      {mutation.error ? <Text style={ui.error}>{mutation.error}</Text> : null}
      <ActionButton
        title={editing ? 'Lưu ngày nghỉ' : 'Thêm ngày nghỉ'}
        disabled={
          stale || state.refreshing || !reason.trim() || !validBookingDate(date)
        }
        loading={mutation.busy}
        onPress={() =>
          s &&
          !stale &&
          validBookingDate(date) &&
          reason.trim() &&
          mutation.save(
            () => storeApi.closure(s.version, date, reason, editing),
            refresh,
          )
        }
      />
      {editing || mutation.error ? (
        <ActionButton title="Hủy và tải lại" variant="text" onPress={refresh} />
      ) : null}
    </StorePage>
  );
}
