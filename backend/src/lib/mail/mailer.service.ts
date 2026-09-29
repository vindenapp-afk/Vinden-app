import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { HatchConfigService } from '../config/config.service';

/**
 * Thin nodemailer wrapper. Local dev points SMTP_URL at MailHog (see
 * docker-compose) — sent mail never leaves the box; view it at
 * http://localhost:8025. Production points it at a real SMTP relay.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(private readonly config: HatchConfigService) {
    this.transport = createTransport(this.config.get('SMTP_URL'));
    this.from = this.config.get('MAIL_FROM');
  }

  async sendOtpEmail(to: string, code: string): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to,
      subject: `${code} is your Hatch verification code`,
      text: `Your Hatch verification code is ${code}. It expires in 10 minutes.`,
      html: `<p>Your Hatch verification code is <strong style="font-size:20px;letter-spacing:2px">${code}</strong>.</p><p>It expires in 10 minutes.</p>`,
    });
    this.logger.log(`OTP email sent to ${to}`);
  }
}
