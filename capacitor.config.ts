import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.homeroomheroes.app',
  appName: 'Homeroom Heroes',
  webDir: 'dist',
  backgroundColor: '#1c2238',
  android: {
    allowMixedContent: false,
  },
};

export default config;
