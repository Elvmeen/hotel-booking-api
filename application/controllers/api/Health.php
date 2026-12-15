<?php
defined('BASEPATH') OR exit('No direct script access allowed');

class Health extends Base_api
{
    public function index(): void
    {
        $query = $this->db->query('SELECT 1 AS ok');
        if ($query === FALSE) {
            $this->respond_error('Database connection check failed', 503);
        }

        $row = $query->row_array();
        if ((int) ($row['ok'] ?? 0) !== 1) {
            $this->respond_error('Database health check failed', 503);
        }

        $this->respond_success([
            'status' => 'ok',
            'database' => 'connected',
            'timestamp' => gmdate('c'),
        ], 'Grand Palais API is healthy');
    }
}
