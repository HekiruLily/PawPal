import React, { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import {
  appointmentApi,
  type Appointment,
  type Slot,
} from '../api/appointmentApi';
import { useApiData } from '../hooks/useApiData';
import { ui } from '../theme';
import {
  dateLabel,
  effectiveStatus,
  storeDate,
  timeLabel,
  validBookingDate,
} from '../utils/appointments';
import { errorMessage } from '../utils/errors';
import { ActionButton } from './ActionButton';
import { BookingDatePicker } from './BookingDatePicker';
import { BookingTimeSlots } from './BookingTimeSlots';
import { BottomSheetModal } from './BottomSheetModal';
import { DataState } from './DataState';

export function canReschedule(item: Appointment) {
  const status = effectiveStatus(item);
  return (
    (status === 'pending' || status === 'confirmed') &&
    Date.parse(item.startTime) > Date.now()
  );
}

export function RescheduleAppointmentSheet({
  item,
  onClose,
  onSaved,
  onUnavailable,
}: {
  item: Appointment;
  onClose: () => void;
  onSaved: (item: Appointment) => void;
  onUnavailable: () => void;
}) {
  const [appointment, setAppointment] = useState(item);
  const [date, setDate] = useState(() => storeDate(new Date(item.startTime)));
  const [selected, setSelected] = useState<Slot | null>(null);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState('');
  const running = useRef(false);
  const eligible = canReschedule(appointment);
  const dateValid = validBookingDate(date);
  const available = useApiData<{
    slots: Slot[];
    latest?: Appointment;
    denied?: boolean;
  }>(async () => {
    if (!dateValid || !eligible) return { slots: [] };
    try {
      return { slots: await appointmentApi.rescheduleSlots(appointment, date) };
    } catch (reason) {
      const status = (reason as { status?: number })?.status;
      if (status === 403) return { slots: [], denied: true };
      if (status === 409) {
        const latest = await appointmentApi.managerDetail(appointment.aid);
        if (latest.version !== appointment.version || !canReschedule(latest))
          return { slots: [], latest };
      }
      throw reason;
    }
  }, `${appointment.aid}:${appointment.version}:${date}:${dateValid}:${eligible}`);
  useEffect(() => {
    if (available.data?.denied) onUnavailable();
    const latest = available.data?.latest;
    if (latest) {
      setSelected(null);
      setAppointment(latest);
      setActionError('Lịch vừa thay đổi. Kiểm tra giờ hẹn hiện tại.');
    }
  }, [available.data, onUnavailable]);
  const slots = available.data?.slots || [];
  const canSave =
    !!selected &&
    !available.loading &&
    !available.error &&
    eligible &&
    dateValid &&
    slots.some(
      slot =>
        slot.startTime === selected.startTime &&
        slot.groomerId === selected.groomerId,
    );

  async function refreshAppointment() {
    setSelected(null);
    const latest = await appointmentApi.managerDetail(appointment.aid);
    if (latest.version === appointment.version) await available.reload();
    setAppointment(latest);
  }

  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setWorking(true);
    setActionError('');
    try {
      await task();
    } catch (reason) {
      if ((reason as { status?: number })?.status === 403) onUnavailable();
      else setActionError(errorMessage(reason));
    } finally {
      running.current = false;
      setWorking(false);
    }
  }

  async function save() {
    if (!selected || !canSave) return;
    await run(async () => {
      try {
        onSaved(
          await appointmentApi.reschedule(appointment, selected.startTime),
        );
      } catch (reason) {
        if ((reason as { status?: number })?.status !== 409) throw reason;
        await refreshAppointment();
        setActionError(
          'Lịch hoặc giờ trống vừa thay đổi. Kiểm tra lại giờ hẹn.',
        );
      }
    });
  }

  return (
    <BottomSheetModal title="Dời lịch" visible busy={working} onClose={onClose}>
      <Text style={ui.heading}>
        {appointment.reference || `PP-${appointment.aid}`}
      </Text>
      <Text style={ui.body}>
        Nhân viên phụ trách · {appointment.groomerName || '—'}
      </Text>
      <Text style={ui.body}>
        Lịch hiện tại · {dateLabel(appointment.startTime)} lúc{' '}
        {timeLabel(appointment.startTime)}
      </Text>
      {eligible ? (
        <>
          <BookingDatePicker
            date={date}
            dateValid={dateValid}
            onChange={next => {
              if (running.current || next === date) return;
              setDate(next);
              setSelected(null);
              setActionError('');
            }}
          />
          {dateValid ? (
            <DataState
              loading={available.loading}
              error={available.error}
              onRetry={() => run(refreshAppointment)}
            />
          ) : null}
          {slots.length > 0 && !available.loading && !available.error ? (
            <BookingTimeSlots
              slots={slots}
              selected={selected}
              onSelect={slot => {
                if (!running.current) setSelected(slot);
              }}
            />
          ) : null}
          {dateValid &&
          available.data &&
          !available.data.latest &&
          !available.data.denied &&
          !available.loading &&
          slots.length === 0 ? (
            <Text style={ui.help}>
              Ngày này đã hết giờ trống. Hãy chọn ngày khác.
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={ui.help}>Lịch này đã bắt đầu hoặc đã đổi trạng thái.</Text>
      )}
      {selected && canSave ? (
        <Text style={ui.body}>
          Lịch mới · {dateLabel(selected.startTime)} lúc{' '}
          {timeLabel(selected.startTime)}
        </Text>
      ) : null}
      {actionError ? (
        <Text style={ui.error} accessibilityRole="alert">
          {actionError}
        </Text>
      ) : null}
      <ActionButton
        title="Xác nhận dời lịch"
        loading={working}
        disabled={!canSave}
        onPress={save}
      />
      <ActionButton
        title="Đóng"
        variant="text"
        disabled={working}
        onPress={onClose}
      />
    </BottomSheetModal>
  );
}
