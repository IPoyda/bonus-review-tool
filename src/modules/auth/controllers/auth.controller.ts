import type { CookieOptions, RequestHandler } from 'express';
import { z } from 'zod';

import { AppError } from '../../../shared/errors.js';
import { SESSION_COOKIE } from '../model/session-token.js';
import type { AuthService } from '../services/auth.service.js';

const DevLoginBody = z.object({ userId: z.string() }).strict();

export interface AuthController {
  readonly devUsers: RequestHandler;
  readonly devLogin: RequestHandler;
  readonly logout: RequestHandler;
  readonly me: RequestHandler;
}

export function createAuthController(auth: AuthService, options: { secureCookies: boolean }): AuthController {
  const cookie = (maxAgeSeconds: number): CookieOptions => ({
    httpOnly: true,
    sameSite: 'strict',
    secure: options.secureCookies,
    path: '/',
    maxAge: maxAgeSeconds * 1000,
  });

  const devUsers: RequestHandler = async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await auth.listDevUsers());
  };

  const devLogin: RequestHandler = async (req, res) => {
    const body = DevLoginBody.safeParse(req.body);
    if (!body.success) {
      throw new AppError('UNAUTHENTICATED', 'Unknown user');
    }
    const { token, maxAgeSeconds } = await auth.login(body.data.userId);
    res.cookie(SESSION_COOKIE, token, cookie(maxAgeSeconds)).status(204).end();
  };

  const logout: RequestHandler = async (req, res) => {
    if (req.principal !== undefined) {
      await auth.logout(req.principal);
    }
    res
      .clearCookie(SESSION_COOKIE, { ...cookie(0), maxAge: undefined })
      .status(204)
      .end();
  };

  const me: RequestHandler = async (req, res) => {
    const principal = req.principal;
    if (principal === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Authentication required');
    }
    const users = await auth.getUsers([principal.userId]);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      id: principal.userId,
      email: principal.email,
      displayName: users.get(principal.userId)?.displayName ?? '',
      role: principal.role,
    });
  };

  return { devUsers, devLogin, logout, me };
}
