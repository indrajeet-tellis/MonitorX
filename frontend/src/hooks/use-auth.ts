'use client';

import { useEffect, useCallback, useRef } from 'react';
import { useAuth as useAuthContext } from '@/contexts/auth.context';
import { apiClient } from '@/services/api-client';
import toast from 'react-hot-toast';

const TOKEN_REFRESH_INTERVAL = 14 * 60 * 1000; // 14 minutes
const TOKEN_EXPIRY_BUFFER = 60 * 1000; // 1 minute buffer

export const useAuth = () => {
  const auth = useAuthContext();
  const refreshTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastRefreshRef = useRef<number>(Date.now());

  const scheduleTokenRefresh = useCallback(() => {
    if (refreshTimeoutRef.current) {
      clearTimeout(refreshTimeoutRef.current);
    }

    refreshTimeoutRef.current = setTimeout(async () => {
      const now = Date.now();
      const timeSinceLastRefresh = now - lastRefreshRef.current;

      if (timeSinceLastRefresh < TOKEN_EXPIRY_BUFFER) {
        scheduleTokenRefresh();
        return;
      }

      try {
        const refreshToken = localStorage.getItem('refreshToken');
        if (!refreshToken) {
          return;
        }

        const response = await apiClient.refreshToken(refreshToken);
        
        if (response.data.success && response.data.data) {
          const { accessToken, refreshToken: newRefreshToken } = response.data.data;
          
          localStorage.setItem('accessToken', accessToken);
          if (newRefreshToken) {
            localStorage.setItem('refreshToken', newRefreshToken);
          }
          
          lastRefreshRef.current = Date.now();
          scheduleTokenRefresh();
        }
      } catch (error: any) {
        console.error('Token refresh failed:', error);
        
        if (error.response?.status === 401) {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          toast.error('Session expired. Please login again.');
          window.location.href = '/login';
        }
      }
    }, TOKEN_REFRESH_INTERVAL);
  }, []);

  useEffect(() => {
    if (auth.isAuthenticated && auth.tokens?.refreshToken) {
      scheduleTokenRefresh();
    }

    return () => {
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
      }
    };
  }, [auth.isAuthenticated, auth.tokens?.refreshToken, scheduleTokenRefresh]);

  const loginWithAutoRefresh = useCallback(async (credentials: { email: string; password: string }) => {
    await auth.login(credentials);
    lastRefreshRef.current = Date.now();
    scheduleTokenRefresh();
  }, [auth, scheduleTokenRefresh]);

  const logoutAndClearTokens = useCallback(async () => {
    if (refreshTimeoutRef.current) {
      clearTimeout(refreshTimeoutRef.current);
    }
    await auth.logout();
  }, [auth]);

  const isTokenExpiringSoon = useCallback(() => {
    const timeSinceLastRefresh = Date.now() - lastRefreshRef.current;
    return timeSinceLastRefresh >= (TOKEN_REFRESH_INTERVAL - TOKEN_EXPIRY_BUFFER);
  }, []);

  return {
    ...auth,
    login: loginWithAutoRefresh,
    logout: logoutAndClearTokens,
    isTokenExpiringSoon,
  };
};
