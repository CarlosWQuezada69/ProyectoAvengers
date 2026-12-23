export interface SliderItemDto {
  id: string;
  title: string;
  subtitle: string | null;
  description?: string | null;
  ctaLabel?: string | null;
  imageUrl: string;
  linkUrl: string | null;
  displayOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  createdAt: string;
}