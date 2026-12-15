<?php
defined('BASEPATH') OR exit('No direct script access allowed');

/**
 * Hotel currency settings and cached exchange rates.
 * Room prices are stored in the hotel's base currency. Display conversions
 * are indicative only and do not change payment settlement currency.
 */
class Currency extends Base_api
{
    private array $supported = ['NGN','USD','GBP','EUR','CAD','AUD','AED','SAR','ZAR','GHS','KES'];

    public function index(): void
    {
        $base = strtoupper($this->_setting('base_currency', 'USD'));
        if (!in_array($base, $this->supported, true)) $base = 'NGN';
        $enabled = json_decode($this->_setting('enabled_currencies', '["USD","NGN","GBP","EUR"]'), true);
        if (!is_array($enabled)) $enabled = [$base];
        $enabled = array_values(array_unique(array_filter(array_map('strtoupper', $enabled), fn($c) => in_array($c, $this->supported, true))));
        if (!in_array($base, $enabled, true)) array_unshift($enabled, $base);

        $rates = $this->_rates($base);
        $custom = json_decode($this->_setting('currency_custom_rates', '{}'), true);
        if (!is_array($custom)) $custom = [];
        foreach ($custom as $code => $rate) {
            $code = strtoupper((string) $code);
            if (in_array($code, $enabled, true) && is_numeric($rate) && (float)$rate > 0) $rates[$code] = (float)$rate;
        }
        $rates[$base] = 1.0;
        $this->respond_success([
            'base_currency' => $base,
            'enabled_currencies' => $enabled,
            'rates' => array_intersect_key($rates, array_flip($enabled)),
            'custom_rates' => $custom,
            'rate_source' => 'ExchangeRate-API with administrator overrides',
            'rate_updated_at' => $this->_setting('currency_rate_updated_at', ''),
            'provider' => 'ExchangeRate-API',
        ]);
    }

    public function update(): void
    {
        $this->require_permission('site.manage');
        $data = $this->get_json_body();
        $newBase = strtoupper(trim((string)($data['base_currency'] ?? '')));
        $enabled = $data['enabled_currencies'] ?? [];
        $custom = $data['custom_rates'] ?? [];

        if (!in_array($newBase, $this->supported, true)) $this->respond_validation_error(['base_currency' => 'Choose a supported ISO currency.']);
        if (!is_array($enabled) || !is_array($custom)) $this->respond_validation_error(['currency' => 'Currency selections and custom rates must be valid lists.']);
        $enabled = array_values(array_unique(array_filter(array_map(fn($v) => strtoupper(trim((string)$v)), $enabled), fn($v) => in_array($v, $this->supported, true))));
        if (!in_array($newBase, $enabled, true)) $enabled[] = $newBase;
        if (count($enabled) > count($this->supported)) $this->respond_validation_error(['enabled_currencies' => 'Too many currencies selected.']);

        foreach ($custom as $code => $rate) {
            $code = strtoupper((string)$code);
            if (!in_array($code, $enabled, true) || $code === $newBase) continue;
            if (!is_numeric($rate) || (float)$rate <= 0 || (float)$rate > 1000000000) {
                $this->respond_validation_error(['custom_rates' => 'Custom rates must be positive numbers for enabled currencies.']);
            }
        }

        $oldBase = strtoupper($this->_setting('base_currency', 'USD'));
        if (!in_array($oldBase, $this->supported, true)) $oldBase = 'USD';
        $rate = 1.0;
        if ($newBase !== $oldBase) {
            $oldBaseRates = $this->_rates($oldBase, true);
            $rate = (float)($oldBaseRates[$newBase] ?? 0);
            if (isset($custom[$newBase]) && is_numeric($custom[$newBase]) && (float)$custom[$newBase] > 0) $rate = (float)$custom[$newBase];
            if ($rate <= 0) $this->respond_error('A fresh exchange rate for ' . $oldBase . ' to ' . $newBase . ' is not available. Prices were not changed.', 503);
        }

        $this->db->trans_begin();
        if ($newBase !== $oldBase) {
            $this->db->set('base_price', 'ROUND(base_price * ' . $this->db->escape($rate) . ', 2)', false)
                ->set('currency_code', $newBase)
                ->update('room_types');
        }
        $settings = [
            'base_currency' => $newBase,
            'enabled_currencies' => json_encode($enabled),
            'currency_custom_rates' => ($newBase !== $oldBase ? '{}' : json_encode($custom)),
        ];
        foreach ($settings as $key => $value) {
            $this->db->query(
                'INSERT INTO site_settings (setting_key, setting_value, updated_at) VALUES (?, ?, NOW())
                 ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()',
                [$key, $value]
            );
        }
        if ($this->db->trans_status() === FALSE) {
            $this->db->trans_rollback();
            $this->respond_error('Currency settings could not be saved. No catalogue prices were changed.', 500);
        }
        $this->db->trans_commit();
        $this->respond_success(['base_currency' => $newBase, 'enabled_currencies' => $enabled, 'conversion_rate_used' => $rate, 'previous_base_currency' => $oldBase], 'Currency settings saved.');
    }

    private function _setting(string $key, string $fallback): string
    {
        $row = $this->db->select('setting_value')->where('setting_key', $key)->get('site_settings')->row_array();
        return isset($row['setting_value']) ? (string)$row['setting_value'] : $fallback;
    }

    private function _save_setting(string $key, string $value): void
    {
        $this->db->query(
            'INSERT INTO site_settings (setting_key, setting_value, updated_at) VALUES (?, ?, NOW())
             ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()',
            [$key, $value]
        );
    }

    private function _rates(string $base, bool $force = false): array
    {
        $cacheRaw = $this->_setting('currency_rate_cache', '{}');
        $cache = json_decode($cacheRaw, true);
        if (!is_array($cache)) $cache = [];
        $entry = $cache[$base] ?? [];
        $fresh = isset($entry['fetched_at']) && (time() - (int)$entry['fetched_at'] < 86400) && !empty($entry['rates']);
        if (!$force && $fresh) return (array)$entry['rates'];

        $apiKey = trim((string)(getenv('EXCHANGERATE_API_KEY') ?: ''));
        $url = $apiKey !== ''
            ? 'https://v6.exchangerate-api.com/v6/' . rawurlencode($apiKey) . '/latest/' . rawurlencode($base)
            : 'https://open.er-api.com/v6/latest/' . rawurlencode($base);
        $context = stream_context_create(['http' => ['timeout' => 12, 'ignore_errors' => true, 'header' => "Accept: application/json\r\nUser-Agent: GrandPalaisHotel/1.0\r\n"]]);
        $body = @file_get_contents($url, false, $context);
        $payload = $body ? json_decode($body, true) : null;
        $providerRates = is_array($payload) ? ($payload['conversion_rates'] ?? $payload['rates'] ?? null) : null;
        if (!is_array($payload) || ($payload['result'] ?? '') !== 'success' || empty($providerRates) || !is_array($providerRates) || (int)($payload['time_last_update_unix'] ?? 0) < (time() - 172800)) {
            if (!$force && !empty($entry['rates'])) return (array)$entry['rates'];
            return [$base => 1.0];
        }
        $rates = [];
        foreach ($providerRates as $code => $value) {
            if (is_numeric($value) && (float)$value > 0) $rates[strtoupper((string)$code)] = (float)$value;
        }
        $rates[$base] = 1.0;
        $cache[$base] = ['fetched_at' => time(), 'rates' => $rates, 'provider_updated' => (string)($payload['time_last_update_utc'] ?? '')];
        $this->_save_setting('currency_rate_cache', json_encode($cache));
        $this->_save_setting('currency_rate_updated_at', gmdate('c'));
        return $rates;
    }
}
