import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { CatalogService } from '../../core/services/catalog.service';
import { ConsentService } from '../../core/services/consent.service';
import { SeoService } from '../../core/services/seo.service';
import { RevealDirective } from '../../shared/directives/reveal.directive';
import { IconComponent } from '../../shared/icon/icon';

type LegalKind = 'aviso-legal' | 'privacidad' | 'cookies';

interface LegalSection {
  heading: string;
  paragraphs: string[];
}

@Component({
  selector: 'app-legal-page',
  standalone: true,
  imports: [RouterLink, RevealDirective, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="legal">
      <header class="legal__head">
        <p class="legal__eyebrow">Información legal</p>
        <h1>{{ title() }}</h1>
        <p class="legal__updated">Última actualización: diciembre de 2026</p>
      </header>

      <div class="legal__body">
        @for (section of sections(); track section.heading) {
          <section reveal variant="fade" class="legal__section">
            <h2>{{ section.heading }}</h2>
            @for (paragraph of section.paragraphs; track paragraph) {
              <p>{{ paragraph }}</p>
            }
          </section>
        }

        @if (kind === 'cookies') {
          <div class="legal__actions">
            <button type="button" class="btn btn-gold" (click)="changeConsent()">
              Cambiar mi preferencia de cookies
            </button>
          </div>
        }

        <div class="legal__contact">
          <p>
            ¿Dudas sobre este documento o deseas ejercer tus derechos? Escríbenos a
            @if (contactEmail()) {
              <a [href]="'mailto:' + contactEmail()">{{ contactEmail() }}</a>
            } @else {
              el correo de contacto publicado en la tienda
            }.
          </p>
          <a class="legal__back" routerLink="/">
            <app-icon name="arrow-left" size="15"></app-icon>
            Volver al inicio
          </a>
        </div>
      </div>
    </article>
  `,
  styles: [`
    .legal {
      max-width: 860px;
      margin: 0 auto;
      padding: 48px 20px 24px;
    }
    .legal__head {
      border-bottom: 1px solid var(--color-border);
      padding-bottom: 22px;
      margin-bottom: 28px;
    }
    .legal__eyebrow {
      margin: 0 0 8px;
      font-size: 11px;
      letter-spacing: 2.2px;
      text-transform: uppercase;
      color: var(--color-gold);
      font-weight: 700;
    }
    .legal__head h1 {
      margin: 0 0 10px;
      font-size: clamp(26px, 4vw, 40px);
      line-height: 1.1;
    }
    .legal__updated {
      margin: 0;
      font-size: 12px;
      color: var(--color-text-faint);
    }
    .legal__body {
      display: flex;
      flex-direction: column;
      gap: 22px;
    }
    .legal__section {
      padding: 20px 22px;
      border: 1px solid var(--color-border);
      border-radius: 12px;
      background: var(--color-surface);
    }
    .legal__section h2 {
      margin: 0 0 10px;
      font-size: 17px;
      color: var(--color-gold);
    }
    .legal__section p {
      margin: 0 0 10px;
      font-size: 13.5px;
      line-height: 1.7;
      color: var(--color-text-muted);
    }
    .legal__section p:last-child { margin-bottom: 0; }
    .legal__actions {
      display: flex;
      gap: 12px;
      padding: 4px 0;
    }
    .legal__contact {
      margin-top: 8px;
      padding: 20px 22px;
      border: 1px solid var(--color-border);
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.02);
      font-size: 13.5px;
      line-height: 1.7;
      color: var(--color-text-muted);
    }
    .legal__contact a {
      color: var(--color-gold);
      text-decoration: underline;
    }
    .legal__back {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: 12px;
      font-size: 13px;
    }
  `]
})
export class LegalPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(CatalogService);
  private readonly consent = inject(ConsentService);
  private readonly seo = inject(SeoService);

  constructor() {
    const descriptions: Record<LegalKind, string> = {
      'aviso-legal': 'Aviso legal y condiciones de uso del sitio web.',
      privacidad: 'Política de privacidad y tratamiento de datos personales.',
      cookies: 'Política de cookies y analítica del sitio web.'
    };
    this.seo.setPage({
      title: this.title(),
      description: descriptions[this.kind],
      path: `/${this.kind}`,
      type: 'article'
    });
  }

  protected readonly kind = (this.route.snapshot.data['kind'] as LegalKind) ?? 'aviso-legal';

  protected readonly businessName = computed(
    () => this.catalog.settings()?.business_name?.trim() || 'la tienda'
  );
  protected readonly contactEmail = computed(
    () => this.catalog.settings()?.contact_email?.trim() || ''
  );

  protected readonly title = computed(() => {
    switch (this.kind) {
      case 'privacidad':
        return 'Política de privacidad y tratamiento de datos personales';
      case 'cookies':
        return 'Política de cookies y analítica';
      default:
        return 'Aviso legal y condiciones de uso';
    }
  });

  protected readonly sections = computed<LegalSection[]>(() => {
    const name = this.businessName();
    const contact = this.contactEmail();
    const contactRef = contact || 'el correo de contacto publicado en la tienda';

    switch (this.kind) {
      case 'privacidad':
        return [
          {
            heading: 'Responsable del tratamiento',
            paragraphs: [
              `${name} es responsable de los datos personales que recibe a través de esta tienda y de los canales de contacto publicados en ella, conforme a la Ley 172-13 sobre Protección de Datos Personales de la República Dominicana.`
            ]
          },
          {
            heading: 'Datos que recopilamos y finalidad',
            paragraphs: [
              'Datos de contacto y de la cotización (nombre, teléfono, correo electrónico, dirección, RNC o documento cuando corresponda): se usan únicamente para elaborar, enviar y dar seguimiento a la cotización solicitada y para la ejecución de la relación comercial.',
              'Datos de cuenta del panel administrativo (nombre, correo, teléfono y rol): se usan para autenticar el acceso, aplicar permisos y registrar eventos de auditoría de seguridad.',
              'La analítica de visitas es propia, agregada y anónima; no crea perfiles personales ni se activa hasta que la persona acepta la analítica en el banner de cookies.'
            ]
          },
          {
            heading: 'Base legal',
            paragraphs: [
              'El tratamiento se basa en el consentimiento de la persona titular, en la ejecución del contrato o de medidas precontractuales (cotización y venta) y en el cumplimiento de obligaciones legales, como la expedición de comprobantes fiscales.'
            ]
          },
          {
            heading: 'Conservación',
            paragraphs: [
              'Los datos de cotizaciones se conservan durante el tiempo necesario para dar seguimiento a la solicitud y para cumplir obligaciones legales, fiscales o de responsabilidad. Los registros de auditoría técnica se conservan por un plazo limitado y protegidos contra acceso no autorizado. La información que ya no es necesaria se elimina o anonimiza.'
            ]
          },
          {
            heading: 'Tus derechos',
            paragraphs: [
              'Conforme a la Ley 172-13, puedes solicitar acceso, rectificación, actualización, supresión, oposición y portabilidad de tus datos, así como retirar tu consentimiento, escribiendo a ' + contactRef + '. Indicaremos el procedimiento y responderemos en los plazos legalmente aplicables.',
              'También puedes presentar una reclamación ante la autoridad competente de protección de datos de la República Dominicana.'
            ]
          },
          {
            heading: 'Seguridad y encargados',
            paragraphs: [
              'Aplicamos medidas técnicas y organizativas apropiadas (cifrado de contraseñas, control de acceso por roles, sesiones revocables, validación de entradas y registro de auditoría). No compartimos datos personales con terceros salvo proveedores que prestan servicios necesarios bajo obligaciones de confidencialidad, o cuando exista una obligación legal.'
            ]
          },
          {
            heading: 'Comunicaciones electrónicas',
            paragraphs: [
              'Las cotizaciones pueden aceptarse por medios electrónicos conforme a la Ley 126-02 sobre Comercio Electrónico, Documentos y Firmas Digitales. El PDF de cotización indica que no constituye comprobante fiscal y que la protección al consumidor se rige por la Ley 358-05.'
            ]
          }
        ];

      case 'cookies':
        return [
          {
            heading: 'Almacenamiento técnico necesario',
            paragraphs: [
              'Usamos almacenamiento local del navegador para funciones esenciales: el carrito de compras, tus preferencias de accesibilidad, los datos por defecto de cotización y tu decisión sobre cookies. Esta información permanece en tu dispositivo y no se envía a servidores salvo los datos que tú incluyas en una cotización.'
            ]
          },
          {
            heading: 'Analítica propia y consentimiento',
            paragraphs: [
              'La analítica de visitas registra de forma agregada y anónima la página visitada y el producto consultado. No activa ninguna medición hasta que pulses «Aceptar analítica» en el banner. Si rechazas, la tienda funciona normalmente sin enviar eventos de analítica.',
              'La preferencia se guarda en tu navegador (clave avengers-cookie-consent) y puedes cambiarla en cualquier momento con el botón de esta página.'
            ]
          },
          {
            heading: 'Fuentes y recursos de terceros',
            paragraphs: [
              'Las tipografías se sirven desde este mismo sitio, sin conexiones a Google Fonts ni a otros proveedores externos. No utilizamos cookies publicitarias ni de redes sociales.'
            ]
          }
        ];

      default:
        return [
          {
            heading: 'Identificación y objeto',
            paragraphs: [
              `${name} ofrece a través de este sitio información y cotizaciones de joyería de edición limitada. El acceso y uso del sitio implica aceptar este aviso legal y la política de privacidad.`
            ]
          },
          {
            heading: 'Condiciones de uso',
            paragraphs: [
              'El contenido es informativo y las cotizaciones generadas están sujetas a confirmación de inventario, precios y disponibilidad. Los precios de consumidor final incluyen el ITBIS; en operaciones de empresa el ITBIS se discrimina según la normativa aplicable.',
              'No está permitido usar el sitio para actividades ilícitas, intentar acceder a áreas restringidas, interferir en su funcionamiento o extraer datos de forma automatizada no autorizada.'
            ]
          },
          {
            heading: 'Propiedad intelectual',
            paragraphs: [
              'Los textos, imágenes, logotipos, diseños y demás contenidos son propiedad de ' + name + ' o se utilizan con autorización. Queda prohibida su reproducción o uso comercial sin consentimiento previo por escrito.'
            ]
          },
          {
            heading: 'Comercio electrónico y consumidor',
            paragraphs: [
              'Las comunicaciones y aceptaciones electrónicas se rigen por la Ley 126-02. Como consumidor o consumidora, la Ley 358-05 te reconoce derechos sobre la información, la garantía y las condiciones de la oferta; puedes contactarnos en ' + contactRef + ' para ejercerlos.'
            ]
          },
          {
            heading: 'Responsabilidad y legislación aplicable',
            paragraphs: [
              'Procuramos mantener la información actualizada y el sitio disponible, sin garantizar la ausencia de interrupciones o errores. Este aviso se rige por las leyes de la República Dominicana y cualquier controversia se someterá a los tribunales competentes de ese país.'
            ]
          }
        ];
    }
  });

  protected changeConsent(): void {
    this.consent.reset();
  }
}
