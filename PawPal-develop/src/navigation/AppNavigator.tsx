import { ManageStoreScreen } from '../screens/ManageStoreScreen';
import { WorkingHoursScreen } from '../screens/WorkingHoursScreen';
import { StoreClosureScreen } from '../screens/StoreClosureScreen';
import { StoreDetailScreen } from '../screens/StoreDetailScreen';
import { InvoiceScreen } from '../screens/InvoiceScreen';
import { ServiceReviewScreen } from '../screens/ServiceReviewScreen';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen';
import { PetListScreen } from '../screens/PetListScreen';
import { ServiceListScreen } from '../screens/ServiceListScreen';
import { ManageServicesScreen } from '../screens/ManageServicesScreen';
import { ManagerAccountScreen } from '../screens/ManagerAccountScreen';
import { ManagePetsScreen } from '../screens/ManagePetsScreen';
import { ManagePetDetailScreen } from '../screens/ManagePetDetailScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { BookingScreen } from '../screens/BookingScreen';
import { BookingSuccessScreen } from '../screens/BookingSuccessScreen';
import { AppointmentListScreen } from '../screens/AppointmentListScreen';
import { ManageAppointmentsScreen } from '../screens/ManageAppointmentsScreen';
import { ManagerDashboardScreen } from '../screens/ManagerDashboardScreen';
import { ManageGroomersScreen } from '../screens/ManageGroomersScreen';
import { GroomerScheduleScreen } from '../screens/GroomerScheduleScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { ManageUsersScreen } from '../screens/ManageUsersScreen';
import { ManageUserDetailScreen } from '../screens/ManageUserDetailScreen';
import { ManageUserFormScreen } from '../screens/ManageUserFormScreen';
import { FeedbackScreen } from '../screens/FeedbackScreen';
import { BottomTabBar } from '../components/BottomTabBar';
import { ROUTES } from './routes';
import type {
  RootStackParamList,
  CustomerTabParamList,
  ManagerTabParamList,
} from './types';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { colors, ui } from '../theme';

const Stack = createNativeStackNavigator<RootStackParamList, 'root-stack'>();
const CustomerTab = createBottomTabNavigator<
  CustomerTabParamList,
  'customer-tabs'
>();
const ManagerTab = createBottomTabNavigator<
  ManagerTabParamList,
  'manager-tabs'
>();
const tabBar = (props: BottomTabBarProps) =>
  props.state.routes[props.state.index]?.name === ROUTES.BOOKING ? null : (
    <BottomTabBar {...props} />
  );
function CustomerTabs() {
  return (
    <CustomerTab.Navigator
      id="customer-tabs"
      tabBar={tabBar}
      screenOptions={{ headerShown: false }}
    >
      <CustomerTab.Screen name={ROUTES.HOME} component={HomeScreen} />
      <CustomerTab.Screen
        name={ROUTES.SERVICES}
        component={ServiceListScreen}
      />
      <CustomerTab.Screen name={ROUTES.BOOKING} component={BookingScreen} />
      <CustomerTab.Screen
        name={ROUTES.APPOINTMENTS}
        component={AppointmentListScreen}
      />
      <CustomerTab.Screen name={ROUTES.PETS} component={PetListScreen} />
    </CustomerTab.Navigator>
  );
}
function ManagerTabs() {
  return (
    <ManagerTab.Navigator
      id="manager-tabs"
      tabBar={tabBar}
      screenOptions={{ headerShown: false }}
    >
      <ManagerTab.Screen
        name={ROUTES.OVERVIEW}
        component={ManagerDashboardScreen}
      />
      <ManagerTab.Screen
        name={ROUTES.APPOINTMENTS}
        component={ManageAppointmentsScreen}
      />
      <ManagerTab.Screen
        name={ROUTES.SERVICES}
        component={ManageServicesScreen}
      />
      <ManagerTab.Screen
        name={ROUTES.GROOMERS}
        component={ManageGroomersScreen}
      />
      <ManagerTab.Screen
        name={ROUTES.ACCOUNT}
        component={ManagerAccountScreen}
      />
    </ManagerTab.Navigator>
  );
}
export function AppNavigator() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <View style={[ui.screen, ui.placeholder]}>
        <ActivityIndicator
          color={colors.button}
          accessibilityLabel="Đang khôi phục tài khoản"
        />
      </View>
    );
  }
  return (
    <Stack.Navigator
      key={user ? user.uid + ':' + user.role : 'guest'}
      id="root-stack"
      screenOptions={{ headerShown: false }}
    >
      {!user ? (
        <>
          <Stack.Screen name={ROUTES.LOGIN} component={LoginScreen} />
          <Stack.Screen name={ROUTES.REGISTER} component={RegisterScreen} />
          <Stack.Screen
            name={ROUTES.RESET_PASSWORD}
            component={ResetPasswordScreen}
          />
        </>
      ) : (
        <>
          {user.role === 'manager' ? (
            <>
              <Stack.Screen name={ROUTES.MANAGER} component={ManagerTabs} />
              <Stack.Screen
                name={ROUTES.GROOMER_SCHEDULE}
                component={GroomerScheduleScreen}
              />
              <Stack.Screen
                name={ROUTES.MANAGE_STORE}
                component={ManageStoreScreen}
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.WORKING_HOURS}
                component={WorkingHoursScreen}
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.STORE_CLOSURE}
                component={StoreClosureScreen}
                options={{ animation: 'none' }}
              />
              <Stack.Screen name={ROUTES.REPORTS} component={ReportsScreen} />
              <Stack.Screen name={ROUTES.USERS} component={ManageUsersScreen} />
              <Stack.Screen name={ROUTES.MANAGE_USER_DETAIL} component={ManageUserDetailScreen} />
              <Stack.Screen name={ROUTES.MANAGE_USER_FORM} component={ManageUserFormScreen} />
              <Stack.Screen name={ROUTES.MANAGE_PETS} component={ManagePetsScreen} />
              <Stack.Screen name={ROUTES.MANAGE_PET_DETAIL} component={ManagePetDetailScreen} />
              <Stack.Screen name={ROUTES.FEEDBACK} component={FeedbackScreen} />
            </>
          ) : (
            <>
              <Stack.Screen name={ROUTES.CUSTOMER} component={CustomerTabs} />
              <Stack.Screen
                name={ROUTES.STORE_DETAIL}
                component={StoreDetailScreen}
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.INVOICE}
                component={InvoiceScreen}
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.SERVICE_REVIEW}
                component={ServiceReviewScreen}
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.BOOKING_SUCCESS}
                component={BookingSuccessScreen}
              />
              <Stack.Screen
                name={ROUTES.NOTIFICATIONS}
                component={NotificationsScreen}
              />
            </>
          )}
          <Stack.Screen name={ROUTES.PROFILE} component={ProfileScreen} />
        </>
      )}
      <Stack.Screen name={ROUTES.INTRO} component={OnboardingScreen} />
    </Stack.Navigator>
  );
}
