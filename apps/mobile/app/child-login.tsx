import { useState } from 'react';
import { useRouter } from 'expo-router';
import { parseChildLogin } from '@tata/shared';
import { childLogin } from '../lib/api';
import GoogleButton from '../components/google-button';
import { Button, ErrorText, Input, Screen, Title } from '../components/ui';

/** Login da criança: PIN, ou e-mail e senha definidos pelo responsável. */
export default function ChildLogin() {
  const router = useRouter();
  const [usePin, setUsePin] = useState(true);
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const body = parseChildLogin(usePin ? { pin } : { email, password });
    if (!body) return setError(usePin ? 'O PIN tem de 4 a 6 números.' : 'Informe e-mail e senha.');
    const err = await childLogin(body);
    if (err) return setError(err);
    router.replace('/chat');
  }

  return (
    <Screen center>
      <Title>👋 Oi! Quem está aí?</Title>
      {usePin ? (
        <Input placeholder="Seu PIN" keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />
      ) : (
        <>
          <Input placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
          <Input placeholder="Senha" secureTextEntry value={password} onChangeText={setPassword} />
        </>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title="Entrar" onPress={submit} />
      <Button variant="secondary" title={usePin ? 'Entrar com e-mail e senha' : 'Entrar com PIN'} onPress={() => setUsePin(!usePin)} />
      <GoogleButton
        onDone={(err) => {
          if (err) setError(err);
          else router.replace('/chat');
        }}
      />
    </Screen>
  );
}
