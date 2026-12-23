import React, { useState } from 'react';
import Feather from 'react-native-vector-icons/Feather';
import { Pressable, StyleSheet, Alert, Text } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import {
  StorePage,
  StorePhoto,
  StoreCheckbox,
  storeStyles,
  ImagePickerButton,
} from '../components/StorePage';
import { FormField } from '../components/FormField';
import { ActionButton } from '../components/ActionButton';
import { useStore, useSaveChanges } from '../hooks/useStore';
import { useImageUpload } from '../hooks/useImageUpload';
import { PREVIEW_FRESH_MS } from '../hooks/useApiData';
import { storeApi, StoreInfo } from '../api/storeApi';
import { ROUTES } from '../navigation/routes';
import type { RootScreenProps } from '../navigation/types';
import { ui, colors } from '../theme';

export function ManageStoreScreen({
  navigation,
}: RootScreenProps<'ManageStore'>) {
  const state = useStore(null, PREVIEW_FRESH_MS, true),
    upload = useImageUpload(),
    mutation = useSaveChanges();
  const [draft, setDraft] = useState<StoreInfo | null>(null);
  const s = draft || state.data;
  usePreventRemove(!!draft, ({ data }) =>
    Alert.alert('Bỏ thay đổi chưa lưu?', undefined, [
      { text: 'Ở lại' },
      { text: 'Bỏ thay đổi', onPress: () => navigation.dispatch(data.action) },
    ]),
  );
  function change(patch: Partial<StoreInfo>) {
    if (s) setDraft({ ...s, ...patch });
  }
  function save() {
    if (!s) return;
    const {
      version,
      name,
      phone,
      address,
      email,
      description,
      imageUrl,
      active,
    } = s;
    mutation.save(
      () =>
        storeApi.update({
          version,
          name,
          phone: phone.replace(/\s/g, ''),
          address,
          email,
          description,
          imageUrl,
          active,
        }),
      () => {
        setDraft(null);
        state.reload();
        Alert.alert('Đã lưu thông tin cửa hàng');
      },
    );
  }
  return (
    <StorePage
      title="Quản lý cửa hàng"
      back={navigation.goBack}
      manager
      state={state}
    >
      {s ? (
        <>
          <StorePhoto url={s.imageUrl} />
          <ImagePickerButton
            upload={upload}
            onPick={imageUrl => change({ imageUrl })}
          />
          {(
            [
              ['Giờ hoạt động', 'clock', ROUTES.WORKING_HOURS],
              ['Ngày nghỉ', 'calendar', ROUTES.STORE_CLOSURE],
            ] as const
          ).map(([title, icon, route]) => (
            <Pressable
              key={route}
              accessibilityLabel={title}
              accessibilityRole="button"
              disabled={!!draft}
              style={styles.link}
              onPress={() =>
                state.data && navigation.navigate(route, { store: state.data })
              }
            >
              <Feather name={icon} size={16} color={colors.button} />
              <Text style={[ui.label, ui.grow]}>{title}</Text>
              <Feather name="chevron-right" size={18} color={colors.ink} />
            </Pressable>
          ))}
          {draft ? (
            <Text style={ui.meta}>
              Lưu hoặc hủy thay đổi trước khi chỉnh lịch cửa hàng.
            </Text>
          ) : null}
          <StoreCheckbox
            label="Nhận lịch mới"
            checked={s.active}
            disabled={mutation.busy}
            onPress={() => change({ active: !s.active })}
          />
          <FormField
            style={storeStyles.input}
            label="Tên cửa hàng"
            required
            maxLength={80}
            value={s.name}
            onChangeText={name => change({ name })}
          />
          <FormField
            style={storeStyles.input}
            label="Địa chỉ"
            required
            maxLength={200}
            value={s.address}
            onChangeText={address => change({ address })}
          />
          <FormField
            style={storeStyles.input}
            label="Hotline"
            keyboardType="phone-pad"
            value={s.phone}
            onChangeText={phone => change({ phone })}
          />
          <FormField
            style={storeStyles.input}
            label="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            value={s.email}
            onChangeText={email => change({ email })}
          />
          <FormField
            style={storeStyles.input}
            label="Giới thiệu"
            multiline
            maxLength={1000}
            value={s.description}
            onChangeText={description => change({ description })}
          />
          {mutation.error ? (
            <Text style={ui.error}>{mutation.error}</Text>
          ) : null}
          <ActionButton
            title="Lưu thay đổi"
            onPress={save}
            loading={mutation.busy}
            disabled={
              !draft ||
              state.refreshing ||
              upload.uploading ||
              !s.name.trim() ||
              !s.address.trim()
            }
          />
          {draft ? (
            <ActionButton
              variant="text"
              disabled={mutation.busy}
              title="Hủy thay đổi"
              onPress={() => {
                setDraft(null);
                state.reload();
              }}
            />
          ) : null}
        </>
      ) : null}
    </StorePage>
  );
}

const styles = StyleSheet.create({
  link: { ...ui.row, minHeight: 46, paddingHorizontal: 10 },
});
