import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { listGuardianChildren, type GuardianChild } from '../../lib/guardian';
import { colors } from '../../lib/theme';
import { Body, Button, Card, ErrorText, Screen, Title } from '../../components/ui';

/** Painel dos pais: escolher o filho para ver a linha do tempo. */
export default function GuardianHome() {
  const router = useRouter();
  const [children, setChildren] = useState<GuardianChild[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listGuardianChildren().then((r) => {
      if (r.ok) return setChildren(r.data.children);
      if (r.expired) return router.replace('/login');
      setError(r.message);
    });
  }, [router]);

  return (
    <Screen>
      <Title>👨‍👧 Painel dos pais</Title>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {children?.length === 0 ? <Body>Nenhum filho cadastrado.</Body> : null}
      {children?.map((c) => (
        <Card key={c.id} style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{c.avatar ? `${c.avatar} ` : ''}{c.nickname}</Text>
          <Button
            title={`Ver conversas de ${c.nickname}`}
            onPress={() => router.push({ pathname: '/guardian/[childId]', params: { childId: c.id, nickname: c.nickname } })}
          />
          <Button
            variant="secondary"
            title={`Testar como ${c.nickname} vê`}
            onPress={() => router.push({ pathname: '/guardian/preview', params: { childId: c.id, nickname: c.nickname } })}
          />
        </Card>
      ))}
      <Button variant="secondary" title="Aparelhos conectados" onPress={() => router.push('/devices')} />
    </Screen>
  );
}
