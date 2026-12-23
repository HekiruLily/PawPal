import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { useInvoice } from '../hooks/useAppointments';
import { StorePage, DetailRow, storeStyles } from '../components/StorePage';
import { ActionButton } from '../components/ActionButton';
import type { RootScreenProps } from '../navigation/types';
import { ROUTES } from '../navigation/routes';
import { formatCurrency } from '../utils/currency';
import { dateLabel, timeLabel } from '../utils/appointments';
import { ui, colors } from '../theme';

export function InvoiceScreen({
  route,
  navigation,
}: RootScreenProps<'Invoice'>) {
  const a = route.params.appointment;
  const state = useInvoice(a);
  const { bill, reviewLabel } = state;
  return (
    <StorePage title="Hóa đơn" state={state} back={navigation.goBack}>
      {bill ? (
        <View style={styles.receipt}>
          <View style={styles.check}>
            <Feather name="check" size={22} color={colors.success} />
          </View>
          <Text style={[ui.title, storeStyles.center]}>
            {formatCurrency(bill.amount)}
          </Text>
          <Text style={[storeStyles.green, storeStyles.center]}>
            Đã thanh toán ·{' '}
            {bill.method === 'cash'
              ? 'Tiền mặt'
              : bill.method === 'transfer'
              ? 'Chuyển khoản'
              : 'Chưa xác định phương thức'}
          </Text>
          <View style={styles.line} />
          <Text style={ui.heading}>{bill.storeName}</Text>
          {bill.address ? <Text style={ui.meta}>{bill.address}</Text> : null}
          <DetailRow label="Mã lịch" value={a.reference || 'PP-' + a.aid} />
          <DetailRow
            label="Thời gian"
            value={dateLabel(a.startTime) + ' · ' + timeLabel(a.startTime)}
          />
          <DetailRow label="Thú cưng" value={bill.petName} />
          <DetailRow label="Nhân viên" value={bill.groomerName} />
          <View style={styles.line} />
          {state.data?.items?.map((it, i) => (
            <DetailRow
              key={i}
              label={it.serviceName}
              value={formatCurrency(it.price)}
            />
          ))}
          <DetailRow
            label="Giảm giá"
            value={(bill.discount ? '−' : '') + formatCurrency(bill.discount)}
          />
          <View style={styles.line} />
          <View style={ui.between}>
            <Text style={ui.label}>Tổng cộng</Text>
            <Text style={ui.heading}>{formatCurrency(bill.amount)}</Text>
          </View>
          <Text style={ui.meta}>
            Thu lúc {timeLabel(bill.paidAt)} · {dateLabel(bill.paidAt)}
          </Text>
        </View>
      ) : (
        <Text style={ui.body}>Chưa có thông tin thanh toán cho lịch này.</Text>
      )}
      {bill && reviewLabel ? (
        <ActionButton
          title={reviewLabel}
          onPress={() =>
            navigation.navigate(ROUTES.SERVICE_REVIEW, { appointment: a })
          }
        />
      ) : null}
    </StorePage>
  );
}
const styles = StyleSheet.create({
  receipt: { ...ui.card, gap: 14 },
  check: {
    backgroundColor: '#dcf4df',
    width: 48,
    height: 48,
    alignSelf: 'center',
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    marginVertical: 4,
    borderTopColor: colors.line,
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
});
