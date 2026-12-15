<?php
defined('BASEPATH') OR exit('No direct script access allowed');
class Site_settings extends Base_api
{
    public function index(): void
    {
        $rows = $this->db->select('setting_key, setting_value')->from('site_settings')->get()->result_array();
        $settings = [];
        foreach ($rows as $row) {
            if (in_array($row['setting_key'], ['admin_email_notifications', 'admin_notification_email'], true)) continue;
            $settings[$row['setting_key']] = $row['setting_value'];
        }
        $this->respond_success(['settings' => $settings]);
    }
    public function admin_index(): void
    {
        $this->require_permission('site.manage');
        $rows = $this->db->select('setting_key, setting_value')->from('site_settings')->get()->result_array();
        $settings = [];
        foreach ($rows as $row) $settings[$row['setting_key']] = $row['setting_value'];
        $this->respond_success(['settings' => $settings]);
    }
    public function update(): void
    {
        $this->require_permission('site.manage');
        $data = $this->get_json_body();
        $allowed = ['home_hero_image', 'home_hero_images', 'admin_email_notifications', 'admin_notification_email', 'availability_mode', 'public_contact_email', 'public_contact_phone', 'public_contact_address', 'public_contact_latitude', 'public_contact_longitude'];
        $updated = [];
        foreach ($allowed as $key) {
            if (!array_key_exists($key, $data)) continue;
            $value = trim((string) $data[$key]);
            if ($key === 'home_hero_image') {
                if ($value !== '' && (!filter_var($value, FILTER_VALIDATE_URL) || !preg_match('/^https:\/\//i', $value))) $this->respond_validation_error([$key => 'Use a valid HTTPS image URL.']);
            } elseif ($key === 'home_hero_images') {
                $images = json_decode($value, true);
                if (!is_array($images) || count($images) > 5) $this->respond_validation_error([$key => 'Provide a JSON array containing up to five image URLs.']);
                foreach ($images as $image) if (!is_string($image) || !filter_var($image, FILTER_VALIDATE_URL) || stripos($image, 'https://') !== 0) $this->respond_validation_error([$key => 'All homepage images must use valid HTTPS URLs.']);
            } elseif ($key === 'admin_email_notifications') {
                if (!in_array(strtolower($value), ['true', 'false'], true)) $this->respond_validation_error([$key => 'Choose true or false.']);
                $value = strtolower($value);
            } elseif ($key === 'availability_mode') {
                if (!in_array($value, ['standard', 'semi_safe', 'safe'], true)) $this->respond_validation_error([$key => 'Choose Standard, Semi-Safe or Safe mode.']);
            } elseif ($key === 'admin_notification_email' || $key === 'public_contact_email') {
                if ($value !== '' && !filter_var($value, FILTER_VALIDATE_EMAIL)) $this->respond_validation_error([$key => 'Enter a valid email address.']);
            } elseif ($key === 'public_contact_phone') {
                if (strlen($value) > 40) $this->respond_validation_error([$key => 'Phone number must not exceed 40 characters.']);
            } elseif ($key === 'public_contact_address') {
                if (strlen($value) > 250) $this->respond_validation_error([$key => 'Address must not exceed 250 characters.']);
            } elseif ($key === 'public_contact_latitude') {
                if ($value !== '' && (!is_numeric($value) || (float) $value < -90 || (float) $value > 90)) $this->respond_validation_error([$key => 'Latitude must be between -90 and 90.']);
            } elseif ($key === 'public_contact_longitude') {
                if ($value !== '' && (!is_numeric($value) || (float) $value < -180 || (float) $value > 180)) $this->respond_validation_error([$key => 'Longitude must be between -180 and 180.']);
            }
            $this->db->query(
                'INSERT INTO site_settings (setting_key, setting_value, updated_at) VALUES (?, ?, NOW())
                 ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()',
                [$key, $value]
            );
            $updated[$key] = $value;
        }
        if (!$updated) $this->respond_error('No supported settings were provided.');
        $this->respond_success(['settings' => $updated], 'Website settings saved.');
    }
}
