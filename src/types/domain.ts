/**
 * Shapes of the records stored in the database (see backend/src/10_schema.js).
 * Numeric columns arrive from the API as numbers; dates as "YYYY-MM-DD";
 * times as "HH:MM:SS"; timestamps as ISO strings.
 */

export type UserRole = "admin" | "staff";
export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled";
export type ReservationType = "dining" | "event";
export type BookingSource = "website" | "staff" | "phone" | "walk_in";
export type SaleCategory = "restaurant" | "event" | "other";
export type DiscountType = "none" | "amount" | "percent";
export type PaymentMethod = "cash" | "gcash" | "bank_transfer" | "other";
export type PaymentStatus = "unpaid" | "partial" | "paid" | "refunded";
export type PaymentKind = "payment" | "refund";
export type ProductKind = "food" | "beverage" | "other";
export type GalleryCategory = "waterfront" | "interiors" | "dining" | "events" | "venue";
export type ExpenseCategory =
  | "ingredients_supplies"
  | "utilities"
  | "payroll"
  | "maintenance"
  | "event_preparation"
  | "equipment"
  | "operational"
  | "miscellaneous";
export type PriceBasis = "per_event" | "per_guest";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  /** The shared tablet's account: it can only use the time clock. */
  is_time_clock?: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  full_name: string;
  phone: string | null;
  phone_digits: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_sample: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Row of the `customer_summaries` view. */
export interface CustomerSummary {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
  bookings_count: number;
  sales_count: number;
  total_spent: number;
  outstanding_balance: number;
  visits: number;
  is_returning: boolean;
  last_interaction_at: string;
  next_booking_date: string | null;
}

export interface EventType {
  id: string;
  slug: string;
  name: string;
  summary: string;
  description: string;
  image_url: string | null;
  min_guests: number | null;
  max_guests: number | null;
  is_published: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface EventPackage {
  id: string;
  event_type_id: string;
  name: string;
  description: string;
  /** Null means "price on request". */
  price: number | null;
  price_basis: PriceBasis;
  min_guests: number | null;
  max_guests: number | null;
  inclusions: string[];
  is_active: boolean;
  is_sample: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ProductCategory {
  id: string;
  name: string;
  kind: ProductKind;
  description: string;
  sort_order: number;
  is_active: boolean;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  category_id: string;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  /** Can be ordered today. */
  is_available: boolean;
  /** Appears on the website menu. */
  is_published: boolean;
  is_sample: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Booking {
  id: string;
  reference: string;
  customer_id: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string | null;
  reservation_type: ReservationType;
  event_type_id: string | null;
  package_id: string | null;
  event_date: string;
  start_time: string;
  end_time: string | null;
  guest_count: number;
  status: BookingStatus;
  special_requests: string | null;
  internal_notes: string | null;
  /** The agreed price. Null until a quote is set. */
  quoted_total: number | null;
  deposit_required: number;
  /** Net payments received against the reservation (payments less refunds). */
  amount_paid: number;
  source: BookingSource;
  /** Set once the reservation has been converted into a sales transaction. */
  sale_id: string | null;
  cancelled_reason: string | null;
  is_sample: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type BookingEventType =
  | "created"
  | "status"
  | "updated"
  | "payment"
  | "refund"
  | "payment_voided"
  | "note"
  | "converted";

export interface BookingEvent {
  id: string;
  booking_id: string;
  type: BookingEventType;
  description: string;
  meta: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
}

export interface Sale {
  id: string;
  reference: string;
  customer_id: string | null;
  booking_id: string | null;
  category: SaleCategory;
  sale_date: string;
  subtotal: number;
  discount_type: DiscountType;
  discount_value: number;
  discount_amount: number;
  total: number;
  /** Sum of payments received (refunds are tracked separately). */
  amount_paid: number;
  amount_refunded: number;
  payment_status: PaymentStatus;
  balance_due: number;
  notes: string | null;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  is_sample: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string | null;
  package_id: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  sort_order: number;
  created_at: string;
}

export interface Payment {
  id: string;
  reference: string;
  sale_id: string | null;
  booking_id: string | null;
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  reference_no: string | null;
  paid_at: string;
  payment_date: string;
  notes: string | null;
  received_by: string | null;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  is_sample: boolean;
  created_at: string;
}

export interface Expense {
  id: string;
  expense_date: string;
  category: ExpenseCategory;
  description: string;
  payee: string | null;
  amount: number;
  payment_method: PaymentMethod;
  reference_no: string | null;
  receipt_path: string | null;
  receipt_name: string | null;
  notes: string | null;
  is_sample: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  type: "booking_request" | "payment" | "system";
  title: string;
  body: string | null;
  link: string | null;
  audience: "staff" | "admin";
  read_at: string | null;
  read_by: string | null;
  created_at: string;
}

export interface OpeningHours {
  label: string;
  hours: string;
}

export interface BusinessSettings {
  id: 1;
  business_name: string;
  legal_name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  map_url: string | null;
  opening_hours: OpeningHours[];
  tin: string | null;
  receipt_footer: string | null;
  reservations_enabled: boolean;
  reservation_notice: string | null;
  sample_data_loaded: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface GalleryImage {
  id: string;
  image_url: string;
  caption: string;
  category: GalleryCategory;
  width: number | null;
  height: number | null;
  is_published: boolean;
  is_sample: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Testimonial {
  id: string;
  author_name: string;
  author_detail: string;
  quote: string;
  is_published: boolean;
  is_sample: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  link_url: string | null;
  link_label: string | null;
  starts_on: string | null;
  ends_on: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  actor_name: string | null;
  action: "insert" | "update" | "delete";
  table_name: string;
  record_id: string;
  record_label: string | null;
  changed_fields: string[] | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

// ---------------------------------------------------------------------------
// Reporting (results of the report_* and dashboard_overview functions)
// ---------------------------------------------------------------------------

export interface FinancialSummary {
  gross_revenue: number;
  restaurant_revenue: number;
  event_revenue: number;
  other_revenue: number;
  discounts: number;
  transactions: number;
  open_transactions: number;
  /** Unpaid balance on the sales dated in the period. */
  outstanding: number;
  /** Payments actually received in the period, including reservation deposits. */
  collected: number;
  refunds: number;
  payment_count: number;
  expenses: number;
  expense_count: number;
  /** gross_revenue − refunds − expenses. An estimate. */
  net_profit: number;
}

export interface PeriodComparison {
  from: string | null;
  to: string | null;
  previous_from: string | null;
  previous_to: string | null;
  current: FinancialSummary;
  previous: FinancialSummary | null;
}

export interface DashboardOverview {
  as_of: string;
  generated_at: string;
  today: PeriodComparison;
  week: PeriodComparison;
  month: PeriodComparison;
  year: PeriodComparison;
  all_time: { current: FinancialSummary };
  bookings: {
    confirmed_upcoming: number;
    pending: number;
    pending_overdue: number;
    today: number;
  };
  receivables: { total: number; count: number };
  deposits_held: { total: number; count: number };
  record_counts: {
    sales: number;
    payments: number;
    expenses: number;
    bookings: number;
    first_sale_date: string | null;
  };
}

export interface RevenuePoint {
  bucket: string;
  revenue: number;
  restaurant: number;
  event: number;
  other: number;
  transactions: number;
  collected: number;
  refunds: number;
  expenses: number;
}

export interface PaymentMethodRow {
  method: PaymentMethod;
  collected: number;
  refunds: number;
  payment_count: number;
}

export interface TopProductRow {
  product_id: string | null;
  name: string;
  category_name: string | null;
  quantity: number;
  revenue: number;
  sale_count: number;
}

export interface MenuCategoryRow {
  category_id: string | null;
  category_name: string;
  kind: ProductKind | null;
  quantity: number;
  revenue: number;
}

export interface ExpenseCategoryRow {
  category: ExpenseCategory;
  amount: number;
  expense_count: number;
}

export interface CustomerPerformanceRow {
  customer_id: string;
  full_name: string;
  transactions: number;
  revenue: number;
  collected: number;
  outstanding: number;
  bookings: number;
  last_sale_date: string | null;
}

/** What a guest sees when they look up a reservation on the website. */
export interface PublicBookingStatus {
  reference: string;
  status: BookingStatus;
  reservation_type: ReservationType;
  event_name: string | null;
  package_name: string | null;
  event_date: string;
  start_time: string;
  guest_count: number;
  contact_name: string;
  special_requests: string | null;
  created_at: string;
  quoted_total: number | null;
  deposit_required: number;
  amount_paid: number;
  balance: number | null;
  timeline: { type: BookingEventType; description: string; at: string }[];
}
