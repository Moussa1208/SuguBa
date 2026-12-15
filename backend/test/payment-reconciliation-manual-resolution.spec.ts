import { ConflictException } from '@nestjs/common';
import { PaymentProvider, PaymentTransactionStatus, ReconciliationLineStatus } from '@prisma/client';
import { PaymentReconciliationService } from '../src/payment-reconciliation/payment-reconciliation.service';

describe('Payment reconciliation manual resolution', () => {
  const actor = { id: 'admin-1', role: 'ADMIN' } as any;
  const line = {
    id: 'line-1',
    batchId: 'batch-1',
    amount: 15000,
    currency: 'XOF',
    status: ReconciliationLineStatus.AMOUNT_MISMATCH,
    externalTransactionId: 'EXT-123',
    providerReference: 'REF-123',
    batch: { id: 'batch-1', provider: PaymentProvider.ORANGE_MONEY, totalRows: 1, matchedRows: 0 },
  };
  const payment = {
    id: 'payment-1',
    provider: PaymentProvider.ORANGE_MONEY,
    status: PaymentTransactionStatus.PAID,
    amount: 15000,
    currency: 'XOF',
    externalTransactionId: 'EXT-123',
    providerReference: 'REF-123',
  };

  function setup(overrides: Record<string, any> = {}) {
    const tx: any = {
      paymentReconciliationLine: {
        findUnique: jest.fn().mockResolvedValue(line),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({ ...line, status: ReconciliationLineStatus.MATCHED }),
        groupBy: jest.fn().mockResolvedValue([{ status: ReconciliationLineStatus.MATCHED, _count: { _all: 1 } }]),
      },
      paymentTransaction: { findUnique: jest.fn().mockResolvedValue(payment) },
      paymentReconciliationBatch: { update: jest.fn().mockResolvedValue({}) },
      paymentReconciliationDecision: { create: jest.fn().mockResolvedValue({ id: 'decision-1' }) },
      ...overrides,
    };
    const prisma: any = { $transaction: jest.fn((callback: (client: any) => any) => callback(tx)) };
    return { tx, prisma, service: new PaymentReconciliationService(prisma) };
  }

  const match = (paymentTransactionId = 'payment-1') => ({
    decision: 'MATCH' as const,
    reason: 'Référence confirmée sur le relevé opérateur',
    paymentTransactionId,
  });

  it('accepts a compatible transaction and records the audited decision', async () => {
    const { tx, service } = setup();

    await expect(service.resolveLine('line-1', match(), actor)).resolves.toEqual({ id: 'decision-1' });

    expect(tx.paymentReconciliationLine.update).toHaveBeenCalledWith({
      where: { id: 'line-1' },
      data: { status: ReconciliationLineStatus.MATCHED, paymentTransactionId: 'payment-1', difference: null },
    });
    expect(tx.paymentReconciliationDecision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        lineId: 'line-1',
        actorId: 'admin-1',
        decision: 'MATCH',
        previousStatus: ReconciliationLineStatus.AMOUNT_MISMATCH,
        paymentTransactionId: 'payment-1',
        reason: 'Référence confirmée sur le relevé opérateur',
      }),
      include: { actor: { select: { id: true, name: true } } },
    });
  });

  it('rejects a transaction with a different amount', async () => {
    const wrongAmount = { ...payment, amount: 14900 };
    const { tx, service } = setup({ paymentTransaction: { findUnique: jest.fn().mockResolvedValue(wrongAmount) } });

    await expect(service.resolveLine('line-1', match(), actor)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.paymentReconciliationLine.update).not.toHaveBeenCalled();
    expect(tx.paymentReconciliationDecision.create).not.toHaveBeenCalled();
  });

  it('rejects a transaction from a different mobile-money provider', async () => {
    const wrongProvider = { ...payment, provider: PaymentProvider.WAVE };
    const { tx, service } = setup({ paymentTransaction: { findUnique: jest.fn().mockResolvedValue(wrongProvider) } });

    await expect(service.resolveLine('line-1', match(), actor)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.paymentReconciliationLine.update).not.toHaveBeenCalled();
  });

  it('rejects a transaction when the operator transaction ID contradicts the imported line', async () => {
    const contradictoryId = { ...payment, externalTransactionId: 'EXT-OTHER' };
    const { tx, service } = setup({ paymentTransaction: { findUnique: jest.fn().mockResolvedValue(contradictoryId) } });

    await expect(service.resolveLine('line-1', match(), actor)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.paymentReconciliationLine.update).not.toHaveBeenCalled();
  });

  it('rejects a transaction when the provider reference contradicts the imported line', async () => {
    const contradictoryReference = { ...payment, providerReference: 'REF-OTHER' };
    const { tx, service } = setup({ paymentTransaction: { findUnique: jest.fn().mockResolvedValue(contradictoryReference) } });

    await expect(service.resolveLine('line-1', match(), actor)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.paymentReconciliationLine.update).not.toHaveBeenCalled();
  });

  it('rejects a line that has already been reconciled', async () => {
    const reconciledLine = { ...line, status: ReconciliationLineStatus.MATCHED };
    const { tx, service } = setup({
      paymentReconciliationLine: {
        findUnique: jest.fn().mockResolvedValue(reconciledLine),
        findFirst: jest.fn(),
        update: jest.fn(),
        groupBy: jest.fn(),
      },
    });

    await expect(service.resolveLine('line-1', match(), actor)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.paymentTransaction.findUnique).not.toHaveBeenCalled();
    expect(tx.paymentReconciliationDecision.create).not.toHaveBeenCalled();
  });

  it('rejects a payment already linked to another reconciliation line', async () => {
    const { tx, service } = setup({
      paymentReconciliationLine: {
        findUnique: jest.fn().mockResolvedValue(line),
        findFirst: jest.fn().mockResolvedValue({ id: 'other-line' }),
        update: jest.fn(),
        groupBy: jest.fn(),
      },
    });

    await expect(service.resolveLine('line-1', match(), actor)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.paymentReconciliationLine.update).not.toHaveBeenCalled();
    expect(tx.paymentReconciliationDecision.create).not.toHaveBeenCalled();
  });
});
