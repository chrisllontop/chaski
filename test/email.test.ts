import { exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getClient } from '../src/server/db';
import { NotificationService } from '../src/server/services/notification.service';
import { ScheduleService } from '../src/server/services/schedule.service';
import { api, processDeliveries, recipient, seedTemplate, stubEmail, useConfig } from './helpers';

const findEmailDelivery = (notificationId: string) =>
  getClient().deliveries.findFirst({ where: { notificationId, channel: 'email' } });

const sendPayment = async (extra: Record<string, unknown> = {}) => {
  const result = await NotificationService.send({
    type: 'payment_received',
    recipient: recipient(),
    payload: { amount: 1500 },
    ...extra,
  });
  await processDeliveries(result.notificationId);
  return result;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('email channel', () => {
  it('renders the template and sends it from the configured sender', async () => {
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    const result = await sendPayment();

    expect(result.deliveries).toContainEqual(
      expect.objectContaining({ channel: 'email', status: 'pending' }),
    );
    expect(sent).toEqual([
      expect.objectContaining({
        to: 'ana@example.com',
        from: { email: 'notifications@host.test', name: 'Fixture host' },
        subject: 'Hello Ana',
        text: 'Amount: 1500',
      }),
    ]);
    expect(await findEmailDelivery(result.notificationId)).toMatchObject({
      status: 'sent',
      providerMessageId: 'msg_1',
      attempts: 1,
    });
  });

  it('builds the open pixel from publicUrl, with no request to derive it from', async () => {
    useConfig({ publicUrl: 'https://app.example.com/notifications/' });
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    const result = await sendPayment();

    const delivery = await findEmailDelivery(result.notificationId);
    expect(sent[0]?.html).toContain(
      `<img src="https://app.example.com/notifications/t/o/${delivery?.id}"`,
    );
  });

  describe('HTML body', () => {
    const NAME = 'Ana <a href="https://evil.test">Reset your password</a> & co';
    const ESCAPED =
      'Ana &lt;a href=&#34;https://evil.test&#34;&gt;Reset your password&lt;/a&gt; &amp; co';
    const BODY = '<p>{{ recipient.name }}|{{ recipient.name | escape }}</p>{{ summary | raw }}';

    const seedHtmlTemplate = async () => {
      await seedTemplate('payment_received', 'email');
      await getClient().templateChannels.updateMany({
        where: { channel: 'email' },
        data: { subject: 'Hi {{ recipient.name }}', body: BODY, textBody: '{{ recipient.name }}' },
      });
    };

    it('escapes every value unless the template marks it raw', async () => {
      await seedHtmlTemplate();
      const sent = stubEmail();

      await sendPayment({
        recipient: { ...recipient(), name: NAME },
        payload: { summary: '<ul><li>1500</li></ul>' },
      });

      // `| escape` isn't escaped twice, and only the HTML body is escaped.
      expect(sent[0]?.html).toContain(`<p>${ESCAPED}|${ESCAPED}</p><ul><li>1500</li></ul>`);
      expect(sent[0]).toMatchObject({ subject: `Hi ${NAME}`, text: NAME });
    });

    it('previews the body as it goes out', async () => {
      await seedHtmlTemplate();

      const response = await api('/templates/tpl_payment_received/preview', {
        method: 'POST',
        body: JSON.stringify({ channel: 'email', data: { recipient: { name: NAME } } }),
      });

      expect(await response.json()).toMatchObject({
        subject: `Hi ${NAME}`,
        html: `<p>${ESCAPED}|${ESCAPED}</p>`,
      });
    });
  });

  it('applies per-send sender overrides', async () => {
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    await sendPayment({ email: { fromName: 'Billing, Acme', replyTo: 'billing@host.test' } });

    // The name stays out of the address, so its comma can't split the sender in two.
    expect(sent[0]).toMatchObject({
      from: { email: 'notifications@host.test', name: 'Billing, Acme' },
      replyTo: 'billing@host.test',
    });
  });

  it('applies a per-send sender address, with the configured name unless the send names one', async () => {
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    await sendPayment({ email: { from: 'founder@host.test' } });
    await sendPayment({ email: { from: 'founder@host.test', fromName: 'Ana from Host' } });

    expect(sent.map((email) => email.from)).toEqual([
      { email: 'founder@host.test', name: 'Fixture host' },
      { email: 'founder@host.test', name: 'Ana from Host' },
    ]);
  });

  it('sends a bare address when no sender name is configured', async () => {
    useConfig({ channels: { email: { from: 'notifications@host.test' }, in_app: {} } });
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    await sendPayment();

    expect(sent[0]?.from).toBe('notifications@host.test');
  });

  it('skips a contact without an email address', async () => {
    await seedTemplate('payment_received', 'email');

    const result = await NotificationService.send({
      type: 'payment_received',
      recipient: { id: 'user_2' },
    });

    expect(result.outcome).toBe('undeliverable');
    expect(result.deliveries).toEqual([
      expect.objectContaining({ channel: 'email', status: 'skipped', reason: 'missing_email' }),
      expect.objectContaining({ channel: 'in_app', status: 'skipped', reason: 'no_template' }),
    ]);
  });

  it('sends attachments in the Email Service wire shape', async () => {
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    await sendPayment({
      email: {
        attachments: [
          { filename: 'invoice.pdf', contentType: 'application/pdf', content: btoa('pdf-bytes') },
        ],
      },
    });

    const attachment = sent[0]?.attachments?.[0];
    expect(attachment).toMatchObject({
      filename: 'invoice.pdf',
      type: 'application/pdf',
      disposition: 'attachment',
    });
    expect(attachment).not.toHaveProperty('contentType');
  });

  it('marks payload rejections failed without retrying', async () => {
    await seedTemplate('payment_received', 'email');
    stubEmail(async () => {
      throw Object.assign(new Error('Invalid `mimeType` given: mime parse error'), {
        code: 'E_VALIDATION_ERROR',
      });
    });

    const result = await sendPayment();

    expect(await findEmailDelivery(result.notificationId)).toMatchObject({
      status: 'failed',
      errorCode: 'validation_error',
      attempts: 1,
    });
  });

  it('keeps unrecognized send errors retryable', async () => {
    await seedTemplate('payment_received', 'email');
    stubEmail(async () => {
      throw Object.assign(new Error('service hiccup'), { code: 'E_INTERNAL_SERVER_ERROR' });
    });

    const result = await sendPayment();

    expect(await findEmailDelivery(result.notificationId)).toMatchObject({
      status: 'pending',
      errorCode: 'internal_server_error',
      attempts: 1,
    });
  });
});

describe('email threading', () => {
  // A thread root the app makes up on its own domain, and a Message-ID as another server writes it.
  const ROOT = '<feedback-42@host.test>';
  const ANSWERED = '<CAF+x=y_1.Z@mail.example.com>';

  it('threads the email under the Message-IDs a send names, through the service binding', async () => {
    await seedTemplate('payment_received', 'email');
    await seedTemplate('payment_received', 'in_app');
    const sent = stubEmail();

    const { notificationId } = await exports.ChaskiEntrypoint.send({
      type: 'payment_received',
      recipient: recipient(),
      payload: { amount: 1500 },
      email: { inReplyTo: ROOT, references: [ROOT, ANSWERED] },
    });
    await processDeliveries(notificationId);

    expect(sent).toEqual([
      expect.objectContaining({
        headers: { 'In-Reply-To': ROOT, References: `${ROOT} ${ANSWERED}` },
      }),
    ]);
    const inApp = await getClient().deliveries.findFirst({
      where: { notificationId, channel: 'in_app' },
    });
    expect(inApp).toMatchObject({ status: 'sent' });
  });

  it('fills References from inReplyTo, and leaves both out when a send names neither', async () => {
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    await sendPayment({ email: { inReplyTo: ROOT } });
    await sendPayment({ email: { references: [ROOT, ANSWERED] } });
    await sendPayment({ email: { replyTo: 'billing@host.test' } });

    expect(sent.map((email) => email.headers)).toEqual([
      { 'In-Reply-To': ROOT, References: ROOT },
      { References: `${ROOT} ${ANSWERED}` },
      undefined,
    ]);
  });

  it('sends the same headers on a retry', async () => {
    await seedTemplate('payment_received', 'email');
    let attempt = 0;
    const sent = stubEmail(async () => {
      attempt += 1;
      if (attempt === 1) {
        throw Object.assign(new Error('service hiccup'), { code: 'E_INTERNAL_SERVER_ERROR' });
      }
      return { messageId: 'msg_2' };
    });

    const result = await sendPayment({ email: { inReplyTo: ROOT, references: [ROOT] } });
    await processDeliveries(result.notificationId);

    const headers = { 'In-Reply-To': ROOT, References: ROOT };
    expect(sent.map((email) => email.headers)).toEqual([headers, headers]);
    expect(await findEmailDelivery(result.notificationId)).toMatchObject({
      status: 'sent',
      attempts: 2,
    });
  });

  it('carries the threading of a scheduled email to when it fires', async () => {
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    const { scheduledId } = await exports.ChaskiEntrypoint.schedule({
      type: 'payment_received',
      recipient: recipient(),
      payload: { amount: 1500 },
      channels: ['email'],
      email: { references: [ROOT] },
      scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await ScheduleService.fire(scheduledId);
    const fired = await getClient().notifications.findFirst({
      where: { idempotencyKey: `sched_${scheduledId}` },
    });
    await processDeliveries(fired?.id ?? '');

    expect(sent[0]?.headers).toEqual({ References: ROOT });
  });

  it('refuses what isn’t a Message-ID before recording anything', async () => {
    await seedTemplate('payment_received', 'email');
    const send = (email: Record<string, unknown>) =>
      NotificationService.send({ type: 'payment_received', recipient: recipient(), email });
    const tooMany = Array.from({ length: 100 }, (_, i) => `<reply-${i}.0123456789@host.test>`);

    await expect(send({ inReplyTo: 'feedback-42@host.test' })).rejects.toMatchObject({
      code: 'validation',
      message:
        'email.inReplyTo: a Message-ID is <id@domain>, angle brackets included, with no spaces',
    });
    await expect(
      send({ references: [ROOT, `${ANSWERED}\r\nBcc: someone@evil.test`] }),
    ).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringContaining('email.references.1: a Message-ID is <id@domain>'),
    });
    await expect(send({ references: [] })).rejects.toMatchObject({ code: 'validation' });
    await expect(send({ references: tooMany })).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringContaining('email.references: references takes up to 2048 characters'),
    });
    expect(await getClient().notifications.findMany({ where: {} })).toEqual([]);
  });

  it('takes a domain literal on the right of a Message-ID', async () => {
    await seedTemplate('payment_received', 'email');
    const sent = stubEmail();

    await sendPayment({ email: { inReplyTo: '<42.feedback@[192.0.2.1]>' } });

    expect(sent[0]?.headers).toMatchObject({ 'In-Reply-To': '<42.feedback@[192.0.2.1]>' });
  });
});
