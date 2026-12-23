import React from 'react';
import { StyleSheet, View } from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { colors, sizes, ui } from '../theme';
import { Thumbnail } from './Thumbnail';

export function PetPhoto({
  name,
  species,
  imageURL,
  size = 84,
}: {
  name: string;
  species: string;
  imageURL: string;
  size?: number;
}) {
  const source = imageURL
    ? { uri: imageURL }
    : species === 'Chó'
    ? require('../../assets/images/golden.jpg')
    : species === 'Mèo'
    ? require('../../assets/images/ear.jpg')
    : null;
  const dimensions = { width: size, height: size };
  return source ? (
    <Thumbnail
      size={320}
      source={source}
      accessibilityLabel={`Ảnh ${name}`}
      style={[styles.photo, dimensions]}
    />
  ) : (
    <View style={[styles.photo, dimensions, ui.placeholder]}>
      <Feather name="heart" size={sizes.icon} color={colors.tealDark} />
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { borderRadius: 20, backgroundColor: colors.surface },
});
