import type { RootScreenProps } from '../navigation/types';
import React, { useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUsers } from '../hooks/useUsers';
import { TopBar } from '../components/TopBar';
import { SearchBar } from '../components/SearchBar';
import { IconButton } from '../components/IconButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { searchText } from '../utils/validators';
import { ui } from '../theme';
export function ManageUsersScreen({ navigation }: RootScreenProps<'Users'>) {
  const [query, setQuery] = useState('');
  const data = useUsers();
  const keyword = searchText(query);
  const rows = React.useMemo(
    () =>
      keyword
        ? data.items.filter(item =>
            searchText(
              `${item.name} ${item.username} ${item.email} ${item.phoneNumber}`,
            ).includes(keyword),
          )
        : data.items,
    [data.items, keyword],
  );
  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Khách hàng"
        manager
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại tài khoản"
            onPress={navigation.goBack}
          />
        }
      />
      <FlatList
        data={rows}
        refreshing={data.loading && !!data.data}
        onRefresh={data.reload}
        keyExtractor={item => String(item.uid)}
        contentContainerStyle={ui.managerContent}
        ListHeaderComponent={
          <View style={ui.stack}>
            <SearchBar
              inset={false}
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm tên, email hoặc số điện thoại"
            />
            <DataState
              loading={data.loading}
              error={data.error}
              onRetry={data.reload}
            />
          </View>
        }
        ListEmptyComponent={
          !data.loading && !data.error ? (
            <EmptyState message="Không tìm thấy khách hàng." />
          ) : null
        }
        renderItem={({ item }) => <CustomerRow item={item} />}
      />
    </SafeAreaView>
  );
}

const CustomerRow = React.memo(function CustomerRowView({
  item,
}: {
  item: ReturnType<typeof useUsers>['items'][number];
}) {
  return (
    <View style={ui.managerCard}>
      <Text style={ui.heading}>{item.name || item.username}</Text>
      <Text style={ui.meta}>{item.email || 'Chưa có email'}</Text>
      <Text style={ui.meta}>{item.phoneNumber || 'Chưa có số điện thoại'}</Text>
    </View>
  );
});
