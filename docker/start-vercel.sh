#!/bin/sh
set -eu

# Vercel routes container traffic to port 80 by default.
# Respect PORT if the service is configured to use a different port.
PORT="${PORT:-80}"
sed -i "s/8080/${PORT}/g" /etc/apache2/ports.conf /etc/apache2/sites-available/000-default.conf

chown -R www-data:www-data /var/www/html/application/cache /var/www/html/application/logs
chmod -R 775 /var/www/html/application/cache /var/www/html/application/logs

exec apache2-foreground
