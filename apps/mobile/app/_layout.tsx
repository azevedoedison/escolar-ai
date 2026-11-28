import { Stack } from 'expo-router';
import { colors } from '../lib/theme';

export default function Layout() {
  return (
    <Stack
      screenOptions={{
        title: 'Tatá IA',
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    />
  );
}
