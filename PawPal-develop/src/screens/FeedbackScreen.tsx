import React, { useState } from 'react';
import { FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { managerApi } from '../api/managerApi';
import type { Review } from '../api/appointmentApi';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { FormField } from '../components/FormField';
import { IconButton } from '../components/IconButton';
import { TopBar } from '../components/TopBar';
import { PREVIEW_FRESH_MS, useApiData } from '../hooks/useApiData';
import { useSaveChanges } from '../hooks/useStore';
import type { RootScreenProps } from '../navigation/types';
import { colors, spacing, ui } from '../theme';
import { errorMessage, isNetworkFailure } from '../utils/errors';

export function FeedbackScreen({ navigation }: RootScreenProps<'Feedback'>) {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState('');
  const [activeId, setActiveId] = useState<number>();
  const [issue, setIssue] = useState<{ id: number; message: string }>();
  const state = useApiData(
    page === 0 ? managerApi.listFeedback : () => managerApi.listFeedback(page),
    String(page),
    null,
    page === 0 ? PREVIEW_FRESH_MS : 0,
    page === 0,
    true,
  );
  const mutation = useSaveChanges();
  const items = state.data?.items ?? [];

  function finish(id: number, message: string) {
    setDrafts(previous => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
    setNotice(message);
    if (page > 0 && items.length === 1) setPage(page - 1);
    else state.reload();
  }

  function reply(item: Review) {
    const text = drafts[item.id]?.trim();
    if (!text || mutation.busy || state.loading) return;
    setActiveId(item.id);
    setIssue(undefined);
    setNotice('');
    mutation.save(
      () => managerApi.replyFeedback(item.id, text),
      () => finish(item.id, 'Đã gửi phản hồi.'),
      reason => {
        if ((reason as { status?: number }).status === 409) {
          finish(item.id, 'Bình luận này đã được trả lời.');
          return;
        }
        setIssue({ id: item.id, message: errorMessage(reason) });
        if (isNetworkFailure(reason)) state.reload();
      },
    );
  }

  return (
    <SafeAreaView style={ui.screen}>
      <TopBar
        title="Phản hồi bình luận"
        manager
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại tài khoản"
            onPress={navigation.goBack}
          />
        }
      />
      <View style={[ui.managerContent, ui.between]}>
        <View style={ui.grow}>
          <Text style={ui.heading}>Bình luận chờ phản hồi</Text>
          {page > 0 || state.data?.hasNext ? (
            <Text style={ui.meta}>Trang {page + 1}</Text>
          ) : null}
        </View>
        <ActionButton
          title="Làm mới"
          size="small"
          variant="text"
          disabled={mutation.busy || state.loading}
          onPress={state.reload}
        />
      </View>
      {notice ? (
        <View style={ui.managerContent}>
          <Text accessibilityLiveRegion="polite" style={styles.notice}>
            {notice}
          </Text>
        </View>
      ) : null}
      {!state.data && (state.loading || state.error) ? (
        <View style={ui.managerContent}>
          <DataState
            loading={state.loading}
            error={state.error}
            onRetry={state.reload}
          />
        </View>
      ) : (
        <FlatList
          data={items}
          onRefresh={state.reload}
          refreshing={state.loading}
          keyboardShouldPersistTaps="handled"
          keyExtractor={item => String(item.id)}
          contentContainerStyle={ui.managerContent}
          ListFooterComponent={
            page > 0 || state.data?.hasNext ? (
              <View style={ui.between}>
                {page > 0 ? (
                  <ActionButton
                    title="Trang trước"
                    variant="secondary"
                    size="small"
                    disabled={mutation.busy || state.loading}
                    onPress={() => setPage(page - 1)}
                  />
                ) : (
                  <View />
                )}
                {state.data?.hasNext ? (
                  <ActionButton
                    title="Trang sau"
                    variant="secondary"
                    size="small"
                    disabled={mutation.busy || state.loading}
                    onPress={() => setPage(page + 1)}
                  />
                ) : null}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              message={
                page > 0
                  ? 'Trang này đã hết bình luận.'
                  : 'Chưa có bình luận cần phản hồi.'
              }
            />
          }
          renderItem={({ item }) => (
            <View style={ui.card}>
              <View style={ui.between}>
                <Text style={[ui.heading, ui.grow]}>
                  {item.username || 'Khách hàng'}
                </Text>
                <Text style={styles.stars}>{item.stars}/5 sao</Text>
              </View>
              <Text style={ui.meta}>
                {[item.serviceNames, `Lịch #${item.id}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {item.content ? (
                <Text style={ui.body}>{item.content}</Text>
              ) : null}
              {item.imageUrl ? (
                <Image
                  accessibilityLabel="Ảnh đánh giá của khách hàng"
                  source={{ uri: item.imageUrl }}
                  style={styles.photo}
                />
              ) : null}
              <FormField
                label="Phản hồi của cửa hàng"
                value={drafts[item.id] || ''}
                onChangeText={value =>
                  setDrafts(previous => ({ ...previous, [item.id]: value }))
                }
                style={styles.input}
                placeholder="Nhập phản hồi…"
                multiline
                maxLength={500}
                editable={!mutation.busy}
                error={issue?.id === item.id ? issue.message : undefined}
              />
              <ActionButton
                disabled={
                  mutation.busy || state.loading || !drafts[item.id]?.trim()
                }
                loading={mutation.busy && activeId === item.id}
                title="Gửi phản hồi"
                icon="send"
                onPress={() => reply(item)}
              />
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 160, borderRadius: spacing.smallRadius },
  input: { minHeight: 80 },
  stars: { ...ui.label, color: colors.tealDark },
  notice: { ...ui.body, color: colors.tealDark },
});
