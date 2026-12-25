export interface AboutInfo {
  id: string;
  title: string;
  history: string;
  mission: string | null;
  vision: string | null;
  values: string | null;
  founderDescription: string | null;
  heroEyebrow: string | null;
  historyEyebrow: string | null;
  historyTitle: string | null;
  purposeEyebrow: string | null;
  purposeTitle: string | null;
  missionTitle: string | null;
  visionTitle: string | null;
  valuesTitle: string | null;
  galleryEyebrow: string | null;
  galleryTitle: string | null;
  generalTitle: string | null;
  generalDescription: string | null;
  founderLabel: string | null;
  founderHeading: string | null;
  founderSignature: string | null;
  teamTitle: string | null;
  teamDescription: string | null;
  locationTitle: string | null;
  locationDescription: string | null;
  contactEyebrow: string | null;
  contactTitle: string | null;
  contactText: string | null;
  createdAt: string;
  updatedAt: string | null;
  gallery: AboutGallery[];
}

export interface AboutGallery {
  id: string;
  url: string;
  altText: string | null;
  displayOrder: number;
  section: string;
  focusX: number;
  focusY: number;
  zoom: number;
}

export interface UpdateGalleryFramingRequest {
  focusX: number;
  focusY: number;
  zoom: number;
}

export interface UpdateAboutInfoRequest {
  title: string;
  history: string;
  mission: string | null;
  vision: string | null;
  values: string | null;
  founderDescription: string | null;
  heroEyebrow: string | null;
  historyEyebrow: string | null;
  historyTitle: string | null;
  purposeEyebrow: string | null;
  purposeTitle: string | null;
  missionTitle: string | null;
  visionTitle: string | null;
  valuesTitle: string | null;
  galleryEyebrow: string | null;
  galleryTitle: string | null;
  generalTitle: string | null;
  generalDescription: string | null;
  founderLabel: string | null;
  founderHeading: string | null;
  founderSignature: string | null;
  teamTitle: string | null;
  teamDescription: string | null;
  locationTitle: string | null;
  locationDescription: string | null;
  contactEyebrow: string | null;
  contactTitle: string | null;
  contactText: string | null;
}
