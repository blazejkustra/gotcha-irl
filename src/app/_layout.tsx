import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#16131F' }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#16131F' } }} />
    </GestureHandlerRootView>
  );
}
