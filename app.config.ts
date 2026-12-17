import type { ConfigContext, ExpoConfig } from 'expo/config';

const INK = '#16131F';

const privacyManifests = {
  NSPrivacyTracking: false,
  NSPrivacyTrackingDomains: [],
  NSPrivacyCollectedDataTypes: [
    {
      NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypePhotosorVideos',
      NSPrivacyCollectedDataTypeLinked: false,
      NSPrivacyCollectedDataTypeTracking: false,
      NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
    },
    {
      NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeDeviceID',
      NSPrivacyCollectedDataTypeLinked: false,
      NSPrivacyCollectedDataTypeTracking: false,
      NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
    },
  ],
  NSPrivacyAccessedAPITypes: [
    {
      NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
      NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
    },
    {
      NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
      NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'],
    },
    {
      NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
      NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
    },
    {
      NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
      NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'],
    },
  ],
};

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Gotcha IRL',
  slug: 'gotcha-irl',
  scheme: 'gotchairl',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: INK,
  ios: {
    bundleIdentifier: 'app.gotchairl.ios',
    buildNumber: '1',
    supportsTablet: false,
    appleTeamId: process.env.APPLE_TEAM_ID || undefined,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CFBundleDisplayName: 'Gotcha IRL',
      ITSAppUsesNonExemptEncryption: false,
    },
    privacyManifests,
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false }],
    'expo-sharing',
    'expo-video',
    [
      'expo-font',
      {
        fonts: [
          './assets/fonts/PixelifySans-Regular.ttf',
          './assets/fonts/PixelifySans-Bold.ttf',
          './assets/fonts/IBMPlexMono-Regular.ttf',
          './assets/fonts/IBMPlexMono-SemiBold.ttf',
          './assets/fonts/IBMPlexMono-Bold.ttf',
        ],
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 220,
        resizeMode: 'contain',
        backgroundColor: INK,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission:
          'Gotcha IRL uses the camera to film a short video while you walk around an object, so it can be turned into a 3D collectible.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Gotcha IRL opens your photo library only when you choose an orbit video to import as a new collectible.',
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
    [
      'expo-sensors',
      {
        motionPermission:
          'Gotcha IRL reads your phone’s motion while scanning to show how far around the object you have walked.',
      },
    ],
    './plugins/withMetalValidationDisabled',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    ratingApiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8788',
  },
});
