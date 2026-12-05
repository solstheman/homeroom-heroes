import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.homeroomheroes.app',
  appName: 'Homeroom Heroes',
  webDir: 'dist',
  backgroundColor: '#0a0d14',
  android: {
    allowMixedContent: false,
  },
};

export default config;
