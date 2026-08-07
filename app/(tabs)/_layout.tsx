import { Tabs } from 'expo-router';

import { TalanTabBar } from '@/components/TalanTabBar';
import { useColors } from '@/state/ThemeContext';

export default function TabLayout() {
  const colors = useColors();
  return (
    <Tabs
      tabBar={(props) => <TalanTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
      <Tabs.Screen name="camera" options={{ title: 'Camera' }} />
      <Tabs.Screen name="learn" options={{ title: 'Learn' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
