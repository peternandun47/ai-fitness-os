import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';
import { palette } from '../../components/Screen';

const tabs = [
  { name: 'today', title: 'Today', icon: 'sunny-outline' },
  { name: 'chat', title: 'Coach', icon: 'chatbubble-outline' },
  { name: 'food', title: 'Nutrition', icon: 'restaurant-outline' },
  { name: 'workout', title: 'Training', icon: 'barbell-outline' },
  { name: 'progress', title: 'Progress', icon: 'trending-up-outline' },
] as const;

export default function TabLayout() {
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerTitle: 'Apex',
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.ink,
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.muted,
        tabBarActiveBackgroundColor: palette.tint,
        tabBarStyle: { backgroundColor: palette.surface, borderTopColor: palette.outline },
        tabBarLabelStyle: { fontWeight: '600', fontSize: 11 },
        tabBarHideOnKeyboard: true,
        headerRight: () => (
          <Pressable accessibilityRole="button" accessibilityLabel="Settings" style={styles.headerAction} onPress={() => router.navigate('/(tabs)/settings')}>
            <Ionicons name="settings-outline" size={23} color={palette.primary} />
          </Pressable>
        ),
      }}
    >
      {tabs.map(({ name, title, icon }) => (
        <Tabs.Screen key={name} name={name} options={{
          title,
          tabBarIcon: ({ color, size }) => <Ionicons name={icon} size={size} color={color} />,
        }} />
      ))}
      <Tabs.Screen name="settings" options={{
        href: null,
        title: 'Settings',
        headerTitle: 'Settings',
        headerRight: () => null,
        headerLeft: () => (
          <Pressable accessibilityRole="button" accessibilityLabel="Back to app" style={styles.headerAction} onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/today');
          }}>
            <Ionicons name="arrow-back-outline" size={23} color={palette.primary} />
          </Pressable>
        ),
      }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  headerAction: { minWidth: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginHorizontal: 6 },
});
