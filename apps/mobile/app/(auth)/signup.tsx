import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { validateSignup, type SignupErrors } from '@tata/shared';
import { signUp } from '../../lib/auth';
import { colors } from '../../lib/theme';
import { Button, ErrorText, FieldError, Input, Screen, Title, linkStyle } from '../../components/ui';

export default function Signup() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<SignupErrors>({});
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    const found = validateSignup({ name, email, password, consent });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const err = await signUp({ name, email, password, consent });
    if (err) return setMessage(err);
    router.replace('/');
  }

  return (
    <Screen center>
      <Title>✨ Criar conta de responsável</Title>
      <Input placeholder="Seu nome" value={name} onChangeText={setName} />
      {errors.name ? <FieldError>{errors.name}</FieldError> : null}
      <Input placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      {errors.email ? <FieldError>{errors.email}</FieldError> : null}
      <Input placeholder="Senha (mínimo 8 caracteres)" secureTextEntry value={password} onChangeText={setPassword} />
      {errors.password ? <FieldError>{errors.password}</FieldError> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Switch value={consent} onValueChange={setConsent} trackColor={{ true: colors.purple, false: colors.cardBorder }} thumbColor="#fff" />
        <Text style={{ flex: 1, color: colors.muted, fontSize: 14, lineHeight: 20 }}>
          Sou responsável legal pela criança e concordo com o tratamento dos dados dela para o funcionamento da Tatá IA,
          incluindo guardar as conversas para eu acompanhar.
        </Text>
      </View>
      {errors.consent ? <FieldError>{errors.consent}</FieldError> : null}
      {message ? <ErrorText>{message}</ErrorText> : null}
      <Button title="Criar conta" onPress={submit} />
      <Link href="/login" style={linkStyle}>Já tenho conta</Link>
    </Screen>
  );
}
