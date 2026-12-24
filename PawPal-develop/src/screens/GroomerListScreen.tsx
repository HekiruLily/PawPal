import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Groomer } from '../api/groomerApi';
import { ActionButton } from '../components/ActionButton';
import { ChipFilterBar } from '../components/ChipFilterBar';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { GroomerCard } from '../components/GroomerCard';
import { IconButton } from '../components/IconButton';
import { SearchBar } from '../components/SearchBar';
import { TopBar } from '../components/TopBar';
import { usePublicGroomers } from '../hooks/useGroomers';
import { ROUTES } from '../navigation/routes';
import type { RootScreenProps } from '../navigation/types';
import { sizes, spacing, ui } from '../theme';

const GROUPS = ['Tất cả', 'Chăm sóc & làm đẹp', 'Khám thú y'] as const;
type GroupOption = (typeof GROUPS)[number];

export function GroomerListScreen({
  navigation,
}: RootScreenProps<'GroomerList'>) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GroupOption>('Tất cả');

  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed === query) return;
    const timer = setTimeout(() => setQuery(trimmed), 350);
    return () => clearTimeout(timer);
  }, [input, query]);

  const veterinary =
    group === 'Khám thú y'
      ? true
      : group === 'Chăm sóc & làm đẹp'
      ? false
      : undefined;

  const data = usePublicGroomers({
    q: query || undefined,
    veterinary,
  });

  const filtered = Boolean(query || group !== 'Tất cả');

  function changeQuery(value: string) {
    const next = value.slice(0, 100);
    setInput(next);
    if (!next.trim()) setQuery('');
  }

  function applyQuery() {
    setQuery(input.trim());
  }

  function clearFilters() {
    setInput('');
    setQuery('');
    setGroup('Tất cả');
  }

  const openDetail = useCallback(
    (item: Groomer) =>
      navigation.navigate(ROUTES.GROOMER_DETAIL, { groomerId: item.gid }),
    [navigation],
  );

  const bookWith = useCallback(
    (item: Groomer) =>
      navigation.navigate(ROUTES.CUSTOMER, {
        screen: ROUTES.BOOKING,
        params: {
          groomerId: item.gid,
          serviceId: undefined,
          reset: Date.now(),
        },
      }),
    [navigation],
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Đội ngũ chăm sóc"
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại"
            onPress={navigation.goBack}
          />
        }
      />
      <View style={styles.filters}>
        <SearchBar
          inset={false}
          value={input}
          onChangeText={changeQuery}
          onSubmitEditing={applyQuery}
          placeholder="Tìm theo tên, chức danh hoặc chuyên môn"
        />
        <ChipFilterBar
          inset={false}
          label="Lọc nhóm chuyên môn"
          options={[...GROUPS]}
          value={group}
          onChange={value => setGroup(value as GroupOption)}
        />
      </View>
      <FlatList
        data={data.items}
        keyExtractor={item => String(item.gid)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshing={data.loading && data.data !== null}
        onRefresh={data.reload}
        ListHeaderComponent={
          data.error && data.data !== null ? (
            <DataState loading={false} error={data.error} onRetry={data.reload} />
          ) : null
        }
        ListEmptyComponent={
          data.loading || data.error ? (
            <DataState
              loading={data.loading}
              error={data.error}
              onRetry={data.reload}
            />
          ) : filtered ? (
            <View style={ui.stack}>
              <EmptyState
                title="Không tìm thấy nhân viên phù hợp"
                message="Thử đổi từ khóa hoặc chọn nhóm chuyên môn khác."
              />
              <ActionButton
                title="Xóa bộ lọc"
                variant="secondary"
                onPress={clearFilters}
              />
            </View>
          ) : (
            <EmptyState
              title="Chưa có nhân viên nhận lịch"
              message="Danh sách đội ngũ chăm sóc đang được cập nhật."
            />
          )
        }
        renderItem={({ item }) => (
          <GroomerCard item={item} onPress={openDetail} onBook={bookWith} />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  filters: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xs,
    width: '100%',
    maxWidth: sizes.pageMax,
    alignSelf: 'center',
  },
  content: { ...ui.content, paddingTop: spacing.xs, gap: 10 },
});
