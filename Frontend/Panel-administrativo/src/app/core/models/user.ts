export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  profileImageUrl?: string | null;
  isActive: boolean;
  emailConfirmed: boolean;
  roleIds?: string[];
  roles: string[];
  permissions: string[];
  createdAt: string;
  updatedAt?: string;
  lastLoginAt?: string;
}
