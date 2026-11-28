import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Switch, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  DECISION_LABELS,
  categoryLabel,
  isHighlighted,
  isIsoDate,
  plainText,
  type TimelineFilters,
  type TimelineItem,
} from '@tata/shared';
import { confirmPassword, loadTimeline } from '../../lib/guardian';
import { colors } from '../../lib/theme';
import { Body, Button, Card, ErrorText, Input, Screen, Title } from '../../components/ui';

const ALERT_LABELS = { new: 'Alerta novo', seen: 'Alerta visto', resolved: 'Alerta resolvido' } as const;
const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/**
 * Linha do tempo de um filho (M-30) com filtros e busca (M-31).
 * Todo conteúdo da criança entra só como filho de <Text>: nunca HTML (defeito S4).
 */
export default function Timeline() {
  const router = useRouter();
  const { childId, nickname } = useLocalSearchParams<{ childId: string; nickname?: string }>();
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Ver o histórico do chat do filho pede a senha de novo (a sessão em si é longa).
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState('');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState<TimelineFilters>({});
  const run = useRef(0);

  const fetchPage = useCallback(
    async (filters: TimelineFilters, cursor: string | null) => {
      const id = ++run.current;
      setLoading(true);
      setError(null);
      const r = await loadTimeline(childId, filters, cursor);
      if (id !== run.current) return; // chegou uma busca mais nova
      setLoading(false);
      if (!r.ok) {
        if (r.expired) return router.replace('/login');
        if (r.needsPassword) return setNeedsPassword(true);
        return setError(r.message);
      }
      setNeedsPassword(false);
      setItems((prev) => (cursor ? [...prev, ...r.data.items] : r.data.items));
      setNext(r.data.nextCursor);
    },
    [childId, router],
  );

  useEffect(() => {
    void fetchPage(applied, null);
  }, [applied, fetchPage]);

  async function unlock() {
    const r = await confirmPassword(password);
    setPassword('');
    if (!r.ok) return r.expired ? router.replace('/login') : setError(r.message);
    setError(null);
    void fetchPage(applied, null);
  }

  if (needsPassword) {
    return (
      <Screen center>
        <Title>🔒 Confirme sua senha</Title>
        <Body>Para ver as conversas do seu filho, digite a sua senha de novo. A confirmação vale por 10 minutos.</Body>
        <Input placeholder="Senha" secureTextEntry value={password} onChangeText={setPassword} />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button title="Ver conversas" onPress={unlock} />
      </Screen>
    );
  }

  function apply() {
    if ((from && !isIsoDate(from)) || (to && !isIsoDate(to))) return setError('Use datas no formato AAAA-MM-DD.');
    if (from && to && from > to) return setError('A data inicial vem depois da final.');
    setApplied({ from: from || undefined, to: to || undefined, blocked, alerts, q: q.trim() || undefined });
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 24, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' }}
      data={items}
      keyExtractor={(i) => i.id}
      onEndReached={() => next && !loading && void fetchPage(applied, next)}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          <Title>💬 Conversas{nickname ? ` de ${plainText(nickname)}` : ''}</Title>
          <Input placeholder="Buscar no texto" value={q} onChangeText={setQ} maxLength={100} />
          <Input placeholder="De (AAAA-MM-DD)" value={from} onChangeText={setFrom} autoCapitalize="none" />
          <Input placeholder="Até (AAAA-MM-DD)" value={to} onChangeText={setTo} autoCapitalize="none" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Switch value={blocked} onValueChange={setBlocked} accessibilityLabel="Só bloqueadas" trackColor={{ true: colors.purple, false: colors.cardBorder }} thumbColor="#fff" />
            <Text style={{ color: colors.text }}>Só bloqueadas</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Switch value={alerts} onValueChange={setAlerts} accessibilityLabel="Só alertas" trackColor={{ true: colors.purple, false: colors.cardBorder }} thumbColor="#fff" />
            <Text style={{ color: colors.text }}>Só alertas</Text>
          </View>
          <Button title="Filtrar" onPress={apply} />
          {error ? <ErrorText>{error}</ErrorText> : null}
        </View>
      }
      ListEmptyComponent={<Body>{loading ? '' : 'Nenhuma conversa encontrada.'}</Body>}
      ListFooterComponent={<>{loading ? <ActivityIndicator color={colors.purple} /> : null}</>}
      renderItem={({ item }) => (
        <Card danger={isHighlighted(item.decision)}>
          <Text style={{ fontSize: 12, color: colors.muted }}>{fmt(item.createdAt)}</Text>
          <Text style={{ fontWeight: '700', color: colors.text, fontSize: 16 }}>{plainText(item.question)}</Text>
          <Text style={{ color: colors.muted, lineHeight: 21 }}>{item.answer === null ? 'Sem resposta.' : plainText(item.answer)}</Text>
          <Text style={{ fontSize: 12, color: isHighlighted(item.decision) ? colors.danger : colors.muted }}>
            {DECISION_LABELS[item.decision]} · {categoryLabel(item.category)}
            {item.alert ? ` · ${ALERT_LABELS[item.alert]}` : ''}
          </Text>
        </Card>
      )}
    />
  );
}
