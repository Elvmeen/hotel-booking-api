-- Booking lifecycle support for Supabase PostgreSQL.
-- Safe to run more than once.
ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS checkout_reminder_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_bookings_checkout_reminders
    ON public.bookings (check_out, status)
    WHERE checkout_reminder_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_payments_booking_latest
    ON public.payments (booking_id, id DESC);
