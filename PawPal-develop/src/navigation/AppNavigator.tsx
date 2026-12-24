import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import { BottomTabBar } from '../components/BottomTabBar';
import { markIntroSeen, readIntroSeen } from '../storage';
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
      <CustomerTab.Screen
        name={ROUTES.HOME}
        getComponent={() =>
          (
            require('../screens/HomeScreen') as typeof import('../screens/HomeScreen')
          ).HomeScreen
        }
      />
      <CustomerTab.Screen
        name={ROUTES.SERVICES}
        getComponent={() =>
          (
            require('../screens/ServiceListScreen') as typeof import('../screens/ServiceListScreen')
          ).ServiceListScreen
        }
      />
      <CustomerTab.Screen
        name={ROUTES.BOOKING}
        getComponent={() =>
          (
            require('../screens/BookingScreen') as typeof import('../screens/BookingScreen')
          ).BookingScreen
        }
      />
      <CustomerTab.Screen
        name={ROUTES.APPOINTMENTS}
        getComponent={() =>
          (
            require('../screens/AppointmentListScreen') as typeof import('../screens/AppointmentListScreen')
          ).AppointmentListScreen
        }
      />
      <CustomerTab.Screen
        name={ROUTES.PETS}
        getComponent={() =>
          (
            require('../screens/PetListScreen') as typeof import('../screens/PetListScreen')
          ).PetListScreen
        }
      />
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
        getComponent={() =>
          (
            require('../screens/ManagerDashboardScreen') as typeof import('../screens/ManagerDashboardScreen')
          ).ManagerDashboardScreen
        }
      />
      <ManagerTab.Screen
        name={ROUTES.APPOINTMENTS}
        getComponent={() =>
          (
            require('../screens/ManageAppointmentsScreen') as typeof import('../screens/ManageAppointmentsScreen')
          ).ManageAppointmentsScreen
        }
      />
      <ManagerTab.Screen
        name={ROUTES.SERVICES}
        getComponent={() =>
          (
            require('../screens/ManageServicesScreen') as typeof import('../screens/ManageServicesScreen')
          ).ManageServicesScreen
        }
      />
      <ManagerTab.Screen
        name={ROUTES.GROOMERS}
        getComponent={() =>
          (
            require('../screens/ManageGroomersScreen') as typeof import('../screens/ManageGroomersScreen')
          ).ManageGroomersScreen
        }
      />
      <ManagerTab.Screen
        name={ROUTES.ACCOUNT}
        getComponent={() =>
          (
            require('../screens/ManagerAccountScreen') as typeof import('../screens/ManagerAccountScreen')
          ).ManagerAccountScreen
        }
      />
    </ManagerTab.Navigator>
  );
}
export function AppNavigator() {
  const { user, loading } = useAuth();
  const [introStatus, setIntroStatus] = useState<
    'loading' | 'unseen' | 'saving' | 'handled'
  >('loading');
  const [hasAuthenticated, setHasAuthenticated] = useState(false);
  const startedSaving = useRef(false);

  useEffect(() => {
    let active = true;
    readIntroSeen().then(
      seen => {
        if (active) setIntroStatus(seen ? 'handled' : 'unseen');
      },
      () => {
        if (active) setIntroStatus('handled');
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const finishIntro = useCallback(async () => {
    if (startedSaving.current) return;
    startedSaving.current = true;
    setIntroStatus('saving');
    try {
      await markIntroSeen();
    } catch {
      // The current session can continue even if the local write fails.
    } finally {
      setIntroStatus('handled');
    }
  }, []);

  useEffect(() => {
    if (user) setHasAuthenticated(true);
  }, [user]);

  useEffect(() => {
    if (hasAuthenticated && introStatus === 'unseen') {
      finishIntro();
    }
  }, [hasAuthenticated, introStatus, finishIntro]);

  if (loading || (!user && !hasAuthenticated && introStatus === 'loading')) {
    return (
      <View style={[ui.screen, ui.placeholder]}>
        <ActivityIndicator
          color={colors.button}
          accessibilityLabel="Đang mở PawPal"
        />
      </View>
    );
  }
  const firstRun =
    !user &&
    !hasAuthenticated &&
    (introStatus === 'unseen' || introStatus === 'saving');
  const guestStackKey = firstRun ? 'intro' : 'guest';
  const stackKey = user ? user.uid + ':' + user.role : guestStackKey;

  return (
    <Stack.Navigator
      key={stackKey}
      id="root-stack"
      screenOptions={{ headerShown: false }}
    >
      {firstRun ? (
        <Stack.Screen name={ROUTES.FIRST_RUN_INTRO}>
          {() => {
            const { OnboardingContent } =
              require('../screens/OnboardingScreen') as typeof import('../screens/OnboardingScreen');
            return (
              <OnboardingContent
                onFinish={finishIntro}
                finishing={introStatus === 'saving'}
              />
            );
          }}
        </Stack.Screen>
      ) : !user ? (
        <>
          <Stack.Screen
            name={ROUTES.LOGIN}
            getComponent={() =>
              (
                require('../screens/LoginScreen') as typeof import('../screens/LoginScreen')
              ).LoginScreen
            }
          />
          <Stack.Screen
            name={ROUTES.REGISTER}
            getComponent={() =>
              (
                require('../screens/RegisterScreen') as typeof import('../screens/RegisterScreen')
              ).RegisterScreen
            }
          />
          <Stack.Screen
            name={ROUTES.RESET_PASSWORD}
            getComponent={() =>
              (
                require('../screens/ResetPasswordScreen') as typeof import('../screens/ResetPasswordScreen')
              ).ResetPasswordScreen
            }
          />
        </>
      ) : (
        <>
          {user.role === 'manager' ? (
            <>
              <Stack.Screen name={ROUTES.MANAGER} component={ManagerTabs} />
              <Stack.Screen
                name={ROUTES.GROOMER_SCHEDULE}
                getComponent={() =>
                  (
                    require('../screens/GroomerScheduleScreen') as typeof import('../screens/GroomerScheduleScreen')
                  ).GroomerScheduleScreen
                }
              />
              <Stack.Screen
                name={ROUTES.MANAGE_STORE}
                getComponent={() =>
                  (
                    require('../screens/ManageStoreScreen') as typeof import('../screens/ManageStoreScreen')
                  ).ManageStoreScreen
                }
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.WORKING_HOURS}
                getComponent={() =>
                  (
                    require('../screens/WorkingHoursScreen') as typeof import('../screens/WorkingHoursScreen')
                  ).WorkingHoursScreen
                }
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.STORE_CLOSURE}
                getComponent={() =>
                  (
                    require('../screens/StoreClosureScreen') as typeof import('../screens/StoreClosureScreen')
                  ).StoreClosureScreen
                }
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.REPORTS}
                getComponent={() =>
                  (
                    require('../screens/ReportsScreen') as typeof import('../screens/ReportsScreen')
                  ).ReportsScreen
                }
              />
              <Stack.Screen
                name={ROUTES.USERS}
                getComponent={() =>
                  (
                    require('../screens/ManageUsersScreen') as typeof import('../screens/ManageUsersScreen')
                  ).ManageUsersScreen
                }
              />
              <Stack.Screen
                name={ROUTES.MANAGE_USER_DETAIL}
                getComponent={() =>
                  (
                    require('../screens/ManageUserDetailScreen') as typeof import('../screens/ManageUserDetailScreen')
                  ).ManageUserDetailScreen
                }
              />
              <Stack.Screen
                name={ROUTES.MANAGE_USER_FORM}
                getComponent={() =>
                  (
                    require('../screens/ManageUserFormScreen') as typeof import('../screens/ManageUserFormScreen')
                  ).ManageUserFormScreen
                }
              />
              <Stack.Screen
                name={ROUTES.MANAGE_PETS}
                getComponent={() =>
                  (
                    require('../screens/ManagePetsScreen') as typeof import('../screens/ManagePetsScreen')
                  ).ManagePetsScreen
                }
              />
              <Stack.Screen
                name={ROUTES.MANAGE_PET_DETAIL}
                getComponent={() =>
                  (
                    require('../screens/ManagePetDetailScreen') as typeof import('../screens/ManagePetDetailScreen')
                  ).ManagePetDetailScreen
                }
              />
              <Stack.Screen
                name={ROUTES.FEEDBACK}
                getComponent={() =>
                  (
                    require('../screens/FeedbackScreen') as typeof import('../screens/FeedbackScreen')
                  ).FeedbackScreen
                }
              />
            </>
          ) : (
            <>
              <Stack.Screen name={ROUTES.CUSTOMER} component={CustomerTabs} />
              <Stack.Screen
                name={ROUTES.GROOMER_LIST}
                getComponent={() =>
                  (
                    require('../screens/GroomerListScreen') as typeof import('../screens/GroomerListScreen')
                  ).GroomerListScreen
                }
              />
              <Stack.Screen
                name={ROUTES.GROOMER_DETAIL}
                getComponent={() =>
                  (
                    require('../screens/GroomerDetailScreen') as typeof import('../screens/GroomerDetailScreen')
                  ).GroomerDetailScreen
                }
              />
              <Stack.Screen
                name={ROUTES.STORE_DETAIL}
                getComponent={() =>
                  (
                    require('../screens/StoreDetailScreen') as typeof import('../screens/StoreDetailScreen')
                  ).StoreDetailScreen
                }
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.INVOICE}
                getComponent={() =>
                  (
                    require('../screens/InvoiceScreen') as typeof import('../screens/InvoiceScreen')
                  ).InvoiceScreen
                }
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.SERVICE_REVIEW}
                getComponent={() =>
                  (
                    require('../screens/ServiceReviewScreen') as typeof import('../screens/ServiceReviewScreen')
                  ).ServiceReviewScreen
                }
                options={{ animation: 'none' }}
              />
              <Stack.Screen
                name={ROUTES.BOOKING_SUCCESS}
                getComponent={() =>
                  (
                    require('../screens/BookingSuccessScreen') as typeof import('../screens/BookingSuccessScreen')
                  ).BookingSuccessScreen
                }
              />
              <Stack.Screen
                name={ROUTES.NOTIFICATIONS}
                getComponent={() =>
                  (
                    require('../screens/NotificationsScreen') as typeof import('../screens/NotificationsScreen')
                  ).NotificationsScreen
                }
              />
            </>
          )}
          <Stack.Screen
            name={ROUTES.PROFILE}
            getComponent={() =>
              (
                require('../screens/ProfileScreen') as typeof import('../screens/ProfileScreen')
              ).ProfileScreen
            }
          />
        </>
      )}
      {!firstRun && (
        <Stack.Screen
          name={ROUTES.INTRO}
          getComponent={() =>
            (
              require('../screens/OnboardingScreen') as typeof import('../screens/OnboardingScreen')
            ).OnboardingScreen
          }
        />
      )}
    </Stack.Navigator>
  );
}
