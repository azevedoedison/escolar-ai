import { useState } from 'react';
import { Button, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { plainText } from '@tata/shared';
import { previewAsChild, type PreviewTurn } from '../../lib/guardian';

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
    <View style={{ flex: 1, padding: 24, gap: 12 }}>
      <Text style={{ fontSize: 24, fontWeight: '600' }}>Testar como {name} vê</Text>
      <Text accessibilityRole="alert">Só um teste: não aparece no histórico de {name}, não gera alerta e não conta no limite.</Text>
      <ScrollView contentContainerStyle={{ gap: 8 }}>
        {turns.map((t, i) => (
          <View key={i} style={{ padding: 10, borderRadius: 8, backgroundColor: t.role === 'child' ? '#e4efe9' : '#f1f1f1' }}>
            <Text style={{ fontSize: 12, color: '#555' }}>{t.role === 'child' ? 'Pergunta de teste' : 'Tatá'}</Text>
            <Text>{plainText(t.content)}</Text>
          </View>
        ))}
      </ScrollView>
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      <TextInput placeholder="Escreva como o filho escreveria" value={text} onChangeText={setText} />
      <Button title={busy ? 'Pensando...' : 'Enviar teste'} onPress={send} disabled={busy} />
    </View>
  );
}
