<?php
defined('BASEPATH') OR exit('No direct script access allowed');

/**
 * Bookings Controller
 *
 * GET    /api/bookings        - List bookings (admin: all, guest: own)
 * GET    /api/bookings/{id}   - Get booking
 * POST   /api/bookings        - Create booking (authenticated)
 * PUT    /api/bookings/{id}   - Update booking status (admin)
 * DELETE /api/bookings/{id}   - Cancel/delete booking
 */
class Bookings extends Base_api
{
    public function __construct()
    {
        parent::__construct();
        $this->load->model('Booking_model');
        $this->load->model('Room_model');
    }

    // GET /api/bookings
    public function index(): void
    {
        $this->require_auth();

        $page     = max(1, (int) ($this->input->get('page') ?? 1));
        $per_page = min(100, max(1, (int) ($this->input->get('per_page') ?? 15)));

        $filters = [];

        // Customer-portal sessions, including an administrator booking as a guest,
        // can only see their own reservations. Admin management requires admin-portal login.
        $customerPortal = ($this->auth_user['portal'] ?? 'customer') === 'customer';
        if (!$customerPortal && $this->auth_user['role'] === 'admin') {
            $this->require_permission('bookings.view');
            if ($this->input->get('user_id')) $filters['user_id'] = (int) $this->input->get('user_id');
            if ($this->input->get('room_id')) $filters['room_id'] = (int) $this->input->get('room_id');
            if ($this->input->get('from')) $filters['from'] = $this->input->get('from');
            if ($this->input->get('to')) $filters['to'] = $this->input->get('to');
            if ($this->input->get('search')) $filters['search'] = $this->input->get('search');
        } else {
            $filters['user_id'] = $this->auth_user['id'];
        }

        if ($this->input->get('status')) $filters['status'] = $this->input->get('status');

        $bookings = $this->Booking_model->all($page, $per_page, $filters);
        $total    = $this->Booking_model->count($filters);

        $this->respond_success([
            'bookings'   => $bookings,
            'pagination' => [
                'page'      => $page,
                'per_page'  => $per_page,
                'total'     => $total,
                'last_page' => (int) ceil($total / $per_page),
            ],
        ]);
    }

    // GET /api/bookings/{id}
    public function show(int $id): void
    {
        $this->require_auth();

        $booking = $this->Booking_model->find($id);
        if (!$booking) {
            $this->respond_not_found('Booking not found');
        }

        // In the customer portal, every account is restricted to its own booking.
        if (($this->auth_user['portal'] ?? 'customer') === 'customer') {
            if ((int) $booking['user_id'] !== (int) $this->auth_user['id']) $this->respond_forbidden();
        } elseif ($this->auth_user['role'] === 'admin') {
            $this->require_permission('bookings.view');
        } elseif ((int) $booking['user_id'] !== (int) $this->auth_user['id']) {
            $this->respond_forbidden();
        }

        $this->respond_success($booking);
    }

    // POST /api/bookings
    public function create(): void
    {
        // Keep the legacy endpoint compatible, but never allow a reservation
        // to be created without passing through the payment checkout flow.
        $this->checkout();
    }

    // GET /api/cron/checkout-reminders — invoked by the Vercel daily cron.
    public function checkout_reminders(): void
    {
        $secret = getenv('CRON_SECRET') ?: '';
        $authorization = trim((string) ($this->input->get_request_header('Authorization', TRUE) ?: ($_SERVER['HTTP_AUTHORIZATION'] ?? '')));
        if ($secret === '' || !hash_equals('Bearer ' . $secret, $authorization)) {
            $this->respond_forbidden('Scheduled task authorization failed.');
        }

        $due = $this->db->query(
            "SELECT id FROM bookings
             WHERE status IN ('confirmed', 'checked_in')
               AND check_out = CURRENT_DATE
               AND checkout_reminder_sent_at IS NULL
             ORDER BY id ASC"
        )->result_array();

        $sent = 0;
        foreach ($due as $row) {
            $booking = $this->Booking_model->find((int) $row['id']);
            if ($this->_send_booking_email($booking, 'checkout_reminder')) {
                $this->db->where('id', (int) $row['id'])->update('bookings', [
                    'checkout_reminder_sent_at' => date('Y-m-d H:i:sP'),
                    'updated_at' => date('Y-m-d H:i:s'),
                ]);
                $sent++;
            }
        }
        $this->respond_success(['due' => count($due), 'emails_sent' => $sent], 'Checkout reminder task completed.');
    }

    // POST /api/bookings/checkout — demo payment first, then create a pending reservation.
    public function checkout(): void
    {
        $this->require_auth();
        $data = $this->get_json_body();
        $errors = $this->_validate_create($data);
        if ($errors) $this->respond_validation_error($errors);

        $paymentMode = (string) ($data['payment_mode'] ?? 'demo_success');
        if (!in_array($paymentMode, ['demo_success', 'demo_fail'], true)) {
            $this->respond_validation_error(['payment_mode' => 'Choose a supported demo payment result.']);
        }
        if ($paymentMode === 'demo_fail') {
            $this->respond_error('Demo payment declined. No booking was created and no money was collected.', 402);
        }

        $room = $this->Room_model->find((int) $data['room_id']);
        if (!$room || $room['status'] !== 'available') {
            $this->respond_error('This room is not available.', 409);
        }
        $guestCount = max(1, (int) ($data['guests'] ?? 1));
        if ($guestCount > (int) $room['capacity']) {
            $this->respond_validation_error(['guests' => 'Guest count exceeds this room capacity.']);
        }
        $nights = (int) round((strtotime($data['check_out']) - strtotime($data['check_in'])) / 86400);
        $paymentReference = 'DEMO-' . strtoupper(bin2hex(random_bytes(5)));

        // Serialize reservations for this physical room to prevent two simultaneous
        // checkout requests from allocating the same room for overlapping dates.
        $this->db->trans_begin();
        $lockedRoom = $this->db->query('SELECT id FROM rooms WHERE id = ? FOR UPDATE', [(int) $data['room_id']])->row_array();
        $room = $lockedRoom ? $this->Room_model->find((int) $data['room_id']) : null;
        if (!$room || !in_array($room['status'], ['available', 'active'], true)
            || !$this->Booking_model->is_room_available((int) $data['room_id'], $data['check_in'], $data['check_out'])) {
            $this->db->trans_rollback();
            $this->respond_error('This room is no longer available for the selected dates.', 409);
        }
        $total = $nights * (float) $room['price_per_night'];

        $bookingId = $this->Booking_model->create([
            'user_id' => (int) $this->auth_user['id'],
            'room_id' => (int) $data['room_id'],
            'check_in' => $data['check_in'],
            'check_out' => $data['check_out'],
            'nights' => $nights,
            'guests' => $guestCount,
            'total_price' => $total,
            'status' => 'pending',
            'special_requests' => $data['special_requests'] ?? '',
        ]);

        if ($bookingId < 1) {
            $this->db->trans_rollback();
            $this->respond_error('We could not create your reservation. Please try again.', 500);
        }

        $this->db->insert('payments', [
            'booking_id' => $bookingId,
            'amount' => $total,
            'method' => 'online',
            'status' => 'completed',
            'transaction_ref' => $paymentReference,
            'paid_at' => date('Y-m-d H:i:s'),
            'created_at' => date('Y-m-d H:i:s'),
        ]);

        if ($this->db->trans_status() === FALSE) {
            $this->db->trans_rollback();
            $this->respond_error('The demo payment could not be recorded. No booking was confirmed.', 500);
        }
        $this->db->trans_commit();

        $booking = $this->Booking_model->find($bookingId);
        $payment = [
            'amount' => number_format($total, 2, '.', ''),
            'currency' => 'USD',
            'method' => 'demo',
            'status' => 'completed',
            'transaction_ref' => $paymentReference,
            'is_demo' => true,
        ];
        $this->_send_booking_email($booking, 'receipt', $payment);
        $this->_notify_admin_new_booking($booking);

        $this->respond_created([
            'booking' => $booking,
            'payment' => $payment,
            'receipt' => ['reference' => $paymentReference, 'amount' => $payment['amount'], 'currency' => 'USD'],
        ], 'Demo payment successful. Your reservation is awaiting hotel approval.');
    }

    // PUT /api/bookings/{id}
    public function update(int $id): void
    {
        $this->require_auth();

        $booking = $this->Booking_model->find($id);
        if (!$booking) {
            $this->respond_not_found('Booking not found');
        }

        $customerPortal = ($this->auth_user['portal'] ?? 'customer') === 'customer';
        $customerAction = $customerPortal || $this->auth_user['role'] !== 'admin';
        if ($customerAction && (int) $booking['user_id'] !== (int) $this->auth_user['id']) $this->respond_forbidden();

        $data = $this->get_json_body();

        // A guest can extend an approved or active stay from their own dashboard.
        // The extra nights are checked against inventory and use the demo payment adapter.
        if ($customerAction && array_key_exists('check_out', $data)) {
            if (!in_array((string) $booking['status'], ['confirmed', 'checked_in'], true)) {
                $this->respond_error('Only confirmed or checked-in bookings can be extended.', 409);
            }
            $oldCheckout = (string) $booking['check_out'];
            $newCheckout = trim((string) $data['check_out']);
            if (!preg_match('/^\\d{4}-\\d{2}-\\d{2}$/', $newCheckout) || strtotime($newCheckout) === false || $newCheckout <= max($oldCheckout, date('Y-m-d'))) {
                $this->respond_validation_error(['check_out' => 'Choose a later valid check-out date.']);
            }
            $paymentMode = (string) ($data['payment_mode'] ?? 'demo_success');
            if (!in_array($paymentMode, ['demo_success', 'demo_fail'], true)) {
                $this->respond_validation_error(['payment_mode' => 'Choose a supported demo payment result.']);
            }
            if ($paymentMode === 'demo_fail') {
                $this->respond_error('Demo extension payment declined. Your existing booking was not changed.', 402);
            }

            $this->db->trans_begin();
            $this->db->query('SELECT id FROM rooms WHERE id = ? FOR UPDATE', [(int) $booking['room_id']])->row_array();
            $booking = $this->Booking_model->find($id);
            if (!$booking || !in_array((string) $booking['status'], ['confirmed', 'checked_in'], true)
                || $newCheckout <= (string) $booking['check_out']
                || !$this->Booking_model->is_room_available((int) $booking['room_id'], (string) $booking['check_out'], $newCheckout, $id)) {
                $this->db->trans_rollback();
                $this->respond_error('The room is no longer available for that extension. Your original booking was not changed.', 409);
            }
            $oldCheckout = (string) $booking['check_out'];
            $extraNights = (int) round((strtotime($newCheckout) - strtotime($oldCheckout)) / 86400);
            $nightlyRate = (float) ($booking['price_per_night'] ?? 0);
            $extraAmount = $extraNights * $nightlyRate;
            $newTotal = (float) $booking['total_price'] + $extraAmount;
            $paymentReference = 'DEMO-EXT-' . strtoupper(bin2hex(random_bytes(4)));

            $this->Booking_model->update($id, [
                'check_out' => $newCheckout,
                'nights' => (int) $booking['nights'] + $extraNights,
                'total_price' => $newTotal,
                'checkout_reminder_sent_at' => null,
            ]);
            $this->db->insert('payments', [
                'booking_id' => $id,
                'amount' => $extraAmount,
                'method' => 'online',
                'status' => 'completed',
                'transaction_ref' => $paymentReference,
                'paid_at' => date('Y-m-d H:i:s'),
                'created_at' => date('Y-m-d H:i:s'),
            ]);
            if ($this->db->trans_status() === FALSE) {
                $this->db->trans_rollback();
                $this->respond_error('We could not save the extension. Your original booking remains unchanged.', 500);
            }
            $this->db->trans_commit();
            $updatedBooking = $this->Booking_model->find($id);
            $payment = ['amount' => number_format($extraAmount, 2, '.', ''), 'currency' => 'USD', 'transaction_ref' => $paymentReference, 'is_demo' => true];
            $this->_send_booking_email($updatedBooking, 'extension', $payment);
            $this->_notify_admin_extension($updatedBooking, $oldCheckout);
            $this->respond_success(['booking' => $updatedBooking, 'payment' => $payment], 'Your stay has been extended. The extra payment was simulated successfully.');
        }

        if ($customerAction && ($booking['status'] ?? '') !== 'pending') {
            $this->respond_error('Only pending bookings can be cancelled. Confirmed stays can be extended instead.', 409);
        }

        $allowed_statuses = ['pending', 'confirmed', 'checked_in', 'checked_out', 'completed', 'cancelled'];
        if ($customerPortal || $this->auth_user['role'] !== 'admin') $allowed_statuses = ['cancelled'];

        $update = [];

        if (isset($data['status'])) {
            if (!in_array($data['status'], $allowed_statuses, true)) {
                $this->respond_error('Invalid or unauthorized status change');
            }
            $update['status'] = $data['status'];
        }

        if (!$customerPortal && $this->auth_user['role'] === 'admin') {
            $this->require_permission('bookings.manage');
            if (isset($data['special_requests'])) $update['special_requests'] = $data['special_requests'];
            if (isset($data['notes']))            $update['notes'] = $data['notes'];
        }

        if (empty($update)) {
            $this->respond_error('No valid fields provided');
        }

        $previousStatus = (string) ($booking['status'] ?? '');
        $this->Booking_model->update($id, $update);
        $updatedBooking = $this->Booking_model->find($id);
        if (isset($update['status']) && $update['status'] !== $previousStatus) {
            if ($update['status'] === 'confirmed') $this->_send_booking_email($updatedBooking, 'confirmed');
            if ($update['status'] === 'cancelled') $this->_send_booking_email($updatedBooking, $customerAction ? 'cancelled_by_guest' : 'declined');
            if ($update['status'] === 'checked_out') $this->_send_booking_email($updatedBooking, 'checked_out');
        }
        $this->respond_success($updatedBooking, 'Booking updated successfully');
    }

    // DELETE /api/bookings/{id}
    public function delete(int $id): void
    {
        $this->require_permission('bookings.manage');

        $booking = $this->Booking_model->find($id);
        if (!$booking) {
            $this->respond_not_found('Booking not found');
        }

        $this->Booking_model->delete($id);
        $this->respond_success(null, 'Booking deleted successfully');
    }

    // -----------------------------------------------------------------------
    // Internals
    // -----------------------------------------------------------------------

    private function _send_booking_email(?array $booking, string $event, array $payment = []): bool
    {
        if (!$booking || empty($booking['guest_email'])) return false;

        $name = htmlspecialchars((string) ($booking['guest_name'] ?? 'Guest'), ENT_QUOTES, 'UTF-8');
        $reference = htmlspecialchars((string) ($booking['booking_reference'] ?? ''), ENT_QUOTES, 'UTF-8');
        $room = htmlspecialchars((string) (($booking['room_type'] ?? 'Room') . ' · ' . ($booking['room_number'] ?? '')), ENT_QUOTES, 'UTF-8');
        $checkIn = htmlspecialchars((string) ($booking['check_in'] ?? ''), ENT_QUOTES, 'UTF-8');
        $checkOut = htmlspecialchars((string) ($booking['check_out'] ?? ''), ENT_QUOTES, 'UTF-8');
        $amount = htmlspecialchars((string) ($booking['total_price'] ?? '0.00'), ENT_QUOTES, 'UTF-8');

        $subjects = [
            'receipt' => 'Demo payment receipt · ' . $reference,
            'confirmed' => 'Your Grand Palais booking is confirmed · ' . $reference,
            'declined' => 'Update on your Grand Palais booking · ' . $reference,
            'cancelled_by_guest' => 'Your Grand Palais booking was cancelled · ' . $reference,
            'checked_out' => 'Thank you for staying at Grand Palais · ' . $reference,
            'extension' => 'Your stay has been extended · ' . $reference,
            'checkout_reminder' => 'Your Grand Palais check-out is today · ' . $reference,
        ];
        $headings = [
            'receipt' => 'Demo payment received',
            'confirmed' => 'Your booking is confirmed',
            'declined' => 'Your booking was not approved',
            'cancelled_by_guest' => 'Your booking has been cancelled',
            'checked_out' => 'Thank you for staying with us',
            'extension' => 'Your stay has been extended',
            'checkout_reminder' => 'Your check-out is today',
        ];
        $messages = [
            'receipt' => 'Your demo payment was recorded. This is a test transaction. No real money was collected. Your reservation is now awaiting hotel approval.',
            'confirmed' => 'Good news. The hotel has approved your reservation. We look forward to welcoming you.',
            'declined' => 'The hotel was unable to approve this reservation. Please contact the hotel if you need assistance.',
            'cancelled_by_guest' => 'Your reservation has been cancelled as requested. If you did not request this change, please contact the hotel.',
            'checked_out' => 'Your stay has been marked as checked out. We hope to welcome you again.',
            'extension' => 'Your requested extension was approved because the room is available. The additional nights have been added to your reservation.',
            'checkout_reminder' => 'This is a friendly reminder that your scheduled check-out date is today. Please contact reception if you need assistance or would like to request an extension.',
        ];

        $extra = '';
        if (in_array($event, ['receipt', 'extension'], true)) {
            $transaction = htmlspecialchars((string) ($payment['transaction_ref'] ?? ''), ENT_QUOTES, 'UTF-8');
            $paidAmount = htmlspecialchars((string) ($payment['amount'] ?? ''), ENT_QUOTES, 'UTF-8');
            $extra = '<p><strong>Demo transaction:</strong> ' . $transaction . '</p>'
                . '<p><strong>Amount recorded:</strong> $' . $paidAmount . '</p>'
                . '<p style="color:#9a3412"><strong>TEST ONLY:</strong> No real money was collected.</p>';
        }

        $html = '<div style="font-family:Arial,sans-serif;color:#172033;max-width:600px;margin:auto;padding:28px">'
            . '<h2>' . ($headings[$event] ?? 'Grand Palais booking update') . '</h2>'
            . '<p>Hello ' . $name . ',</p><p>' . ($messages[$event] ?? '') . '</p>'
            . '<hr><p><strong>Booking reference:</strong> ' . $reference . '</p>'
            . '<p><strong>Room:</strong> ' . $room . '</p>'
            . '<p><strong>Check-in:</strong> ' . $checkIn . '</p>'
            . '<p><strong>Check-out:</strong> ' . $checkOut . '</p>'
            . '<p><strong>Booking total:</strong> $' . $amount . '</p>'
            . $extra . '<p>Grand Palais Hotel</p></div>';

        return $this->_send_resend_email(
            (string) $booking['guest_email'],
            $subjects[$event] ?? 'Grand Palais booking update',
            $html
        );
    }

    private function _notify_admin_new_booking(?array $booking): void
    {
        if (!$booking) return;

        $setting = $this->db->select('setting_value')
            ->where('setting_key', 'admin_email_notifications')
            ->get('site_settings')->row_array();
        if ($setting && strtolower(trim((string) $setting['setting_value'])) !== 'true') return;

        $recipientSetting = $this->db->select('setting_value')
            ->where('setting_key', 'admin_notification_email')
            ->get('site_settings')->row_array();
        $recipient = trim((string) ($recipientSetting['setting_value'] ?? ''));

        if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
            $admin = $this->db->select('email')
                ->where('role', 'admin')
                ->where('status', 'active')
                ->order_by('id', 'ASC')
                ->get('users')->row_array();
            $recipient = (string) ($admin['email'] ?? '');
        }
        if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) return;

        $ref = htmlspecialchars((string) ($booking['booking_reference'] ?? ''), ENT_QUOTES, 'UTF-8');
        $guest = htmlspecialchars((string) ($booking['guest_name'] ?? 'Guest'), ENT_QUOTES, 'UTF-8');
        $room = htmlspecialchars((string) ($booking['room_type'] ?? 'Room'), ENT_QUOTES, 'UTF-8');
        $amount = htmlspecialchars((string) ($booking['total_price'] ?? '0.00'), ENT_QUOTES, 'UTF-8');
        $adminUrl = rtrim((string) (getenv('APP_URL') ?: 'https://grandpalais.vercel.app'), '/') . '/admin/login';
        $safeAdminUrl = htmlspecialchars($adminUrl, ENT_QUOTES, 'UTF-8');
        $html = '<div style="font-family:Arial,sans-serif;color:#172033"><h2>New booking received</h2>'
            . '<p>A guest has submitted a reservation and completed the demo payment.</p>'
            . '<p><strong>Reference:</strong> ' . $ref . '</p>'
            . '<p><strong>Guest:</strong> ' . $guest . '</p>'
            . '<p><strong>Room:</strong> ' . $room . '</p>'
            . '<p><strong>Amount:</strong> $' . $amount . '</p>'
            . '<p style="margin:24px 0"><a href="' . $safeAdminUrl . '" style="display:inline-block;background:#14243a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold">Open Admin Panel</a></p>'
            . '<p style="font-size:12px;color:#667085">You may need to sign in before viewing the reservation.</p></div>';
        $this->_send_resend_email($recipient, 'New booking awaiting approval · ' . $ref, $html);
    }

    private function _notify_admin_extension(?array $booking, string $previousCheckout): void
    {
        if (!$booking) return;

        $setting = $this->db->select('setting_value')
            ->where('setting_key', 'admin_email_notifications')
            ->get('site_settings')->row_array();
        if ($setting && strtolower(trim((string) $setting['setting_value'])) !== 'true') return;

        $recipientSetting = $this->db->select('setting_value')
            ->where('setting_key', 'admin_notification_email')
            ->get('site_settings')->row_array();
        $recipient = trim((string) ($recipientSetting['setting_value'] ?? ''));

        if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
            $admin = $this->db->select('email')
                ->where('role', 'admin')
                ->where('status', 'active')
                ->order_by('id', 'ASC')
                ->get('users')->row_array();
            $recipient = (string) ($admin['email'] ?? '');
        }
        if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) return;

        $ref = htmlspecialchars((string) ($booking['booking_reference'] ?? ''), ENT_QUOTES, 'UTF-8');
        $oldDate = htmlspecialchars($previousCheckout, ENT_QUOTES, 'UTF-8');
        $newDate = htmlspecialchars((string) ($booking['check_out'] ?? ''), ENT_QUOTES, 'UTF-8');
        $amount = htmlspecialchars((string) ($booking['total_price'] ?? '0.00'), ENT_QUOTES, 'UTF-8');
        $html = '<div style="font-family:Arial,sans-serif;color:#172033"><h2>Guest stay extension</h2>'
            . '<p>Booking ' . $ref . ' was extended by the guest.</p>'
            . '<p>Previous check-out: ' . $oldDate . '</p>'
            . '<p>New check-out: ' . $newDate . '</p>'
            . '<p>Updated total: $' . $amount . '</p></div>';

        $this->_send_resend_email($recipient, 'Guest extended their stay · ' . $ref, $html);
    }

    private function _send_resend_email(string $to, string $subject, string $html): bool
    {
        $apiKey = getenv('RESEND_API_KEY') ?: '';
        if ($apiKey === '' || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            log_message('warning', 'Grand Palais email skipped: RESEND_API_KEY or recipient is missing.');
            return false;
        }

        $payload = [
            'from' => getenv('RESEND_FROM_EMAIL') ?: 'Grand Palais <noreply@elvlab.info>',
            'to' => [$to],
            'subject' => $subject,
            'html' => $html,
            'reply_to' => getenv('RESEND_REPLY_TO') ?: 'admin@elvlab.info',
        ];
        $context = stream_context_create(['http' => [
            'method' => 'POST',
            'header' => "Authorization: Bearer " . $apiKey . "\r\nContent-Type: application/json\r\n",
            'content' => json_encode($payload),
            'timeout' => 12,
            'ignore_errors' => true,
        ]]);

        $response = @file_get_contents('https://api.resend.com/emails', false, $context);
        if ($response === false) {
            log_message('error', 'Grand Palais email delivery request failed.');
            return false;
        }

        $status = 0;
        foreach (($http_response_header ?? []) as $header) {
            if (preg_match('/^HTTP\/\S+\s+(\d+)/', $header, $match)) $status = (int) $match[1];
        }
        if ($status < 200 || $status >= 300) {
            log_message('error', 'Grand Palais email provider returned HTTP ' . $status . '.');
            return false;
        }
        return true;
    }

    private function _validate_create(array $data): array
    {
        $errors = [];

        if (empty($data['room_id']) || !is_numeric($data['room_id']) || (int) $data['room_id'] < 1) {
            $errors['room_id'] = 'Room ID is required';
        }

        if (empty($data['check_in'])) {
            $errors['check_in'] = 'Check-in date is required';
        } elseif (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $data['check_in']) || strtotime($data['check_in']) === false) {
            $errors['check_in'] = 'Enter a valid check-in date';
        } elseif (strtotime($data['check_in']) < strtotime('today')) {
            $errors['check_in'] = 'Check-in date cannot be in the past';
        }

        if (empty($data['check_out'])) {
            $errors['check_out'] = 'Check-out date is required';
        } elseif (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $data['check_out']) || strtotime($data['check_out']) === false) {
            $errors['check_out'] = 'Enter a valid check-out date';
        }

        if (!empty($data['check_in']) && !empty($data['check_out']) && strtotime($data['check_in']) >= strtotime($data['check_out'])) {
            $errors['check_out'] = 'Check-out must be after check-in';
        }

        if (isset($data['guests']) && (!is_numeric($data['guests']) || (int) $data['guests'] < 1)) {
            $errors['guests'] = 'At least one guest is required';
        }

        return $errors;
    }
}
 . $amount . '</p>'
            . '<p style="margin:24px 0"><a href="' . $safeAdminUrl . '" style="display:inline-block;background:#14243a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold">Open Admin Panel</a></p>'
            . '<p style="font-size:12px;color:#667085">You may need to sign in before viewing the reservation.</p></div>';

        $this->_send_resend_email($recipient, 'New booking awaiting approval · ' . $ref, $html);
    }

    private function _notify_admin_extension(?array $booking, string $previousCheckout): void
    {
        if (!$booking) return;

        $setting = $this->db->select('setting_value')
            ->where('setting_key', 'admin_email_notifications')
            ->get('site_settings')->row_array();
        if ($setting && strtolower(trim((string) $setting['setting_value'])) !== 'true') return;

        $recipientSetting = $this->db->select('setting_value')
            ->where('setting_key', 'admin_notification_email')
            ->get('site_settings')->row_array();
        $recipient = trim((string) ($recipientSetting['setting_value'] ?? ''));

        if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
            $admin = $this->db->select('email')
                ->where('role', 'admin')
                ->where('status', 'active')
                ->order_by('id', 'ASC')
                ->get('users')->row_array();
            $recipient = (string) ($admin['email'] ?? '');
        }
        if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) return;

        $ref = htmlspecialchars((string) ($booking['booking_reference'] ?? ''), ENT_QUOTES, 'UTF-8');
        $oldDate = htmlspecialchars($previousCheckout, ENT_QUOTES, 'UTF-8');
        $newDate = htmlspecialchars((string) ($booking['check_out'] ?? ''), ENT_QUOTES, 'UTF-8');
        $amount = htmlspecialchars((string) ($booking['total_price'] ?? '0.00'), ENT_QUOTES, 'UTF-8');
        $html = '<div style="font-family:Arial,sans-serif;color:#172033"><h2>Guest stay extension</h2>'
            . '<p>Booking ' . $ref . ' was extended by the guest.</p>'
            . '<p>Previous check-out: ' . $oldDate . '</p>'
            . '<p>New check-out: ' . $newDate . '</p>'
            . '<p>Updated total: $' . $amount . '</p></div>';

        $this->_send_resend_email($recipient, 'Guest extended their stay · ' . $ref, $html);
    }

    private function _send_resend_email(string $to, string $subject, string $html): bool
    {
        $apiKey = getenv('RESEND_API_KEY') ?: '';
        if ($apiKey === '' || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            log_message('warning', 'Grand Palais email skipped: RESEND_API_KEY or recipient is missing.');
            return false;
        }

        $payload = [
            'from' => getenv('RESEND_FROM_EMAIL') ?: 'Grand Palais <noreply@elvlab.info>',
            'to' => [$to],
            'subject' => $subject,
            'html' => $html,
            'reply_to' => getenv('RESEND_REPLY_TO') ?: 'admin@elvlab.info',
        ];
        $context = stream_context_create(['http' => [
            'method' => 'POST',
            'header' => "Authorization: Bearer " . $apiKey . "\r\nContent-Type: application/json\r\n",
            'content' => json_encode($payload),
            'timeout' => 12,
            'ignore_errors' => true,
        ]]);

        $response = @file_get_contents('https://api.resend.com/emails', false, $context);
        if ($response === false) {
            log_message('error', 'Grand Palais email delivery request failed.');
            return false;
        }

        $status = 0;
        foreach (($http_response_header ?? []) as $header) {
            if (preg_match('/^HTTP\/\S+\s+(\d+)/', $header, $match)) $status = (int) $match[1];
        }
        if ($status < 200 || $status >= 300) {
            log_message('error', 'Grand Palais email provider returned HTTP ' . $status . '.');
            return false;
        }
        return true;
    }

    private function _validate_create(array $data): array
    {
        $errors = [];

        if (empty($data['room_id']) || !is_numeric($data['room_id']) || (int) $data['room_id'] < 1) {
            $errors['room_id'] = 'Room ID is required';
        }

        if (empty($data['check_in'])) {
            $errors['check_in'] = 'Check-in date is required';
        } elseif (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $data['check_in']) || strtotime($data['check_in']) === false) {
            $errors['check_in'] = 'Enter a valid check-in date';
        } elseif (strtotime($data['check_in']) < strtotime('today')) {
            $errors['check_in'] = 'Check-in date cannot be in the past';
        }

        if (empty($data['check_out'])) {
            $errors['check_out'] = 'Check-out date is required';
        } elseif (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $data['check_out']) || strtotime($data['check_out']) === false) {
            $errors['check_out'] = 'Enter a valid check-out date';
        }

        if (!empty($data['check_in']) && !empty($data['check_out']) && strtotime($data['check_in']) >= strtotime($data['check_out'])) {
            $errors['check_out'] = 'Check-out must be after check-in';
        }

        if (isset($data['guests']) && (!is_numeric($data['guests']) || (int) $data['guests'] < 1)) {
            $errors['guests'] = 'At least one guest is required';
        }

        return $errors;
    }
}
