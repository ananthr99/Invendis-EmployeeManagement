import type { AuthMethod, Role } from '@portal/shared';

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  ENVIRONMENT: 'local' | 'staging' | 'production';
  APP_URL: string;
  ENTRA_TENANT_ID: string;
  ENTRA_CLIENT_ID: string;
}

export interface CurrentUser {
  id: number;
  email: string;
  fullName: string;
  gender: 'male' | 'female' | 'other' | null;
  employmentStatus: 'probation' | 'permanent' | 'exited';
  managerId: number | null;
  hodId: number | null;
  locationId: number | null;
  weeklyOff: string;
  roles: Role[];
}

export type AppEnv = { Bindings: Env; Variables: { user: CurrentUser; authMethod: AuthMethod } };
