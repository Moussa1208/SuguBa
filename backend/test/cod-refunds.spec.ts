import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { RefundsService } from '../src/refunds/refunds.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('COD refunds', () => {
  const admin = { id: 'admin-1', phone: null, role: Role.ADMIN };
  const makeService = (tx: Record<string, any>) => {
    const prisma = { $transaction: jest.fn((callback, options) => callback(tx)) };
    return { service: new RefundsService(prisma as unknown as PrismaService, []), prisma };
  };

  it('rejects fractional, negative and zero refund amounts before opening a transaction', async () => {
    const { service, prisma } = makeService({});
    await expect(service.refundCod({
      orderId: 'order-1', productAmount: 10.5, deliveryAmount: 0,
      reason: 'Remboursement client', reference: 'REF-1001',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.refundCod({
      orderId: 'order-1', productAmount: -1, deliveryAmount: 0,
      reason: 'Remboursement client', reference: 'REF-1001',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.refundCod({
      orderId: 'order-1', productAmount: 0, deliveryAmount: 0,
      reason: 'Remboursement client', reference: 'REF-1001',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires a traceable reference and a sufficiently detailed reason', async () => {
    const { service, prisma } = makeService({});
    await expect(service.refundCod({
      orderId: 'order-1', productAmount: 0, deliveryAmount: 500,
      reason: 'Non', reference: 'R1',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns the previous refund for an identical idempotency key and payload', async () => {
    const previous = {
      id: 'cod-refund-1', orderId: 'order-1',
      productAmount: new Prisma.Decimal(1000),
      deliveryAmount: new Prisma.Decimal(0),
      reference: 'REF-1001',
    };
    const tx = { codRefund: { findUnique: jest.fn().mockResolvedValue(previous) } };
    const { service, prisma } = makeService(tx);

    await expect(service.refundCod({
      orderId: 'order-1', productAmount: 1000, deliveryAmount: 0,
      reason: 'Article retourné', reference: 'REF-1001',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).resolves.toBe(previous);
    expect(tx.codRefund.findUnique).toHaveBeenCalledWith({
      where: { idempotencyKey: 'cod-refund-key-001' },
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  });

  it('rejects reuse of an idempotency key with a different refund payload', async () => {
    const previous = {
      id: 'cod-refund-1', orderId: 'order-1',
      productAmount: new Prisma.Decimal(1000),
      deliveryAmount: new Prisma.Decimal(0),
      reference: 'REF-1001',
    };
    const tx = { codRefund: { findUnique: jest.fn().mockResolvedValue(previous) } };
    const { service } = makeService(tx);

    await expect(service.refundCod({
      orderId: 'order-1', productAmount: 1500, deliveryAmount: 0,
      reason: 'Article retourné', reference: 'REF-1001',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects COD refunds before looking up commission or wallet when the order is not remitted', async () => {
    const tx = {
      codRefund: { findUnique: jest.fn().mockResolvedValue(null) },
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'order-1', paymentMethod: 'CASH_ON_DELIVERY', paidAt: null,
          cashCollection: { status: 'VERIFIED' }, commission: {},
        }),
      },
      merchantWallet: { findUnique: jest.fn() },
    };
    const { service } = makeService(tx);

    await expect(service.refundCod({
      orderId: 'order-1', productAmount: 1000, deliveryAmount: 0,
      reason: 'Article retourné', reference: 'REF-1001',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.merchantWallet.findUnique).not.toHaveBeenCalled();
  });

  it('rejects an amount exceeding the original refundable product or delivery balance', async () => {
    const tx = {
      codRefund: {
        findUnique: jest.fn().mockResolvedValue(null),
        aggregate: jest.fn().mockResolvedValue({
          _sum: { amount: new Prisma.Decimal(0), productAmount: new Prisma.Decimal(0), deliveryAmount: new Prisma.Decimal(0) },
        }),
      },
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'order-1', paymentMethod: 'CASH_ON_DELIVERY',
          paidAt: new Date(), totalAmount: new Prisma.Decimal(5000),
          status: 'DELIVERED',
          cashCollection: { status: 'REMITTED' },
          commission: {
            status: 'EARNED', commissionBase: new Prisma.Decimal(4000),
            deliveryFee: new Prisma.Decimal(1000),
            grossPlatformCommission: new Prisma.Decimal(600),
            refundedProductAmount: new Prisma.Decimal(0),
            refundedDeliveryAmount: new Prisma.Decimal(0), shopId: 'shop-1',
          },
        }),
      },
      merchantWallet: { findUnique: jest.fn() },
    };
    const { service } = makeService(tx);

    await expect(service.refundCod({
      orderId: 'order-1', productAmount: 4001, deliveryAmount: 0,
      reason: 'Article retourné', reference: 'REF-1001',
      idempotencyKey: 'cod-refund-key-001', requestedById: admin.id,
    })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.merchantWallet.findUnique).not.toHaveBeenCalled();
  });
});
