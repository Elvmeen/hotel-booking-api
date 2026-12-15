<?php
defined('BASEPATH') OR exit('No direct script access allowed');

/**
 * Auth Controller
 *
 * Handles registration, login, logout, and token validation.
 */
class Auth extends Base_api
{
    public function __construct()
    {
        parent::__construct();
        $this->load->model('User_model');
    }

    // POST /api/auth/register
    public function register(): void
    {
        $data = $this->get_json_body();

        $errors = $this->_validate_register($data);
        if ($errors) {
            $this->respond_validation_error($errors);
        }

        if ($this->User_model->email_exists($data['email'])) {
            $this->respond_error('Email address is already registered', 409);
        }

        $id = $this->User_model->create([
            'name'     => trim($data['name']),
            'email'    => strtolower(trim($data['email'])),
            'password' => $data['password'],
            'phone'    => !empty($data['phone']) ? substr(trim((string) $data['phone']), 0, 30) : null,
            'role'     => 'customer',
            'status'   => 'active',
        ]);

        $user  = $this->User_model->find($id);
        $token = $this->_issue_token($user, 'customer');

        $this->respond_created([
            'token' => $token,
            'user'  => $user,
        ], 'Account created successfully');
    }

    // POST /api/auth/login
    public function login(): void
    {
        $data = $this->get_json_body();

        if (empty($data['email']) || empty($data['password'])) {
            $this->respond_validation_error([
                'email'    => empty($data['email'])    ? 'Email is required'    : null,
                'password' => empty($data['password']) ? 'Password is required' : null,
            ]);
        }

        $portal = (($data['portal'] ?? 'customer') === 'admin') ? 'admin' : 'customer';
        $user = $this->User_model->find_by_email(strtolower(trim($data['email'])));

        if (!$user || !$this->User_model->verify_password($data['password'], $user['password'])) {
            $this->respond_error('Invalid email or password', 401);
        }

        if ($user['status'] !== 'active') {
            $this->respond_error('Your account has been suspended', 403);
        }

        if ($portal === 'admin' && ($user['role'] ?? '') !== 'admin') {
            $this->respond_forbidden('This sign-in page is for hotel administrators only.');
        }

        // Remove password from response and include the selected portal in the session.
        unset($user['password']);
        $user['portal'] = $portal;
        if ($portal === 'customer') unset($user['admin_permissions']);

        $this->respond_success([
            'token' => $this->_issue_token($user, $portal),
            'user'  => $user,
        ], 'Login successful');
    }


    /**
     * POST /api/auth/customer-session
     * Downgrade an authenticated administrator session for customer booking.
     */
    public function customer_session(): void
    {
        $this->require_admin();
        $user = $this->auth_user;
        unset($user['admin_permissions'], $user['password']);
        $user['portal'] = 'customer';

        $this->respond_success([
            'token' => $this->_issue_token($user, 'customer'),
            'user'  => $user,
        ], 'Customer session started');
    }

    // POST /api/auth/forgot-password
    // Always return the same response so callers cannot discover registered emails.
    public function forgot_password(): void { $this->_forgot_password(false); }

    // POST /api/auth/admin-forgot-password
    public function admin_forgot_password(): void { $this->_forgot_password(true); }

    private function _forgot_password(bool $adminOnly): void
    {
        $data = $this->get_json_body();
        $email = strtolower(trim((string) ($data['email'] ?? '')));

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->respond_validation_error(['email' => 'Enter a valid email address.']);
        }

        $genericMessage = 'If an active account uses that email, a password reset link will be sent shortly.';
        $user = $this->User_model->find_by_email($email);

        if (!$user || ($adminOnly && ($user['role'] ?? '') !== 'admin') || (!$adminOnly && ($user['role'] ?? '') === 'admin')) {
            $this->respond_success(null, $genericMessage);
        }

        $isActive = array_key_exists('is_active', $user)
            ? (bool) $user['is_active']
            : (($user['status'] ?? 'active') === 'active');

        if (!$isActive || (($user['status'] ?? 'active') !== 'active')) {
            $this->respond_success(null, $genericMessage);
        }

        // Limit recovery requests to three per account in a rolling 15-minute window.
        $recent = $this->db->query(
            "SELECT COUNT(*) AS total FROM password_reset_tokens
             WHERE user_id = ? AND created_at > NOW() - INTERVAL '15 minutes'",
            [(int) $user['id']]
        )->row_array();

        if ((int) ($recent['total'] ?? 0) >= 3) {
            $this->respond_success(null, $genericMessage);
        }

        $token = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $token);

        $this->db->trans_begin();
        $this->db->query(
            "UPDATE password_reset_tokens SET used_at = NOW()
             WHERE user_id = ? AND used_at IS NULL",
            [(int) $user['id']]
        );
        $this->db->insert('password_reset_tokens', [
            'user_id' => (int) $user['id'],
            'token_hash' => $tokenHash,
            'expires_at' => date('Y-m-d H:i:sP', time() + 1800),
            'created_at' => date('Y-m-d H:i:sP'),
        ]);

        if ($this->db->trans_status() === FALSE) {
            $this->db->trans_rollback();
            log_message('error', 'Password recovery token could not be stored.');
            $this->respond_success(null, $genericMessage);
        }
        $this->db->trans_commit();

        if (!$this->_send_password_reset_email($user, $token)) {
            // Invalidate the token if delivery failed. Never log the token or reset URL.
            $this->db->where('token_hash', $tokenHash)
                ->update('password_reset_tokens', ['used_at' => date('Y-m-d H:i:sP')]);
            log_message('error', 'Password recovery email delivery failed.');
        }

        $this->respond_success(null, $genericMessage);
    }

    // POST /api/auth/reset-password
    public function reset_password(): void { $this->_reset_password(false); }

    // POST /api/auth/admin-reset-password
    public function admin_reset_password(): void { $this->_reset_password(true); }

    private function _reset_password(bool $adminOnly): void
    {
        $data = $this->get_json_body();
        $token = trim((string) ($data['token'] ?? ''));
        $password = (string) ($data['password'] ?? '');

        if (strlen($token) !== 64 || !ctype_xdigit($token)) {
            $this->respond_error('This password reset link is invalid or has expired.', 400);
        }

        if (strlen($password) < 10 || strlen($password) > 72) {
            $this->respond_validation_error([
                'password' => 'Use a password between 10 and 72 characters.',
            ]);
        }

        $tokenHash = hash('sha256', $token);

        // Atomically claim the token so simultaneous requests cannot reuse it.
        $this->db->trans_begin();
        $roleCondition = $adminOnly
            ? " AND user_id IN (SELECT id FROM users WHERE role = 'admin')"
            : " AND user_id IN (SELECT id FROM users WHERE role <> 'admin')";
        $record = $this->db->query(
            "UPDATE password_reset_tokens
             SET used_at = NOW()
             WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()" . $roleCondition . "
             RETURNING id, user_id",
            [$tokenHash]
        )->row_array();

        if (!$record) {
            $this->db->trans_rollback();
            $this->respond_error('This password reset link is invalid or has expired. Request a new one.', 400);
        }

        $updated = $this->User_model->update((int) $record['user_id'], ['password' => $password]);

        if ($updated) {
            $this->db->where('id', (int) $record['id'])
                ->update('password_reset_tokens', ['used_at' => date('Y-m-d H:i:sP')]);
            $this->db->query(
                "UPDATE password_reset_tokens SET used_at = NOW()
                 WHERE user_id = ? AND used_at IS NULL",
                [(int) $record['user_id']]
            );
        }

        if (!$updated || $this->db->trans_status() === FALSE) {
            $this->db->trans_rollback();
            $this->respond_error('We could not update your password. Please request a new link.', 500);
        }

        $this->db->trans_commit();
        $this->respond_success(null, 'Your password has been updated. You can now sign in.');
    }

    private function _send_password_reset_email(array $user, string $token): bool
    {
        $apiKey = getenv('RESEND_API_KEY') ?: '';
        if ($apiKey === '') {
            return false;
        }

        $baseUrl = rtrim($this->config->item('base_url') ?: 'https://grandpalais.vercel.app', '/');
        $resetPath = (($user['role'] ?? '') === 'admin') ? '/admin/reset-password' : '/reset-password';
        $resetUrl = $baseUrl . $resetPath . '#token=' . rawurlencode($token);
        $safeName = htmlspecialchars((string) ($user['name'] ?? 'Guest'), ENT_QUOTES, 'UTF-8');
        $safeUrl = htmlspecialchars($resetUrl, ENT_QUOTES, 'UTF-8');
        $from = getenv('RESEND_FROM_EMAIL') ?: 'Grand Palais <noreply@elvlab.info>';
        $replyTo = getenv('RESEND_REPLY_TO') ?: 'admin@elvlab.info';

        $html = '<!doctype html><html><body style="margin:0;background:#f5f6f8;padding:32px;font-family:Arial,sans-serif;color:#172033">'
            . '<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e7e9ee;border-radius:12px;padding:32px">'
            . '<p style="font-size:12px;letter-spacing:2px;color:#8a6d3b;font-weight:bold">GRAND PALAIS</p>'
            . '<h1 style="font-size:24px;margin:20px 0 12px">Reset your password</h1>'
            . '<p>Hello ' . $safeName . ',</p>'
            . '<p>We received a request to reset the password for your Grand Palais account. Use the button below to choose a new password. This link expires in 30 minutes.</p>'
            . '<p style="margin:28px 0"><a href="' . $safeUrl . '" style="display:inline-block;background:#172b4d;color:#fff;text-decoration:none;padding:14px 22px;border-radius:7px;font-weight:bold">Reset password</a></p>'
            . '<p style="font-size:13px;color:#667085">If you did not request this change, you can ignore this email. Your password will not change.</p>'
            . '<p style="font-size:12px;color:#98a2b3;word-break:break-all">If the button does not work, copy this link: ' . $safeUrl . '</p>'
            . '</div></body></html>';

        $payload = json_encode([
            'from' => $from,
            'to' => [(string) $user['email']],
            'reply_to' => $replyTo,
            'subject' => 'Reset your Grand Palais password',
            'html' => $html,
            'text' => "Hello " . (string) ($user['name'] ?? 'Guest') . ",\n\nUse this link to reset your Grand Palais password (expires in 30 minutes):\n" . $resetUrl . "\n\nIf you did not request this, ignore this email.",
        ]);

        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Authorization: Bearer " . $apiKey . "\r\n"
                    . "Content-Type: application/json\r\n"
                    . "User-Agent: GrandPalais/1.0\r\n"
                    . "Idempotency-Key: grand-palais-password-reset-" . hash('sha256', $token) . "\r\n",
                'content' => $payload,
                'timeout' => 15,
                'ignore_errors' => true,
            ],
        ]);

        $response = @file_get_contents('https://api.resend.com/emails', false, $context);
        $status = 0;
        foreach (($http_response_header ?? []) as $header) {
            if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $header, $matches)) {
                $status = (int) $matches[1];
                break;
            }
        }

        return $response !== false && $status >= 200 && $status < 300;
    }

    // POST /api/auth/logout
    public function logout(): void
    {
        // JWT is stateless; the client discards the token.
        $this->respond_success(null, 'Logged out successfully');
    }

    // GET /api/auth/me
    public function me(): void
    {
        $this->require_auth();
        $this->respond_success($this->auth_user);
    }

    // PUT /api/auth/profile
    public function update_profile(): void
    {
        $this->require_auth();
        $data = $this->get_json_body();
        $userId = (int)($this->auth_user['id'] ?? 0);
        if ($userId < 1) $this->respond_unauthorized('Please sign in again.');

        $name = trim((string)($data['name'] ?? $this->auth_user['name'] ?? ''));
        $email = strtolower(trim((string)($data['email'] ?? $this->auth_user['email'] ?? '')));
        $phone = trim((string)($data['phone'] ?? $this->auth_user['phone'] ?? ''));
        $errors = [];
        if ($name === '' || strlen($name) > 100) $errors['name'] = 'Enter a name of 1 to 100 characters.';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) $errors['email'] = 'Enter a valid email address.';
        if (strlen($phone) > 30) $errors['phone'] = 'Phone number must not exceed 30 characters.';
        if ($errors) $this->respond_validation_error($errors);
        if ($this->User_model->email_exists($email, $userId)) $this->respond_error('That email address is already used by another account.', 409);

        $this->User_model->update($userId, ['name' => $name, 'email' => $email, 'phone' => ($phone !== '' ? $phone : null)]);
        $updated = $this->User_model->find($userId);
        if (!$updated) $this->respond_error('Your profile could not be loaded after saving.', 500);
        $updated['portal'] = $this->auth_user['portal'] ?? 'customer';
        $this->respond_success($updated, 'Your profile has been updated.');
    }

    // -----------------------------------------------------------------------
    // Internals
    // -----------------------------------------------------------------------

    private function _issue_token(array $user, string $portal = 'customer'): string
    {
        $secret = $this->config->item('jwt_secret_key');
        $expire = $this->config->item('jwt_expire');

        return jwt_encode([
            'sub'    => $user['id'],
            'role'   => $user['role'],
            'name'   => $user['name'],
            'portal' => $portal === 'admin' ? 'admin' : 'customer',
        ], $secret, $expire);
    }

    private function _validate_register(array $data): array
    {
        $errors = [];

        if (empty($data['name'])) {
            $errors['name'] = 'Name is required';
        } elseif (strlen($data['name']) > 100) {
            $errors['name'] = 'Name must not exceed 100 characters';
        }

        if (empty($data['email'])) {
            $errors['email'] = 'Email is required';
        } elseif (!filter_var($data['email'], FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'Email must be a valid email address';
        }

        if (empty($data['password'])) {
            $errors['password'] = 'Password is required';
        } elseif (strlen($data['password']) < 8) {
            $errors['password'] = 'Password must be at least 8 characters';
        }

        if (isset($data['phone']) && strlen(trim((string) $data['phone'])) > 30) {
            $errors['phone'] = 'Phone number must not exceed 30 characters';
        }

        return $errors;
    }
}
