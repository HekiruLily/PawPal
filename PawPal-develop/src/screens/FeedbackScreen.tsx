import React, { useState } from 'react';
import {
  Image,
  Button,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { managerApi } from '../api/managerApi';
import { EmptyState } from '../components/EmptyState';
import { TopBar } from '../components/TopBar';
import { PREVIEW_FRESH_MS, useApiData } from '../hooks/useApiData';
import { useSaveChanges } from '../hooks/useStore';
import { DataState } from '../components/DataState';
import type { Review } from '../api/appointmentApi';
import { colors, spacing } from '../theme';
import { IconButton } from '../components/IconButton';

export function FeedbackScreen({ navigation }: { navigation: any }) {
  const [replies, setReplies] = useState<Record<number, string>>({});
  const [page, setPage] = useState(0);
  const state = useApiData(
    page === 0 ? managerApi.listFeedback : () => managerApi.listFeedback(page),
    String(page),
    null,
    page === 0 ? PREVIEW_FRESH_MS : 0,
    page === 0,
  );
  const mutation = useSaveChanges();
  function reply(item: Review) {
    const text = replies[item.id]?.trim();
    if (text)
      mutation.save(
        () => managerApi.replyFeedback(item.id, text),
        () => (page ? setPage(0) : state.reload()),
      );
  }
  return (
    <SafeAreaView style={styles.screen}>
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
      <Text style={styles.notice}>
        Bình luận chờ phản hồi · Trang {page + 1}
      </Text>
      {mutation.error ? (
        <Text style={styles.comment}>{mutation.error}</Text>
      ) : null}
      {state.loading || state.error ? (
        <DataState
          loading={state.loading}
          error={state.error}
          onRetry={state.reload}
        />
      ) : (
        <FlatList
          data={state.data || []}
          onRefresh={state.reload}
          refreshing={state.loading}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.list}
          ListFooterComponent={
            <View>
              {page > 0 ? (
                <Button
                  title="Trang trước"
                  disabled={mutation.busy}
                  onPress={() => setPage(page - 1)}
                />
              ) : null}
              {state.data?.length === 25 ? (
                <Button
                  title="Trang sau"
                  disabled={mutation.busy}
                  onPress={() => setPage(page + 1)}
                />
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState message="Chưa có bình luận cần phản hồi." />
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.author}>{item.username || 'Khách hàng'}</Text>
              <Text style={styles.comment}>
                {item.serviceNames} · {item.stars}/5
              </Text>
              <Text style={styles.comment}>{item.content}</Text>
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={styles.photo} />
              ) : null}
              <TextInput
                value={replies[item.id] || ''}
                onChangeText={value =>
                  setReplies({ ...replies, [item.id]: value })
                }
                style={styles.input}
                placeholder="Nhập phản hồi..."
                multiline
              />
              <Button
                disabled={mutation.busy || !replies[item.id]?.trim()}
                title="Gửi phản hồi"
                color={colors.teal}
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
  photo: { width: '100%', height: 160, borderRadius: 12 },
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { padding: spacing.lg },
  card: {
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  author: { fontWeight: '800', color: colors.ink },
  notice: { paddingHorizontal: 15, marginTop: 13, color: colors.muted },
  comment: { marginVertical: spacing.sm, color: colors.muted },
  input: {
    minHeight: 70,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    textAlignVertical: 'top',
  },
});
