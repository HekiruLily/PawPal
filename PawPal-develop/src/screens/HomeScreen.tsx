import { useStoreClock } from '../hooks/useStore';
import { storeStatus } from '../utils/store';
import type { CustomerScreenProps } from '../navigation/types';
import React from 'react';
import {
  Image,
  useWindowDimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from 'react-native-vector-icons/Feather';
import FontAwesome from 'react-native-vector-icons/FontAwesome';
import { useAuth } from '../context/AuthContext';
import { useServices } from '../hooks/useServices';
import { useProfile } from '../hooks/useProfile';
import { useCustomerHome } from '../hooks/useAppointments';
import { GroomerCard } from '../components/GroomerCard';
import { HomeHeroCarousel } from '../components/HomeHeroCarousel';
import {
  storeDate,
  effectiveStatus,
  dateLabel,
  timeLabel,
  appointmentServices,
} from '../utils/appointments';
import { formatCurrency, servicePrice } from '../utils/currency';
import { AppointmentDetails } from '../components/AppointmentDetails';
import { servicePhoto } from '../components/ServiceCard';
import { StatusPill } from '../components/StatusPill';
import { TopBar } from '../components/TopBar';
import { IconButton } from '../components/IconButton';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { ROUTES } from '../navigation/routes';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';

export function HomeScreen({ navigation }: CustomerScreenProps<'Home'>) {
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const profile = useProfile();
  const home = useCustomerHome();
  const name = (profile.profile?.name || user?.name || '')
    .trim()
    .split(/\s+/)
    .pop();
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <TopBar
        title="PawPal"
        brand
        right={
          <View style={ui.row}>
            <IconButton
              name="bell"
              label="Thông báo lịch hẹn"
              badge={home.data?.unreadCount}
              onPress={() => navigation.navigate(ROUTES.NOTIFICATIONS)}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hồ sơ của tôi"
              style={styles.profile}
              onPress={() => navigation.navigate(ROUTES.PROFILE)}
            >
              <Text style={styles.profileText}>
                {(profile.profile?.name || user?.name || 'P')
                  .trim()
                  .split(/\s+/)
                  .slice(-2)
                  .map(part => part[0])
                  .join('')
                  .toUpperCase()}
              </Text>
            </Pressable>
          </View>
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        <HomeHeroCarousel
          name={name || 'bạn'}
          actions={{
            booking: () => navigation.navigate(ROUTES.BOOKING),
            services: () => navigation.navigate(ROUTES.SERVICES),
            pets: () => navigation.navigate(ROUTES.PETS),
          }}
        />
        <HomeContent
          navigation={navigation}
          compact={width <= 360}
          home={home}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
type HomeProps = Pick<CustomerScreenProps<'Home'>, 'navigation'>;

const Shortcuts = React.memo(function ShortcutsView({ navigation }: HomeProps) {
  return (
    <View style={styles.shortcuts}>
      {(
        [
          ['plus', 'Đặt lịch', ROUTES.BOOKING],
          ['scissors', 'Dịch vụ', ROUTES.SERVICES],
          ['heart', 'Thú cưng', ROUTES.PETS],
          ['clock', 'Lịch sử', ROUTES.APPOINTMENTS],
        ] as const
      ).map(([icon, title, target], i) => (
        <Pressable
          key={target}
          accessibilityRole="button"
          accessibilityLabel={title}
          style={styles.shortcut}
          onPress={() =>
            target === ROUTES.APPOINTMENTS
              ? navigation.navigate(target, {
                  history: true,
                  request: Date.now(),
                })
              : navigation.navigate(target)
          }
        >
          <View style={[styles.shortIcon, i === 0 && styles.firstIcon]}>
            {icon === 'heart' ? (
              <FontAwesome name="paw" size={17} color={colors.tealDark} />
            ) : (
              <Feather name={icon} size={17} color={colors.tealDark} />
            )}
          </View>
          <Text style={styles.shortLabel}>{title}</Text>
        </Pressable>
      ))}
    </View>
  );
});

const FeaturedServices = React.memo(function FeaturedServicesView({
  navigation,
}: HomeProps & { day: string }) {
  const services = useServices();
  const favorites = ['Tắm', 'Cắt tỉa', 'Spa', 'Trọn gói']
    .map(category => services.allItems.find(item => item.category === category))
    .filter((item): item is NonNullable<typeof item> => !!item);
  const offer = services.allItems.find(item => servicePrice(item).discount > 0);
  return (
    <>
      {offer ? (
        <View style={styles.offer}>
          <View style={ui.grow}>
            <Text style={styles.offerTag}>
              Ưu đãi · Đến{' '}
              {offer.promotionEnd?.split('-').reverse().slice(0, 2).join('/')}
            </Text>
            <Text style={ui.heading}>
              Giảm {offer.discountPercent}% {offer.name.toLowerCase()}
            </Text>
            <Text style={ui.meta}>
              {formatCurrency(servicePrice(offer).total)} · {offer.duration}{' '}
              phút
            </Text>
            <ActionButton
              title="Đặt ưu đãi"
              size="small"
              onPress={() =>
                navigation.navigate(ROUTES.BOOKING, {
                  serviceId: offer.id,
                  groomerId: undefined,
                })
              }
            />
          </View>
          <Image
            source={require('../../assets/images/bath.jpg')}
            style={styles.offerPhoto}
          />
        </View>
      ) : null}
      <View style={ui.between}>
        <Text style={ui.heading}>Dịch vụ nổi bật</Text>
        <ActionButton
          size="small"
          variant="text"
          title="Tất cả ›"
          onPress={() => navigation.navigate(ROUTES.SERVICES)}
        />
      </View>
      <DataState
        loading={services.loading}
        error={services.error}
        onRetry={services.retry}
      />
      <View style={styles.grid}>
        {(favorites.length ? favorites : services.allItems.slice(0, 4)).map(
          item => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate(ROUTES.BOOKING, {
                  serviceId: item.id,
                  groomerId: undefined,
                })
              }
              style={styles.service}
            >
              <Image source={servicePhoto(item)} style={styles.servicePhoto} />
              <View style={styles.serviceCopy}>
                <Text style={styles.serviceName}>{item.name}</Text>
                <Text style={styles.serviceMeta}>
                  {formatCurrency(servicePrice(item).total)} · {item.duration}{' '}
                  phút
                </Text>
              </View>
            </Pressable>
          ),
        )}
      </View>
      {!services.loading && !services.error && !services.allItems.length ? (
        <EmptyState message="Dịch vụ đang được cập nhật." />
      ) : null}
    </>
  );
});

const HomeContent = React.memo(function HomeContentView({
  navigation,
  compact,
  home,
}: HomeProps & { compact: boolean; home: ReturnType<typeof useCustomerHome> }) {
  const now = useStoreClock();
  const [detail, setDetail] = React.useState<number | null>(null);
  const store = home.data?.store ?? null;
  const team = (home.data?.team ?? []).filter(
    item => item.acceptingAppointments !== false,
  );
  const next = (home.data?.appointments ?? [])
    .filter(
      item =>
        ['pending', 'confirmed'].includes(effectiveStatus(item)) &&
        Date.parse(item.startTime) > Date.now(),
    )
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))[0];
  return (
    <>
      <Shortcuts navigation={navigation} />
      <Pressable
        accessibilityRole="button"
        style={[ui.card, ui.row]}
        onPress={() => navigation.navigate(ROUTES.STORE_DETAIL, { store })}
      >
        <Feather name="home" size={20} color={colors.tealDark} />
        <View style={ui.grow}>
          <Text style={ui.label}>{store?.name || 'Thông tin cửa hàng'}</Text>
          <Text style={ui.meta}>
            {store
              ? storeStatus(store, now)
              : home.loading
              ? 'Đang tải…'
              : 'Xem địa chỉ và giờ hoạt động'}
          </Text>
        </View>
        <Feather name="chevron-right" size={17} color={colors.ink} />
      </Pressable>
      <View style={ui.between}>
        <Text style={ui.heading}>Lịch sắp tới</Text>
        <ActionButton
          size="small"
          variant="text"
          title="Xem lịch ›"
          onPress={() =>
            navigation.navigate(ROUTES.APPOINTMENTS, {
              history: false,
              request: Date.now(),
            })
          }
        />
      </View>
      <DataState
        loading={home.loading && !next}
        error={home.error}
        onRetry={home.reload}
      />
      {next ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xem lịch sắp tới"
          onPress={() => setDetail(next.aid)}
          style={styles.next}
        >
          <View style={styles.dayTile}>
            <Text style={styles.month}>
              {
                ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][
                  new Date(
                    next.startTime.slice(0, 10) + 'T00:00:00Z',
                  ).getUTCDay()
                ]
              }{' '}
              · T{Number(dateLabel(next.startTime).slice(3, 5))}
            </Text>
            <Text style={styles.day}>
              {dateLabel(next.startTime).slice(0, 2)}
            </Text>
          </View>
          <View style={ui.grow}>
            <Text style={ui.heading}>
              {next.petName} · {timeLabel(next.startTime)}
            </Text>
            <Text style={styles.serviceMeta}>{appointmentServices(next)}</Text>
            <StatusPill status={effectiveStatus(next)} />
          </View>
          <Feather name="chevron-right" size={20} color={colors.ink} />
        </Pressable>
      ) : !home.loading && !home.error ? (
        <View style={styles.next}>
          <View style={styles.dayTile}>
            <Feather name="calendar" size={20} color={colors.tealDark} />
          </View>
          <View style={ui.grow}>
            <Text style={styles.smallTitle}>Chưa có lịch sắp tới</Text>
            <Text style={styles.serviceMeta}>Lịch mới sẽ hiện tại đây.</Text>
          </View>
        </View>
      ) : null}
      <FeaturedServices navigation={navigation} day={storeDate(now)} />
      <View style={ui.between}>
        <Text style={ui.heading}>Đội ngũ chăm sóc</Text>
        <ActionButton
          size="small"
          variant="text"
          title="Tất cả ›"
          accessibilityLabel="Xem tất cả đội ngũ chăm sóc"
          onPress={() => navigation.navigate(ROUTES.GROOMER_LIST)}
        />
      </View>
      {team.slice(0, 4).map(item => (
        <GroomerCard
          key={item.gid}
          item={item}
          compact
          narrow={compact}
          onPress={person =>
            navigation.navigate(ROUTES.GROOMER_DETAIL, {
              groomerId: person.gid,
            })
          }
          onBook={person =>
            navigation.navigate(ROUTES.BOOKING, {
              serviceId: undefined,
              groomerId: person.gid,
            })
          }
        />
      ))}
      {!home.loading && !home.error && !team.length ? (
        <EmptyState message="Chưa có nhân viên nhận lịch." />
      ) : null}
      <AppointmentDetails
        item={next && next.aid === detail ? next : null}
        onClose={() => setDetail(null)}
      />
    </>
  );
});

const styles = StyleSheet.create({
  content: { ...ui.content, paddingHorizontal: 17, paddingTop: 15, gap: 9 },
  shortcuts: {
    ...ui.row,
    marginTop: 2,
    gap: 5,
    paddingHorizontal: 5,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  shortcut: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 58,
    gap: 4,
  },
  shortIcon: {
    width: 33,
    height: 32,
    backgroundColor: colors.surface,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  firstIcon: { backgroundColor: colors.tealLight },
  shortLabel: { fontSize: 11, color: colors.ink, fontFamily: fonts.semibold },
  dayTile: {
    backgroundColor: colors.tealLight,
    width: 48,
    minHeight: 57,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  month: { ...ui.meta, color: colors.tealDark, fontSize: 10 },
  day: { ...ui.heading, color: colors.tealDark, fontSize: 23, lineHeight: 27 },
  offer: {
    ...ui.row,
    borderRadius: 17,
    backgroundColor: colors.surface,
    padding: 12,
    overflow: 'hidden',
  },
  offerTag: {
    ...ui.meta,
    color: colors.tealDark,
    fontSize: 11,
    marginBottom: 5,
  },
  offerPhoto: { width: '28%', height: 134, borderRadius: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  service: {
    width: '48.5%',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    borderRadius: 16,
    overflow: 'hidden',
  },
  servicePhoto: { height: 76, width: '100%' },
  serviceCopy: { padding: 10, gap: 5 },
  serviceName: { ...ui.heading, fontSize: 13, lineHeight: 18 },
  serviceMeta: { ...ui.meta, fontSize: 11, lineHeight: 16 },
  profile: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileText: { ...ui.heading, fontSize: 12, color: colors.tealDark },
  next: {
    ...ui.card,
    ...ui.row,
    paddingHorizontal: 11,
    paddingVertical: 9,
    minHeight: 82,
  },
  smallTitle: { ...ui.heading, fontSize: 14 },
});
