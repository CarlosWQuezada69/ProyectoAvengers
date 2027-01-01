import { Component, inject, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { SettingsService } from '../../../core/services/settings.service';
import { BrandingService } from '../../../core/services/branding.service';
import { environment } from '../../../../environments/environment';
import { ButtonComponent } from '../../../shared/components/button/button';
import { InputComponent } from '../../../shared/components/input/input';
import { UploaderComponent } from '../../../shared/components/uploader/uploader';
import { IconComponent } from '../../../shared/components/icon/icon';
import { ToastService } from '../../../shared/services/toast.service';
import { RevealDirective } from '../../../shared/directives/reveal.directive';

type SettingKey =
  | 'business_name'
  | 'copyright_text'
  | 'rnc'
  | 'address'
  | 'contact_whatsapp';

type SocialKey =
  | 'social_instagram'
  | 'social_facebook'
  | 'social_tiktok'
  | 'social_youtube';

type QuoteSocialKey =
  | 'quote_instagram'
  | 'quote_facebook'
  | 'quote_tiktok'
  | 'quote_youtube';

const SETTING_KEYS: ReadonlyArray<SettingKey> = [
  'business_name',
  'copyright_text',
  'rnc',
  'address',
  'contact_whatsapp',
];

interface SocialEntry {
  name: string;
  url: string;
  showOnQuote: boolean;
}

interface ContactEntry {
  value: string;
  showOnQuote: boolean;
}

const KNOWN_SOCIALS: ReadonlyArray<readonly [string, SocialKey, QuoteSocialKey]> = [
  ['instagram', 'social_instagram', 'quote_instagram'],
  ['facebook', 'social_facebook', 'quote_facebook'],
  ['tiktok', 'social_tiktok', 'quote_tiktok'],
  ['youtube', 'social_youtube', 'quote_youtube'],
];

interface TrustBadgeMeta {
  key: 'shipping' | 'limited' | 'materials';
  name: string;
  defaultIcon: string;
  defaultTitle: string;
  defaultSubtitle: string;
}

const TRUST_BADGES: ReadonlyArray<TrustBadgeMeta> = [
  {
    key: 'shipping',
    name: 'Envío asegurado',
    defaultIcon: 'truck',
    defaultTitle: 'Envío asegurado',
    defaultSubtitle: 'Cuidado en cada detalle',
  },
  {
    key: 'limited',
    name: 'Edición limitada',
    defaultIcon: 'star',
    defaultTitle: 'Edición limitada',
    defaultSubtitle: 'Pieza numerada',
  },
  {
    key: 'materials',
    name: 'Materiales nobles',
    defaultIcon: 'gem',
    defaultTitle: 'Materiales nobles',
    defaultSubtitle: 'Acabados premium',
  },
];

interface TrustIconOption {
  value: string;
  label: string;
}

/** Iconos SVG y emojis sugeridos para los sellos de confianza. */
const TRUST_ICON_OPTIONS: ReadonlyArray<TrustIconOption> = [
  { value: 'truck', label: 'Envío' },
  { value: 'star', label: 'Estrella' },
  { value: 'gem', label: 'Gema' },
  { value: 'sparkles', label: 'Brillo' },
  { value: 'shield-check', label: 'Escudo' },
  { value: 'lock', label: 'Candado' },
  { value: '🚚', label: 'Emoji de camión' },
  { value: '✨', label: 'Emoji de brillos' },
  { value: '💎', label: 'Emoji de diamante' },
  { value: '🛡️', label: 'Emoji de escudo' },
  { value: '⭐', label: 'Emoji de estrella' },
  { value: '🔒', label: 'Emoji de candado' },
  { value: '🎁', label: 'Emoji de regalo' },
  { value: '❤️', label: 'Emoji de corazón' },
];

type TrustBadgeGroup = FormGroup<{
  key: FormControl<string>;
  enabled: FormControl<boolean>;
  icon: FormControl<string>;
  title: FormControl<string>;
  subtitle: FormControl<string>;
}>;

type ContactGroup = FormGroup<{
  value: FormControl<string>;
  showOnQuote: FormControl<boolean>;
}>;

type CustomLinkGroup = FormGroup<{
  name: FormControl<string>;
  url: FormControl<string>;
  showOnQuote: FormControl<boolean>;
}>;

@Component({
  selector: 'app-settings-form',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, UploaderComponent, IconComponent, RevealDirective],
  templateUrl: './settings-form.html',
  styleUrl: './settings-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsFormComponent implements OnInit {
  private settingsService = inject(SettingsService);
  private branding = inject(BrandingService);
  private toast = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  protected loading = true;
  protected saving = false;
  protected uploadingLogo = false;
  protected logoUrl = '';
  private loadedBusinessName = '';

  /** Sellos de confianza de la ficha de producto (visibilidad y textos editables). */
  protected readonly trustBadgeMeta = TRUST_BADGES;
  protected readonly trustIconOptions = TRUST_ICON_OPTIONS;
  private readonly presetIconNames = new Set(['truck', 'star', 'gem', 'sparkles', 'shield-check', 'shield', 'lock']);
  private readonly uploadingTrustBadgeIcons = new Set<number>();
  protected trustBadges = new FormArray<TrustBadgeGroup>(
    TRUST_BADGES.map(meta => this.createTrustBadge(meta))
  );

  protected form = new FormGroup({
    business_name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    copyright_text: new FormControl('', { nonNullable: true }),
    rnc: new FormControl('', { nonNullable: true }),
    address: new FormControl('', { nonNullable: true }),
    contact_whatsapp: new FormControl('', { nonNullable: true }),
    social_instagram: new FormControl('', { nonNullable: true }),
    social_facebook: new FormControl('', { nonNullable: true }),
    social_tiktok: new FormControl('', { nonNullable: true }),
    social_youtube: new FormControl('', { nonNullable: true }),
    quote_instagram: new FormControl(true, { nonNullable: true }),
    quote_facebook: new FormControl(true, { nonNullable: true }),
    quote_tiktok: new FormControl(true, { nonNullable: true }),
    quote_youtube: new FormControl(true, { nonNullable: true }),
    trustBadges: this.trustBadges,
  });

  /** Correos y teléfonos: el primero es el público; cada uno decide si va en la cotización. */
  protected emails = new FormArray<ContactGroup>([]);
  protected phones = new FormArray<ContactGroup>([]);

  /** Redes adicionales definidas por el negocio (Pinterest, X, Threads…). */
  protected customLinks = new FormArray<CustomLinkGroup>([]);

  ngOnInit(): void {
    this.loadSettings();
    setTimeout(() => {
      if (this.loading) {
        this.loading = false;
        this.cdr.detectChanges();
      }
    }, 5000);
  }

  private loadSettings(): void {
    this.settingsService.getAll().subscribe({
      next: data => {
        const values = new Map(data.map(setting => [setting.key, setting.value ?? '']));

        for (const key of SETTING_KEYS) {
          this.form.get(key)?.setValue(values.get(key) ?? '');
        }

        this.logoUrl = this.toAbsolute(values.get('logo_url') ?? '');
        this.loadedBusinessName = (values.get('business_name') ?? '').trim();

        const socials = this.parseSocialLinks(values.get('social_links') ?? '');
        for (const [name, urlKey, quoteKey] of KNOWN_SOCIALS) {
          const entry = socials.find(item => item.name === name);
          this.form.controls[urlKey].setValue(entry?.url ?? '');
          this.form.controls[quoteKey].setValue(entry?.showOnQuote ?? true);
        }

        const known = new Set(KNOWN_SOCIALS.map(([name]) => name));
        this.customLinks.clear();
        for (const entry of socials) {
          if (known.has(entry.name)) continue;
          this.customLinks.push(
            this.createCustomLink(this.prettyName(entry.name), entry.url, entry.showOnQuote)
          );
        }

        this.emails.clear();
        for (const entry of this.parseContacts(values.get('contact_emails'), values.get('contact_email'))) {
          this.emails.push(this.createContact(entry.value, entry.showOnQuote));
        }

        this.phones.clear();
        for (const entry of this.parseContacts(values.get('contact_phones'), values.get('contact_phone'))) {
          this.phones.push(this.createContact(entry.value, entry.showOnQuote));
        }

        if (!this.emails.length) this.emails.push(this.createContact('', true));
        if (!this.phones.length) this.phones.push(this.createContact('', true));

        this.trustBadges.clear();
        for (const badge of this.parseTrustBadges(values.get('product_trust_badges') ?? '')) {
          this.trustBadges.push(
            this.createTrustBadge(badge.meta, badge.enabled, badge.title, badge.subtitle, badge.icon)
          );
        }

        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.cdr.detectChanges();
      },
    });
  }

  protected save(): void {
    if (this.saving || this.form.invalid || this.trustBadges.invalid) return;

    const emails = this.collectContacts(this.emails);
    const phones = this.collectContacts(this.phones);
    const businessName = String(this.form.controls.business_name.value ?? '').trim();

    // Mantiene sincronizado el copyright cuando cambia el nombre del negocio.
    if (
      businessName &&
      this.loadedBusinessName &&
      businessName !== this.loadedBusinessName &&
      this.loadedBusinessName.length > 1
    ) {
      this.form.controls.copyright_text.setValue(
        this.replaceBusinessName(
          this.form.controls.copyright_text.value,
          this.loadedBusinessName,
          businessName
        )
      );
    }

    const updates = SETTING_KEYS.map(key =>
      this.settingsService.update(key, String(this.form.controls[key].value ?? '').trim())
    );

    const trustBadges = this.trustBadges.getRawValue().map((badge, index) => ({
      key: badge.key,
      enabled: badge.enabled,
      icon: badge.icon.trim() || this.trustBadgeMeta[index]?.defaultIcon || 'star',
      title: badge.title.trim(),
      subtitle: badge.subtitle.trim(),
    }));

    updates.push(
      this.settingsService.update('contact_email', emails[0]?.value ?? ''),
      this.settingsService.update('contact_phone', phones[0]?.value ?? ''),
      this.settingsService.update('contact_emails', JSON.stringify(emails)),
      this.settingsService.update('contact_phones', JSON.stringify(phones)),
      this.settingsService.update('social_links', this.buildSocialLinks()),
      this.settingsService.update('product_trust_badges', JSON.stringify(trustBadges))
    );

    this.saving = true;
    this.cdr.markForCheck();

    forkJoin(updates).subscribe({
      next: () => {
        this.loadedBusinessName = businessName;
        this.branding.refresh();
        this.toast.show('Configuración guardada', 'success');
        this.saving = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.show('No se pudieron guardar los cambios', 'error');
        this.saving = false;
        this.cdr.markForCheck();
      },
    });
  }

  protected onLogoUpload(files: File[]): void {
    if (!files[0] || this.uploadingLogo) return;
    this.uploadingLogo = true;
    this.settingsService.uploadLogo(files[0]).subscribe({
      next: res => {
        this.logoUrl = this.toAbsolute(res.value ?? '');
        this.branding.refresh();
        this.uploadingLogo = false;
        this.cdr.markForCheck();
        this.toast.show('Logo actualizado', 'success');
      },
      error: () => {
        this.uploadingLogo = false;
        this.cdr.markForCheck();
        this.toast.show('Error al subir el logo', 'error');
      },
    });
  }

  protected addEmail(): void {
    this.emails.push(this.createContact('', true));
    this.cdr.markForCheck();
  }

  protected removeEmail(index: number): void {
    this.emails.removeAt(index);
    this.cdr.markForCheck();
  }

  protected addPhone(): void {
    this.phones.push(this.createContact('', true));
    this.cdr.markForCheck();
  }

  protected removePhone(index: number): void {
    this.phones.removeAt(index);
    this.cdr.markForCheck();
  }

  protected addCustomLink(): void {
    this.customLinks.push(this.createCustomLink('', '', true));
    this.cdr.markForCheck();
  }

  protected removeCustomLink(index: number): void {
    this.customLinks.removeAt(index);
    this.cdr.markForCheck();
  }

  private createContact(value: string, showOnQuote: boolean): ContactGroup {
    return new FormGroup({
      value: new FormControl(value, { nonNullable: true }),
      showOnQuote: new FormControl(showOnQuote, { nonNullable: true }),
    });
  }

  private createCustomLink(name: string, url: string, showOnQuote: boolean): CustomLinkGroup {
    return new FormGroup({
      name: new FormControl(name, { nonNullable: true }),
      url: new FormControl(url, { nonNullable: true }),
      showOnQuote: new FormControl(showOnQuote, { nonNullable: true }),
    });
  }

  private createTrustBadge(
    meta: TrustBadgeMeta,
    enabled = true,
    title = meta.defaultTitle,
    subtitle = meta.defaultSubtitle,
    icon = meta.defaultIcon
  ): TrustBadgeGroup {
    return new FormGroup({
      key: new FormControl<string>(meta.key, { nonNullable: true }),
      enabled: new FormControl(enabled, { nonNullable: true }),
      icon: new FormControl(icon, {
        nonNullable: true,
        validators: [Validators.maxLength(500)],
      }),
      title: new FormControl(title, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(80)],
      }),
      subtitle: new FormControl(subtitle, {
        nonNullable: true,
        validators: [Validators.maxLength(120)],
      }),
    });
  }

  protected iconValue(raw: string, fallback: string): string {
    return raw.trim() || fallback;
  }

  protected isPresetIcon(value: string): boolean {
    return this.presetIconNames.has(value.trim());
  }

  protected isImageIcon(value: string): boolean {
    return /^(https?:\/\/|\/uploads\/|data:image\/)/i.test(value.trim());
  }

  protected trustIconSrc(value: string): string {
    return this.toAbsolute(value.trim());
  }

  protected isTrustIconUploading(index: number): boolean {
    return this.uploadingTrustBadgeIcons.has(index);
  }

  protected setTrustIcon(badge: TrustBadgeGroup, value: string): void {
    badge.controls.icon.setValue(value);
    this.cdr.markForCheck();
  }

  protected onTrustIconUpload(index: number, badge: TrustBadgeGroup, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file || this.uploadingTrustBadgeIcons.has(index)) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      this.toast.show('Formato no válido. Usa PNG, JPG o WebP.', 'error');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      this.toast.show('La imagen supera el máximo de 2 MB.', 'error');
      return;
    }

    this.uploadingTrustBadgeIcons.add(index);
    this.cdr.markForCheck();

    this.settingsService.uploadTrustBadgeIcon(file).subscribe({
      next: res => {
        this.uploadingTrustBadgeIcons.delete(index);
        if (res?.url) {
          badge.controls.icon.setValue(res.url);
          this.toast.show('Icono subido. Recuerda guardar los cambios.', 'success');
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.uploadingTrustBadgeIcons.delete(index);
        this.cdr.markForCheck();
        this.toast.show('No se pudo subir el icono', 'error');
      },
    });
  }

  private parseTrustBadges(raw: string): Array<{
    meta: TrustBadgeMeta;
    enabled: boolean;
    icon: string;
    title: string;
    subtitle: string;
  }> {
    const stored = new Map<string, Record<string, unknown>>();
    const trimmed = (raw ?? '').trim();

    if (trimmed) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (!item || typeof item !== 'object') continue;
            const record = item as Record<string, unknown>;
            if (typeof record['key'] === 'string') stored.set(record['key'], record);
          }
        }
      } catch {
        /* configuración corrupta: se usan los valores por defecto */
      }
    }

    return TRUST_BADGES.map(meta => {
      const record = stored.get(meta.key);
      const rawEnabled = record?.['enabled'];
      const rawIcon = record?.['icon'];
      const rawTitle = record?.['title'];
      const rawSubtitle = record?.['subtitle'];
      return {
        meta,
        enabled: typeof rawEnabled === 'boolean' ? rawEnabled : true,
        icon: typeof rawIcon === 'string' && rawIcon.trim() ? rawIcon.trim() : meta.defaultIcon,
        title: typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : meta.defaultTitle,
        subtitle: typeof rawSubtitle === 'string' ? rawSubtitle.trim() : meta.defaultSubtitle,
      };
    });
  }

  private collectContacts(groups: FormArray<ContactGroup>): ContactEntry[] {
    return groups.controls
      .map(group => ({
        value: group.controls.value.value.trim(),
        showOnQuote: group.controls.showOnQuote.value,
      }))
      .filter(entry => !!entry.value);
  }

  private buildSocialLinks(): string {
    const entries: SocialEntry[] = [];

    for (const [name, urlKey, quoteKey] of KNOWN_SOCIALS) {
      const url = this.normalizeUrl(this.form.controls[urlKey].value);
      if (url) {
        entries.push({ name, url, showOnQuote: this.form.controls[quoteKey].value });
      }
    }

    for (const group of this.customLinks.controls) {
      const name = this.normalizeName(group.controls.name.value);
      const url = this.normalizeUrl(group.controls.url.value);
      if (!name || !url || entries.some(entry => entry.name === name)) continue;
      entries.push({ name, url, showOnQuote: group.controls.showOnQuote.value });
    }

    return entries.length ? JSON.stringify(entries) : '';
  }

  /** Acepta el JSON guardado, el formato antiguo `{ "instagram": "..." }` o `instagram=https://...`. */
  private parseSocialLinks(raw: string): SocialEntry[] {
    const trimmed = raw.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map(item => ({
              name: this.normalizeName(String(item?.name ?? '')),
              url: String(item?.url ?? '').trim(),
              showOnQuote: item?.showOnQuote !== false,
            }))
            .filter(entry => !!entry.name && !!entry.url);
        }
        if (parsed && typeof parsed === 'object') {
          return Object.entries(parsed)
            .filter(([, value]) => typeof value === 'string' && (value as string).trim())
            .map(([name, value]) => ({
              name: this.normalizeName(name),
              url: String(value).trim(),
              showOnQuote: true,
            }));
        }
      } catch {
        return [];
      }
    }

    return trimmed
      .split(/[\n,]/)
      .map(pair => {
        const [key, ...rest] = pair.split('=');
        return {
          name: this.normalizeName(key ?? ''),
          url: rest.join('=').trim(),
          showOnQuote: true,
        };
      })
      .filter(entry => !!entry.name && !!entry.url);
  }

  private parseContacts(raw: string | undefined, legacy: string | undefined): ContactEntry[] {
    const trimmed = (raw ?? '').trim();

    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map(item =>
              typeof item === 'string'
                ? { value: item.trim(), showOnQuote: true }
                : {
                    value: String(item?.value ?? '').trim(),
                    showOnQuote: item?.showOnQuote !== false,
                  }
            )
            .filter(entry => !!entry.value);
        }
      } catch {
        /* formato antiguo o inválido: se usa el valor simple */
      }
    }

    const fallback = (legacy ?? '').trim();
    return fallback ? [{ value: fallback, showOnQuote: true }] : [];
  }

  private normalizeName(value: string): string {
    return value.trim().toLowerCase().replace(/\s+/g, '-');
  }

  private normalizeUrl(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  }

  private prettyName(key: string): string {
    return key
      .split(/[-_]/)
      .filter(Boolean)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  private replaceBusinessName(text: string, previous: string, next: string): string {
    const escaped = previous.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text.replace(new RegExp(escaped, 'gi'), () => next);
  }

  private toAbsolute(url: string): string {
    if (!url || /^https?:\/\//.test(url)) return url;
    return `${environment.apiUrl.replace('/api/v1', '')}${url}`;
  }
}
