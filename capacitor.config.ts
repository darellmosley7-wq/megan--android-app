import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.darell.megan',
  appName: 'Megan',
  webDir: 'dist',
  backgroundColor: '#0f0a12',
  android: {
    // Keep the WebView able to use the microphone/camera for voice + video.
    allowMixedContent: true,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_megan',
      iconColor: '#a3e635',
    },
  },
}

export default config
