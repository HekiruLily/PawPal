import React from 'react';
import { Text, View } from 'react-native';
import type { Groomer } from '../api/groomerApi';
import { FormField } from './FormField';
import { PhotoPicker } from './PhotoPicker';
import { ActionButton } from './ActionButton';
import { ui } from '../theme';
type Props = {
  value: Partial<Groomer>;
  busy: boolean;
  uploading: boolean;
  uploadError: string;
  error: string;
  onChange: <K extends keyof Groomer>(key: K, value: Groomer[K]) => void;
  onChooseImage: () => Promise<string | undefined>;
  onSubmit: () => void;
  onCancel: () => void;
};
export function GroomerForm({
  value: groomer,
  busy,
  uploading,
  uploadError,
  error,
  onChange,
  onChooseImage,
  onSubmit,
  onCancel,
}: Props) {
  return (
    <View style={ui.stack}>
      <FormField
        label="Tên nhân viên"
        required
        value={groomer.name}
        onChangeText={value => onChange('name', value)}
        maxLength={50}
        editable={!busy}
      />
      <FormField
        label="Giới tính"
        required
        value={groomer.gender}
        options={['Nam', 'Nữ', 'Khác']}
        onChangeText={value => onChange('gender', value)}
        editable={!busy}
      />
      <FormField
        label="Chức danh"
        value={groomer.title || ''}
        onChangeText={value => onChange('title', value)}
        maxLength={50}
        editable={!busy}
      />
      <FormField
        label="Số năm kinh nghiệm"
        required
        value={String(groomer.experienceYears ?? 0)}
        onChangeText={value => onChange('experienceYears', Number(value))}
        keyboardType="number-pad"
        editable={!busy}
      />
      <FormField
        label="Chuyên môn (ngăn cách bằng dấu phẩy)"
        value={groomer.specialties || ''}
        onChangeText={value => onChange('specialties', value)}
        maxLength={500}
        editable={!busy}
      />
      <FormField
        label="Hạng nhân viên"
        value={String(groomer.rank ?? 1)}
        onChangeText={value => onChange('rank', Number(value))}
        keyboardType="number-pad"
        editable={!busy}
      />
      <FormField
        label="Số điện thoại"
        value={groomer.phoneNumber || ''}
        onChangeText={value => onChange('phoneNumber', value)}
        keyboardType="phone-pad"
        maxLength={20}
        editable={!busy}
      />
      <FormField
        label="Địa chỉ"
        value={groomer.address || ''}
        onChangeText={value => onChange('address', value)}
        maxLength={160}
        editable={!busy}
      />
      <FormField
        label="Mô tả"
        value={groomer.description || ''}
        onChangeText={value => onChange('description', value)}
        multiline
        maxLength={255}
        editable={!busy}
      />
      <PhotoPicker
        imageURL={groomer.imageURL || ''}
        uploading={uploading}
        error={uploadError}
        disabled={busy}
        onChoose={async () => {
          const url = await onChooseImage();
          if (url) onChange('imageURL', url);
        }}
      />
      {error ? (
        <Text style={ui.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <ActionButton
        title="Lưu nhân viên"
        loading={busy}
        disabled={uploading}
        onPress={onSubmit}
      />
      <ActionButton
        title="Hủy"
        variant="secondary"
        disabled={busy || uploading}
        onPress={() => onCancel()}
      />
    </View>
  );
}
