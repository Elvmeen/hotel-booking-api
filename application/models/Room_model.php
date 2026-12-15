<?php
defined('BASEPATH') OR exit('No direct script access allowed');

class Room_model extends CI_Model
{
    protected string $table = 'rooms';

    public function all(int $page = 1, int $per_page = 15, array $filters = []): array
    {
        $offset = ($page - 1) * $per_page;
        $this->db->select("r.*, rt.name AS type, rt.base_price AS price_per_night, rt.currency_code AS currency_code, rt.capacity, rt.description AS description, rt.description AS type_description, (r.images::jsonb ->> 0) AS image_url", FALSE);
        $this->db->from($this->table . ' r');
        $this->db->join('room_types rt', 'rt.id = r.room_type_id', 'left');
        $this->_apply_filters($filters);
        $this->db->order_by('r.created_at', 'DESC');
        $this->db->limit($per_page, $offset);
        return $this->db->get()->result_array();
    }

    public function count(array $filters = []): int
    {
        $this->db->from($this->table . ' r');
        $this->db->join('room_types rt', 'rt.id = r.room_type_id', 'left');
        $this->_apply_filters($filters);
        return $this->db->count_all_results();
    }

    public function find(int $id): ?array
    {
        $row = $this->db
            ->select("r.*, rt.name AS type, rt.base_price AS price_per_night, rt.currency_code AS currency_code, rt.capacity, rt.description AS description, rt.description AS type_description, (r.images::jsonb ->> 0) AS image_url", FALSE)
            ->from($this->table . ' r')
            ->join('room_types rt', 'rt.id = r.room_type_id', 'left')
            ->where('r.id', $id)
            ->get()
            ->row_array();

        return $row ?: null;
    }

    public function available(string $check_in, string $check_out, string $type = ''): array
    {
        $this->db->select("r.*, rt.name AS type, rt.base_price AS price_per_night, rt.currency_code AS currency_code, rt.capacity, rt.description AS description, (r.images::jsonb ->> 0) AS image_url", FALSE);
        $this->db->from($this->table . ' r');
        $this->db->join('room_types rt', 'rt.id = r.room_type_id', 'left');
        $this->db->where('r.status', 'available');

        $check_in_esc = $this->db->escape($check_in);
        $check_out_esc = $this->db->escape($check_out);
        $this->db->where("r.id NOT IN (
            SELECT b.room_id FROM bookings b
            WHERE b.status IN ('confirmed','pending','checked_in')
              AND b.check_in < {$check_out_esc}
              AND b.check_out > {$check_in_esc}
        )", NULL, FALSE);

        if ($type !== '') {
            $this->db->where('rt.name', $type);
        }

        $this->db->order_by('rt.base_price', 'ASC');
        return $this->db->get()->result_array();
    }

    public function room_number_exists(string $room_number, int $exclude_id = 0): bool
    {
        $this->db->where('room_number', $room_number);
        if ($exclude_id) {
            $this->db->where('id !=', $exclude_id);
        }
        return $this->db->count_all_results($this->table) > 0;
    }

    /**
     * The live Supabase schema stores room type, capacity and nightly price
     * in room_types. The rooms table stores only room_type_id and room data.
     */
    public function create(array $data): int
    {
        $this->db->trans_begin();

        $type_id = $this->_resolve_room_type_id($data);
        if (!$type_id) {
            $this->db->trans_rollback();
            return 0;
        }

        $amenities = $data['amenities'] ?? '';
        if (is_array($amenities)) {
            $amenities = json_encode($amenities);
        }

        $image_url = trim((string) ($data['image_url'] ?? ''));
        $images = $data['images'] ?? [];
        if (is_string($images)) {
            $decoded = json_decode($images, true);
            $images = is_array($decoded) ? $decoded : [];
        }
        if (!is_array($images)) $images = [];
        if (!$images && $image_url !== '') $images = [$image_url];
        $room = [
            'room_type_id' => $type_id,
            'room_number'  => trim((string) ($data['room_number'] ?? '')),
            'floor'        => (int) ($data['floor'] ?? 1),
            'status'       => $this->_normalize_status((string) ($data['status'] ?? 'available')),
            'amenities'    => (string) $amenities,
            'images'       => json_encode(array_values(array_filter($images, 'is_string'))),
            'created_at'   => date('Y-m-d H:i:s'),
            'updated_at'   => date('Y-m-d H:i:s'),
        ];

        $this->db->insert($this->table, $room);
        $id = (int) $this->db->insert_id();

        if ($this->db->trans_status() === FALSE || $id < 1) {
            $this->db->trans_rollback();
            return 0;
        }

        $this->db->trans_commit();
        return $id;
    }

    public function update(int $id, array $data): bool
    {
        $current = $this->find($id);
        if (!$current) {
            return false;
        }

        $this->db->trans_begin();
        $update = [];

        $type_fields = ['type', 'capacity', 'price_per_night', 'description'];
        $needs_type_update = FALSE;
        foreach ($type_fields as $field) {
            if (array_key_exists($field, $data)) {
                $needs_type_update = TRUE;
                break;
            }
        }

        if ($needs_type_update) {
            $type_data = [
                'type'            => $data['type'] ?? $current['type'],
                'capacity'        => $data['capacity'] ?? $current['capacity'],
                'price_per_night' => $data['price_per_night'] ?? $current['price_per_night'],
                'description'     => $data['description'] ?? $current['type_description'],
            ];
            $type_id = $this->_resolve_room_type_id($type_data);
            if (!$type_id) {
                $this->db->trans_rollback();
                return false;
            }
            $update['room_type_id'] = $type_id;
        }

        if (array_key_exists('room_number', $data)) {
            $update['room_number'] = trim((string) $data['room_number']);
        }
        if (array_key_exists('floor', $data)) {
            $update['floor'] = (int) $data['floor'];
        }
        if (array_key_exists('status', $data)) {
            $update['status'] = $this->_normalize_status((string) $data['status']);
        }
        if (array_key_exists('amenities', $data)) {
            $amenities = is_array($data['amenities']) ? json_encode($data['amenities']) : $data['amenities'];
            $update['amenities'] = (string) $amenities;
        }
        if (array_key_exists('image_url', $data)) {
            $image_url = trim((string) $data['image_url']);
            $update['images'] = json_encode($image_url !== '' ? [$image_url] : []);
        }

        if (array_key_exists('images', $data)) {
            $images = $data['images'];
            if (is_string($images)) {
                $decoded = json_decode($images, true);
                $images = is_array($decoded) ? $decoded : [];
            }
            if (!is_array($images)) $images = [];
            $update['images'] = json_encode(array_values(array_filter($images, 'is_string')));
        }

        if (empty($update)) {
            $this->db->trans_rollback();
            return false;
        }

        $update['updated_at'] = date('Y-m-d H:i:s');
        $this->db->where('id', $id)->update($this->table, $update);

        if ($this->db->trans_status() === FALSE) {
            $this->db->trans_rollback();
            return false;
        }

        $this->db->trans_commit();
        return true;
    }

    public function delete(int $id): bool
    {
        return $this->db->where('id', $id)->delete($this->table);
    }

    private function _resolve_room_type_id(array $data): int
    {
        $name = trim((string) ($data['type'] ?? ''));
        $price = (float) ($data['price_per_night'] ?? 0);
        $capacity = max(1, (int) ($data['capacity'] ?? 2));
        $description = trim((string) ($data['description'] ?? ''));
        $currencyRow = $this->db->select('setting_value')->where('setting_key', 'base_currency')->get('site_settings')->row_array();
        $currency = strtoupper((string)($currencyRow['setting_value'] ?? 'USD'));

        $query = $this->db->query(
            "SELECT id FROM room_types
             WHERE name = ? AND base_price = ? AND capacity = ? AND currency_code = ?
               AND COALESCE(description, '') = ?
             ORDER BY id ASC LIMIT 1",
            [$name, $price, $capacity, $currency, $description]
        );
        $existing = $query->row_array();

        if ($existing) {
            return (int) $existing['id'];
        }

        $this->db->insert('room_types', [
            'name'        => $name,
            'description' => $description,
            'base_price'  => $price,
            'currency_code' => $currency,
            'capacity'    => $capacity,
            'created_at'  => date('Y-m-d H:i:s'),
        ]);

        return (int) $this->db->insert_id();
    }

    private function _normalize_status(string $status): string
    {
        // The API/UI calls an active room "active"; the booking schema
        // uses "available" for rooms that can be booked.
        return $status === 'active' ? 'available' : $status;
    }

    private function _apply_filters(array $filters): void
    {
        if (!empty($filters['type'])) {
            $this->db->where('rt.name', $filters['type']);
        }
        if (!empty($filters['status'])) {
            $status = $filters['status'] === 'active' ? 'available' : $filters['status'];
            $this->db->where('r.status', $status);
        }
        if (!empty($filters['min_price'])) {
            $this->db->where('rt.base_price >=', (float) $filters['min_price']);
        }
        if (!empty($filters['max_price'])) {
            $this->db->where('rt.base_price <=', (float) $filters['max_price']);
        }
        if (!empty($filters['capacity'])) {
            $this->db->where('rt.capacity >=', (int) $filters['capacity']);
        }
        if (!empty($filters['search'])) {
            $this->db->group_start();
            $this->db->like('r.room_number', $filters['search']);
            $this->db->or_like('rt.description', $filters['search']);
            $this->db->group_end();
        }
    }
}
