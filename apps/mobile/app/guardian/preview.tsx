import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { plainText } from '@tata/shared';
import { previewAsChild, type PreviewTurn } from '../../lib/guardian';
import { colors, radius } from '../../lib/theme';
import { Body, Button, ErrorText, Input, Screen, Title } from '../../components/ui';

/**
 * "Testar como o filho vê". O pai não tem chat de uso livre: aqui a pergunta passa pelas regras do perfil do
 * filho, não entra no histórico dele e não gera alerta. A conversa de teste fica só nesta tela.
 */
export default function Preview() {
  const router = useRouter();
  const { childId, nickname } = useLocalSearchParams<{ childId: string; nickname?: string }>();
  const [turns, setTurns] = useState<PreviewTurn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = nickname ? plainText(nickname) : 'o filho';

  async function send() {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    const r = await previewAsChild(childId, message, turns.slice(-20));
    setBusy(false);
    if (!r.ok) return r.expired ? router.replace('/login') : setError(r.message);
    setTurns((t) => [...t, { role: 'child', content: message }, { role: 'tata', content: r.data.message.content }]);
    setText('');
  }

  return (
    <Screen>
      <Title>🧪 Testar como {name} vê</Title>
      <Body accessibilityRole="alert" style={{ color: colors.warnText, backgroundColor: colors.warnBg, padding: 10, borderRadius: radius.sm }}>
        Só um teste: não aparece no histórico de {name}, não gera alerta e não conta no limite.
      </Body>
      <ScrollView contentContainerStyle={{ gap: 8 }}>
        {turns.map((t, i) => (
          <View key={i} style={{ padding: 12, borderRadius: radius.md, backgroundColor: t.role === 'child' ? '#2a1d4a' : colors.card, borderWidth: 1, borderColor: colors.cardBorder }}>
            <Text style={{ fontSize: 12, color: colors.muted }}>{t.role === 'child' ? 'Pergunta de teste' : 'Tatá'}</Text>
            <Text style={{ color: colors.text }}>{plainText(t.content)}</Text>
          </View>
        ))}
      </ScrollView>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Input placeholder="Escreva como o filho escreveria" value={text} onChangeText={setText} />
      <Button title={busy ? 'Pensando...' : 'Enviar teste'} onPress={send} disabled={busy} />
    </Screen>
  );
}
