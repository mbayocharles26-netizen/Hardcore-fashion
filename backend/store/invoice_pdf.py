import hashlib
from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO
from xml.sax.saxutils import escape
from urllib.parse import urljoin

from django.conf import settings
from django.core import signing
from django.utils import timezone
from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.pdfencrypt import StandardEncryption
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Flowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


class ReceiptQrCode(Flowable):
    def __init__(self, value, size=25 * mm):
        super().__init__()
        self.widget = QrCodeWidget(value)
        self.x1, self.y1, self.x2, self.y2 = self.widget.getBounds()
        self.drawing = Drawing(self.x2 - self.x1, self.y2 - self.y1)
        self.drawing.add(self.widget)
        self.width = size
        self.height = size

    def draw(self):
        self.canv.saveState()
        self.canv.scale(self.width / self.drawing.width, self.height / self.drawing.height)
        renderPDF.draw(self.drawing, self.canv, 0, 0)
        self.canv.restoreState()


def build_invoice_pdf(order, base_url=''):
    currency = order.payment_currency or 'RWF'
    rate = Decimal(str(order.exchange_rate_to_rwf or 1))
    quantum = Decimal('1') if currency == 'RWF' else Decimal('0.01')
    items = list(order.items.select_related('product').all())
    item_subtotal = sum(
        (Decimal(str(item.price)) * item.quantity for item in items), Decimal('0')
    )

    def in_payment_currency(amount):
        return (Decimal(str(amount or 0)) / rate).quantize(quantum, rounding=ROUND_HALF_UP)

    def money(amount):
        digits = 0 if currency == 'RWF' else 2
        return f'{currency} {amount:,.{digits}f}'

    subtotal_base = order.subtotal if order.subtotal else item_subtotal
    subtotal = in_payment_currency(subtotal_base)
    shipping = in_payment_currency(order.shipping_cost)
    tax = in_payment_currency(order.tax_amount)
    total = (
        Decimal(str(order.payment_amount)).quantize(quantum, rounding=ROUND_HALF_UP)
        if order.payment_amount is not None
        else in_payment_currency(order.total_price or item_subtotal)
    )

    buffer = BytesIO()
    document = SimpleDocTemplate(
        buffer, pagesize=A4, rightMargin=18 * mm, leftMargin=18 * mm,
        topMargin=17 * mm, bottomMargin=18 * mm,
        title=f'Invoice {order.id}', author='Hardcore Fashion',
    )
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name='InvoiceBrand', parent=styles['Title'], fontName='Helvetica-Bold',
        fontSize=17, leading=20, textColor=colors.HexColor('#20252b'), alignment=0,
    ))
    styles.add(ParagraphStyle(
        name='InvoiceMeta', parent=styles['Normal'], fontSize=9, leading=13,
        textColor=colors.HexColor('#5b6570'), alignment=TA_RIGHT,
    ))
    styles.add(ParagraphStyle(
        name='InvoiceSection', parent=styles['Heading2'], fontSize=10,
        leading=13, textColor=colors.HexColor('#20252b'), spaceAfter=5,
    ))
    styles.add(ParagraphStyle(
        name='InvoiceBody', parent=styles['Normal'], fontSize=9,
        leading=13, textColor=colors.HexColor('#343a40'),
    ))

    story = []
    header = Table([[
        Paragraph('HARDCORE FASHION<br/><font size="9">PAYMENT INVOICE / RECEIPT</font>', styles['InvoiceBrand']),
        Paragraph(
            f'<b>INVOICE #{order.id}</b><br/>Date: {timezone.localtime(order.order_date).strftime("%d %b %Y")}<br/>'
            f'Status: {"PAID" if order.payment_confirmed_at else "AWAITING PAYMENT VERIFICATION"}',
            styles['InvoiceMeta'],
        ),
    ]], colWidths=[95 * mm, 79 * mm])
    header.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LINEBELOW', (0, 0), (-1, -1), .8, colors.HexColor('#c8cdd3')),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 10),
    ]))
    story.extend([header, Spacer(1, 10 * mm)])
    story.append(Paragraph('BILL TO', styles['InvoiceSection']))
    address = escape(order.customer_address or 'No delivery address provided').replace('\n', '<br/>')
    contact = [escape(order.customer_name or 'Customer')]
    if order.customer_email:
        contact.append(escape(order.customer_email))
    if order.customer_phone:
        contact.append(escape(order.customer_phone))
    contact.append(address)
    story.extend([Paragraph('<br/>'.join(contact), styles['InvoiceBody']), Spacer(1, 8 * mm)])

    table_data = [[
        Paragraph('<b>ITEM</b>', styles['InvoiceBody']),
        Paragraph('<b>QTY</b>', styles['InvoiceBody']),
        Paragraph('<b>UNIT PRICE</b>', styles['InvoiceBody']),
        Paragraph('<b>AMOUNT</b>', styles['InvoiceBody']),
    ]]
    for item in items:
        name = escape(item.product.name if item.product else 'Product')
        unit_price = in_payment_currency(item.price)
        line_total = in_payment_currency(Decimal(str(item.price)) * item.quantity)
        table_data.append([
            Paragraph(name, styles['InvoiceBody']),
            str(item.quantity), money(unit_price), money(line_total),
        ])
    item_table = Table(table_data, colWidths=[83 * mm, 18 * mm, 36 * mm, 37 * mm], repeatRows=1)
    item_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#edf0f2')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.HexColor('#20252b')),
        ('ALIGN', (1, 1), (-1, -1), 'RIGHT'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), .35, colors.HexColor('#d9dee2')),
        ('LEFTPADDING', (0, 0), (-1, -1), 7),
        ('RIGHTPADDING', (0, 0), (-1, -1), 7),
        ('TOPPADDING', (0, 0), (-1, -1), 7),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 7),
    ]))
    story.extend([item_table, Spacer(1, 7 * mm)])

    totals = [
        ['Subtotal', money(subtotal)],
        ['Shipping', money(shipping)],
        ['Tax', money(tax)],
        ['TOTAL PAID' if order.payment_confirmed_at else 'TOTAL DUE', money(total)],
    ]
    totals_table = Table(totals, colWidths=[55 * mm, 48 * mm], hAlign='RIGHT')
    totals_table.setStyle(TableStyle([
        ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
        ('FONTNAME', (0, 0), (-1, -2), 'Helvetica'),
        ('FONTNAME', (0, -1), (-1, -1), 'Helvetica-Bold'),
        ('LINEABOVE', (0, -1), (-1, -1), .8, colors.HexColor('#20252b')),
        ('TOPPADDING', (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('FONTSIZE', (0, 0), (-1, -1), 9),
    ]))
    story.extend([totals_table, Spacer(1, 9 * mm)])
    payment_text = escape(order.get_payment_method_display() or 'Payment')
    if order.flutterwave_transaction_id:
        payment_text += f'<br/>Payment reference: {escape(order.flutterwave_transaction_id)}'
    story.append(Paragraph(f'<b>Payment method:</b> {payment_text}', styles['InvoiceBody']))
    snapshot = {
        'order_id': order.id,
        'date': order.order_date.isoformat(),
        'currency': currency,
        'amount': str(total),
        'paid': bool(order.payment_confirmed_at),
    }
    token = signing.dumps(snapshot, salt='payment-invoice-verification-v1')
    verification_url = urljoin(
        base_url.rstrip('/') + '/', f'receipt/verify/{order.id}/{token}/'
    )
    verification_block = Table([[
        ReceiptQrCode(verification_url),
        Paragraph(
            '<b>SCAN TO VERIFY THIS RECEIPT</b><br/>'
            'This QR opens the store’s signed receipt check. It shows the invoice number, date, amount, and payment status.',
            styles['InvoiceBody'],
        ),
    ]], colWidths=[32 * mm, 142 * mm])
    verification_block.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('BOX', (0, 0), (-1, -1), .5, colors.HexColor('#c8cdd3')),
        ('LEFTPADDING', (0, 0), (-1, -1), 8),
        ('RIGHTPADDING', (0, 0), (-1, -1), 8),
        ('TOPPADDING', (0, 0), (-1, -1), 8),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
    ]))
    story.extend([
        Spacer(1, 8 * mm), verification_block, Spacer(1, 8 * mm),
        Paragraph(
            'Computer-generated invoice. Verify payment status with the store before treating an unpaid invoice as proof of payment.',
            styles['InvoiceMeta'],
        ),
    ])

    owner_password = hashlib.sha256(
        f'{settings.SECRET_KEY}:invoice:{order.id}'.encode('utf-8')
    ).hexdigest()[:32]

    document.encrypt = StandardEncryption(
        userPassword='', ownerPassword=owner_password,
        canPrint=1, canModify=0, canCopy=1, canAnnotate=0, strength=128,
    )
    document.build(story)
    return buffer.getvalue()
