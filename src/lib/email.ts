import 'server-only';
import nodemailer from 'nodemailer';
import { siteUrl } from './request';
import { formatAmount } from './format';
import type { Order } from './types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function send(to: string, subject: string, lines: string[], button: { label: string; url: string }) {
  const { EMAIL_HOST_USER: user, EMAIL_HOST_PASSWORD: pass, EMAIL_FROM_ADDRESS: from, EMAIL_DISABLED } = process.env;
  if (EMAIL_DISABLED === '1' || !user || !pass) {
    console.warn(`Email not sent (email is off): ${subject}`);
    return false;
  }
  try {
    const port = Number(process.env.EMAIL_PORT) || 587;
    const transport = nodemailer.createTransport({
      host: process.env.EMAIL_HOST || 'smtp.gmail.com', port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass },
      connectionTimeout: 10_000, socketTimeout: 15_000,
    });
    await transport.sendMail({
      from: { name: 'Hardcore Fashion', address: from || user }, to, subject,
      text: `${lines.join('\n\n')}\n\n${button.label}: ${button.url}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111">
        <p style="font-weight:bold;letter-spacing:1px">HARDCORE FASHION</p>
        ${lines.map((l) => `<p style="line-height:1.5">${esc(l)}</p>`).join('')}
        <p><a href="${esc(button.url)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none">${esc(button.label)}</a></p>
      </div>`,
    });
    return true;
  } catch (e) {
    console.error('Email failed:', e instanceof Error ? e.message : e);
    return false;
  }
}

export const orderUrl = (o: Pick<Order, 'number' | 'access_token'>) => `${siteUrl()}/order/${o.number}?key=${o.access_token}`;

export function sendOrderEmail(o: Order, kind: 'received' | 'paid' | 'shipped' | 'cancelled' | 'rejected') {
  const total = formatAmount(o.payment_amount, o.currency);
  const copy = {
    received: [`We have your order ${o.number}`, `Thanks for your order. The total is ${total}. We're checking your Mobile Money payment and will email you when it's confirmed.`],
    paid: [`Payment confirmed for ${o.number}`, `We've received your payment of ${total} and we're preparing your order.`],
    shipped: [`Your order ${o.number} is on its way`, o.tracking_note ? `Delivery details: ${o.tracking_note}` : 'Your order has left our store.'],
    cancelled: [`Your order ${o.number} was cancelled`, 'If you have paid or have a question, reply to this email and we will help.'],
    rejected: [`We could not confirm payment for ${o.number}`, 'Your order has been cancelled because we could not verify the payment. If you have paid, reply to this email and we will help.'],
  }[kind];
  return send(o.email, copy[0], [`Hi ${o.customer_name},`, copy[1]], { label: 'View your order', url: orderUrl(o) });
}

export function sendAuthEmail(to: string, type: 'signup' | 'recovery', tokenHash: string, next: string) {
  const url = `${siteUrl()}/auth/confirm?type=${type}&token_hash=${encodeURIComponent(tokenHash)}&next=${encodeURIComponent(next)}`;
  return type === 'signup'
    ? send(to, 'Confirm your email', ['Welcome to Hardcore Fashion. Confirm your email to finish creating your account.'], { label: 'Confirm email', url })
    : send(to, 'Choose a new password', ["Use this link to choose a new password. If you didn't ask for it, ignore this email."], { label: 'Choose a new password', url });
}
