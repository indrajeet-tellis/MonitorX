# Frontend Authentication Guide

This document explains how to use the authentication system in the MonitorX frontend application.

## Overview

The authentication system consists of:
- **Auth Context**: Manages authentication state globally
- **Auth Hook**: Provides token auto-refresh and authentication utilities
- **Login Form**: Reusable login form component
- **Protected Route**: HOC for protecting routes
- **Role-Based UI**: Components for conditional rendering based on user roles

## Components

### 1. useAuth Hook

The `useAuth` hook provides authentication functionality with automatic token refresh.

```tsx
import { useAuth } from '@/hooks/use-auth';

function MyComponent() {
  const { user, isAuthenticated, login, logout, isTokenExpiringSoon } = useAuth();
  
  // User is automatically logged in if valid tokens exist
  // Tokens are automatically refreshed every 14 minutes
}
```

**Features:**
- Automatic token refresh every 14 minutes
- Token expiry detection
- Seamless session management

### 2. Login Form Component

The `LoginForm` component is a reusable, controlled form component.

```tsx
import { LoginForm } from '@/components/auth/login-form';

function LoginPage() {
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();

  const handleSubmit = async (credentials) => {
    setIsLoading(true);
    try {
      await login(credentials);
      router.push('/dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <LoginForm
      onSubmit={handleSubmit}
      isLoading={isLoading}
      showDemoCredentials={true}
    />
  );
}
```

**Props:**
- `onSubmit`: Callback function that receives login credentials
- `isLoading`: Boolean to show loading state
- `showDemoCredentials`: Boolean to show/hide demo credentials

### 3. Protected Route Component

Use `ProtectedRoute` to protect pages that require authentication.

```tsx
import { ProtectedRoute } from '@/components/auth/protected-route';

function DashboardLayout({ children }) {
  return (
    <ProtectedRoute requiredRoles={['ADMIN']}>
      {children}
    </ProtectedRoute>
  );
}
```

**Props:**
- `children`: The content to protect
- `requiredRoles`: Optional array of roles (e.g., `['ADMIN', 'SALES']`)
- `fallbackPath`: Where to redirect unauthenticated users (default: `/login`)
- `loadingComponent`: Custom loading component

**Higher-Order Component:**
```tsx
import { withAuth } from '@/components/auth/protected-route';

const ProtectedComponent = withAuth(MyComponent, {
  requiredRoles: ['ADMIN'],
  fallbackPath: '/login'
});
```

### 4. Role-Based UI Components

Conditionally render UI elements based on user roles.

**RoleBasedUI:**
```tsx
import { RoleBasedUI } from '@/components/auth/rbased-ui';

<RoleBasedUI 
  allowedRoles={['ADMIN', 'SALES']}
  fallback={<p>You don't have access</p>}
  hideIfUnauthorized={true}
>
  <AdminPanel />
</RoleBasedUI>
```

**Convenience Components:**

```tsx
import { AdminOnly, EmployeeOnly, HasAnyRole } from '@/components/auth/rbased-ui';

// Only visible to admins
<AdminOnly>
  <AdminControls />
</AdminOnly>

// Only visible to employees (SALES or DEVELOPER)
<EmployeeOnly>
  <EmployeeControls />
</EmployeeOnly>

// Visible to any of the specified roles
<HasAnyRole roles={['ADMIN', 'SALES']}>
  <SalesPanel />
</HasAnyRole>
```

**Role-Based Hooks:**

```tsx
import { useHasRole, useIsAdmin, useIsEmployee } from '@/components/auth/rbased-ui';

function MyComponent() {
  const isAdmin = useIsAdmin();
  const canManage = useHasRole(['ADMIN', 'SALES']);
  
  if (isAdmin) {
    return <AdminView />;
  }
  
  return <StandardView />;
}
```

## User Roles

The system supports three roles:
- `ADMIN`: Full access to all features
- `SALES`: Access to sales-related features
- `DEVELOPER`: Access to development-related features

## Token Management

### Automatic Token Refresh
- Access tokens are automatically refreshed every 14 minutes
- Refresh happens in the background without user interaction
- If refresh fails, user is redirected to login page

### Token Storage
- Tokens are stored in `localStorage`
- Access token key: `accessToken`
- Refresh token key: `refreshToken`

### Manual Token Check
```tsx
const { isTokenExpiringSoon } = useAuth();

if (isTokenExpiringSoon()) {
  // Token will expire soon
}
```

## Complete Example

```tsx
// app/dashboard/layout.tsx
'use client';

import { ProtectedRoute } from '@/components/auth/protected-route';

export default function DashboardLayout({ children }) {
  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-gray-100">
        {children}
      </div>
    </ProtectedRoute>
  );
}

// app/dashboard/page.tsx
'use client';

import { useAuth } from '@/hooks/use-auth';
import { AdminOnly, RoleBasedUI } from '@/components/auth/rbased-ui';
import { Button } from '@/components/ui/button';

export default function DashboardPage() {
  const { user, logout } = useAuth();

  return (
    <div>
      <h1>Welcome, {user?.firstName}!</h1>
      <p>Role: {user?.role}</p>
      
      <AdminOnly>
        <Button>Admin Panel</Button>
      </AdminOnly>
      
      <RoleBasedUI allowedRoles={['SALES', 'DEVELOPER']}>
        <Button>Employee Features</Button>
      </RoleBasedUI>
      
      <Button onClick={logout}>Logout</Button>
    </div>
  );
}
```

## Best Practices

1. **Always use the useAuth hook** instead of the context directly
2. **Protect entire layouts** rather than individual pages when possible
3. **Use role-based components** for conditional rendering instead of manual role checks
4. **Handle loading states** appropriately to prevent flickering
5. **Test with different roles** to ensure proper access control

## Return URL Support

The login page supports return URLs for seamless navigation after login:

```tsx
// User tries to access /dashboard/settings without auth
// They get redirected to: /login?returnUrl=/dashboard/settings
// After successful login, they're redirected back to /dashboard/settings
```

This is handled automatically by the `ProtectedRoute` component.

## Troubleshooting

### Infinite redirect loops
- Ensure protected routes are not wrapping the login page
- Check that the `fallbackPath` in `ProtectedRoute` is accessible

### Token refresh failures
- Check that the refresh token endpoint is working
- Verify localStorage is not being cleared by browser settings
- Ensure the API is returning proper token responses

### Role-based components not showing
- Verify user object has the correct role property
- Check that roles are typed correctly (case-sensitive)
- Ensure user is authenticated before checking roles
