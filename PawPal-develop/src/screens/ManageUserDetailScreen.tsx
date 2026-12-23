import React, { useRef, useState } from 'react';
import { Alert, FlatList, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { managerApi, type ManagerCustomerDetail } from '../api/managerApi';
import type { Appointment } from '../api/appointmentApi';
import { ActionButton } from '../components/ActionButton';
import { AppointmentCard } from '../components/AppointmentCard';
import { AppointmentDetails } from '../components/AppointmentDetails';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { IconButton } from '../components/IconButton';
import { PetPhoto } from '../components/PetPhoto';
import { TopBar } from '../components/TopBar';
import { useToast } from '../context/ToastContext';
import { useApiData } from '../hooks/useApiData';
import { useCustomerAppointments } from '../hooks/useCustomerAppointments';
import { ROUTES } from '../navigation/routes';
import type { RootScreenProps } from '../navigation/types';
import { ui } from '../theme';
import { dateLabel } from '../utils/appointments';
import { errorMessage } from '../utils/errors';
import { managerPetPhotoUrl } from '../utils/managerPets';

export function ManageUserDetailScreen({
  navigation,
  route,
}: RootScreenProps<'ManageUserDetail'>) {
  const { uid } = route.params;
  const profile = useApiData(
    () => managerApi.getUserDetail(uid),
    `customer:${uid}`,
  );
  const pets = useApiData(
    () => managerApi.getUserPets(uid),
    `customer-pets:${uid}`,
  );
  const history = useCustomerAppointments(uid);
  const [selected, setSelected] = useState<{
    uid: number;
    item: Appointment;
  } | null>(null);
  const [archiveError, setArchiveError] = useState('');
  const [archiving, setArchiving] = useState(false);
  const running = useRef(false);
  const { showSuccess } = useToast();
  const customer = profile.data;

  async function archive() {
    if (running.current) return;
    running.current = true;
    setArchiving(true);
    setArchiveError('');
    try {
      await managerApi.archiveUser(uid);
      showSuccess('Đã lưu trữ hồ sơ khách hàng.');
      if (navigation.isFocused()) navigation.goBack();
    } catch (reason) {
      setArchiveError(errorMessage(reason));
      if ((reason as { code?: string }).code === 'CUSTOMER_OPEN_APPOINTMENTS')
        history.reload();
    } finally {
      running.current = false;
      setArchiving(false);
    }
  }

  function confirmArchive() {
    if (!customer) return;
    Alert.alert(
      `Lưu trữ hồ sơ ${customer.name || customer.username || `khách #${uid}`}?`,
      'Thú cưng và các lịch cũ vẫn có thể tra cứu. Khách sẽ cần liên hệ cửa hàng để đặt lịch mới.',
      [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Lưu trữ', style: 'destructive', onPress: archive },
      ],
      { cancelable: true },
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Chi tiết khách hàng"
        manager
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại khách hàng"
            onPress={navigation.goBack}
          />
        }
      />
      <FlatList
        data={history.data?.items ?? []}
        keyExtractor={item => String(item.aid)}
        renderItem={({ item }) => (
          <AppointmentCard
            item={item}
            manager
            onDetail={() => setSelected({ uid, item })}
          />
        )}
        contentContainerStyle={ui.managerContent}
        ListHeaderComponent={
          <View style={ui.stack}>
            <Text style={ui.heading}>Hồ sơ</Text>
            <DataState
              loading={profile.loading}
              error={profile.error}
              onRetry={profile.reload}
            />
            {customer ? (
              <>
                <CustomerProfile customer={customer} />
                {!customer.archivedAt ? (
                  <View style={ui.wrap}>
                    <ActionButton
                      title="Chỉnh sửa"
                      icon="edit-2"
                      size="small"
                      disabled={archiving || !customer.version}
                      onPress={() =>
                        navigation.navigate(ROUTES.MANAGE_USER_FORM, { uid })
                      }
                    />
                    <ActionButton
                      title="Lưu trữ hồ sơ"
                      icon="archive"
                      size="small"
                      variant="danger"
                      loading={archiving}
                      onPress={confirmArchive}
                    />
                  </View>
                ) : null}
                {archiveError ? (
                  <Text accessibilityRole="alert" style={ui.error}>
                    {archiveError}
                  </Text>
                ) : null}
              </>
            ) : null}
            <Text style={ui.heading}>Thú cưng</Text>
            <DataState
              loading={pets.loading}
              error={pets.error}
              onRetry={pets.reload}
            />
            {pets.data?.map(pet => (
              <Pressable
                key={pet.petKey}
                accessibilityRole="button"
                accessibilityLabel={`Xem thú cưng ${pet.name}`}
                onPress={() =>
                  navigation.navigate(ROUTES.MANAGE_PET_DETAIL, {
                    petKey: pet.petKey,
                  })
                }
                style={({ pressed }) => [ui.managerCard, pressed && ui.pressed]}
              >
                <View style={ui.row}>
                  <PetPhoto
                    name={pet.name}
                    species={pet.species}
                    imageURL={managerPetPhotoUrl(pet.imageURL)}
                  />
                  <View style={ui.grow}>
                    <Text style={ui.heading}>{pet.name}</Text>
                    <Text style={ui.meta}>{pet.species}</Text>
                  </View>
                </View>
              </Pressable>
            ))}
            {pets.data?.length === 0 ? (
              <EmptyState message="Khách chưa có hồ sơ thú cưng." />
            ) : null}
            <Text style={ui.heading}>Lịch đã đặt</Text>
            {!history.data ? (
              <DataState
                loading={history.pending}
                error={history.error}
                onRetry={history.reload}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          history.data && !history.pending ? (
            <EmptyState message="Khách chưa có lịch hẹn." />
          ) : null
        }
        ListFooterComponent={
          history.data?.hasNext ? (
            <View style={ui.stack}>
              {history.error ? (
                <Text accessibilityRole="alert" style={ui.error}>
                  {history.error}
                </Text>
              ) : null}
              <ActionButton
                title={
                  history.error
                    ? 'Thử tải lại trang lịch hẹn'
                    : 'Tải thêm lịch hẹn'
                }
                onPress={history.loadMore}
                loading={history.pending}
                variant="secondary"
              />
            </View>
          ) : null
        }
      />
      <AppointmentDetails
        item={selected?.uid === uid ? selected.item : null}
        onClose={() => setSelected(null)}
      />
    </SafeAreaView>
  );
}

function CustomerProfile({ customer }: { customer: ManagerCustomerDetail }) {
  const name = customer.name || customer.username || `Khách #${customer.uid}`;
  const labels = {
    contact: 'Hồ sơ tại quầy',
    firebase: 'Tài khoản ứng dụng',
    legacy: 'Tài khoản website',
  };
  const fields = [
    ...(customer.username ? [['Tên tài khoản', customer.username]] : []),
    ['Email', customer.email],
    ['Số điện thoại', customer.phoneNumber],
    ['Địa chỉ', customer.address],
    [
      'Ngày tạo hồ sơ',
      customer.registrationTime ? dateLabel(customer.registrationTime) : null,
    ],
  ];
  return (
    <View style={ui.managerCard}>
      <View style={ui.row}>
        {customer.imageURL ? (
          <Image
            source={{ uri: managerPetPhotoUrl(customer.imageURL) }}
            style={ui.photo}
            accessibilityLabel={name}
          />
        ) : null}
        <View style={ui.grow}>
          <Text style={ui.heading}>{name}</Text>
          <Text style={ui.meta}>{labels[customer.kind]}</Text>
          {customer.archivedAt ? (
            <Text style={ui.meta}>
              Đã lưu trữ {dateLabel(customer.archivedAt)}
            </Text>
          ) : null}
        </View>
      </View>
      {fields.map(([label, value]) => (
        <View key={label}>
          <Text style={ui.meta}>{label}</Text>
          <Text style={ui.body}>{value || 'Chưa có thông tin'}</Text>
        </View>
      ))}
    </View>
  );
}
