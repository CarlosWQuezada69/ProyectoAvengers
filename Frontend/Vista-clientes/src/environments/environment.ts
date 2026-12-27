export const environment = {
  production: false,
  // En desarrollo se usa el proxy del dev-server (proxy.conf.json) hacia la API local,
  // igual que en producción con el reverse proxy del mismo dominio.
  apiUrl: '/api/v1',
  adminUrl: 'http://localhost:4200'
};
