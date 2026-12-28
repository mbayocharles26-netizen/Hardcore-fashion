import 'server-only';
import nodemailer from 'nodemailer';
import QRCode from 'qrcode';
import { siteUrl } from './request';
import { formatAmount, formatDate, variantLabel } from './format';
import { adminClient } from './supabase/server';
import type { Order } from './types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function send(to: string, subject: string, lines: string[], button: { label: string; url: string }, options?: { html?: string; attachments?: { filename: string; content: Buffer; contentType: string; cid: string }[] }) {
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
      html: options?.html ?? `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111">
        <p style="font-weight:bold;letter-spacing:1px">HARDCORE FASHION</p>
        ${lines.map((l) => `<p style="line-height:1.5">${esc(l)}</p>`).join('')}
        <p><a href="${esc(button.url)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none">${esc(button.label)}</a></p>
      </div>`,
      attachments: options?.attachments,
    });
    return true;
  } catch (e) {
    console.error('Email failed:', e instanceof Error ? e.message : e);
    return false;
  }
}

export const orderUrl = (o: Pick<Order, 'number' | 'access_token'>) => `${siteUrl()}/order/${o.number}?key=${o.access_token}`;

export function sendOrderEmail(o: Order, kind: 'received' | 'shipped' | 'cancelled' | 'rejected') {
  const total = formatAmount(o.payment_amount, o.currency);
  const copy = {
    received: [`We have your order ${o.number}`, `Thanks for your order. The total is ${total}. We're checking your Mobile Money payment and will email you when it's confirmed.`],
    shipped: [`Your order ${o.number} is on its way`, o.tracking_note ? `Delivery details: ${o.tracking_note}` : 'Your order has left our store.'],
    cancelled: [`Your order ${o.number} was cancelled`, 'If you have paid or have a question, reply to this email and we will help.'],
    rejected: [`We could not confirm payment for ${o.number}`, 'Your order has been cancelled because we could not verify the payment. If you have paid, reply to this email and we will help.'],
  }[kind];
  return send(o.email, copy[0], [`Hi ${o.customer_name},`, copy[1]], { label: 'View your order', url: orderUrl(o) });
}

export async function sendPaymentReceipt(orderId: number) {
  const db = adminClient();
  const { data, error } = await db.from('orders')
    .select('*,items:order_items(id,product_name,size,color,image_path,unit_price,quantity)')
    .eq('id', orderId).maybeSingle();
  if (error || !data) {
    console.error('Payment receipt order lookup failed:', error?.message ?? 'order not found');
    return false;
  }
  const order = data as Order;
  if (order.payment_status !== 'paid') return false;

  const url = orderUrl(order);
  const cid = `receipt-qr-${order.id}@hardcorefashion`;
  let qr: Buffer;
  try {
    qr = await QRCode.toBuffer(url, { type: 'png', width: 240, margin: 2, errorCorrectionLevel: 'M' });
  } catch (e) {
    console.error('Payment receipt QR generation failed:', e instanceof Error ? e.message : e);
    return false;
  }

  const receiptDate = formatDate(order.paid_at ?? order.created_at);
  const rows = order.items.map((item) => {
    const detail = [item.size && `Size ${item.size}`, item.color].filter(Boolean).join(' · ');
    return `<tr><td style="padding:10px 0;border-bottom:1px solid #e5e5e5"><strong>${esc(item.product_name)}</strong>${detail ? `<br><span style="color:#666;font-size:13px">${esc(detail)}</span>` : ''}</td><td style="padding:10px 0;border-bottom:1px solid #e5e5e5;text-align:center">${item.quantity}</td><td style="padding:10px 0;border-bottom:1px solid #e5e5e5;text-align:right;white-space:nowrap">${esc(formatAmount(item.unit_price * item.quantity, 'RWF'))}</td></tr>`;
  }).join('');
  const charged = order.currency === 'RWF' ? '' : `<tr><td style="padding-top:6px;color:#666">Charged in ${esc(order.currency)}</td><td colspan="2" style="padding-top:6px;text-align:right;color:#666">${esc(formatAmount(order.payment_amount, order.currency))}</td></tr>`;
  const paymentRef = order.transaction_id || order.payment_ref;
  const lines = [
    `Payment receipt for order ${order.number}`,
    `Paid on ${receiptDate} by ${order.payment_method === 'momo' ? 'MTN MoMo' : 'Flutterwave'}.`,
    ...order.items.map((item) => `${item.quantity} × ${item.product_name}${variantLabel(item) ? ` (${variantLabel(item)})` : ''}: ${formatAmount(item.unit_price * item.quantity, 'RWF')}`),
    `Subtotal: ${formatAmount(order.subtotal, 'RWF')}`,
    `Delivery: ${order.shipping ? formatAmount(order.shipping, 'RWF') : 'Free'}`,
    `Total paid: ${formatAmount(order.total, 'RWF')}`,
    ...(order.currency === 'RWF' ? [] : [`Charged in ${order.currency}: ${formatAmount(order.payment_amount, order.currency)}`]),
    `Payment reference: ${paymentRef}`,
    `Scan the QR code or open ${url} to view your order.`,
  ];
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111">
    <p style="margin:0;font-weight:bold;letter-spacing:2px">HARDCORE FASHION</p>
    <h1 style="margin:28px 0 6px;font-size:24px">Payment receipt</h1>
    <p style="margin:0;color:#555">Order ${esc(order.number)} · ${esc(receiptDate)}</p>
    <p style="margin:20px 0 6px">Paid by <strong>${order.payment_method === 'momo' ? 'MTN MoMo' : 'Flutterwave'}</strong></p>
    <p style="margin:0;color:#555">Payment reference: ${esc(paymentRef)}</p>
    <table style="width:100%;border-collapse:collapse;margin-top:22px;font-size:14px"><thead><tr><th style="padding:8px 0;border-bottom:2px solid #111;text-align:left">Item</th><th style="padding:8px 0;border-bottom:2px solid #111">Qty</th><th style="padding:8px 0;border-bottom:2px solid #111;text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:14px"><tbody>
      <tr><td style="padding:4px 0">Subtotal</td><td colspan="2" style="padding:4px 0;text-align:right">${esc(formatAmount(order.subtotal, 'RWF'))}</td></tr>
      <tr><td style="padding:4px 0">Delivery</td><td colspan="2" style="padding:4px 0;text-align:right">${order.shipping ? esc(formatAmount(order.shipping, 'RWF')) : 'Free'}</td></tr>
      <tr><td style="padding:12px 0 4px;border-top:1px solid #111;font-size:17px;font-weight:bold">Total paid</td><td colspan="2" style="padding:12px 0 4px;border-top:1px solid #111;text-align:right;font-size:17px;font-weight:bold">${esc(formatAmount(order.total, 'RWF'))}</td></tr>${charged}
    </tbody></table>
    <div style="margin:28px 0;text-align:center"><img src="cid:${cid}" width="180" height="180" alt="QR code to view order ${esc(order.number)}" style="display:block;margin:0 auto 8px"><p style="margin:0;color:#555;font-size:13px">Scan to view your order</p></div>
    <p style="text-align:center"><a href="${esc(url)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none">View order</a></p>
    <p style="margin-top:28px;color:#555;font-size:12px">Thank you for shopping with Hardcore Fashion.</p>
  </div>`;
  return send(order.email, `Payment receipt for ${order.number}`, lines, { label: 'View order', url }, {
    html,
    attachments: [{ filename: 'receipt-qr.png', content: qr, contentType: 'image/png', cid }],
  });
}

export function sendAuthEmail(to: string, type: 'signup' | 'recovery', tokenHash: string, next: string) {
  const url = `${siteUrl()}/auth/confirm?type=${type}&token_hash=${encodeURIComponent(tokenHash)}&next=${encodeURIComponent(next)}`;
  return type === 'signup'
    ? send(to, 'Confirm your email', ['Welcome to Hardcore Fashion. Confirm your email to finish creating your account.'], { label: 'Confirm email', url })
    : send(to, 'Choose a new password', ["Use this link to choose a new password. If you didn't ask for it, ignore this email."], { label: 'Choose a new password', url });
}
