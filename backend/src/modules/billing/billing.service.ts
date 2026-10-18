import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { PrismaService } from '../../lib/db/prisma.service';
import { HatchConfigService } from '../../lib/config/config.service';

export interface BillingSummary {
  configured: boolean;
  status: string;
  plan: { name: string; amount: number | null; currency: string; interval?: string } | null;
  paymentMethod: { brand: string; last4: string; expMonth: number; expYear: number } | null;
  invoices: {
    id: string;
    date: number;
    amount: number;
    currency: string;
    status: string | null;
    url: string | null;
  }[];
}

export const BILLING_STRIPE = 'BILLING_STRIPE';
const resourceId = (value: any): string | undefined =>
  typeof value === 'string' ? value : value?.id;

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    @Inject(BILLING_STRIPE) private readonly stripe: Stripe | null,
  ) {}

  private origin() {
    const value = this.config.get('BILLING_WEB_ORIGIN');
    if (!value) throw new ServiceUnavailableException('Billing is not configured yet.');
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw new ServiceUnavailableException('Billing return origin is not configured correctly.');
    return url.origin;
  }

  private client() {
    if (
      !this.stripe ||
      !this.config.get('STRIPE_PRICE_ID') ||
      !this.config.get('STRIPE_WEBHOOK_SECRET')
    )
      throw new ServiceUnavailableException('Billing is not configured yet.');
    this.origin();
    return this.stripe;
  }

  async summary(userId: string): Promise<BillingSummary> {
    const account = await this.prisma.billingAccount.findUnique({ where: { userId } });
    let configured = true;
    try {
      this.client();
    } catch {
      configured = false;
    }
    if (!configured)
      return {
        configured: false,
        status: account?.status ?? 'free',
        plan: null,
        invoices: [],
        paymentMethod: null,
      };
    const stripe = this.client();
    const price = await stripe.prices.retrieve(this.config.get('STRIPE_PRICE_ID')!, {
      expand: ['product'],
    });
    const invoices = account
      ? await stripe.invoices.list({ customer: account.stripeCustomerId, limit: 10 })
      : { data: [] };
    const customer = account
      ? await stripe.customers.retrieve(account.stripeCustomerId, {
          expand: ['invoice_settings.default_payment_method'],
        })
      : null;
    const paymentMethod =
      customer && !customer.deleted ? customer.invoice_settings.default_payment_method : null;
    const card = typeof paymentMethod === 'object' && paymentMethod ? paymentMethod.card : null;
    return {
      configured: true,
      status: account?.status ?? 'free',
      plan: {
        name:
          typeof price.product === 'object' && !price.product.deleted
            ? price.product.name
            : 'Vinden Pro',
        amount: price.unit_amount,
        currency: price.currency,
        interval: price.recurring?.interval,
      },
      paymentMethod: card
        ? { brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year }
        : null,
      invoices: invoices.data.map((invoice) => ({
        id: invoice.id,
        date: invoice.created,
        amount: invoice.amount_paid,
        currency: invoice.currency,
        status: invoice.status,
        url: invoice.invoice_pdf ?? null,
      })),
    };
  }

  async checkout(userId: string, requestKey?: string) {
    const stripe = this.client();
    let account = await this.prisma.billingAccount.findUnique({ where: { userId } });
    if (account && ['active', 'trialing'].includes(account.status)) return this.portal(userId);
    if (!account) {
      const user = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { primaryEmail: true },
      });
      const customer = await stripe.customers.create(
        { email: user.primaryEmail ?? undefined, metadata: { userId } },
        { idempotencyKey: `vinden-customer-${userId}` },
      );
      account = await this.prisma.billingAccount.upsert({
        where: { userId },
        create: { userId, stripeCustomerId: customer.id },
        update: {},
      });
    }
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'subscription',
        customer: account.stripeCustomerId,
        client_reference_id: userId,
        line_items: [{ price: this.config.get('STRIPE_PRICE_ID')!, quantity: 1 }],
        success_url: `${this.origin()}/settings/billing?checkout=complete`,
        cancel_url: `${this.origin()}/settings/billing?checkout=cancelled`,
      },
      requestKey ? { idempotencyKey: `checkout-${userId}-${requestKey}` } : undefined,
    );
    if (!session.url)
      throw new ServiceUnavailableException('Could not open checkout. Please try again.');
    return { url: session.url };
  }

  async portal(userId: string) {
    const stripe = this.client();
    const account = await this.prisma.billingAccount.findUnique({ where: { userId } });
    if (!account) throw new BadRequestException('No billing account exists yet.');
    const session = await stripe.billingPortal.sessions.create({
      customer: account.stripeCustomerId,
      return_url: `${this.origin()}/settings/billing`,
    });
    return { url: session.url };
  }

  async webhook(rawBody: Buffer | undefined, signature: string | undefined) {
    const stripe = this.client();
    if (!rawBody || !signature) throw new BadRequestException('Missing webhook signature.');
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.config.get('STRIPE_WEBHOOK_SECRET')!,
      );
    } catch {
      throw new BadRequestException('Invalid webhook signature.');
    }
    const object = event.data.object as any;
    const supported = [
      'checkout.session.completed',
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
    ];
    if (!supported.includes(event.type)) return { received: true };
    const customerId = resourceId(object.customer);
    const subscriptionId =
      event.type === 'checkout.session.completed' ? resourceId(object.subscription) : object.id;
    if (!customerId || !subscriptionId) return { received: true };
    const account = await this.prisma.billingAccount.findUnique({
      where: { stripeCustomerId: customerId },
    });
    if (!account) return { received: true };
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT user_id FROM billing_accounts WHERE user_id = ${account.userId}::uuid FOR UPDATE`;
        if (await tx.billingWebhookReceipt.findUnique({ where: { id: event.id } })) return;
        // Reconcile current customer subscriptions instead of trusting an event snapshot.
        // An old cancellation must not revoke a newer active subscription.
        const subscriptions = await stripe.subscriptions.list({
          customer: customerId,
          status: 'all',
          limit: 100,
        });
        if (subscriptions.has_more)
          throw new ServiceUnavailableException('Subscription reconciliation requires pagination.');
        const matching = subscriptions.data.filter((subscription) =>
          subscription.items.data.some(
            (item) => item.price.id === this.config.get('STRIPE_PRICE_ID'),
          ),
        );
        const subscription =
          matching.find((item) => ['active', 'trialing'].includes(item.status)) ??
          matching.sort((a, b) => b.created - a.created)[0];
        const entitled = !!subscription && ['active', 'trialing'].includes(subscription.status);
        await tx.billingAccount.update({
          where: { userId: account.userId },
          data: {
            subscriptionId: subscription?.id ?? null,
            status: subscription?.status ?? 'free',
          },
        });
        await tx.user.update({ where: { id: account.userId }, data: { isHatchPro: entitled } });
        await tx.billingWebhookReceipt.create({ data: { id: event.id } });
      },
      { timeout: 20000 },
    );
    return { received: true };
  }
}
