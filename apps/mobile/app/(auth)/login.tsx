import { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { validateLogin } from '@tata/shared';
import { signIn } from '../../lib/auth';
import { guardianLogin } from '../../lib/api';
import { Button, ErrorText, Input, Screen, Title, linkStyle } from '../../components/ui';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const errors = validateLogin(email, password);
    if (errors.email ?? errors.password) return setError(errors.email ?? errors.password ?? null);
    const err = await signIn(email, password);
    if (err) return setError(err);
    // A mesma conta abre o painel dos pais na API, em qualquer aparelho.
    const apiErr = await guardianLogin(email, password);
    if (apiErr) return setError(apiErr);
    router.replace('/');
  }

  return (
    <Screen center>
      <Title>👨‍👧 Entrar (responsável)</Title>
      <Input placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <Input placeholder="Senha" secureTextEntry value={password} onChangeText={setPassword} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title="Entrar" onPress={submit} />
      <Link href="/signup" style={linkStyle}>Criar conta</Link>
    </Screen>
  );
}
