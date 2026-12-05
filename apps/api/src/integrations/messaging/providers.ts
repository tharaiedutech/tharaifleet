/**
 * Outbound messaging providers for alerts. Each channel is chosen with an env switch:
 *   SMS_PROVIDER, WHATSAPP_PROVIDER, EMAIL_PROVIDER = console (default) | disabled | <your adapter>
 * To connect a real gateway (e.g. an Indian SMS/WhatsApp BSP or SMTP), implement MessageProvider
 * and add a case in createProvider(). Keep API keys in apps/api/.env.
 */
import { Logger } from '@nestjs/common';

export type Channel = 'SMS' | 'EMAIL' | 'WHATSAPP';

export interface MessageProvider {
  readonly name: string;
  readonly channel: Channel;
  send(to: string, subject: string, text: string): Promise<{ ref?: string }>;
}

/** ⚠ STUB — writes the message to the API log instead of sending it. */
export class ConsoleProvider implements MessageProvider {
  private log = new Logger('Messaging');
  constructor(
    readonly channel: Channel,
    readonly name = 'console',
  ) {}
  async send(to: string, subject: string, text: string) {
    this.log.log(`[${this.channel} → ${to}] ${subject} — ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
    return { ref: `console-${Date.now()}` };
  }
}

export class DisabledProvider implements MessageProvider {
  readonly name = 'disabled';
  constructor(readonly channel: Channel) {}
  async send(): Promise<{ ref?: string }> {
    throw new Error(`${this.channel} sending is disabled (set ${this.channel}_PROVIDER)`);
  }
}

export function createProvider(channel: Channel): MessageProvider {
  const key = process.env[`${channel}_PROVIDER`] ?? 'console';
  switch (key) {
    case 'disabled':
      return new DisabledProvider(channel);
    // case 'msg91': return new Msg91SmsProvider(process.env.MSG91_KEY!);
    // case 'smtp':  return new SmtpEmailProvider({ host: process.env.SMTP_HOST!, ... });
    default:
      return new ConsoleProvider(channel);
  }
}

/** Basic validation of recipient lists entered in Alert Settings */
export function parseRecipients(list: string | null | undefined, channel: Channel): string[] {
  const items = String(list ?? '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  if (channel === 'EMAIL') return items.filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  return items.map((x) => x.replace(/^\+?91/, '')).filter((x) => /^[6-9]\d{9}$/.test(x));
}
