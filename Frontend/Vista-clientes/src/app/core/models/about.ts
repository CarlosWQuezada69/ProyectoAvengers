export interface AboutGalleryDto {
  id: string;
  url: string;
  altText: string | null;
  displayOrder: number;
  section: string;
  focusX: number;
  focusY: number;
  zoom: number;
}

export interface AboutInfoDto {
  id?: string;
  title: string;
  history: string;
  mission: string | null;
  vision: string | null;
  values: string | null;
  founderDescription?: string | null;
  createdAt?: string;
  updatedAt?: string | null;
  gallery: AboutGalleryDto[];
}