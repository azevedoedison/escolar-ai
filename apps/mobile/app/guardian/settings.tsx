import { useEffect, useState } from 'react';
import { Button, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { DAILY_LIMIT_DEFAULT, type FamilySettings, type Strictness } from '@tata/shared';
import { loadSettings, saveSettings } from '../../lib/guardian';

const STRICTNESS: { value: Strictness; title: string; help: string }[] = [
  { value: 'standard', title: 'Padrão', help: 'Temas delicados podem ser explicados com cuidado, em contexto escolar.' },
  { value: 'strict', title: 'Estrito', help: 'Temas delicados viram conversa com os pais ou o professor, em vez de resposta.' },
];
const LIMITS: { value: number | null; title: string }[] = [
  { value: null, title: `Padrão (${DAILY_LIMIT_DEFAULT})` },
  { value: 20, title: '20' },
  { value: 40, title: '40' },
  { value: 60, title: '60' },
  { value: 100, title: '100' },
];

/** Configurações da família: rigor geral, Lição de Casa e limite diário. As categorias da política são do app. */
export default function Settings() {
  const router = useRouter();
  const [saved, setSaved] = useState<FamilySettings | null>(null);
  const [draft, setDraft] = useState<FamilySettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void loadSettings().then((r) => {
      if (r.ok) {
        setSaved(r.data.settings);
        return setDraft(r.data.settings);
      }
      if (r.expired) return router.replace('/login');
      setMessage(r.message);
    });
  }, [router]);

  if (!draft || !saved) {
    return (
      <View style={{ flex: 1, padding: 24 }}>
        <Text accessibilityRole={message ? 'alert' : undefined}>{message ?? 'Carregando...'}</Text>
      </View>
    );
  }

  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch: Partial<FamilySettings>) => {
    setMessage(null);
    setDraft({ ...draft, ...patch });
  };

  async function save() {
    if (!draft) return;
    setBusy(true);
    const r = await saveSettings(draft);
    setBusy(false);
    if (!r.ok) return r.expired ? router.replace('/login') : setMessage(r.message);
    setSaved(r.data.settings);
    setDraft(r.data.settings);
    setMessage('Configurações salvas.');
  }

  return (
    <View style={{ flex: 1, padding: 24, gap: 16 }}>
      <Text style={{ fontSize: 24, fontWeight: '600' }}>Configurações da família</Text>
      <Text>Valem para todos os filhos. Sexualidade, drogas, violência e outros temas sensíveis são definidos pelo app e não mudam aqui.</Text>

      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: '600' }}>Rigor do filtro</Text>
        {STRICTNESS.map((o) => (
          <View key={o.value} style={{ gap: 2 }}>
            <Button
              title={`${draft.strictness === o.value ? '● ' : '○ '}${o.title}`}
              accessibilityState={{ selected: draft.strictness === o.value }}
              onPress={() => set({ strictness: o.value })}
            />
            <Text style={{ fontSize: 12, color: '#555' }}>{o.help}</Text>
          </View>
        ))}
        <Text style={{ fontSize: 12, color: '#555' }}>Crise e abuso sempre avisam os pais, em qualquer rigor.</Text>
      </View>

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: '600' }}>Modo Lição de Casa</Text>
          <Switch
            accessibilityLabel="Modo Lição de Casa"
            value={draft.homeworkMode}
            onValueChange={(v) => set({ homeworkMode: v })}
          />
        </View>
        <Text style={{ fontSize: 12, color: '#555' }}>
          {draft.homeworkMode
            ? 'Ligado: a Tatá guia com perguntas e passos, sem entregar a resposta pronta.'
            : 'Desligado: a Tatá pode dar a resposta direta de exercícios.'}
        </Text>
      </View>

      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: '600' }}>Limite diário de mensagens, por filho</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {LIMITS.map((o) => (
            <Button
              key={String(o.value)}
              title={`${draft.dailyLimit === o.value ? '● ' : '○ '}${o.title}`}
              accessibilityState={{ selected: draft.dailyLimit === o.value }}
              onPress={() => set({ dailyLimit: o.value })}
            />
          ))}
        </View>
        <Text style={{ fontSize: 12, color: '#555' }}>Zera todo dia à meia-noite (horário de Brasília). Passou do limite, a Tatá avisa que volta amanhã.</Text>
      </View>

      {message ? <Text accessibilityRole="alert">{message}</Text> : null}
      <Button title={busy ? 'Salvando...' : 'Salvar'} onPress={save} disabled={busy || !changed} />
      <Button title="Voltar" onPress={() => router.back()} />
    </View>
  );
}
