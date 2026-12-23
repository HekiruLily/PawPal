import React, { useState } from 'react';
import { Image, Pressable, Text, View, StyleSheet } from 'react-native';
import FontAwesome from 'react-native-vector-icons/FontAwesome';
import { appointmentApi } from '../api/appointmentApi';
import {
  StorePage,
  ImagePickerButton,
  storeStyles,
} from '../components/StorePage';
import { FormField } from '../components/FormField';
import { ActionButton } from '../components/ActionButton';
import { useImageUpload } from '../hooks/useImageUpload';
import { useSaveChanges } from '../hooks/useStore';
import { useInvoice } from '../hooks/useAppointments';
import type { RootScreenProps } from '../navigation/types';
import { appointmentServices, dateLabel } from '../utils/appointments';
import { ui, colors } from '../theme';

export function ServiceReviewScreen({
  route,
  navigation,
}: RootScreenProps<'ServiceReview'>) {
  const a = route.params.appointment;
  const state = useInvoice(a);
  const review = state.review,
    upload = useImageUpload(),
    mutation = useSaveChanges();
  const [stars, setStars] = useState(5),
    [content, setContent] = useState(''),
    [imageUrl, setImage] = useState('');
  if (!review && !state.canReview)
    return (
      <StorePage
        title="Đánh giá dịch vụ"
        state={state}
        back={navigation.goBack}
      >
        <Text style={ui.body}>Lịch này chưa đủ điều kiện đánh giá.</Text>
      </StorePage>
    );
  const photo = review ? review.imageUrl : imageUrl;
  return (
    <StorePage title="Đánh giá dịch vụ" state={state} back={navigation.goBack}>
      <Image
        style={storeStyles.photo}
        source={
          a.petImageURL
            ? { uri: a.petImageURL }
            : require('../../assets/images/bath.jpg')
        }
      />
      <Text style={ui.title}>{appointmentServices(a)}</Text>
      <Text style={ui.meta}>
        {[a.petName, dateLabel(a.startTime), a.groomerName]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Text style={ui.heading}>
        {review ? 'Đánh giá của bạn' : 'Bạn thấy dịch vụ thế nào?'}
      </Text>
      <View style={styles.row}>
        {[1, 2, 3, 4, 5].map(n => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: (review?.stars || stars) === n }}
            accessibilityLabel={n + ' sao'}
            key={n}
            style={styles.star}
            disabled={!!review || mutation.busy}
            onPress={() => setStars(n)}
          >
            <FontAwesome
              name="star"
              size={35}
              color={n <= (review?.stars || stars) ? '#d98a07' : colors.line}
            />
          </Pressable>
        ))}
      </View>
      {review ? (
        <Text style={ui.body}>{review.content}</Text>
      ) : (
        <FormField
          style={styles.comment}
          label="Nhận xét"
          multiline
          value={content}
          onChangeText={setContent}
          maxLength={500}
          placeholder="Chia sẻ trải nghiệm của bạn…"
        />
      )}
      {photo ? (
        <Image source={{ uri: photo }} style={storeStyles.photo} />
      ) : null}
      {review ? (
        <View style={ui.card}>
          <Text style={ui.heading}>Phản hồi từ cửa hàng</Text>
          <Text style={ui.body}>{review.reply || 'Chưa có phản hồi.'}</Text>
        </View>
      ) : (
        <>
          <ImagePickerButton upload={upload} onPick={setImage} />
          {mutation.error ? (
            <Text style={ui.error}>{mutation.error}</Text>
          ) : null}
          <ActionButton
            title="Gửi đánh giá"
            loading={mutation.busy}
            disabled={upload.uploading}
            onPress={() =>
              mutation.save(
                () =>
                  appointmentApi.postReview(a.aid, {
                    stars,
                    content,
                    imageUrl,
                  }),
                state.reload,
              )
            }
          />
        </>
      )}
    </StorePage>
  );
}
const styles = StyleSheet.create({
  comment: { minHeight: 110, backgroundColor: colors.white },
  row: { flexDirection: 'row', justifyContent: 'space-around' },
  star: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
