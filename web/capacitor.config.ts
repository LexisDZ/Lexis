import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lexis.ai',
  appName: 'Lexis',
  webDir: 'build',
  server: {
    androidScheme: 'https',
  },
};

export default config;
