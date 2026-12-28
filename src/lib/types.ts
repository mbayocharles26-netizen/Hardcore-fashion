export type Currency = 'RWF' | 'USD' | 'LRD';
export type Category = { id: number; name: string; slug: string; sort_order: number; number_sizes?: boolean };
export type Variant = { id: number; size: string; color: string; stock: number; sort_order: number };
export type ProductImage = { id: number; path: string; sort_order: number };
export type Product = {
  id: number; slug: string; name: string; description: string;
  price: number; compare_at_price: number | null; shipping_days: number;
  is_featured: boolean; is_active: boolean; needs_review: boolean; created_at: string;
  category: Category | null; images: ProductImage[]; variants: Variant[];
};
export type Settings = {
  usd_to_rwf: number; usd_to_lrd: number; shipping_fee: number;
  free_shipping_threshold: number; momo_number: string;
};
export type LookbookItem = {
  id: number; title: string; kind: 'image' | 'video'; path: string;
  poster_path: string | null; sort_order: number; is_active: boolean;
};
export type OrderItem = {
  id: number; product_name: string; size: string; color: string;
  image_path: string | null; unit_price: number; quantity: number;
};
export type Order = {
  id: number; number: string; access_token: string; user_id: string | null;
  customer_name: string; email: string; phone: string; address: string; city: string; country: string; notes: string;
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  payment_method: 'momo' | 'flutterwave'; payment_status: 'awaiting' | 'review' | 'paid' | 'refunded' | 'rejected';
  payment_ref: string; transaction_id: string | null; proof_path: string | null;
  subtotal: number; shipping: number; total: number; currency: Currency; payment_amount: number; paid_at: string | null;
  tracking_note: string; created_at: string; items: OrderItem[];
};
export type Profile = { full_name: string; phone: string; address: string; city: string; country: string };
export type Banner = {
  id: number; title: string; body: string; button_label: string; link: string; image_path: string | null; video_path: string | null;
  background: string; focus: 'top' | 'center' | 'bottom'; sort_order: number; is_active: boolean;
};
