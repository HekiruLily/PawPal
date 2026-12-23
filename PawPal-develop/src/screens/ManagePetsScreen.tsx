import React from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from 'react-native-vector-icons/Feather';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { EmptyState } from '../components/EmptyState';
import { IconButton } from '../components/IconButton';
import { PetPhoto } from '../components/PetPhoto';
import { SearchBar } from '../components/SearchBar';
import { TopBar } from '../components/TopBar';
import { useManagerPets } from '../hooks/useManagerPets';
import { ROUTES } from '../navigation/routes';
import type { RootScreenProps } from '../navigation/types';
import { colors, ui } from '../theme';
import { managerPetPhotoUrl } from '../utils/managerPets';

export function ManagePetsScreen({
  navigation,
}: RootScreenProps<'ManagePets'>) {
  const pets = useManagerPets();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Quản lý thú cưng"
        manager
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại Tài khoản"
            onPress={navigation.goBack}
          />
        }
      />
      <SearchBar
        value={pets.input}
        onChangeText={pets.search}
        onSubmitEditing={pets.applySearch}
        placeholder="Tìm tên thú cưng hoặc chủ nuôi"
      />
      <FlatList
        data={pets.data?.items || []}
        keyExtractor={item => item.petKey}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={ui.managerContent}
        refreshing={pets.loading && pets.data !== null}
        onRefresh={pets.reload}
        ListEmptyComponent={
          pets.loading || pets.error ? (
            <DataState
              loading={pets.loading}
              error={pets.error}
              onRetry={pets.reload}
            />
          ) : (
            <EmptyState
              message={
                pets.query
                  ? 'Không tìm thấy thú cưng phù hợp.'
                  : 'Cửa hàng chưa có hồ sơ thú cưng.'
              }
            />
          )
        }
        ListFooterComponent={
          pets.data?.hasNext && !pets.loading ? (
            <View style={ui.stack}>
              {pets.moreError ? (
                <Text accessibilityRole="alert" style={ui.error}>
                  {pets.moreError}
                </Text>
              ) : null}
              <ActionButton
                title={
                  pets.moreError ? 'Thử tải lại trang này' : 'Tải thêm thú cưng'
                }
                variant="secondary"
                loading={pets.loadingMore}
                onPress={pets.loadMore}
              />
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const ownerName = item.ownerName || 'Chưa có tên chủ nuôi';
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Xem hồ sơ ${item.name}, ${ownerName}`}
              style={({ pressed }) => [
                ui.managerCard,
                ui.row,
                pressed && ui.pressed,
              ]}
              onPress={() =>
                navigation.navigate(ROUTES.MANAGE_PET_DETAIL, {
                  petKey: item.petKey,
                })
              }
            >
              <PetPhoto
                name={item.name}
                species={item.species}
                imageURL={managerPetPhotoUrl(item.imageURL)}
                size={54}
              />
              <View style={ui.grow}>
                <Text style={ui.heading}>{item.name}</Text>
                <Text style={ui.meta}>{item.species}</Text>
                <Text style={ui.meta}>{ownerName}</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.muted} />
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}
