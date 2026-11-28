import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AVATARS, validateChild, type ChildErrors } from '@tata/shared';
import { createChild } from '../../lib/children';
import { Button, ErrorText, FieldError, Input, Screen, Title } from '../../components/ui';

export default function NewChild() {
  const router = useRouter();
  const [nickname, setNickname] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [grade, setGrade] = useState('');
  const [avatar, setAvatar] = useState<string>(AVATARS[0]);
  const [pin, setPin] = useState('');
  const [errors, setErrors] = useState<ChildErrors>({});
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    const input = { nickname, birthYear: Number(birthYear), grade, avatar, pin };
    const found = validateChild(input);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const err = await createChild(input);
    if (err) return setMessage(err);
    router.back();
  }

  return (
    <Screen center>
      <Title>🧒 Cadastrar filho(a)</Title>
      <Input placeholder="Apelido" value={nickname} onChangeText={setNickname} />
      {errors.nickname ? <FieldError>{errors.nickname}</FieldError> : null}
      <Input placeholder="Ano de nascimento" keyboardType="number-pad" value={birthYear} onChangeText={setBirthYear} />
      {errors.birthYear ? <FieldError>{errors.birthYear}</FieldError> : null}
      <Input placeholder="Série (opcional)" value={grade} onChangeText={setGrade} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {AVATARS.map((a) => (
          <Button key={a} variant={a === avatar ? 'primary' : 'secondary'} title={a === avatar ? `✓ ${a}` : a} onPress={() => setAvatar(a)} />
        ))}
      </View>
      <Input placeholder="PIN (4 a 6 números)" secureTextEntry keyboardType="number-pad" maxLength={6} value={pin} onChangeText={setPin} />
      {errors.pin ? <FieldError>{errors.pin}</FieldError> : null}
      {message ? <ErrorText>{message}</ErrorText> : null}
      <Button title="Salvar" onPress={submit} />
    </Screen>
  );
}
