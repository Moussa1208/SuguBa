import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { DeliveryService } from '../src/delivery/delivery.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('COD cash collection disputes and adjustments', () => {
  const admin = { id: 'admin-1', phone: null, role: Role.ADMIN };
  const driver = { id: 'driver-1', phone: null, role: Role.DRIVER };

  it('records a dispute with its reason and administrator', async () => {
    const collection = {
      id: 'collection-1',
      status: 'PARTIAL',
    };
    const tx = {
      cashCollection: {
        findUnique: jest.fn().mockResolvedValue(collection),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new DeliveryService(prisma as unknown as PrismaService);

    await service.disputeCashCollection(admin, collection.id, 'Montant remis incomplet');
    expect(tx.cashCollection.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: collection.id, status: 'PARTIAL' },
      data: expect.objectContaining({
        status: 'DISPUTED',
        discrepancyReason: 'Montant remis incomplet',
        disputedById: admin.id,
        disputedAt: expect.any(Date),
      }),
    }));
  });

  it('rejects dispute actions from a driver', async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new DeliveryService(prisma as unknown as PrismaService);

    await expect(service.disputeCashCollection(driver, 'collection-1', 'Écart constaté'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('moves a partial collection back to DECLARED only when adjustments reach the exact expected amount', async () => {
    const collection = {
      id: 'collection-1',
      status: 'DISPUTED',
      collectedAmount: new Prisma.Decimal(3000),
      expectedAmount: new Prisma.Decimal(5000),
      currency: 'XOF',
    };
    const tx = {
      cashCollection: {
        findUnique: jest.fn()
          .mockResolvedValueOnce(collection)
          .mockResolvedValueOnce({ ...collection, status: 'DECLARED', collectedAmount: new Prisma.Decimal(5000) }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      cashCollectionAdjustment: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new DeliveryService(prisma as unknown as PrismaService);

    const result = await service.recordCashCollectionAdjustment(
      admin, collection.id, 2000, 'Complément reçu au guichet', 'REC-2026-001',
    );

    expect(tx.cashCollectionAdjustment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        cashCollectionId: collection.id,
        recordedById: admin.id,
        amount: new Prisma.Decimal(2000),
        reason: 'Complément reçu au guichet',
        reference: 'REC-2026-001',
      }),
    });
    expect(tx.cashCollection.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        collectedAmount: new Prisma.Decimal(5000),
        status: 'DECLARED',
        discrepancyReason: null,
      }),
    }));
    expect(result?.status).toBe('DECLARED');
  });

  it('rejects an adjustment that would exceed the expected amount', async () => {
    const collection = {
      id: 'collection-1',
      status: 'PARTIAL',
      collectedAmount: new Prisma.Decimal(4500),
      expectedAmount: new Prisma.Decimal(5000),
      currency: 'XOF',
    };
    const tx = {
      cashCollection: { findUnique: jest.fn().mockResolvedValue(collection) },
      cashCollectionAdjustment: { create: jest.fn() },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new DeliveryService(prisma as unknown as PrismaService);

    await expect(service.recordCashCollectionAdjustment(
      admin, collection.id, 1000, 'Complément encaissé',
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.cashCollectionAdjustment.create).not.toHaveBeenCalled();
  });

  it('rejects adjustments after the collection has been verified or remitted', async () => {
    const collection = {
      id: 'collection-1',
      status: 'VERIFIED',
      collectedAmount: new Prisma.Decimal(5000),
      expectedAmount: new Prisma.Decimal(5000),
      currency: 'XOF',
    };
    const tx = { cashCollection: { findUnique: jest.fn().mockResolvedValue(collection) } };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new DeliveryService(prisma as unknown as PrismaService);

    await expect(service.recordCashCollectionAdjustment(
      admin, collection.id, 500, 'Correction demandée',
    )).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects verification when the order total differs from the declared collection', async () => {
    const collection = {
      id: 'collection-1',
      status: 'DECLARED',
      collectedAmount: new Prisma.Decimal(5000),
      expectedAmount: new Prisma.Decimal(5000),
      currency: 'XOF',
      order: {
        id: 'order-1',
        shopId: 'shop-1',
        paymentMethod: 'CASH_ON_DELIVERY',
        status: 'DELIVERED',
        paidAt: null,
        subtotalProducts: new Prisma.Decimal(5000),
        discountAmount: new Prisma.Decimal(0),
        deliveryFee: new Prisma.Decimal(0),
        totalAmount: new Prisma.Decimal(6000),
      },
    };
    const tx = {
      cashCollection: { findUnique: jest.fn().mockResolvedValue(collection) },
      orderCommission: { create: jest.fn() },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    const service = new DeliveryService(prisma as unknown as PrismaService);

    await expect(service.verifyCashCollection(admin, collection.id))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.orderCommission.create).not.toHaveBeenCalled();
  });

});
