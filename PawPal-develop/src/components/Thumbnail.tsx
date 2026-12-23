import React, { useState } from 'react';
import { Image, ImageProps } from 'react-native';

export function thumbnailUrl(url: string, size: number) {
  // Only public, versioned originals. Leave signed and already transformed URLs intact.
  return url.replace(
    /^(https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/)(?=v\d+\/[^?#]+$)/,
    `$1c_limit,w_${size},h_${size},q_auto/`,
  );
}

export function Thumbnail({
  source,
  size,
  ...props
}: ImageProps & { size: number }) {
  const [failed, setFailed] = useState('');
  const uri =
    typeof source === 'object' && source && 'uri' in source
      ? source.uri
      : undefined;
  if (!uri || failed === uri) return <Image {...props} source={source} />;
  const small = thumbnailUrl(uri, size);
  if (small === uri) return <Image {...props} source={source} />;
  return (
    <Image {...props} source={{ uri: small }} onError={() => setFailed(uri)} />
  );
}
