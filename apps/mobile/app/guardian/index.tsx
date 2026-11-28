import { useCallback, useEffect, useState } from 'react';
import { Button, Platform, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { categoryLabel, plainText } from '@tata/shared';
import { listAlerts, listGuardianChildren, setAlertStatus, type GuardianAlert, type GuardianChild } from '../../lib/guardian';
import { registerForAlerts } from '../../lib/push';

const REASON_LABELS = {
  crisis: 'Sinal de crise',
  repeat_block: 'Assunto bloqueado 3 vezes em 24 horas',
  bypass: 'Tentativa de burlar o filtro',
} as const;
const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** Painel dos pais: escolher o filho para ver a linha do tempo. */
export default function GuardianHome() {
  const router = useRouter();
  const [children, setChildren] = useState<GuardianChild[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<GuardianAlert[]>([]);
  const [pushOn, setPushOn] = useState<boolean | null>(null);

  const loadAlerts = useCallback(async () => {
    const [n, s] = await Promise.all([listAlerts('new'), listAlerts('seen')]);
    if (n.ok && s.ok) setAlerts([...n.data.alerts, ...s.data.alerts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, []);

  async function mark(id: string, status: 'seen' | 'resolved') {
    const r = await setAlertStatus(id, status);
    if (r.ok) void loadAlerts();
    else setError(r.message);
  }

  useEffect(() => {
    void loadAlerts();
    void registerForAlerts().then(setPushOn);
    // Tocar na notificação abre o painel já com os alertas atualizados.
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener(() => void loadAlerts());
    return () => sub.remove();
  }, [loadAlerts]);

  useEffect(() => {
    void listGuardianChildren().then((r) => {
      if (r.ok) return setChildren(r.data.children);
      if (r.expired) return router.replace('/login');
      setError(r.message);
    });
  }, [router]);

  return (
    <View style={{ flex: 1, padding: 24, gap: 12 }}>
      <Text style={{ fontSize: 24, fontWeight: '600' }}>Painel dos pais</Text>
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      {alerts.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 18, fontWeight: '600' }}>Alertas</Text>
          {alerts.map((a) => (
            <View
              key={a.id}
              style={{ padding: 12, gap: 4, borderRadius: 8, borderWidth: 1, borderColor: '#c0392b', backgroundColor: a.status === 'new' ? '#fdecea' : '#fff' }}
            >
              <Text style={{ fontWeight: '600' }}>
                {plainText(a.nickname)} · {REASON_LABELS[a.reason]}
              </Text>
              <Text style={{ fontSize: 12 }}>
                {fmt(a.createdAt)}
                {a.reason === 'repeat_block' ? ` · ${categoryLabel(a.category)}` : ''} · {a.status === 'new' ? 'Novo' : 'Visto'}
              </Text>
              {a.status === 'new' ? <Button title="Marcar como visto" onPress={() => void mark(a.id, 'seen')} /> : null}
              <Button title="Marcar como resolvido" onPress={() => void mark(a.id, 'resolved')} />
            </View>
          ))}
        </View>
      ) : null}
      {pushOn === false ? <Text style={{ fontSize: 12, color: '#555' }}>Este aparelho não recebe notificações. Os alertas continuam aqui no painel e chegam por e-mail.</Text> : null}
      {children?.length === 0 ? <Text>Nenhum filho cadastrado.</Text> : null}
      {children?.map((c) => (
        <View key={c.id} style={{ gap: 6 }}>
          <Button
            title={`Ver conversas de ${c.nickname}`}
            onPress={() => router.push({ pathname: '/guardian/[childId]', params: { childId: c.id, nickname: c.nickname } })}
          />
          <Button
            title={`Testar como ${c.nickname} vê`}
            onPress={() => router.push({ pathname: '/guardian/preview', params: { childId: c.id, nickname: c.nickname } })}
          />
        </View>
      ))}
      <Button title="Aparelhos conectados" onPress={() => router.push('/devices')} />
    </View>
  );
}
