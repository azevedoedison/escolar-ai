import { useState } from 'react';
import { useRouter } from 'expo-router';
import { enterGuardianMode } from '../lib/api';
import { Button, ErrorText, Input, Screen, Title } from '../components/ui';

/** Trocar para o modo Responsável no aparelho da criança exige e-mail e senha do responsável. */
export default function GuardianMode() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const err = await enterGuardianMode(email.trim(), password);
    if (err) return setError(err);
    router.replace('/guardian');
  }

  return (
    <Screen center>
      <Title>🔐 Modo Responsável</Title>
      <Input placeholder="E-mail do responsável" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <Input placeholder="Senha do responsável" secureTextEntry value={password} onChangeText={setPassword} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title="Entrar" onPress={submit} />
    </Screen>
  );
}
