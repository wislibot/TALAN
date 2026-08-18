import { Tabs } from 'expo-router';
import { View } from 'react-native';

import { TalanTabBar } from '@/components/TalanTabBar';
import { RecordingBar } from '@/components/record/RecordingBar';
import { useColors } from '@/state/ThemeContext';

export default function TabLayout() {
  const colors = useColors();
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) => <TalanTabBar {...props} />}
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
        <Tabs.Screen name="camera" options={{ title: 'Camera' }} />
        <Tabs.Screen name="learn" options={{ title: 'Learn' }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      </Tabs>
      {/* Outside the navigator, so it is the same bar on every tab rather than five
          independent ones that each restart their poll on a tab switch. It renders
          nothing at all unless a session is open. */}
      <RecordingBar />
    </View>
  );
}
