import React, { useState } from 'react';
import { Thumbnail } from './Thumbnail';
import { StyleSheet, Text, View } from 'react-native';
import type { Groomer } from '../api/groomerApi';
import { groomerPhotoUrl } from '../utils/groomers';
import { colors, ui } from '../theme';

type Props = {
  groomer: Pick<Groomer, 'name' | 'imageURL'>;
  size: number;
  initials: string;
};

export function GroomerAvatar({ groomer, size, initials }: Props) {
  const [failedUrl, setFailedUrl] = useState('');
  const uri = groomerPhotoUrl(groomer.imageURL);
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (uri && uri !== failedUrl) {
    return (
      <Thumbnail
        size={180}
        source={{ uri }}
        accessibilityLabel={`Ảnh nhân viên ${groomer.name}`}
        style={shape}
        onError={() => setFailedUrl(uri)}
      />
    );
  }
  return (
    <View style={[styles.avatar, shape]}>
      <Text style={styles.initial}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { ...ui.heading, color: colors.tealDark },
});
