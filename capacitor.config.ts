const config = {
  appId: 'com.devtube.app',
  appName: 'DevTube',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
    allowNavigation: [
      'youtube.com',
      '*.youtube.com',
      '*.youtube-nocookie.com',
      'youtu.be',
      '*.workers.dev',
      '*.pages.dev',
      '*.netlify.app',
      '*.trycloudflare.com',
      '*.github.io',
    ],
  },
};

export default config;
