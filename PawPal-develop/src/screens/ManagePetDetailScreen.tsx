import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { managerApi, type ManagerPetDetail } from '../api/managerApi';
import type { PetDraft } from '../api/petApi';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { IconButton } from '../components/IconButton';
import { PetForm } from '../components/PetForm';
import { PetPhoto } from '../components/PetPhoto';
import { TopBar } from '../components/TopBar';
import { useToast } from '../context/ToastContext';
import { useApiData } from '../hooks/useApiData';
import { useImageUpload } from '../hooks/useImageUpload';
import type { RootScreenProps } from '../navigation/types';
import { ui } from '../theme';
import { errorMessage, isNetworkFailure } from '../utils/errors';
import { managerPetPhotoUrl } from '../utils/managerPets';

export function ManagePetDetailScreen({
  navigation,
  route,
}: RootScreenProps<'ManagePetDetail'>) {
  const { petKey } = route.params;
  const data = useApiData(
    () => managerApi.getPet(petKey),
    `manager-pet:${petKey}`,
  );
  const [saved, setSaved] = useState<ManagerPetDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const { showSuccess } = useToast();
  const pet = saved?.petKey === petKey ? saved : data.data;

  function afterSave(updated: ManagerPetDetail) {
    setSaved(updated);
    setEditing(false);
    showSuccess('Đã lưu hồ sơ thú cưng.');
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title={editing ? 'Chỉnh sửa hồ sơ' : 'Hồ sơ thú cưng'}
        manager
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại danh sách thú cưng"
            onPress={navigation.goBack}
          />
        }
      />
      <ScrollView
        contentContainerStyle={ui.managerContent}
        keyboardShouldPersistTaps="handled"
      >
        {!pet ? (
          <DataState
            loading={data.loading}
            error={data.error}
            onRetry={data.reload}
          />
        ) : editing ? (
          <ManagerPetEditor
            key={pet.petKey}
            pet={pet}
            onSaved={afterSave}
            onCancel={() => setEditing(false)}
            onMissing={navigation.goBack}
          />
        ) : (
          <>
            <PetDetails pet={pet} />
            <ActionButton
              title="Chỉnh sửa"
              icon="edit-2"
              onPress={() => setEditing(true)}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PetDetails({ pet }: { pet: ManagerPetDetail }) {
  const fields = [
    ['Loài', pet.species],
    ['Giống', pet.breed || 'Chưa có thông tin'],
    ['Tuổi', pet.age === null ? 'Chưa có thông tin' : `${pet.age} tuổi`],
    ['Kích cỡ', pet.size],
    ['Giới tính', pet.gender],
    ['Ghi chú chăm sóc', pet.notes || 'Chưa có ghi chú'],
  ];
  return (
    <View style={ui.managerCard}>
      <View style={ui.row}>
        <PetPhoto
          name={pet.name}
          species={pet.species}
          imageURL={managerPetPhotoUrl(pet.imageURL)}
        />
        <View style={ui.grow}>
          <Text style={ui.heading}>{pet.name}</Text>
          <Text style={ui.meta}>{pet.ownerName || 'Chưa có tên chủ nuôi'}</Text>
        </View>
      </View>
      {fields.map(([label, value]) => (
        <View key={label}>
          <Text style={ui.meta}>{label}</Text>
          <Text style={ui.body}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function ManagerPetEditor({
  pet,
  onSaved,
  onCancel,
  onMissing,
}: {
  pet: ManagerPetDetail;
  onSaved: (updated: ManagerPetDetail) => void;
  onCancel: () => void;
  onMissing: () => void;
}) {
  const image = useImageUpload();
  const originalImage = managerPetPhotoUrl(pet.imageURL);
  const [version, setVersion] = useState(pet.version);
  const [error, setError] = useState('');
  const [state, setState] = useState<'ready' | 'review' | 'missing'>('ready');
  const [latest, setLatest] = useState<ManagerPetDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const active = useRef(true);
  const running = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function save(draft: PetDraft) {
    if (running.current || state !== 'ready') return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const updated = await managerApi.updatePet(pet.petKey, {
        version,
        name: draft.name,
        species: draft.species,
        breed: draft.breed,
        age: Number(draft.age),
        size: draft.size,
        gender: draft.gender,
        notes: draft.notes,
        ...(draft.imageURL !== originalImage
          ? { imageURL: draft.imageURL }
          : {}),
      });
      if (active.current) onSaved(updated);
    } catch (reason) {
      if (!active.current) return;
      const status = (reason as { status?: number })?.status;
      setError(errorMessage(reason));
      if (status === 404) setState('missing');
      else if (status === 409 || status === 503 || isNetworkFailure(reason))
        setState('review');
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function checkLatest() {
    if (running.current) return;
    running.current = true;
    setChecking(true);
    setError('');
    try {
      const current = await managerApi.getPet(pet.petKey);
      if (active.current) setLatest(current);
    } catch (reason) {
      if (!active.current) return;
      setError(errorMessage(reason));
      if ((reason as { status?: number })?.status === 404) setState('missing');
    } finally {
      running.current = false;
      if (active.current) setChecking(false);
    }
  }

  return (
    <View style={ui.stack}>
      <Text style={ui.meta}>{pet.ownerName || 'Chưa có tên chủ nuôi'}</Text>
      {state === 'missing' ? (
        <ActionButton
          title="Về danh sách thú cưng"
          variant="secondary"
          onPress={onMissing}
        />
      ) : state === 'review' && !latest ? (
        <ActionButton
          title="Tải hồ sơ mới nhất"
          variant="secondary"
          loading={checking}
          onPress={checkLatest}
        />
      ) : null}
      {latest ? (
        <View style={ui.stack}>
          <Text style={ui.heading}>Hồ sơ đang lưu trên máy chủ</Text>
          <PetDetails pet={latest} />
          <Text style={ui.body}>
            Đối chiếu với form bên dưới trước khi xác nhận lưu lại.
          </Text>
          <ActionButton
            title="Dùng phiên bản mới để tiếp tục"
            variant="secondary"
            onPress={() => {
              setVersion(latest.version);
              setLatest(null);
              setState('ready');
            }}
          />
        </View>
      ) : null}
      <PetForm
        pet={{ ...pet, imageURL: originalImage }}
        allowExistingImage
        busy={busy}
        submitDisabled={state !== 'ready'}
        error={error}
        uploading={image.uploading}
        uploadError={image.error}
        onChooseImage={image.selectImage}
        onSubmit={save}
        onCancel={onCancel}
      />
    </View>
  );
}
