import { Role, UserStatus } from '@prisma/client';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { PrismaService } from '../src/prisma/prisma.service';

describe('JwtStrategy MFA enforcement', () => {
  const request = { originalUrl: '/api/v1/auth/me', method: 'GET' } as any;

  function strategyWith(prisma: unknown) {
    const strategy = Object.create(JwtStrategy.prototype) as any;
    strategy.prisma = prisma;
    return strategy as JwtStrategy;
  }

  it('rejects a privileged administrator session that did not complete MFA', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({
        id: 'admin-1', phone: null, role: Role.ADMIN, status: UserStatus.ACTIVE, isSuperAdmin: true,
        accessRole: { permissions: [] }, permissionOverrides: [], adminMfa: { enabledAt: new Date() },
      }) },
      adminSession: { findFirst: jest.fn().mockResolvedValue({ id: 'session-1', mfaVerifiedAt: null }) },
    } as unknown as PrismaService;
    const strategy = strategyWith(prisma);

    await expect(strategy.validate(request, { sub: 'admin-1', sid: 'session-1' }))
      .rejects.toThrow('vérification MFA est obligatoire');
  });

  it('accepts a privileged administrator session only when MFA is enrolled and verified', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({
        id: 'admin-2', phone: null, role: Role.ADMIN, status: UserStatus.ACTIVE, isSuperAdmin: true,
        accessRole: { permissions: [] }, permissionOverrides: [], adminMfa: { enabledAt: new Date() },
      }) },
      adminSession: { findFirst: jest.fn().mockResolvedValue({ id: 'session-2', mfaVerifiedAt: new Date() }) },
    } as unknown as PrismaService;
    const strategy = strategyWith(prisma);

    const result = await strategy.validate(request, { sub: 'admin-2', sid: 'session-2' }) as { sessionId?: string; isSuperAdmin?: boolean };

    expect(result.sessionId).toBe('session-2');
    expect(result.isSuperAdmin).toBe(true);
  });

  it('does not require MFA for an administrator without privileged permissions', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({
        id: 'admin-3', phone: null, role: Role.ADMIN, status: UserStatus.ACTIVE, isSuperAdmin: false,
        accessRole: { permissions: [{ permissionCode: 'shops.view_shop' }] },
        permissionOverrides: [], adminMfa: null,
      }) },
      adminSession: { findFirst: jest.fn().mockResolvedValue({ id: 'session-3', mfaVerifiedAt: null }) },
    } as unknown as PrismaService;
    const strategy = strategyWith(prisma);

    const result = await strategy.validate(request, { sub: 'admin-3', sid: 'session-3' }) as { sessionId?: string };

    expect(result.sessionId).toBe('session-3');
  });
});
