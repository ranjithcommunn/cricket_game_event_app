module.exports = {
  apps: [
    {
      name: 'unityhub-api',
      script: 'dist/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      // Tune V8 for many small short-lived objects (socket events, JWT payloads).
      // Semi-space at 64MB reduces GC pause frequency under 30-user socket load.
      node_args: '--max-semi-space-size=64',
      env: {
        NODE_ENV: 'production',
        PORT: 9000,
        // UV_THREADPOOL_SIZE for any async crypto/fs ops (default is 4)
        UV_THREADPOOL_SIZE: '8',
      },
      error_file: '/var/log/unityhub/err.log',
      out_file: '/var/log/unityhub/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
