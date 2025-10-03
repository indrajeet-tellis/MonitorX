'use client';

import { ReactNode } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { User } from '@/types';

interface RoleBasedUIProps {
  children: ReactNode;
  allowedRoles: User['role'][];
  fallback?: ReactNode;
  hideIfUnauthorized?: boolean;
}

export const RoleBasedUI: React.FC<RoleBasedUIProps> = ({
  children,
  allowedRoles,
  fallback = null,
  hideIfUnauthorized = true,
}) => {
  const { user, isAuthenticated } = useAuth();

  if (!isAuthenticated || !user) {
    return hideIfUnauthorized ? null : <>{fallback}</>;
  }

  const hasRequiredRole = allowedRoles.includes(user.role);

  if (!hasRequiredRole) {
    return hideIfUnauthorized ? null : <>{fallback}</>;
  }

  return <>{children}</>;
};

interface AdminOnlyProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export const AdminOnly: React.FC<AdminOnlyProps> = ({ children, fallback }) => {
  return (
    <RoleBasedUI allowedRoles={['ADMIN']} fallback={fallback}>
      {children}
    </RoleBasedUI>
  );
};

interface ManagerAndAdminProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export const ManagerAndAdmin: React.FC<ManagerAndAdminProps> = ({ children, fallback }) => {
  return (
    <RoleBasedUI allowedRoles={['ADMIN']} fallback={fallback}>
      {children}
    </RoleBasedUI>
  );
};

interface EmployeeOnlyProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export const EmployeeOnly: React.FC<EmployeeOnlyProps> = ({ children, fallback }) => {
  return (
    <RoleBasedUI allowedRoles={['SALES', 'DEVELOPER']} fallback={fallback}>
      {children}
    </RoleBasedUI>
  );
};

interface HasAnyRoleProps {
  children: ReactNode;
  roles: User['role'][];
  fallback?: ReactNode;
}

export const HasAnyRole: React.FC<HasAnyRoleProps> = ({ children, roles, fallback }) => {
  return (
    <RoleBasedUI allowedRoles={roles} fallback={fallback}>
      {children}
    </RoleBasedUI>
  );
};

export const useHasRole = (roles: User['role'][]): boolean => {
  const { user, isAuthenticated } = useAuth();
  
  if (!isAuthenticated || !user) {
    return false;
  }
  
  return roles.includes(user.role);
};

export const useIsAdmin = (): boolean => {
  return useHasRole(['ADMIN']);
};

export const useIsEmployee = (): boolean => {
  return useHasRole(['SALES', 'DEVELOPER']);
};
