module.exports = {
  apps: [
    {
      name: 'unityhub-api',
      script: 'dist/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 9000,
      },
      error_file: '/var/log/unityhub/err.log',
      out_file: '/var/log/unityhub/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
