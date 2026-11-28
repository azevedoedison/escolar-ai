import { Text } from 'react-native';
import { APP_NAME } from '@tata/shared';
import { colors } from '../lib/theme';
import { Screen } from '../components/ui';

export default function Home() {
  return (
    <Screen center>
      <Text style={{ fontSize: 56, textAlign: 'center' }}>🤖</Text>
      <Text style={{ fontSize: 32, fontWeight: '800', textAlign: 'center', color: colors.text }}>{APP_NAME}</Text>
    </Screen>
  );
}
