import {
  pgTable,
  text,
  timestamp,
  serial,
  integer,
  date,
  boolean,
  unique,
} from "drizzle-orm/pg-core";
import { InferSelectModel } from "drizzle-orm";

export const schedules = pgTable("schedules", {
  classType:   text("class_type").primaryKey(),
  dayOfWeek:   integer("day_of_week").notNull(),
  timeDisplay: text("time_display").notNull(),
  duration:    text("duration").notNull(),
  updatedAt:   timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

// A single, concrete, bookable occurrence of a class (e.g. "Twerk, Fri Sep 4, 6-7pm").
// Auto-generated from `schedules` going forward; admin can edit/cancel individual dates.
export const classSessions = pgTable("class_sessions", {
  id:           serial("id").primaryKey(),
  classType:    text("class_type").notNull(), // twerk | highheels
  date:         date("date").notNull(),
  startTime:    text("start_time").notNull(), // "18:00" 24h
  endTime:      text("end_time").notNull(),   // "19:00" 24h
  price:        integer("price").notNull(),   // USD dollars, matches existing bookings.price
  capacity:     integer("capacity").notNull(),
  booked:       integer("booked").default(0).notNull(), // atomic counter, only paid/held seats
  bookingOpen:  boolean("booking_open").default(true).notNull(),
  cancelled:    boolean("cancelled").default(false).notNull(),
  createdAt:    timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt:    timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}, (t) => [unique("class_sessions_slot_unique").on(t.classType, t.date, t.startTime)]);

// A Square payment attempt/result. One row per payment; a booking (or a linked group of
// bookings for a monthly pass) references the payment that confirmed it.
export const payments = pgTable("payments", {
  id:               serial("id").primaryKey(),
  provider:         text("provider").default("square").notNull(),
  idempotencyKey:   text("idempotency_key").notNull().unique(),
  squarePaymentId:  text("square_payment_id").unique(),
  squareOrderId:    text("square_order_id"),
  amountCents:      integer("amount_cents").notNull(),
  currency:         text("currency").default("USD").notNull(),
  status:           text("status").default("pending").notNull(), // pending | completed | refunding | failed | refunded
  // Anti-abuse signals (nullable: older rows predate them). Square's card fingerprint is the same
  // for the same physical card across payments, even if the buyer changes email/phone.
  cardFingerprint:  text("card_fingerprint"),
  buyerEmail:       text("buyer_email"), // lowercased
  buyerPhone:       text("buyer_phone"), // digits only
  clientIp:         text("client_ip"),
  promoCode:        text("promo_code"), // e.g. TOURIST20 — one use per person, see lib/promo.ts
  createdAt:        timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt:        timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

// Admin-set breaks (vacation, holidays): every session of the class (or all classes when
// classType is null) between startDate and endDate inclusive is cancelled and not bookable —
// including sessions that are only generated later (ensureUpcomingSessions checks this table).
export const closures = pgTable("closures", {
  id:        serial("id").primaryKey(),
  startDate: date("start_date").notNull(),
  endDate:   date("end_date").notNull(),
  classType: text("class_type"), // twerk | highheels | null = all classes
  note:      text("note"),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

// "Contact us / found a problem" — the general-purpose lead form, no longer used for booking.
export const contactMessages = pgTable("contact_messages", {
  id:        serial("id").primaryKey(),
  name:      text("name").notNull(),
  email:     text("email").notNull(),
  phone:     text("phone"),
  inquiryType: text("inquiry_type"), // question | problem | other
  message:   text("message").notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

/** Every email the site sends (admin → Emails): who, what, when, and whether Resend accepted it. */
export const emailLog = pgTable("email_log", {
  id:        serial("id").primaryKey(),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  to:        text("to").notNull(),
  subject:   text("subject").notNull(),
  status:    text("status").notNull(), // sent | failed
  error:     text("error"),
  resendId:  text("resend_id"),
  html:      text("html"),
});

/** People who clicked "unsubscribe" in a marketing email (challenge campaigns). Booking emails still go out. */
export const emailUnsubscribes = pgTable("email_unsubscribes", {
  email:     text("email").primaryKey(),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export type Schedule = InferSelectModel<typeof schedules>;

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  role: text("role").default("user").notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const bookings = pgTable("bookings", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  classType: text("class_type").notNull(), // twerk | highheels
  bookingType: text("booking_type").default("dropin").notNull(), // dropin | monthly
  date: date("date").notNull(),
  price: integer("price").notNull(),
  // pending (legacy, no payment) | pending_payment | paid | failed | cancelled | refunded
  // | refund_review (customer cancelled past the monthly auto-refund limit: seat released, admin decides)
  status: text("status").default("pending").notNull(),
  adminNotes: text("admin_notes"),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),

  // --- New payment-gated booking flow (nullable: legacy rows predate these) ---
  sessionId:        integer("session_id").references(() => classSessions.id),
  firstName:        text("first_name"),
  lastName:         text("last_name"),
  notes:            text("notes"), // customer-provided note at checkout
  paymentId:        integer("payment_id").references(() => payments.id),
  amountPaidCents:  integer("amount_paid_cents"),
  holdExpiresAt:    timestamp("hold_expires_at", { mode: "date" }), // seat hold TTL while pending_payment
  bookingGroupId:   text("booking_group_id"), // links the 4 sessions of one monthly-pass purchase
  managementToken:  text("management_token").unique(), // secure token for the "Manage Booking" email link
  attended:         boolean("attended"),
  reminderSentAt:   timestamp("reminder_sent_at", { mode: "date" }), // day-before reminder email sent
  followupSentAt:   timestamp("followup_sent_at", { mode: "date" }), // "thanks for your first class" email handled (sent or skipped)
  heardFrom:        text("heard_from"), // "How did you hear about us?" (optional, asked at checkout)
  source:           text("source"), // where the booking came from: ?from= on the link (e.g. "guide-how-to-twerk-for-beginners")
});

// Leads from visitors who like a class but can't make its current scheduled time.
export const classScheduleInterest = pgTable("class_schedule_interest", {
  id: serial("id").primaryKey(),
  classType: text("class_type").notNull(), // twerk | highheels
  name: text("name"),
  email: text("email"),
  phone: text("phone"),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const classSettings = pgTable("class_settings", {
  classType:     text("class_type").primaryKey(),
  photoPosition: text("photo_position").default("50% 50%").notNull(),
  photoUrl:      text("photo_url"),
  desc:          text("desc"),
  modalTexts:    text("modal_texts"), // JSON array
  dropinPrice:   integer("dropin_price"), // USD dollars; null = fall back to CLASS_STATIC default
  monthlyPrice:  integer("monthly_price"), // USD dollars; null = fall back to CLASS_STATIC default
  address:       text("address"), // hall address for this class; null = DEFAULT_CLASS_ADDRESS (lib/studio.ts)
  updatedAt:     timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

export type ClassSettings = InferSelectModel<typeof classSettings>;
export type User = InferSelectModel<typeof users>;
export type Booking = InferSelectModel<typeof bookings>;
export type ClassScheduleInterest = InferSelectModel<typeof classScheduleInterest>;
export type ClassSession = InferSelectModel<typeof classSessions>;
export type Payment = InferSelectModel<typeof payments>;
export type ContactMessage = InferSelectModel<typeof contactMessages>;
export type Closure = InferSelectModel<typeof closures>;
