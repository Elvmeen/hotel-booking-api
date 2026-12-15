<?php
defined('BASEPATH') OR exit('No direct script access allowed');

class Site_settings extends Base_api
{
    public function index(): void
    {
        $rows = $this->db->select('setting_key, setting_value')
            ->from('site_settings')->get()->result_array();
        $settings = [];
        foreach ($rows as $row) {
            $settings[$row['setting_key']] = $row['setting_value'];
        }
        $this->respond_success(['settings' => $settings]);
    }

    public function update(): void
    {
        $this->require_permission('site.manage');
        $data = $this->get_json_body();
        $allowed = ['home_hero_image'];
        $updated = [];

        foreach ($allowed as $key) {
            if (!array_key_exists($key, $data)) continue;
            $value = trim((string) $data[$key]);
            if ($value !== '' && (!filter_var($value, FILTER_VALIDATE_URL) || !preg_match('/^https:\/\//i', $value))) {
                $this->respond_validation_error([$key => 'Use a valid HTTPS image URL.']);
            }
            $this->db->query(
                'INSERT INTO site_settings (setting_key, setting_value, updated_at)
                 VALUES (?, ?, NOW())
                 ON CONFLICT (setting_key) DO UPDATE
                 SET setting_value = EXCLUDED.setting_value, updated_at = NOW()',
                [$key, $value]
            );
            $updated[$key] = $value;
        }

        if (!$updated) $this->respond_error('No supported settings were provided.');
        $this->respond_success(['settings' => $updated], 'Website settings saved.');
    }
}
