<?php
defined('BASEPATH') OR exit('No direct script access allowed');

/**
 * Users Controller (Admin)
 *
 * GET    /api/users        - List users (admin)
 * GET    /api/users/{id}   - Get user (admin or self)
 * PUT    /api/users/{id}   - Update user (admin or self)
 * DELETE /api/users/{id}   - Delete user (admin)
 */
class Users extends Base_api
{
    public function __construct()
    {
        parent::__construct();
        $this->load->model('User_model');
    }

    // GET /api/users
    public function index(): void
    {
        $this->require_permission('users.view');

        $page     = max(1, (int) ($this->input->get('page') ?? 1));
        $per_page = min(100, max(1, (int) ($this->input->get('per_page') ?? 15)));
        $search   = $this->input->get('search') ?? '';

        $users = $this->User_model->all($page, $per_page, $search);
        $total = $this->User_model->count($search);

        $this->respond_success([
            'users'      => $users,
            'pagination' => [
                'page'      => $page,
                'per_page'  => $per_page,
                'total'     => $total,
                'last_page' => (int) ceil($total / $per_page),
            ],
        ]);
    }

    // POST /api/users - create an administrator with scoped permissions
    public function create(): void
    {
        $this->require_permission('users.manage');
        $data = $this->get_json_body();
        $errors = [];
        $name = trim((string) ($data['name'] ?? ''));
        $email = strtolower(trim((string) ($data['email'] ?? '')));
        $password = (string) ($data['password'] ?? '');
        if ($name === '' || strlen($name) > 100) $errors['name'] = 'Enter a name of 1 to 100 characters.';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) $errors['email'] = 'Enter a valid email address.';
        elseif ($this->User_model->email_exists($email)) $errors['email'] = 'An account already uses this email address.';
        if (strlen($password) < 12 || strlen($password) > 72) $errors['password'] = 'Use a password between 12 and 72 characters.';
        $permissions = $data['admin_permissions'] ?? [];
        $allowed = ['bookings.view', 'bookings.manage', 'rooms.manage', 'users.view', 'users.manage', 'site.manage'];
        if (!is_array($permissions)) $errors['admin_permissions'] = 'Select valid administrator permissions.';
        else {
            $clean = [];
            foreach ($allowed as $key) {
                if (!empty($permissions[$key])) $clean[$key] = true;
            }
            $permissions = $clean;
            if (!$permissions) $errors['admin_permissions'] = 'Select at least one permission.';
            elseif (!$this->actor_can_grant_permissions($permissions)) $this->respond_forbidden('You cannot grant permissions that your own account does not have.');
        }
        if ($errors) $this->respond_validation_error($errors);

        $id = $this->User_model->create([
            'name' => $name,
            'email' => $email,
            'password' => $password,
            'role' => 'admin',
            'status' => 'active',
            'admin_permissions' => json_encode($permissions),
        ]);
        if ($id < 1) $this->respond_error('Administrator account could not be created.', 500);
        $this->respond_created($this->User_model->find($id), 'Administrator account created.');
    }

    // GET /api/users/{id}
    public function show(int $id): void
    {
        $this->require_auth();

        // Administrators need user-view permission to inspect other accounts.
        if ($this->auth_user['role'] === 'admin') {
            if ((int) $this->auth_user['id'] !== $id) $this->require_permission('users.view');
        } elseif ((int) $this->auth_user['id'] !== $id) {
            $this->respond_forbidden();
        }

        $user = $this->User_model->find($id);
        if (!$user) {
            $this->respond_not_found('User not found');
        }

        $this->respond_success($user);
    }

    // PUT /api/users/{id}
    public function update(int $id): void
    {
        $this->require_auth();

        // Guests can only update their own profile
        if ($this->auth_user['role'] !== 'admin' && (int) $this->auth_user['id'] !== $id) {
            $this->respond_forbidden();
        }

        $user = $this->User_model->find($id);
        if (!$user) {
            $this->respond_not_found('User not found');
        }

        $data   = $this->get_json_body();
        $errors = [];
        $update = [];

        if (isset($data['name'])) {
            if (empty($data['name'])) {
                $errors['name'] = 'Name cannot be empty';
            } else {
                $update['name'] = trim($data['name']);
            }
        }

        if (isset($data['email'])) {
            if (!filter_var($data['email'], FILTER_VALIDATE_EMAIL)) {
                $errors['email'] = 'Invalid email address';
            } elseif ($this->User_model->email_exists($data['email'], $id)) {
                $errors['email'] = 'Email is already taken';
            } else {
                $update['email'] = strtolower(trim($data['email']));
            }
        }

        if (isset($data['phone'])) {
            $update['phone'] = trim($data['phone']);
        }

        if (isset($data['password'])) {
            if (strlen($data['password']) < 8) {
                $errors['password'] = 'Password must be at least 8 characters';
            } else {
                $update['password'] = $data['password'];
            }
        }

        // Privileged account changes require the user-management permission.
        $hasAdminChanges = isset($data['role']) || isset($data['status']) || isset($data['admin_permissions']);
        if ($hasAdminChanges) {
            $this->require_permission('users.manage');
            if ($id === (int) $this->auth_user['id']) $this->respond_error('You cannot change your own administrator role, permissions, or status.', 403);
            if (($user['role'] ?? '') === 'admin' && !$this->actor_can_manage_admin($user)) {
                $this->respond_forbidden('You cannot change an administrator with permissions beyond your own.');
            }
            if (isset($data['role'])) {
                if (!in_array($data['role'], ['admin', 'customer'], true)) $errors['role'] = 'Invalid account role.';
                else {
                    $update['role'] = $data['role'];
                    if ($data['role'] === 'customer') $update['admin_permissions'] = '{}';
                }
            }
            if (isset($data['status'])) {
                if (!in_array($data['status'], ['active', 'suspended'], true)) $errors['status'] = 'Invalid account status.';
                else $update['status'] = $data['status'];
            }
            if (isset($data['admin_permissions'])) {
                if (($data['role'] ?? $user['role']) !== 'admin') $errors['admin_permissions'] = 'Permissions can only be assigned to administrator accounts.';
                elseif (!is_array($data['admin_permissions'])) $errors['admin_permissions'] = 'Invalid permissions.';
                else {
                    $allowed = ['bookings.view', 'bookings.manage', 'rooms.manage', 'users.view', 'users.manage', 'site.manage'];
                    $clean = [];
                    foreach ($allowed as $key) if (!empty($data['admin_permissions'][$key])) $clean[$key] = true;
                    if (!$clean) $errors['admin_permissions'] = 'Select at least one permission.';
                    elseif (!$this->actor_can_grant_permissions($clean)) $this->respond_forbidden('You cannot grant permissions that your own account does not have.');
                    else $update['admin_permissions'] = json_encode($clean);
                }
            }
        }

        if ($errors) {
            $this->respond_validation_error($errors);
        }

        if (empty($update)) {
            $this->respond_error('No valid fields provided');
        }

        $this->User_model->update($id, $update);
        $this->respond_success($this->User_model->find($id), 'User updated successfully');
    }

    // DELETE /api/users/{id}
    public function delete(int $id): void
    {
        $this->require_permission('users.manage');

        if ($id === (int) $this->auth_user['id']) {
            $this->respond_error('You cannot delete your own account');
        }

        $user = $this->User_model->find($id);
        if (!$user) {
            $this->respond_not_found('User not found');
        }
        if (($user['role'] ?? '') === 'admin' && !$this->actor_can_manage_admin($user)) {
            $this->respond_forbidden('You cannot delete an administrator with permissions beyond your own.');
        }

        $this->User_model->delete($id);
        $this->respond_success(null, 'User deleted successfully');
    }
}
