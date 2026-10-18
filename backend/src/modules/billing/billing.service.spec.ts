import { BillingService } from './billing.service';

describe('BillingService', () => {
  const values: Record<string, string> = {
    STRIPE_PRICE_ID: 'price_pro',
    STRIPE_WEBHOOK_SECRET: 'whsec_test',
    BILLING_WEB_ORIGIN: 'https://app.example.com',
  };
  const config = { get: (key: string) => values[key] };
  const account = { userId: 'user-a', stripeCustomerId: 'cus_a', status: 'active' };
  const active = {
    id: 'sub_new',
    customer: 'cus_a',
    status: 'active',
    created: 20,
    items: { data: [{ price: { id: 'price_pro' } }] },
  };
  function setup() {
    const tx = {
      $queryRaw: jest.fn(),
      billingWebhookReceipt: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      billingAccount: { update: jest.fn() },
      user: { update: jest.fn() },
    };
    const prisma = {
      billingAccount: { findUnique: jest.fn().mockResolvedValue(account) },
      $transaction: jest.fn(async (fn) => fn(tx)),
    };
    const stripe = {
      webhooks: {
        constructEvent: jest
          .fn()
          .mockReturnValue({
            id: 'evt_a',
            type: 'customer.subscription.deleted',
            data: { object: { id: 'sub_old', customer: 'cus_a' } },
          }),
      },
      subscriptions: {
        list: jest
          .fn()
          .mockResolvedValue({
            data: [active, { ...active, id: 'sub_old', status: 'canceled', created: 10 }],
            has_more: false,
          }),
      },
      billingPortal: {
        sessions: {
          create: jest.fn().mockResolvedValue({ url: 'https://billing.stripe.com/session' }),
        },
      },
    };
    return {
      tx,
      prisma,
      stripe,
      service: new BillingService(prisma as any, config as any, stripe as any),
    };
  }
  it('does not grant billing operations when configuration is absent', async () => {
    const { prisma } = setup();
    const service = new BillingService(prisma as any, config as any, null);
    expect(await service.summary('user-a')).toMatchObject({
      configured: false,
      invoices: [],
      paymentMethod: null,
    });
    await expect(service.checkout('user-a')).rejects.toThrow('not configured');
  });
  it('rejects invalid signatures before touching user entitlements', async () => {
    const { service, stripe, prisma } = setup();
    stripe.webhooks.constructEvent.mockImplementation(() => {
      throw new Error('bad signature');
    });
    await expect(service.webhook(Buffer.from('{}'), 'invalid')).rejects.toThrow(
      'Invalid webhook signature',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('preserves a newer subscription when an old cancellation arrives', async () => {
    const { service, tx, stripe } = setup();
    await service.webhook(Buffer.from('{}'), 'signed');
    expect(stripe.subscriptions.list).toHaveBeenCalledWith({
      customer: 'cus_a',
      status: 'all',
      limit: 100,
    });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-a' },
      data: { isHatchPro: true },
    });
    expect(tx.billingAccount.update).toHaveBeenCalledWith({
      where: { userId: 'user-a' },
      data: { subscriptionId: 'sub_new', status: 'active' },
    });
  });
  it('ignores a duplicate webhook receipt', async () => {
    const { service, tx, stripe } = setup();
    tx.billingWebhookReceipt.findUnique.mockResolvedValue({ id: 'evt_a' });
    await service.webhook(Buffer.from('{}'), 'signed');
    expect(stripe.subscriptions.list).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });
  it('revokes entitlement when there are no qualifying subscriptions', async () => {
    const { service, tx, stripe } = setup();
    stripe.subscriptions.list.mockResolvedValue({ data: [], has_more: false });
    await service.webhook(Buffer.from('{}'), 'signed');
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-a' },
      data: { isHatchPro: false },
    });
  });
  it('opens the authenticated user customer portal only', async () => {
    const { service, stripe, prisma } = setup();
    await service.portal('user-a');
    expect(prisma.billingAccount.findUnique).toHaveBeenCalledWith({ where: { userId: 'user-a' } });
    expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: 'cus_a',
      return_url: 'https://app.example.com/settings/billing',
    });
  });
});
