import type { RootScreenProps } from '../navigation/types';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUsers } from '../hooks/useUsers';
import { TopBar } from '../components/TopBar';
import { SearchBar } from '../components/SearchBar';
import { IconButton } from '../components/IconButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { ActionButton } from '../components/ActionButton';
import { ROUTES } from '../navigation/routes';
import { ui } from '../theme';
export function ManageUsersScreen({ navigation }: RootScreenProps<'Users'>) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(false);
  const data = useUsers(query, archived);
  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed === query) return;
    const timer = setTimeout(() => setQuery(trimmed), 350);
    return () => clearTimeout(timer);
  }, [input, query]);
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
        data={data.items}
        refreshing={data.loading && !!data.data}
        onRefresh={data.reload}
        keyExtractor={item => String(item.uid)}
        contentContainerStyle={ui.managerContent}
        ListHeaderComponent={
          <View style={ui.stack}>
            <ActionButton
              title="Thêm khách hàng"
              icon="plus"
              onPress={() => navigation.navigate(ROUTES.MANAGE_USER_FORM)}
            />
            <SearchBar
              inset={false}
              value={input}
              onSubmitEditing={() => setQuery(input.trim())}
              onChangeText={value => {
                setInput(value.slice(0, 100));
                if (!value.trim()) setQuery('');
              }}
              placeholder="Tìm tên, email hoặc số điện thoại"
            />
            <View style={ui.wrap}>
              <ActionButton
                title="Đang hoạt động"
                size="small"
                variant={archived ? 'secondary' : 'primary'}
                onPress={() => setArchived(false)}
              />
              <ActionButton
                title="Đã lưu trữ"
                size="small"
                variant={archived ? 'primary' : 'secondary'}
                onPress={() => setArchived(true)}
              />
            </View>
            <DataState
              loading={data.loading}
              error={data.error}
              onRetry={data.reload}
            />
          </View>
        }
        ListEmptyComponent={
          !data.loading && !data.error ? (
            <EmptyState
              message={
                query
                  ? 'Không tìm thấy khách hàng.'
                  : archived
                  ? 'Chưa có khách hàng đã lưu trữ.'
                  : 'Chưa có khách hàng.'
              }
            />
          ) : null
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xem hồ sơ ${
              item.name || item.username || item.uid
            }`}
            onPress={() =>
              navigation.navigate(ROUTES.MANAGE_USER_DETAIL, { uid: item.uid })
            }
            style={({ pressed }) => [ui.managerCard, pressed && ui.pressed]}
          >
            <Text style={ui.heading}>
              {item.name || item.username || `Khách #${item.uid}`}
            </Text>
            <Text style={ui.meta}>{item.email || 'Chưa có email'}</Text>
            <Text style={ui.meta}>
              {item.phoneNumber || 'Chưa có số điện thoại'}
            </Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
