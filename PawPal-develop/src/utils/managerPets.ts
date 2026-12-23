import { BASE_URL } from '../config';

export function managerPetPhotoUrl(imageURL: string): string {
  if (imageURL.startsWith('/uploads/') || imageURL.startsWith('/assets/')) {
    return `${BASE_URL.replace(/\/$/, '')}${imageURL}`;
  }
  return imageURL;
}
