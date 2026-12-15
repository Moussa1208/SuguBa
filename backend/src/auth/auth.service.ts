import { ConflictException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, SubscriptionStatus, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { getEffectiveShopPermissions, resolvePermissions } from '../lib/permissions';
import { LoginInput } from '../common/validation/schemas';
import { ClientRegistrationInput, MerchantRegistrationInput } from '../common/validation/schemas';
import { GoogleIdentityService } from './google-identity.service';
import { RequestUser } from '../common/types/request-user.type';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly googleIdentity: GoogleIdentityService,
  ) {}

  async login(loginInput: LoginInput, sessionMetadata?: { ipAddress?: string; userAgent?: string | null }) {
    const user = loginInput.identifier
      ? await this.findByIdentifier(loginInput.identifier)
      : await this.prisma.user.findFirst({
          where: {
            AND: [
              ...(loginInput.id ? [{ id: loginInput.id }] : []),
              ...(loginInput.username ? [{ username: loginInput.username }] : []),
              ...(loginInput.phone ? [{ phone: loginInput.phone }] : []),
              ...(loginInput.email ? [{ email: { equals: loginInput.email, mode: 'insensitive' as const } }] : []),
            ],
          },
        });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Identifiants invalides.');
    }

    const passwordMatches = await bcrypt.compare(loginInput.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Identifiants invalides.');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Ce compte n’est pas actif.');
    }

    return this.issueSession(user, sessionMetadata);
  }

  async loginMerchantDossier(loginInput: LoginInput) {
    const user = loginInput.identifier
      ? await this.findByIdentifier(loginInput.identifier)
      : await this.prisma.user.findFirst({
          where: {
            AND: [
              ...(loginInput.id ? [{ id: loginInput.id }] : []),
              ...(loginInput.username ? [{ username: loginInput.username }] : []),
              ...(loginInput.phone ? [{ phone: loginInput.phone }] : []),
              ...(loginInput.email ? [{ email: { equals: loginInput.email, mode: 'insensitive' as const } }] : []),
            ],
          },
        });

    if (!user || user.role !== Role.MERCHANT || !user.passwordHash ||
        !(await bcrypt.compare(loginInput.password, user.passwordHash))) {
      throw new UnauthorizedException('Identifiants marchand invalides.');
    }

    const shop = await this.prisma.shop.findFirst({
      where: { userId: user.id },
      select: { id: true, name: true, isVerified: true, isPublished: true, externalNotificationsConsent: true, externalNotificationsConsentAt: true },
    });
    if (!shop) throw new UnauthorizedException('Aucun dossier marchand associé à ce compte.');

    const access_token = user.status === UserStatus.PENDING
      ? this.jwtService.sign(
          { sub: user.id, onboarding: true, shopId: shop.id },
          { expiresIn: '7d' },
        )
      : user.status === UserStatus.ACTIVE
        ? (await this.issueSession(user)).access_token
        : null;

    if (!access_token) {
      throw new UnauthorizedException('Ce compte marchand ne peut pas accéder au dossier. Contactez le support SuguBa.');
    }

    return {
      access_token,
      shopId: shop.id,
      shopName: shop.name,
      accountStatus: user.status,
      isVerified: shop.isVerified,
      isPublished: shop.isPublished,
      externalNotificationsConsent: shop.externalNotificationsConsent,
      externalNotificationsConsentAt: shop.externalNotificationsConsentAt?.toISOString() ?? null,
    };
  }

  private async findByIdentifier(identifier: string) {
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { username: identifier },
          { email: { equals: identifier, mode: 'insensitive' } },
        ],
      },
      take: 2,
    });
    if (users.length !== 1) {
      throw new UnauthorizedException('Identifiants invalides.');
    }
    return users[0];
  }

  async registerClient(input: ClientRegistrationInput) {
    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: { name: input.name, username: input.username, passwordHash, role: Role.CLIENT, status: UserStatus.ACTIVE },
      });
      return this.issueSession(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ce nom d’utilisateur est déjà utilisé.');
      }
      throw error;
    }
  }


  async registerMerchant(input: MerchantRegistrationInput) {
    const passwordHash = await bcrypt.hash(input.password, 12);
    const slugBase = input.shopName.toLowerCase().trim()
      .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 65) || 'boutique';
    const slug = `${slugBase}-${randomUUID().slice(0, 8)}`;

    try {
      const application = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: input.name,
            username: input.username,
            phone: input.phone,
            passwordHash,
            role: Role.MERCHANT,
            status: UserStatus.PENDING,
          },
          select: { id: true, name: true, username: true, phone: true, role: true, status: true },
        });
        const shop = await tx.shop.create({
          data: {
            userId: user.id,
            name: input.shopName,
            slug,
            description: input.description || null,
            sellerType: input.sellerType,
            region: input.region,
            commune: input.commune || null,
            neighborhood: input.neighborhood,
            addressLandmark: input.addressLandmark || null,
            shopPhone: input.shopPhone,
            whatsappPhone: input.whatsappPhone || null,
            externalNotificationsConsent: input.externalNotificationsConsent ?? false,
            externalNotificationsConsentAt: input.externalNotificationsConsent ? new Date() : null,
            email: input.email || null,
            merchantCode: input.merchantCode || null,
            merchantCodeProvider: input.merchantCodeProvider || null,
            isVerified: false,
            isPublished: false,
          },
          select: { id: true, name: true, slug: true, region: true, neighborhood: true, isVerified: true, isPublished: true },
        });
        return { user, shop };
      });
      const onboardingToken = this.jwtService.sign(
        { sub: application.user.id, onboarding: true, shopId: application.shop.id },
        { expiresIn: '7d' },
      );
      return {
        ...application,
        onboardingToken,
        message: 'Votre demande d’inscription marchand a été reçue. Vous pouvez maintenant transmettre vos justificatifs.',
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : String(error.meta?.target ?? '');
        if (target.includes('phone')) throw new ConflictException('Ce numéro de téléphone est déjà utilisé.');
        if (target.includes('username')) throw new ConflictException('Ce nom d’utilisateur est déjà utilisé.');
        throw new ConflictException('Certaines informations sont déjà utilisées.');
      }
      throw error;
    }
  }

  async googleLogin(idToken: string, sessionMetadata?: { ipAddress?: string; userAgent?: string | null }) {
    const identity = await this.googleIdentity.verify(idToken);
    const user = await this.prisma.user.upsert({
      where: { googleSubject: identity.subject },
      create: { googleSubject: identity.subject, name: identity.name, role: Role.CLIENT, status: UserStatus.ACTIVE },
      update: {},
    });
    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Ce compte n’est pas actif.');
    }
    return this.issueSession(user, sessionMetadata);
  }

  private async issueSession(
    user: Pick<User, 'id' | 'phone' | 'username' | 'name' | 'role' | 'status'>,
    sessionMetadata?: { ipAddress?: string; userAgent?: string | null },
  ) {
    const access = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        isSuperAdmin: true,
        accessRole: { select: { permissions: { select: { permissionCode: true } } } },
        permissionOverrides: { select: { permissionCode: true, allowed: true } },
      },
    });
    const permissions = resolvePermissions(
      access.accessRole.permissions.map((permission) => permission.permissionCode),
      access.permissionOverrides,
      access.isSuperAdmin,
    );
    const sessionId = user.role === Role.ADMIN
      ? (await this.prisma.adminSession.create({
          data: {
            userId: user.id,
            expiresAt: this.adminSessionExpiry(),
            ipAddress: sessionMetadata?.ipAddress?.slice(0, 45) ?? null,
            userAgent: sessionMetadata?.userAgent?.slice(0, 512) ?? null,
          },
          select: { id: true },
        })).id
      : undefined;
    const payload = {
      sub: user.id,
      ...(sessionId ? { sid: sessionId, jti: randomUUID() } : {}),
      phone: user.phone,
      username: user.username ?? user.name,
      role: user.role,
      status: user.status,
      isSuperAdmin: access.isSuperAdmin,
      permissions,
    };

    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: user.id,
        phone: user.phone,
        username: user.username ?? user.name,
        name: user.name,
        role: user.role,
        status: user.status,
        permissions,
      },
    };
  }

  private adminSessionExpiry() {
    const configured = process.env.JWT_EXPIRES_IN ?? '15m';
    const match = /^(\d+)(s|m|h|d)$/.exec(configured);
    const duration = match ? Number(match[1]) * ({ s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as 's'|'m'|'h'|'d']) : 15 * 60_000;
    return new Date(Date.now() + duration);
  }

  async requestPasswordReset(rawEmail: string): Promise<{ message: string }> {
    const message = 'Si un compte correspond à cette adresse, un lien de réinitialisation sera envoyé.';
    const email = rawEmail.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, email: true, status: true },
    });
    if (!user || !user.email || user.status !== UserStatus.ACTIVE) return { message };
    const recentToken = await this.prisma.passwordResetToken.findFirst({
      where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60_000) } },
      select: { id: true },
    });
    if (recentToken) return { message };

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    const resetBaseUrl = process.env.PASSWORD_RESET_URL;
    if (!apiKey || !from || !resetBaseUrl) {
      this.logger.warn('Réinitialisation ignorée : Resend ou PASSWORD_RESET_URL n’est pas configuré.');
      return { message };
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      });
    });

    try {
      const resetUrl = new URL(resetBaseUrl);
      if (resetUrl.protocol !== 'https:' && resetUrl.hostname !== 'localhost') {
        throw new Error('PASSWORD_RESET_URL doit utiliser HTTPS (sauf en local).');
      }
      resetUrl.searchParams.set('resetToken', rawToken);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [user.email],
          subject: 'SuguBa — Réinitialisation de votre mot de passe',
          html: '<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Réinitialiser votre mot de passe</h2><p>Une demande de réinitialisation a été effectuée pour votre compte SuguBa.</p><p><a href="' + this.escapeResetHtml(resetUrl.toString()) + '">Choisir un nouveau mot de passe</a></p><p>Ce lien expire dans 30 minutes et ne peut être utilisé qu’une seule fois. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.</p></div>',
        }),
      });
      if (!response.ok) {
        const details = (await response.text()).slice(0, 300);
        throw new Error('Resend HTTP ' + response.status + ': ' + details);
      }
    } catch (error) {
      try {
        await this.prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
      } catch (cleanupError) {
        this.logger.error('Impossible de nettoyer le jeton non livré.', cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
      }
      this.logger.warn('Échec de livraison du lien de réinitialisation pour le compte ' + user.id + '.', error instanceof Error ? error.message : String(error));
    }

    return { message };
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<{ message: string }> {
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const token = await this.prisma.passwordResetToken.findFirst({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      select: { id: true, userId: true },
    });
    if (!token) throw new UnauthorizedException('Ce lien de réinitialisation est invalide ou a expiré.');

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new UnauthorizedException('Ce lien de réinitialisation est invalide ou a expiré.');
      }
      await tx.user.update({
        where: { id: token.userId },
        data: { passwordHash },
      });
      await tx.adminSession.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: token.userId, id: { not: token.id }, usedAt: null },
        data: { usedAt: now },
      });
    });

    return { message: 'Votre mot de passe a été modifié. Vous pouvez vous connecter avec votre nouveau mot de passe.' };
  }

  private escapeResetHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character] || character);
  }

  async getMe(requestUser: RequestUser) {
    const userId = requestUser.id;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phone: true,
        email: true,
        username: true,
        name: true,
        photoUrl: true,
        role: true,
        status: true,
        isSuperAdmin: true,
      },
    });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable.');
    }

    const shops = await this.prisma.shop.findMany({
      where: {
        OR: [
          { userId },
          { members: { some: { userId, isActive: true } } },
        ],
      },
      select: {
        id: true,
        userId: true,
        name: true,
        slug: true,
        neighborhood: true,
        isPublished: true,
        isVerified: true,
        createdAt: true,
        subscription: {
          select: {
            plan: true,
            status: true,
            endsAt: true,
            maxProducts: true,
            maxAgents: true,
          },
        },
        members: {
          where: { userId, isActive: true },
          select: { role: true, customPermissions: true },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const globalPermissions = requestUser.permissions ?? [];
    const accessibleShops = shops
      .map((shop) => {
        const isOwner = shop.userId === userId;
        const member = shop.members[0];
        if (!isOwner && !member) return null;

        const permissions = isOwner
          ? globalPermissions
          : getEffectiveShopPermissions(member.role, member.customPermissions);
        const subscriptionIsActive = Boolean(
          shop.subscription &&
          (shop.subscription.status === SubscriptionStatus.TRIAL ||
            shop.subscription.status === SubscriptionStatus.ACTIVE) &&
          (!shop.subscription.endsAt || shop.subscription.endsAt > new Date()),
        );

        return {
          shopId: shop.id,
          shopName: shop.name,
          shopSlug: shop.slug,
          neighborhood: shop.neighborhood,
          isPublished: shop.isPublished,
          isVerified: shop.isVerified,
          accessRole: isOwner ? 'OWNER' as const : member.role,
          isOwner,
          subscription: shop.subscription
            ? {
                plan: shop.subscription.plan,
                status: shop.subscription.status,
                endsAt: shop.subscription.endsAt,
                isActive: subscriptionIsActive,
                maxProducts: shop.subscription.maxProducts,
                maxAgents: shop.subscription.maxAgents,
              }
            : null,
          permissions,
        };
      })
      .filter((shop): shop is NonNullable<typeof shop> => Boolean(shop))
      .sort((a, b) => Number(b.isOwner) - Number(a.isOwner));

    return {
      user: {
        ...user,
        permissions: globalPermissions,
      },
      permissions: globalPermissions,
      activeShopId: accessibleShops[0]?.shopId ?? null,
      accessibleShops,
    };
  }
}

