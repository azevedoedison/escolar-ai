import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, useLocalSearchParams } from 'expo-router';
import { SUPERVISION_NOTICE, isTypingDone, revealLength, suggestedQuestions, type ChatMessage } from '@tata/shared';
import { getChildSession } from '../../lib/child-session';
import { loadConversation, sendMessage } from '../../lib/chat';
import { colors, gradient, radius } from '../../lib/theme';
import { Button, Input, Screen, linkStyle } from '../../components/ui';

const FALLBACK = 'Não consegui responder agora. Pode tentar de novo daqui a pouco?';

/** Mostra a resposta da Tatá aos poucos (efeito de digitação). */
function TypedText({ text, animate }: { text: string; animate: boolean }) {
  const [step, setStep] = useState(animate ? 0 : Number.MAX_SAFE_INTEGER);
  useEffect(() => {
    if (!animate || isTypingDone(text, step)) return;
    const t = setTimeout(() => setStep((s) => s + 1), 30);
    return () => clearTimeout(t);
  }, [animate, text, step]);
  return <Text style={{ color: colors.text, fontSize: 16, lineHeight: 23 }}>{text.slice(0, revealLength(text, step))}</Text>;
}

export default function Chat() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [conversationId, setConversationId] = useState<string | undefined>(id);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingId, setTypingId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState(false);
  const counter = useRef(0);
  const age = getChildSession()?.age ?? 11;

  useEffect(() => {
    if (id) void loadConversation(id).then(setMessages);
  }, [id]);

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || waiting) return;
    setText('');
    setWaiting(true);
    setMessages((m) => [...m, { id: `local-${counter.current++}`, role: 'child', content: message }]);
    const reply = await sendMessage(message, conversationId);
    setWaiting(false);
    if (!reply) {
      setMessages((m) => [...m, { id: `local-${counter.current++}`, role: 'tata', content: FALLBACK }]);
      return;
    }
    setConversationId(reply.conversationId);
    setTypingId(reply.message.id);
    setMessages((m) => [...m, reply.message]);
  }

  return (
    <Screen>
      <Text accessibilityRole="text" style={{ backgroundColor: colors.warnBg, color: colors.warnText, padding: 10, borderRadius: radius.sm, fontSize: 14 }}>
        {SUPERVISION_NOTICE}
      </Text>
      <Link href="/chat/questions" style={linkStyle}>
        💭 Minhas perguntas
      </Link>
      {messages.length === 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 56, textAlign: 'center' }}>🤖</Text>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 6 }}>
            Oi! Sobre o que você quer conversar?
          </Text>
          {suggestedQuestions(age).map((q) => (
            <Pressable
              key={q}
              accessibilityRole="button"
              onPress={() => void send(q)}
              style={{ padding: 12, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, borderRadius: radius.md }}
            >
              <Text style={{ color: colors.text }}>{q}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <FlatList
        style={{ flex: 1 }}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => (
          item.role === 'child' ? (
            <LinearGradient
              colors={gradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ alignSelf: 'flex-end', maxWidth: '85%', paddingVertical: 10, paddingHorizontal: 14, marginVertical: 4, borderRadius: radius.lg }}
            >
              <Text style={{ color: '#fff', fontSize: 16, lineHeight: 23 }}>{item.content}</Text>
            </LinearGradient>
          ) : (
            <View
              style={{
                alignSelf: 'flex-start',
                maxWidth: '85%',
                paddingVertical: 10,
                paddingHorizontal: 14,
                marginVertical: 4,
                borderRadius: radius.lg,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.cardBorder,
              }}
            >
              <TypedText text={item.content} animate={item.id === typingId} />
            </View>
          )
        )}
        ListFooterComponent={waiting ? <ActivityIndicator color={colors.purple} accessibilityLabel="A Tatá está escrevendo" /> : undefined}
      />
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Input style={{ flex: 1 }} placeholder="Escreva sua pergunta" value={text} onChangeText={setText} onSubmitEditing={() => void send(text)} />
        <Button title="Enviar" onPress={() => void send(text)} disabled={waiting} />
      </View>
    </Screen>
  );
}
