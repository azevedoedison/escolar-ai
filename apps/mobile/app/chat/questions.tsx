import { useEffect, useState } from 'react';
import { FlatList } from 'react-native';
import { Link } from 'expo-router';
import { conversationLabel, type ConversationItem } from '@tata/shared';
import { listConversations } from '../../lib/chat';
import { colors } from '../../lib/theme';
import { Body, Screen, Title, linkStyle } from '../../components/ui';

export default function Questions() {
  const [items, setItems] = useState<ConversationItem[] | null>(null);
  useEffect(() => {
    void listConversations().then(setItems);
  }, []);

  return (
    <Screen>
      <Title>💭 Minhas perguntas</Title>
      {items && items.length === 0 ? <Body>Você ainda não fez perguntas.</Body> : null}
      <FlatList
        data={items ?? []}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/chat', params: { id: item.id } }} style={{ ...linkStyle, color: colors.text, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.cardBorder }}>
            {conversationLabel(item)}
          </Link>
        )}
      />
      <Link href="/chat" style={linkStyle}>Nova pergunta</Link>
    </Screen>
  );
}
