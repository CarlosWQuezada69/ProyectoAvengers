import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  inject,
  signal
} from '@angular/core';

import { CatalogService } from '../../core/services/catalog.service';
import { SeoService } from '../../core/services/seo.service';
import { AboutGalleryDto, AboutInfoDto } from '../../core/models/about';
import { AssetUrlPipe } from '../../core/pipes/asset-url.pipe';
import { parseContactList } from '../../core/utils/contacts';
import { parseSocialLinks, SocialLink } from '../../core/utils/social';
import {
  buildWhatsAppLink,
  DEFAULT_WHATSAPP_MESSAGE,
  resolveWhatsAppNumber
} from '../../core/utils/whatsapp';
import { IconComponent, IconName } from '../../shared/icon/icon';
import { RevealDirective } from '../../shared/directives/reveal.directive';

const FALLBACK_BUSINESS_NAME = 'Nuestra joyería';

interface AboutGallerySection {
  key: string;
  label: string;
  heading: string;
  description: string | null;
  signature: string;
  images: AboutGalleryDto[];
}

const DEFAULT_CONTACT_TEXT =
  'Escríbenos por el canal que prefieras. Te atenderemos de forma personalizada para resolver dudas o preparar una cotización.';

const GALLERY_SECTIONS = [
  { key: 'default', label: 'General' },
  { key: 'founder', label: 'Fundador' },
  { key: 'employees', label: 'Equipo' },
  { key: 'location', label: 'Ubicación' }
] as const;

const SOCIAL_ICONS = new Set(['facebook', 'instagram', 'youtube', 'whatsapp', 'tiktok', 'x']);

const FALLBACK_HISTORY = `nació en Santo Domingo de la unión entre la pasión por el cómic y la joyería de autor. Desde nuestros primeros talleres, cada pieza ha sido concebida como una edición limitada inspirada en los héroes más poderosos de la Tierra.

Elaboramos a mano con oro de 18 quilates, plata esterlina y piedras seleccionadas, cuidando cada engaste, pulido y acabado para que el resultado tribute a la leyenda sin perder elegancia.

Creemos que el poder también se lleva puesto: por eso combinamos una estética oscura y premium con destellos dorados, creando colecciones para quienes valoran el diseño, la historia y el detalle.`;

/** Si el nombre configurado está todo en mayúsculas, lo adapta a formato de título para los textos. */
function formatBusinessName(raw: string | null | undefined): string {
  const name = raw?.trim();
  if (!name) return '';
  if (name !== name.toUpperCase()) return name;

  return name
    .split(/(\s+|-)/)
    .map((part) => {
      if (!part || /^[\s-]+$/.test(part) || /\d/.test(part)) return part;
      const lower = part.toLocaleLowerCase('es');
      return lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1);
    })
    .join('');
}

@Component({
  selector: 'app-about-page',
  standalone: true,
  imports: [IconComponent, AssetUrlPipe, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './about-page.html',
  styleUrls: ['./about-page.scss']
})
export class AboutPageComponent {
  private readonly catalog = inject(CatalogService);
  private readonly seo = inject(SeoService);

  readonly about = signal<AboutInfoDto | null>(null);
  readonly loading = signal(true);
  readonly lightboxImage = signal<AboutGalleryDto | null>(null);

  readonly businessName = computed(() =>
    formatBusinessName(this.catalog.settings()?.business_name)
  );
  readonly fallbackTitle = computed(() =>
    this.businessName() ? `Acerca de ${this.businessName()}` : 'Acerca de nuestra joyería'
  );
  readonly fallbackHistory = computed(
    () => `${this.businessName() || FALLBACK_BUSINESS_NAME} ${FALLBACK_HISTORY}`
  );
  readonly title = computed(() => this.about()?.title?.trim() || this.fallbackTitle());
  readonly story = computed(() => this.about()?.history?.trim() || this.fallbackHistory());
  readonly mission = computed(() => this.about()?.mission?.trim() || null);
  readonly vision = computed(() => this.about()?.vision?.trim() || null);
  readonly values = computed(() => this.about()?.values?.trim() || null);
  readonly founderDescription = computed(
    () => this.about()?.founderDescription?.trim() || null
  );
  readonly heroEyebrow = computed(() => this.about()?.heroEyebrow?.trim() || 'Acerca de');
  readonly historyEyebrow = computed(() => this.about()?.historyEyebrow?.trim() || 'Historia');
  readonly historyTitle = computed(
    () => this.about()?.historyTitle?.trim() || 'Nuestra esencia'
  );
  readonly purposeEyebrow = computed(
    () => this.about()?.purposeEyebrow?.trim() || 'Misión, visión y valores'
  );
  readonly purposeTitle = computed(
    () => this.about()?.purposeTitle?.trim() || 'Nuestro propósito'
  );
  readonly missionTitle = computed(() => this.about()?.missionTitle?.trim() || 'Misión');
  readonly visionTitle = computed(() => this.about()?.visionTitle?.trim() || 'Visión');
  readonly valuesTitle = computed(() => this.about()?.valuesTitle?.trim() || 'Valores');
  readonly galleryEyebrow = computed(() => this.about()?.galleryEyebrow?.trim() || 'Galería');
  readonly galleryTitle = computed(
    () => this.about()?.galleryTitle?.trim() || 'El taller en imágenes'
  );
  readonly contactEyebrow = computed(() => this.about()?.contactEyebrow?.trim() || 'Contacto');
  readonly contactTitle = computed(
    () => this.about()?.contactTitle?.trim() || 'Hablemos de tu próxima pieza'
  );
  readonly contactText = computed(
    () => this.about()?.contactText?.trim() || DEFAULT_CONTACT_TEXT
  );
  readonly purposeCount = computed(
    () => [this.mission(), this.vision(), this.values()].filter(Boolean).length
  );
  readonly paragraphs = computed(() =>
    this.story()
      .split(/\n\s*\n|\r\n\r\n/)
      .map((p) => p.trim())
      .filter(Boolean)
  );
  readonly storyParagraphs = computed(() => this.paragraphs());
  readonly gallery = computed(() => this.about()?.gallery ?? []);
  readonly gallerySections = computed<AboutGallerySection[]>(() => {
    const images = this.gallery();
    const about = this.about();
    const content: Record<
      string,
      { label: string; heading: string; description: string | null; signature: string }
    > = {
      default: {
        label: about?.generalTitle?.trim() || 'General',
        heading: '',
        description: about?.generalDescription?.trim() || null,
        signature: ''
      },
      founder: {
        label: about?.founderLabel?.trim() || 'Fundador',
        heading: about?.founderHeading?.trim() || 'Detrás de cada pieza',
        description: this.founderDescription(),
        signature: about?.founderSignature?.trim() || 'Hecho a mano por'
      },
      employees: {
        label: about?.teamTitle?.trim() || 'Equipo',
        heading: '',
        description: about?.teamDescription?.trim() || null,
        signature: ''
      },
      location: {
        label: about?.locationTitle?.trim() || 'Ubicación',
        heading: '',
        description: about?.locationDescription?.trim() || null,
        signature: ''
      }
    };

    return GALLERY_SECTIONS.map((section) => ({
      key: section.key,
      ...content[section.key],
      images: images
        .filter((image) => this.normalizeSection(image.section) === section.key)
        .sort((a, b) => a.displayOrder - b.displayOrder)
    })).filter((section) => section.images.length > 0);
  });
  readonly currentLightboxIndex = computed(() => {
    const current = this.lightboxImage();
    if (!current) return -1;
    return this.gallery().findIndex((item) => item.id === current.id);
  });

  private readonly settings = computed(() => this.catalog.settings() ?? null);
  readonly contactEmails = computed(() =>
    parseContactList(this.settings()?.contact_emails, this.settings()?.contact_email).map(
      (entry) => entry.value
    )
  );
  readonly contactPhones = computed(() =>
    parseContactList(this.settings()?.contact_phones, this.settings()?.contact_phone).map(
      (entry) => entry.value
    )
  );
  readonly contactWhatsapp = computed(() => this.settings()?.contact_whatsapp?.trim() || '');
  readonly whatsappHref = computed(() => {
    const number = resolveWhatsAppNumber(this.settings());
    return number ? buildWhatsAppLink(number, DEFAULT_WHATSAPP_MESSAGE) : '';
  });
  readonly address = computed(() => this.settings()?.address?.trim() || '');
  readonly socials = computed<SocialLink[]>(() =>
    parseSocialLinks(this.settings()?.social_links ?? null)
  );
  readonly hasContactDetails = computed(
    () =>
      this.contactEmails().length > 0 ||
      this.contactPhones().length > 0 ||
      !!this.whatsappHref() ||
      !!this.address()
  );

  constructor() {
    this.seo.setPage({
      title: 'Acerca de',
      description:
        'Conoce la historia, el propósito, el taller y el equipo detrás de nuestra joyería de edición limitada.',
      path: '/acerca'
    });

    this.catalog.getAbout().subscribe({
      next: (about) => {
        if (about && (about.title?.trim() || about.history?.trim())) {
          this.about.set(about);
        }
        const founderImage =
          about?.gallery?.find((item) => (item.section ?? '').toLowerCase() === 'founder')?.url ??
          about?.gallery?.[0]?.url ??
          null;
        this.seo.setPage({
          title: 'Acerca de',
          description:
            about?.history?.trim() ||
            'Conoce la historia, el propósito, el taller y el equipo detrás de nuestra joyería de edición limitada.',
          image: founderImage,
          path: '/acerca'
        });
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  protected sectionLabel(section: string | null | undefined): string {
    return this.sectionDefinition(section)?.label ?? 'General';
  }

  protected iconForSocial(name: string): IconName {
    const key = name.toLowerCase();
    return (SOCIAL_ICONS.has(key) ? key : 'link') as IconName;
  }

  private normalizeSection(section: string | null | undefined): string {
    return this.sectionDefinition(section)?.key ?? 'default';
  }

  private sectionDefinition(section: string | null | undefined): (typeof GALLERY_SECTIONS)[number] | undefined {
    const normalized = (section ?? '').trim().toLowerCase();
    return GALLERY_SECTIONS.find((item) => item.key === normalized);
  }

  protected galleryAlt(image: AboutGalleryDto): string {
    return (
      image.altText?.trim() ||
      (this.businessName() ? `Galería de ${this.businessName()}` : 'Galería de la joyería')
    );
  }

  protected openLightbox(image: AboutGalleryDto): void {
    this.lightboxImage.set(image);
  }

  protected closeLightbox(): void {
    this.lightboxImage.set(null);
  }

  protected stepImage(delta: number, event?: Event): void {
    event?.stopPropagation();
    const items = this.gallery();
    if (!items.length) return;

    const current = this.lightboxImage();
    const currentIndex = current ? items.findIndex((item) => item.id === current.id) : 0;
    const nextIndex = (currentIndex + delta + items.length) % items.length;
    this.lightboxImage.set(items[nextIndex]);
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.lightboxImage()) return;

    if (event.key === 'Escape') {
      this.closeLightbox();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.stepImage(1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.stepImage(-1);
    }
  }
}
