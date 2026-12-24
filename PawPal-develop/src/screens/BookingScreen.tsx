import { Thumbnail } from '../components/Thumbnail';
import { useStore } from '../hooks/useStore';
import { hoursFor } from '../utils/store';
import type { CustomerScreenProps } from '../navigation/types';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from 'react-native-vector-icons/Feather';
import { useAuth } from '../context/AuthContext';
import { usePets } from '../hooks/usePets';
import { useServices } from '../hooks/useServices';
import { useGroomers } from '../hooks/useGroomers';
import { useBooking } from '../hooks/useBooking';
import { useProfile } from '../hooks/useProfile';
import { useImageUpload } from '../hooks/useImageUpload';
import {
  selectionConflict,
  dateLabel,
  storeDate,
  timeLabel,
  validBookingDate,
} from '../utils/appointments';
import { formatCurrency, servicePrice } from '../utils/currency';
import { isVeterinaryGroomer } from '../utils/groomers';
import { servicePhoto } from '../components/ServiceCard';
import { TopBar } from '../components/TopBar';
import { IconButton } from '../components/IconButton';
import { ActionButton } from '../components/ActionButton';
import { FormField } from '../components/FormField';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { PetForm } from '../components/PetForm';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { BookingProgress } from '../components/BookingProgress';
import { BookingDatePicker } from '../components/BookingDatePicker';
import { BookingTimeSlots } from '../components/BookingTimeSlots';
import { ROUTES } from '../navigation/routes';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';

const titles = [
  'Đặt lịch cho bé nào?',
  'Bé cần dịch vụ gì?',
  'Chọn ngày và giờ',
  'Kiểm tra lịch hẹn',
];
export function BookingScreen({
  navigation,
  route,
}: CustomerScreenProps<'Booking'>) {
  const { user } = useAuth();
  const pets = usePets(user!.uid);
  const services = useServices();
  const staff = useGroomers(false);
  const profile = useProfile();
  const image = useImageUpload();
  const [step, setStep] = useState(0);
  const [petId, setPetId] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [groomerId, setGroomerId] = useState<number | undefined>();
  const [date, setDate] = useState(storeDate());
  const store = useStore();
  const range =
    store.data && validBookingDate(date)
      ? hoursFor(store.data, date)
      : undefined;
  const [editor, setEditor] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const edit = route.params?.edit;
  useEffect(() => {
    setStep(0);
    setSelectionError('');
    setPetId(edit?.firebasePetId || '');
    setIds(
      edit
        ? (edit.items || []).map(item => item.firebaseServiceId).filter(Boolean)
        : route.params?.serviceId
        ? [route.params.serviceId]
        : [],
    );
    setGroomerId(edit?.groomerId || route.params?.groomerId);
    setDate(edit?.startTime?.slice(0, 10) || storeDate());
  }, [route.params, edit]);
  const selected = services.allItems.filter(item => ids.includes(item.id));
  const pet = pets.items.find(item => item.id === petId);
  const missing =
    !services.loading && !services.error && selected.length !== ids.length;
  const conflict = selectionConflict(selected);
  const eligible = (staff.data || []).filter(
    person =>
      person.acceptingAppointments !== false &&
      (!selected.length ||
        isVeterinaryGroomer(person) === (selected[0].category === 'Sức khỏe')),
  );
  const invalidStaff =
    !!groomerId &&
    !!staff.data &&
    !eligible.some(person => person.gid === groomerId);
  const booking = useBooking(
    pet?.id || '',
    selected,
    date,
    groomerId,
    step >= 2 &&
      !!range &&
      !store.loading &&
      !store.error &&
      !services.error &&
      !missing &&
      !conflict &&
      !invalidStaff &&
      validBookingDate(date),
    edit,
  );
  const duration =
    booking.quote?.durationMinutes ??
    selected.reduce((sum, item) => sum + item.duration, 0);
  const amount =
    booking.quote?.totalPrice ??
    selected.reduce((sum, item) => sum + servicePrice(item).total, 0);
  const chosenStaff = (staff.data || []).find(
    item => item.gid === (booking.slot?.groomerId || groomerId),
  );
  const preferred = staff.data?.find(item => item.gid === groomerId);
  function toggle(id: string) {
    setSelectionError('');
    const next = ids.includes(id)
      ? ids.filter(value => value !== id)
      : [...ids, id];
    const items = services.allItems.filter(item => next.includes(item.id));
    const problem = selectionConflict(items);
    if (problem && !ids.includes(id)) {
      setSelectionError(problem);
      return;
    }
    setIds(next);
  }
  const dateValid = validBookingDate(date);
  const canNext =
    step > 0 && (services.error || services.loading || missing || conflict)
      ? false
      : step === 0
      ? !!pet
      : step === 1
      ? selected.length > 0 && !missing && !conflict
      : step === 2
      ? !!range && !!booking.slot && !!booking.quote && dateValid
      : !!range && !!booking.slot && !!profile.profile?.phoneNumber;
  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title={edit ? 'Sửa lịch hẹn' : 'Đặt lịch'}
        left={
          <IconButton
            name="arrow-left"
            label={step ? 'Quay lại' : 'Đóng đặt lịch'}
            onPress={() => {
              if (!booking.busy)
                step ? setStep(step - 1) : navigation.navigate(ROUTES.HOME);
            }}
          />
        }
      />
      <ScrollView
        key={step}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <BookingProgress step={step} />
        <Text accessibilityRole="header" style={styles.heading}>
          {titles[step]}
        </Text>
        {step === 0 ? (
          <>
            <Text style={ui.meta}>Chọn một hồ sơ thú cưng.</Text>
            <DataState
              loading={pets.loading}
              error={pets.error}
              onRetry={pets.retry}
            />
            {pets.items.map(item => (
              <Pressable
                key={item.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: petId === item.id }}
                onPress={() => setPetId(item.id)}
                style={[styles.option, petId === item.id && styles.selected]}
              >
                <Thumbnail
                  size={180}
                  source={
                    item.imageURL
                      ? { uri: item.imageURL }
                      : item.species === 'Mèo'
                      ? require('../../assets/images/ear.jpg')
                      : require('../../assets/images/golden.jpg')
                  }
                  style={styles.petPhoto}
                />
                <View style={ui.grow}>
                  <Text style={ui.heading}>{item.name}</Text>
                  <Text style={ui.meta}>
                    {item.species} · {item.age} tuổi · {item.size}
                  </Text>
                </View>
                <Feather
                  name={petId === item.id ? 'check-circle' : 'circle'}
                  size={22}
                  color={colors.tealDark}
                />
              </Pressable>
            ))}
            {!pets.loading && !pets.error && !pets.items.length ? (
              <EmptyState
                title="Chưa có thú cưng"
                message="Thêm hồ sơ để bắt đầu đặt lịch."
              />
            ) : null}
            {edit && !pet && !pets.loading ? (
              <Text style={ui.error}>
                Hồ sơ trong lịch này chưa được liên kết với tài khoản Firebase.
              </Text>
            ) : null}
            <ActionButton
              title="Thêm thú cưng"
              icon="plus"
              variant="secondary"
              onPress={() => setEditor(true)}
            />
          </>
        ) : null}
        {step === 1 ? (
          <>
            <Text style={ui.meta}>Bạn có thể chọn nhiều dịch vụ phù hợp.</Text>
            <DataState
              loading={services.loading}
              error={services.error}
              onRetry={services.retry}
            />
            {missing ? (
              <ActionButton
                title="Dịch vụ không còn khả dụng · Bỏ mục đã ngưng"
                onPress={() => setIds(selected.map(item => item.id))}
              />
            ) : null}
            {conflict ? <Text style={ui.error}>{conflict}</Text> : null}
            {preferred && (
              <View style={styles.preferred}>
                <Feather name="users" color={colors.tealDark} size={16} />
                <Text style={[ui.grow, ui.label]}>{preferred.name}</Text>
                <ActionButton
                  title="Đổi nhân viên"
                  variant="secondary"
                  size="small"
                  onPress={() => setGroomerId(undefined)}
                />
              </View>
            )}
            {services.allItems.map(item => (
              <Pressable
                key={item.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ids.includes(item.id) }}
                onPress={() => toggle(item.id)}
                style={[
                  styles.option,
                  ids.includes(item.id) && styles.selected,
                ]}
              >
                <Feather
                  name={ids.includes(item.id) ? 'check-square' : 'square'}
                  size={22}
                  color={colors.tealDark}
                />
                <Thumbnail
                  size={180}
                  source={servicePhoto(item)}
                  style={styles.petPhoto}
                />
                <View style={ui.grow}>
                  <Text style={ui.heading}>{item.name}</Text>
                  <Text style={styles.price}>
                    {formatCurrency(servicePrice(item).total)} · {item.duration}{' '}
                    phút
                  </Text>
                </View>
              </Pressable>
            ))}
            {!services.loading &&
            !services.error &&
            !services.allItems.length ? (
              <EmptyState message="Chưa có dịch vụ đang mở." />
            ) : null}
            {selectionError ? (
              <Text accessibilityRole="alert" style={ui.error}>
                {selectionError}
              </Text>
            ) : null}
          </>
        ) : null}
        {step === 2 ? (
          <>
            <ActionButton
              variant="text"
              size="small"
              title={store.data?.address || 'Xem thông tin cửa hàng'}
              onPress={() =>
                navigation.navigate(ROUTES.STORE_DETAIL, {
                  fromBooking: true,
                  store: store.data,
                })
              }
            />
            <DataState
              loading={store.loading}
              error={store.error}
              onRetry={store.reload}
            />
            {store.data && dateValid ? (
              <Text style={ui.meta}>
                {range
                  ? 'Giờ cửa hàng: ' + range + ' · Việt Nam'
                  : 'Cửa hàng nghỉ hoặc tạm ngưng nhận lịch.'}
              </Text>
            ) : null}
            {services.error ? (
              <DataState
                loading={services.loading}
                error={services.error}
                onRetry={services.retry}
              />
            ) : null}
            {invalidStaff ? (
              <Text style={ui.error}>
                Chọn lại nhân viên phù hợp với dịch vụ.
              </Text>
            ) : null}
            {missing || conflict ? (
              <ActionButton
                title="Dịch vụ đã thay đổi · Chọn lại"
                onPress={() => setStep(1)}
              />
            ) : null}
            <FormField
              label="Nhân viên"
              value={
                groomerId
                  ? (staff.data || []).find(item => item.gid === groomerId)
                      ?.name || 'Nhân viên đã chọn'
                  : 'Bất kỳ nhân viên phù hợp'
              }
              options={[
                'Bất kỳ nhân viên phù hợp',
                ...eligible.map(item => `${item.name} · #${item.gid}`),
              ]}
              onChangeText={value =>
                setGroomerId(
                  value.includes(' · #')
                    ? Number(value.split(' · #').pop())
                    : undefined,
                )
              }
            />
            <DataState
              loading={staff.loading}
              error={staff.error}
              onRetry={staff.reload}
            />
            <BookingDatePicker
              isClosed={day => !!store.data && !hoursFor(store.data, day)}
              date={date}
              dateValid={dateValid}
              onChange={setDate}
            />
            {dateValid ? (
              <DataState
                loading={booking.loading}
                error={booking.error}
                onRetry={booking.retry}
              />
            ) : null}
            <BookingTimeSlots
              slots={dateValid ? booking.slots : []}
              selected={booking.slot}
              onSelect={booking.setSlot}
            />
            {dateValid &&
            !invalidStaff &&
            !missing &&
            !conflict &&
            !services.error &&
            !booking.loading &&
            !booking.error &&
            !booking.slots.length ? (
              <EmptyState
                title="Chưa có giờ trống"
                message="Thử ngày khác hoặc chọn nhân viên bất kỳ."
              />
            ) : null}
          </>
        ) : null}
        {step === 3 ? (
          <>
            <View style={ui.card}>
              {[
                ['Địa điểm', store.data?.address || store.data?.name],
                ['Thú cưng', pet?.name],
                ['Dịch vụ', selected.map(item => item.name).join(' + ')],
                [
                  'Ngày giờ',
                  booking.slot
                    ? `${dateLabel(booking.slot.startTime)} · ${timeLabel(
                        booking.slot.startTime,
                      )}`
                    : 'Chọn lại giờ',
                ],
                ['Nhân viên', chosenStaff?.name || 'Nhân viên phù hợp'],
                ['Thời lượng', `${duration} phút`],
                ['Tạm tính', formatCurrency(booking.quote?.subtotal || 0)],
                ['Giảm giá', formatCurrency(booking.quote?.discount || 0)],
                ['Tổng tiền', formatCurrency(amount)],
              ].map(([label, value]) => (
                <View key={label} style={styles.reviewRow}>
                  <Text style={styles.reviewLabel}>{label}</Text>
                  <Text style={styles.reviewValue}>{value}</Text>
                </View>
              ))}
            </View>
            <View style={ui.card}>
              <Text style={ui.heading}>Thông tin liên hệ</Text>
              <Text style={ui.body}>{profile.profile?.name || user?.name}</Text>
              <Text style={ui.meta}>
                {profile.profile?.phoneNumber || 'Chưa có số điện thoại'}
              </Text>
              <Text style={ui.meta}>{user?.email}</Text>
              <ActionButton
                title="Cập nhật hồ sơ"
                variant="text"
                onPress={() => navigation.navigate(ROUTES.PROFILE)}
              />
            </View>
            <Text style={ui.help}>
              Cửa hàng sẽ xác nhận yêu cầu. Vui lòng kiểm tra thông tin và đến
              đúng giờ hẹn.
            </Text>
            {booking.error ? (
              <Text style={ui.error} accessibilityRole="alert">
                {booking.error}
              </Text>
            ) : null}
            {!booking.slot ? (
              <ActionButton
                title="Chọn lại giờ và kiểm tra giá"
                variant="secondary"
                onPress={() => {
                  setStep(2);
                  booking.retry();
                }}
              />
            ) : null}
          </>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        {amount > 0 && (
          <View style={ui.between}>
            <Text style={ui.meta}>Tạm tính · {duration} phút</Text>
            <Text style={styles.total}>{formatCurrency(amount)}</Text>
          </View>
        )}
        <ActionButton
          title={
            step === 3
              ? edit
                ? 'Lưu thay đổi'
                : 'Gửi yêu cầu đặt lịch'
              : step === 2
              ? 'Kiểm tra lịch hẹn'
              : 'Tiếp tục'
          }
          loading={booking.busy}
          disabled={!canNext}
          onPress={async () => {
            if (step < 3) setStep(step + 1);
            else {
              const result = await booking.submit(edit);
              if (result)
                navigation.navigate(ROUTES.BOOKING_SUCCESS, {
                  appointment: result,
                  edited: !!edit,
                });
            }
          }}
        />
      </View>
      <BottomSheetModal
        title="Thêm thú cưng"
        visible={editor}
        busy={pets.busy || image.uploading}
        onClose={() => setEditor(false)}
      >
        {editor ? (
          <PetForm
            busy={pets.busy}
            error={pets.actionError}
            uploading={image.uploading}
            uploadError={image.error}
            onChooseImage={image.selectImage}
            onCancel={() => setEditor(false)}
            onSubmit={async draft => {
              if (await pets.save(draft)) setEditor(false);
            }}
          />
        ) : null}
      </BottomSheetModal>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  heading: { ...ui.title, fontSize: 25, lineHeight: 29, letterSpacing: -1.35 },
  content: { ...ui.content, paddingTop: 13, gap: 12 },
  option: {
    ...ui.row,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
    padding: 12,
    backgroundColor: colors.card,
  },
  selected: { borderColor: colors.tealDark, backgroundColor: colors.tealLight },
  preferred: {
    ...ui.card,
    ...ui.row,
    padding: 8,
    backgroundColor: colors.surface,
    borderRadius: 12,
  },
  petPhoto: { width: 56, height: 56, borderRadius: 12 },
  price: { ...ui.body, fontSize: 13, fontFamily: fonts.bold },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 10,
    backgroundColor: colors.nav,
  },
  total: { ...ui.heading, fontSize: 16, lineHeight: 21 },
  reviewRow: { ...ui.row, alignItems: 'flex-start' },
  reviewLabel: { ...ui.meta, width: 87 },
  reviewValue: { ...ui.body, flex: 1, textAlign: 'right' },
});
