export interface NavLink {
  label: string;
  href: string;
  query?: Record<string, string>;
  fragment?: string;
}

/** Navegación principal: máximo 5 enlaces visibles. */
export const NAV_LINKS: NavLink[] = [
  { label: 'Inicio', href: '/' },
  { label: 'Productos', href: '/productos' },
  { label: 'Acerca de', href: '/acerca' },
  { label: 'Contacto', href: '/', fragment: 'contacto' }
];
