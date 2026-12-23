import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  managerApi,
  type CustomerContact,
  type ManagerCustomerDetail,
} from '../api/managerApi';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { FormField } from '../components/FormField';
import { IconButton } from '../components/IconButton';
import { TopBar } from '../components/TopBar';
import { useToast } from '../context/ToastContext';
import { useApiData } from '../hooks/useApiData';
import { ROUTES } from '../navigation/routes';
import type { RootScreenProps } from '../navigation/types';
import { ui } from '../theme';
import { errorMessage, isNetworkFailure } from '../utils/errors';

export function ManageUserFormScreen({
  route,
  navigation,
}: RootScreenProps<'ManageUserForm'>) {
  const uid = route.params?.uid;
  const profile = useApiData(
    () =>
      uid === undefined ? Promise.resolve(null) : managerApi.getUserDetail(uid),
    `customer-form:${uid}`,
  );
  const { showSuccess } = useToast();

  function saved(customer: ManagerCustomerDetail) {
    if (!navigation.isFocused()) return;
    showSuccess(
      uid === undefined ? 'Đã thêm khách hàng.' : 'Đã lưu hồ sơ khách hàng.',
    );
    if (uid === undefined)
      navigation.replace(ROUTES.MANAGE_USER_DETAIL, { uid: customer.uid });
    else navigation.goBack();
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title={uid === undefined ? 'Thêm khách hàng' : 'Chỉnh sửa khách hàng'}
        manager
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại"
            onPress={navigation.goBack}
          />
        }
      />
      <ScrollView
        contentContainerStyle={ui.managerContent}
        keyboardShouldPersistTaps="handled"
      >
        {uid !== undefined && !profile.data ? (
          <DataState
            loading={profile.loading}
            error={profile.error}
            onRetry={profile.reload}
          />
        ) : (
          <CustomerEditor
            key={uid ?? 'new'}
            customer={profile.data}
            onSaved={saved}
            onOpen={id =>
              navigation.replace(ROUTES.MANAGE_USER_DETAIL, { uid: id })
            }
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function CustomerEditor({
  customer,
  onSaved,
  onOpen,
}: {
  customer: ManagerCustomerDetail | null;
  onSaved: (customer: ManagerCustomerDetail) => void;
  onOpen: (uid: number) => void;
}) {
  const creating = !customer;
  const editableEmail = creating || customer.kind === 'contact';
  const [draft, setDraft] = useState({
    name: customer?.name ?? '',
    email: customer?.email ?? '',
    phoneNumber: customer?.phoneNumber ?? '',
    address: customer?.address ?? '',
  });
  const [version, setVersion] = useState(customer?.version);
  const [errors, setErrors] = useState<
    Partial<Record<keyof typeof draft, string>>
  >({});
  const [message, setMessage] = useState('');
  const [match, setMatch] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [latest, setLatest] = useState<ManagerCustomerDetail | null>(null);
  const [retryCreate, setRetryCreate] = useState(false);
  const [blocked, setBlocked] = useState(
    !!customer && (!!customer.archivedAt || !customer.version),
  );
  const currentRequest = useRef<{ payload: string; id: string } | null>(null);
  const lastSent = useRef<CustomerContact | null>(null);
  const running = useRef(false);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  function change(field: keyof typeof draft, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setErrors(previous => ({ ...previous, [field]: undefined }));
    setMatch(undefined);
  }

  function contact(): CustomerContact | null {
    const name = draft.name.trim();
    const phoneNumber = draft.phoneNumber.trim();
    const email = draft.email.trim().toLowerCase();
    const address = draft.address.trim();
    const invalid: typeof errors = {};
    if (!name || name.length > 60)
      invalid.name = 'Nhập họ tên từ 1 đến 60 ký tự.';
    if (
      phoneNumber &&
      (!/^[+0-9() .-]{7,20}$/.test(phoneNumber) || !/[0-9]/.test(phoneNumber))
    )
      invalid.phoneNumber = 'Nhập số điện thoại hợp lệ.';
    if (
      editableEmail &&
      email &&
      (email.length > 100 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    )
      invalid.email = 'Nhập email hợp lệ.';
    if (creating && !phoneNumber && !email)
      invalid.phoneNumber = 'Nhập số điện thoại hoặc email liên hệ.';
    if (address.length > 160) invalid.address = 'Địa chỉ tối đa 160 ký tự.';
    setErrors(invalid);
    if (Object.keys(invalid).length) return null;
    return { name, phoneNumber, address, ...(editableEmail ? { email } : {}) };
  }

  async function save() {
    if (running.current || review || blocked) return;
    const fields = contact();
    if (!fields) return;
    setMessage('');
    setMatch(undefined);
    setBusy(true);
    running.current = true;
    lastSent.current = fields;
    try {
      let saved: ManagerCustomerDetail;
      if (customer && version) {
        saved = await managerApi.updateUser(customer.uid, {
          ...fields,
          version,
        });
      } else {
        const payload = JSON.stringify(fields);
        if (currentRequest.current?.payload !== payload) {
          currentRequest.current = {
            payload,
            id: `${Date.now().toString(36)}-${Math.random()
              .toString(36)
              .slice(2, 12)}-${Math.random().toString(36).slice(2, 10)}`,
          };
        }
        saved = await managerApi.createUser({
          ...fields,
          requestId: currentRequest.current.id,
        });
      }
      if (active.current) onSaved(saved);
    } catch (reason) {
      if (!active.current) return;
      const error = reason as {
        code?: string;
        status?: number;
        data?: { uid: number };
      };
      setMessage(errorMessage(reason));
      if (error.code === 'CUSTOMER_EMAIL_EXISTS') {
        setErrors(previous => ({ ...previous, email: errorMessage(reason) }));
        setMatch(error.data?.uid);
      }
      const uncertain = isNetworkFailure(reason) || error.status === 503;
      setRetryCreate(creating && uncertain);
      if (
        customer &&
        (uncertain ||
          error.code === 'CUSTOMER_VERSION_CONFLICT' ||
          error.status === 409) &&
        error.code !== 'CUSTOMER_EMAIL_EXISTS'
      )
        setReview(true);
      if (error.status === 404 || error.code === 'CUSTOMER_ARCHIVED')
        setBlocked(true);
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function checkLatest() {
    if (!customer || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const refreshed = await managerApi.getUserDetail(customer.uid);
      if (!active.current) return;
      const sent = lastSent.current;
      if (
        refreshed.version !== version &&
        !refreshed.archivedAt &&
        sent &&
        refreshed.name === sent.name &&
        (refreshed.phoneNumber || '') === sent.phoneNumber &&
        (refreshed.address || '') === sent.address &&
        (!editableEmail || (refreshed.email || '') === sent.email)
      ) {
        onSaved(refreshed);
        return;
      }
      setLatest(refreshed);
      setBlocked(!!refreshed.archivedAt || !refreshed.version);
      setMessage(
        refreshed.archivedAt
          ? 'Hồ sơ đã lưu trữ.'
          : 'Đối chiếu dữ liệu hiện tại trước khi lưu lại.',
      );
    } catch (reason) {
      if (active.current) setMessage(errorMessage(reason));
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  }

  const canEdit = !busy && !retryCreate && !blocked;
  return (
    <View style={ui.managerCard}>
      <FormField
        label="Họ và tên"
        value={draft.name}
        required
        maxLength={60}
        editable={canEdit}
        onChangeText={value => change('name', value)}
        error={errors.name}
      />
      <FormField
        label="Số điện thoại"
        value={draft.phoneNumber}
        maxLength={20}
        keyboardType="phone-pad"
        editable={canEdit}
        onChangeText={value => change('phoneNumber', value)}
        error={errors.phoneNumber}
      />
      <FormField
        label={editableEmail ? 'Email liên hệ' : 'Email đăng nhập'}
        value={draft.email}
        maxLength={100}
        autoCapitalize="none"
        keyboardType="email-address"
        editable={canEdit && editableEmail}
        onChangeText={value => change('email', value)}
        error={errors.email}
      />
      <FormField
        label="Địa chỉ"
        value={draft.address}
        maxLength={160}
        editable={canEdit}
        onChangeText={value => change('address', value)}
        error={errors.address}
      />
      {message && !errors.email ? (
        <Text accessibilityRole="alert" style={ui.error}>
          {message}
        </Text>
      ) : null}
      {match !== undefined ? (
        <ActionButton
          title="Mở hồ sơ trùng email"
          variant="secondary"
          onPress={() => onOpen(match)}
        />
      ) : null}
      {latest ? (
        <View style={ui.stack}>
          <Text style={ui.heading}>Thông tin đã lưu</Text>
          <Text style={ui.body}>{latest.name}</Text>
          <Text style={ui.meta}>
            {latest.phoneNumber || 'Chưa có số điện thoại'}
          </Text>
          <Text style={ui.meta}>{latest.email || 'Chưa có email'}</Text>
          <Text style={ui.meta}>{latest.address || 'Chưa có địa chỉ'}</Text>
          <ActionButton
            title="Tiếp tục với nội dung đang nhập"
            disabled={blocked}
            onPress={() => {
              setVersion(latest.version);
              setLatest(null);
              setReview(false);
              setMessage('');
            }}
          />
        </View>
      ) : review && !blocked ? (
        <ActionButton
          title="Tải hồ sơ để đối chiếu"
          loading={busy}
          variant="secondary"
          onPress={checkLatest}
        />
      ) : (
        <ActionButton
          title={retryCreate ? 'Thử lại yêu cầu tạo' : 'Lưu hồ sơ'}
          loading={busy}
          disabled={blocked}
          onPress={save}
        />
      )}
    </View>
  );
}
