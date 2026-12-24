import { BASE_URL } from '../config';
import type { Groomer } from '../api/groomerApi';

export function groomerInitials(name?: string): string {
  const value = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map(part => part[0])
    .join('')
    .toUpperCase();
  return value || '?';
}

export function groomerTitle(groomer: Pick<Groomer, 'title'>): string {
  return groomer.title?.trim() || 'Chăm sóc thú cưng';
}

export function isVeterinaryGroomer(
  groomer: Pick<Groomer, 'veterinary' | 'title'>,
): boolean {
  return (
    groomer.veterinary ??
    groomer.title?.trim().toLowerCase() === 'bác sĩ thú y'
  );
}

export function groomerCategoryLabel(
  groomer: Pick<Groomer, 'veterinary' | 'title'>,
): string {
  return isVeterinaryGroomer(groomer) ? 'Khám thú y' : 'Chăm sóc & làm đẹp';
}

export function groomerSpecialties(specialties?: string): string[] {
  return (specialties || '')
    .split(/[,;]+/)
    .map(tag => tag.trim())
    .filter(Boolean);
}

export function groomerDescription(description?: string): string {
  const cleaned = (description || '').trim();
  if (!cleaned || /^no description$/i.test(cleaned)) return '';
  return cleaned;
}

export function groomerPhotoUrl(imageURL?: string): string {
  const uri = (imageURL || '').trim();
  if (!uri || uri === '/assets/images/no-user.png') return '';
  if (uri.startsWith('https://res.cloudinary.com/')) return uri;
  if (uri.startsWith('/uploads/')) return `${BASE_URL.replace(/\/$/, '')}${uri}`;
  return '';
}
