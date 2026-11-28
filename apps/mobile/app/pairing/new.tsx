import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { createPairingCode } from '../../lib/pairing';
import { colors } from '../../lib/theme';
import { Body, Button, ErrorText, Screen, Title } from '../../components/ui';

/** Tela do responsável: mostra o código de 6 dígitos (vale 10 minutos, uso único). */
export default function NewPairing() {
  const { childId } = useLocalSearchParams<{ childId: string }>();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setError(null);
    const r = childId ? await createPairingCode(childId) : null;
    if (!r) return setError('Não foi possível gerar o código.');
    setCode(r.code);
  }
  useEffect(() => {
    void generate();
  }, [childId]);

  return (
    <Screen center>
      <Title>🔗 Parear aparelho</Title>
      <Body>No aparelho da criança, abra o app e digite este código. Ele vale por 10 minutos e só pode ser usado uma vez.</Body>
      {code ? <Text style={{ fontSize: 40, letterSpacing: 8, fontWeight: '700', color: colors.text, textAlign: 'center', paddingVertical: 12 }} accessibilityLabel={`Código ${code.split('').join(' ')}`}>{code}</Text> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title="Gerar novo código" onPress={generate} />
    </Screen>
  );
}
