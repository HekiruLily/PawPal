import React from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { managerApi } from '../api/managerApi';
import { storeApi } from '../api/storeApi';
import { prepareList } from '../api/previewCache';
import Feather from 'react-native-vector-icons/Feather';
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../hooks/useAuth';
import { TopBar } from '../components/TopBar';
import { ActionButton } from '../components/ActionButton';
import { ROUTES } from '../navigation/routes';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';
export function ManagerAccountScreen({ navigation }: { navigation: any }) {
  const auth = useAuth();
  const { user, listPreviews } = auth;
  useFocusEffect(
    React.useCallback(() => {
      if (user?.role !== 'manager' || !listPreviews) return;
      const scope = user.uid + ':manager:';
      const timer = setTimeout(() => {
        if (AppState.currentState !== 'active') return;
        prepareList(listPreviews, storeApi.get, scope + 'store');
        prepareList(listPreviews, managerApi.listFeedback, scope + '0');
        prepareList(listPreviews, managerApi.listUsers, scope + 'users');
      }, 300);
      return () => clearTimeout(timer);
    }, [user, listPreviews]),
  );
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <TopBar title="Tài khoản" manager />
      <ScrollView contentContainerStyle={ui.managerContent}>
        <View style={[ui.managerCard, ui.row]}>
          <View style={styles.avatar}>
            <Feather name="user" size={21} color={colors.tealDark} />
          </View>
          <View style={ui.grow}>
            <Text style={ui.heading}>{auth.user?.name}</Text>
            <Text style={ui.meta}>{auth.user?.email}</Text>
          </View>
        </View>
        {(
          [
            ['Quản lý cửa hàng', 'home', ROUTES.MANAGE_STORE],
            ['Báo cáo và xuất CSV', 'bar-chart-2', ROUTES.REPORTS],
            ['Hồ sơ của tôi', 'user', ROUTES.PROFILE],
            ['Quản lý khách hàng', 'users', ROUTES.USERS],
            ['Quản lý thú cưng', 'heart', ROUTES.MANAGE_PETS],
            ['Phản hồi khách hàng', 'message-circle', ROUTES.FEEDBACK],
          ] as const
        ).map(([label, icon, route]) => (
          <Pressable
            key={route}
            accessibilityRole="button"
            accessibilityLabel={
              route === ROUTES.REPORTS ? 'Báo cáo thống kê' : label
            }
            style={styles.link}
            onPress={() => navigation.navigate(route)}
          >
            <Feather name={icon} color={colors.tealDark} size={18} />
            <Text style={styles.name}>{label}</Text>
            <Feather name="chevron-right" color={colors.ink} size={16} />
          </Pressable>
        ))}
        <ActionButton
          title="Xem giới thiệu"
          variant="text"
          onPress={() => navigation.navigate(ROUTES.INTRO)}
        />
        {auth.error ? <Text style={ui.error}>{auth.error}</Text> : null}
        <Pressable
          style={styles.link}
          accessibilityRole="button"
          accessibilityLabel="Đăng xuất"
          disabled={auth.busy}
          onPress={auth.logout}
        >
          <Feather name="log-out" size={18} color={colors.tealDark} />
          <Text style={styles.name}>
            {auth.busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </Text>
          <Feather name="chevron-right" size={16} color={colors.ink} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    ...ui.managerCard,
    ...ui.row,
    borderRadius: 12,
    minHeight: 51,
    paddingVertical: 8,
  },
  name: { ...ui.grow, ...ui.body, fontFamily: fonts.bold, fontSize: 13 },
});
