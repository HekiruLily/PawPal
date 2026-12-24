import type {
  CompositeScreenProps,
  NavigatorScreenParams,
} from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Store } from '../api/storeApi';
import type { Appointment } from '../api/appointmentApi';

export type BookingParams = {
  edit?: Appointment;
  serviceId?: string;
  groomerId?: number;
  reset?: number;
};
export type CustomerTabParamList = {
  Home: undefined;
  Services: undefined;
  Booking: BookingParams | undefined;
  Appointments: { history?: boolean; request?: number } | undefined;
  Pets: undefined;
};
export type ManagerTabParamList = {
  Overview: undefined;
  Appointments:
    | { pending?: boolean; today?: boolean; request?: number }
    | undefined;
  Services: undefined;
  Groomers: undefined;
  Account: undefined;
};
export type RootStackParamList = {
  ManageStore: undefined;
  WorkingHours: { store: Store } | undefined;
  StoreClosure: { store: Store } | undefined;
  StoreDetail: { fromBooking?: boolean; store?: Store | null } | undefined;
  Invoice: { appointment: Appointment };
  ServiceReview: { appointment: Appointment };
  Login: undefined;
  Register: undefined;
  ResetPassword: undefined;
  Customer: NavigatorScreenParams<CustomerTabParamList> | undefined;
  GroomerList: undefined;
  GroomerDetail: { groomerId: number };
  Manager: NavigatorScreenParams<ManagerTabParamList> | undefined;
  GroomerSchedule: { groomerId: number; groomerName: string };
  BookingSuccess: { appointment: Appointment; edited?: boolean };
  Profile: undefined;
  FirstRunIntro: undefined;
  Intro: undefined;
  Notifications: undefined;
  Users: undefined;
  ManageUserDetail: { uid: number };
  ManageUserForm: { uid: number } | undefined;
  ManagePets: undefined;
  ManagePetDetail: { petKey: string };
  Reports: undefined;
  Feedback: undefined;
};
export type CustomerScreenProps<T extends keyof CustomerTabParamList> =
  CompositeScreenProps<
    BottomTabScreenProps<CustomerTabParamList, T>,
    NativeStackScreenProps<RootStackParamList>
  >;
export type ManagerScreenProps<T extends keyof ManagerTabParamList> =
  CompositeScreenProps<
    BottomTabScreenProps<ManagerTabParamList, T>,
    NativeStackScreenProps<RootStackParamList>
  >;
export type RootScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;
